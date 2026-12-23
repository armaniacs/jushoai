import { AuditedClassifier, type TracedClassifier } from '../ai/audited-classifier';
import { capAuditPageUrl, minimizeAuditPageUrl, type AuditPurpose, type AuditRecorder } from '../ai/audit-log';
import { createGeminiClassifier, createOpenAiClassifier, HttpAuthError, httpFailureKind } from '../ai/http-classifiers';
import { originOf } from '../ai/key-reentry';
import type { FirstDialVerdict } from '../ai/first-dial';
import { requiredHostOrigins } from '../ai/permissions';
import { validateAiSettings, type EgressCheck } from '../ai/settings';
import { computeCloudStatus } from '../ai/status';
import { GEMINI_BASE_URL, type AiState, type AiStatusInfo, type ProviderKind, type PublicAiSettings } from '../ai/types';
import type { ClassifySchedule } from '../core/classifier';
import type { FieldMeta } from '../core/types';
import { asClassifyFailure, FALLBACK_CLASSIFY_FAILURE, type TestFailure } from '../core/classifier-failures';
import { checkAiStatus, startDownload, type LanguageModelStatic } from './availability';
import { createAuthBlock, type AuthBlock } from './auth-block';
import { PromptApiClassifier } from './classifier';
import type { ClassifyResponse, TestResponse } from '../messages';

// Narrow environment: values and capabilities only, no loaders. The background
// owns the loaders and their caches; every method below takes already-loaded
// settings and secrets so tests pass plain values. The LanguageModel accessor
// stays a thunk because globalThis.LanguageModel can appear after setup
// (flag flip, late download); capturing it once would go stale.
export interface RegistryEnv {
  getLanguageModel(): LanguageModelStatic | null;
  hasPermission(origins: string[]): Promise<boolean>;
  fetch: typeof fetch;
  // Dial-time resolved-address gate; the OpenAI factory wires a DoH-based default.
  egress?: EgressCheck;
  // First-dial confirmation gate: classify/test dial a cloud origin only after
  // the user confirmed it in the settings page (trust-on-first-use).
  firstDial?: (origin: string) => Promise<FirstDialVerdict>;
  audit: AuditRecorder;
}

// Provider memory with registry-local lifetime semantics: read and written only
// through the selection below, cleared as one unit by invalidate() when the
// settings change. The containers may be injected (background, tests) so
// long-lived observers keep working; the lifecycle decisions live here.
// NOTE: entries seeded from outside (injected pre-filled sets) carry no
// timestamp and never expire; only failures recorded here self-heal.
export interface RegistryMemory {
  authFailed: Set<ProviderKind>;
  compat: Set<ProviderKind>;
}

export interface RegistrySecrets {
  openai?: string;
  gemini?: string;
}

type Selection =
  | { ok: true; classifier: TracedClassifier }
  | { ok: false; reason: 'not-configured' | 'permission' | 'auth' | 'unavailable' | 'first-dial' };

// What a provider entry receives from the shared guards in selectRaw: the
// status it already computed (the built-in adapter decides availability from
// it) and nothing provider-specific.
interface SelectContext {
  status: AiState;
}

// One row per provider: the only place provider-specific behavior lives. The
// shared guards (status rejection, permission, auth, settings validity) stay
// in selectRaw or the cloud helpers, so adding a provider is one entry here
// plus its factory.
interface ProviderDescriptor {
  status(s: PublicAiSettings, secrets?: RegistrySecrets): Promise<AiState>;
  auditTarget(s: PublicAiSettings): { host: string; model: string };
  select(s: PublicAiSettings, secrets: RegistrySecrets | undefined, ctx: SelectContext): Promise<Selection> | Selection;
}

const TEST_FIELD: FieldMeta = {
  id: 't', tag: 'input', type: 'text', name: 'name', htmlId: '', autocomplete: '', label: 'お名前',
  placeholder: '山田 太郎', nearby: '', maxLength: null, pattern: '', options: [], readOnly: false,
  disabled: false, value: '',
};

// Route of one provider attempt; the parameter that selects the unknown-error
// row below.
type FailureRoute = 'classify' | 'test';

// Route-specific outcome table: the historical asymmetry as one row
// per route instead of a call-site comment. classify() folds unknown errors to
// 'bad-response' (the analyze contract folds out-of-vocabulary reasons there
// too); the connection test has always reported them as 'network' — its
// callers read 'network' as "the endpoint did not answer". 401/403 ('auth')
// and rejected shapes ('rejected') share one mapping regardless of route.
const UNKNOWN_FAILURE_BY_ROUTE: Record<FailureRoute, TestFailure> = {
  classify: FALLBACK_CLASSIFY_FAILURE,
  test: 'network',
};

// The provider-resolution module: status, adapter selection, the auth/compat
// memory, the audit wrap, and the error-vocabulary mapping live behind this one
// interface. Adding a provider is one entry in selectRaw plus its factory, not
// a five-file edit across status, settings, permissions, handler, and background.
export class ProviderRegistry {
  constructor(
    private readonly env: RegistryEnv,
    private readonly memory: RegistryMemory = { authFailed: new Set(), compat: new Set() },
  ) {
    this.authBlock = createAuthBlock(memory.authFailed);
  }

  private readonly authBlock: AuthBlock;

  // The provider-specific surface in one table. `none` mirrors the old
  // fall-through (cloud status, empty audit target, not-configured selection)
  // so indexing by any ProviderKind stays total and behavior is unchanged.
  private readonly providers: Record<ProviderKind, ProviderDescriptor> = {
    none: {
      status: (s, secrets) => this.cloudStatus(s, secrets),
      auditTarget: () => ({ host: '', model: '' }),
      select: () => ({ ok: false, reason: 'not-configured' }),
    },
    'built-in': {
      status: () => checkAiStatus(this.env.getLanguageModel()),
      auditTarget: () => ({ host: '', model: '' }),
      select: (_s, _secrets, ctx) => this.selectBuiltIn(ctx.status),
    },
    openai: {
      status: (s, secrets) => this.cloudStatus(s, secrets),
      auditTarget: (s) => ({ host: this.hostOf(s.openai.baseUrl), model: s.openai.model }),
      select: (s, secrets) => this.selectOpenAi(s, secrets),
    },
    gemini: {
      status: (s, secrets) => this.cloudStatus(s, secrets),
      auditTarget: (s) => ({ host: this.hostOf(GEMINI_BASE_URL), model: s.gemini.model }),
      select: (s, secrets) => this.selectGemini(s, secrets),
    },
  };

  // Changing the settings (a new key, another provider) gives a failed or
  // compat-mode provider a fresh start. The background calls this on the same
  // storage trigger that used to clear the bare sets.
  invalidate(): void {
    this.memory.authFailed.clear();
    this.memory.compat.clear();
    this.authBlock.clearAll();
  }

  private async statusOf(s: PublicAiSettings, secrets?: RegistrySecrets): Promise<AiStatusInfo> {
    return { status: await this.providers[s.provider].status(s, secrets), provider: s.provider };
  }

  // The cloud status row shared by openai/gemini (and the legacy `none`):
  // an envelope that no longer decrypts is the same as no key.
  private async cloudStatus(s: PublicAiSettings, secrets?: RegistrySecrets): Promise<AiState> {
    let hasKey = s.hasKey;
    if ((s.provider === 'openai' || s.provider === 'gemini') && hasKey[s.provider]) {
      if (secrets?.[s.provider] === undefined) hasKey = { ...hasKey, [s.provider]: false };
    }
    return computeCloudStatus({
      settings: s,
      hasKey,
      permitted: await this.env.hasPermission(requiredHostOrigins(s)),
      authFailed: this.authBlock.isBlocked(s.provider),
    });
  }

  async status(s: PublicAiSettings, secrets?: RegistrySecrets): Promise<AiStatusInfo> {
    return this.statusOf(s, secrets);
  }

  async download(s: PublicAiSettings): Promise<{ started: boolean }> {
    const lm = this.env.getLanguageModel();
    return { started: s.provider === 'built-in' && lm ? await startDownload(lm) : false };
  }

  private hostOf(url: string) {
    try {
      return new URL(url).host;
    } catch {
      return '';
    }
  }

  private auditTarget(s: PublicAiSettings): { host: string; model: string } {
    return this.providers[s.provider].auditTarget(s);
  }

  private async select(
    s: PublicAiSettings,
    secrets: RegistrySecrets | undefined,
    opts: { purpose: AuditPurpose; pageUrl: string; ignoreAuthFailure?: boolean },
  ): Promise<Selection> {
    const sel = await this.selectRaw(s, secrets, opts);
    if (!sel.ok) return sel;
    const ctx = { provider: s.provider, ...this.auditTarget(s), purpose: opts.purpose, pageUrl: opts.pageUrl };
    return { ok: true, classifier: new AuditedClassifier(sel.classifier, ctx, this.env.audit) };
  }

  private async selectRaw(
    s: PublicAiSettings,
    secrets: RegistrySecrets | undefined,
    opts: { ignoreAuthFailure?: boolean },
  ): Promise<Selection> {
    const { status } = await this.statusOf(s, secrets);
    if (status === 'disabled' || status === 'not-configured') return { ok: false, reason: 'not-configured' };
    if (status === 'permission-missing') return { ok: false, reason: 'permission' };
    if (status === 'auth-error' && !opts.ignoreAuthFailure) return { ok: false, reason: 'auth' };
    return this.providers[s.provider].select(s, secrets, { status });
  }

  private selectBuiltIn(status: AiState): Selection {
    const lm = this.env.getLanguageModel();
    if (!lm || status !== 'available') return { ok: false, reason: 'unavailable' };
    return { ok: true, classifier: new PromptApiClassifier(lm) };
  }

  // The stored key can be unreadable even though an envelope exists; treat that as not configured.
  private settingsValid(s: PublicAiSettings, secrets: RegistrySecrets | undefined): boolean {
    const present = { openai: secrets?.openai !== undefined, gemini: secrets?.gemini !== undefined };
    return validateAiSettings(s, present).length === 0;
  }

  private async selectOpenAi(s: PublicAiSettings, secrets: RegistrySecrets | undefined): Promise<Selection> {
    if (!this.settingsValid(s, secrets)) return { ok: false, reason: 'not-configured' };
    // First-dial confirmation: nothing dials an origin the user has not confirmed.
    // The gate runs before the classifier is created, so the dial
    // path is never entered for an unconfirmed origin.
    if (this.env.firstDial) {
      const origin = originOf(s.openai.baseUrl);
      if (origin !== null && !(await this.env.firstDial(origin)).ok) {
        return { ok: false, reason: 'first-dial' };
      }
    }
    return {
      ok: true,
      classifier: createOpenAiClassifier(s.openai, secrets?.openai, {
        fetch: this.env.fetch,
        egress: this.env.egress,
      }, {
        compat: this.memory.compat.has('openai'),
        onCompat: () => this.memory.compat.add('openai'),
      }),
    };
  }

  private selectGemini(s: PublicAiSettings, secrets: RegistrySecrets | undefined): Selection {
    if (!this.settingsValid(s, secrets) || !secrets?.gemini) return { ok: false, reason: 'not-configured' };
    // No egress gate: the reason is recorded at createGeminiClassifier, not here.
    return { ok: true, classifier: createGeminiClassifier(s.gemini, secrets.gemini, { fetch: this.env.fetch }) };
  }

  // one fold of a failed provider attempt into its wire response.
  // HttpAuthError records the provider and returns 'auth' from this single
  // place — the former call sites (classify's attempt arm, classify's catch
  // arm, test's catch arm) each repeated the same two lines, and the
  // authFailed bookkeeping had to stay in lockstep with the 'auth' reason it
  // is paired with. The record keeps its instanceof check: an adapter that
  // returns a failureReason of 'auth' without throwing must not record, so a
  // reason-string check here would be wrong. null means not an auth failure;
  // each caller keeps its own remaining vocabulary.
  private authFailure(e: unknown, provider: ProviderKind): { ok: false; reason: TestFailure } | null {
    if (e instanceof HttpAuthError) {
      this.authBlock.record(provider);
      return { ok: false, reason: 'auth' };
    }
    return null;
  }

  // Throw-path vocabulary shares the HTTP-error fold with the attempt path
  // (httpFailureKind): only the unknown row stays route-specific
  // (UNKNOWN_FAILURE_BY_ROUTE, pinned by tests). Auth recording lives in
  // authFailure, so this mapping is only reached after that fold returned
  // null. ClassifyFailure and TestFailure are the same literal set under two
  // names, so this return type satisfies both wire shapes.
  private mapFailure(e: unknown, route: FailureRoute): TestFailure {
    return httpFailureKind(e) ?? UNKNOWN_FAILURE_BY_ROUTE[route];
  }

  async classify(
    s: PublicAiSettings,
    secrets: RegistrySecrets | undefined,
    fields: FieldMeta[],
    opts: { purpose: AuditPurpose; pageUrl?: string; chunk?: ClassifySchedule },
  ): Promise<ClassifyResponse> {
    const sel = await this.select(s, secrets, {
      purpose: opts.purpose,
      // Where the page that triggered the call lives; taken from the sender, never from the message.
      // Only the origin is kept: path/query/fragment can carry tokens and the
      // audit host column already identifies the destination.
      pageUrl: opts.pageUrl ? capAuditPageUrl(minimizeAuditPageUrl(opts.pageUrl)) : '',
    });
    // The caller chooses its error display from the reason, so never drop it.
    if (!sel.ok) return { ok: false, reason: sel.reason };
    // attempt 委譲。throw 経路 (classify) は test 専用化し、classify
    // 応答は attempt 戻り値から組み立てる。語彙の正準は adapter 側の
    // failureReason (asClassifyFailure で畳む) で、throw 時の backstop だけが
    // mapFailure に残る。
    try {
      const outcome = await sel.classifier.attempt(fields, opts.chunk);
      if (outcome.error !== undefined) {
        const auth = this.authFailure(outcome.error, s.provider);
        if (auth) return auth;
        return { ok: false, reason: asClassifyFailure(outcome.failureReason) ?? FALLBACK_CLASSIFY_FAILURE };
      }
      return { ok: true, entries: [...outcome.map] };
    } catch (e) {
      const auth = this.authFailure(e, s.provider);
      if (auth) return auth;
      return { ok: false, reason: this.mapFailure(e, 'classify') };
    }
  }

  async test(s: PublicAiSettings, secrets: RegistrySecrets | undefined): Promise<TestResponse> {
    const sel = await this.select(s, secrets, { purpose: 'connection-test', pageUrl: '', ignoreAuthFailure: true });
    if (!sel.ok) return sel;
    try {
      const category = (await sel.classifier.classify([TEST_FIELD])).get('t');
      if (!category) return { ok: false, reason: FALLBACK_CLASSIFY_FAILURE };
      this.authBlock.clear(s.provider);
      return { ok: true, category };
    } catch (e) {
      const auth = this.authFailure(e, s.provider);
      if (auth) return auth;
      return { ok: false, reason: this.mapFailure(e, 'test') };
    }
  }
}
