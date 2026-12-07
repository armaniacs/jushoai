import { hostOf } from '../core/domain-mapping';
import { assignmentFor, assignedFirst } from '../core/site-profile';
import { guestAddress, guestProfile, type GuestValues } from '../core/guest';
import { isEnglishPageText } from '../core/page-language';
import { prepare } from '../core/classify-once';
import { mergeLlmSkip, shouldDisableClassifier, type EgressPlan } from '../core/egress-plan';
import type { FieldClassifier } from '../core/classifier';
import type { CarryEntry, Carryover } from '../core/carryover';
import type { ClassifyFailure } from '../core/classifier-failures';
import type { ApprovalRecord } from '../core/site-approval';
import type { StashedUndoEntry } from '../undo-stash';
import type { Address, FieldMeta, Profile } from '../core/types';
import type { AiStatusInfo } from '../ai/types';
import { egressRowsFor, type EgressRow } from '../ai/egress-preview';
import { confirmEgress, type EgressDecision } from '../ui/egress-panel';
import { hintForButton } from '../ai/failure-text';
import {
  BackgroundClassifier, getAiStatusViaBackground, requestDownloadViaBackground,
} from '../llm/background-gateway';
import { scanContainer } from '../dom/detect-forms';
import type { ScannedField } from '../dom/scan-fields';
import type { ButtonHandle } from '../ui/button';
import { isReady } from '../storage';
import { openOptionsRequest } from '../messages';
import { loadRunState, type RunStateBundle } from './flow-state';
import { buildRunEnv } from './run-env';
import { createFillFlow, type FillBundle, type FillFlow, type FillStart } from './fill-flow';

// The run startup phase, owned by one module: the batched state read →
// AI status / download → classifier selection → egress gate → guest
// resolution → buildRunEnv → session creation. content.ts keeps the one-line
// call plus the preview wiring, so a run-start change lands here and nowhere
// else.
//
// The gate→send invariant lives on this spine: the one classify pass
// (prepare) feeds both the gate's pending view and the send path's premade
// bundle, so the gate shows exactly what runClassifyPipeline will send.
// EgressPlan is never rebuilt here — `plan` is a thin view of `prepared`.

export interface StartRunDeps {
  // Content-script state owners (tab memory, panels, exclusion gate) have no
  // module-level default — content.ts passes its own instances. The tab
  // memory ports are references by design: fillOne and the message handlers
  // share the same owner, and the snapshot/consume conventions stay with it.
  guest(): GuestValues | null;
  carryover(): Carryover;
  mergeCarryover(entries: readonly CarryEntry[]): void;
  consumeGuest(snapshot: GuestValues | null): void;
  setLastFailure(failure: ClassifyFailure | null): void;
  // undo 履歴の退避 (再起動をまたぐタブメモリ) と undo 実行時の消費。
  // タブメモリの持ち物は content.ts が所有するため参照で受ける。
  stashUndo(entries: readonly StashedUndoEntry[], host: string): void;
  dropStashedUndo(): void;
  closePanels(): void;
  isExcluded(): boolean;
  // Startup ports. Unspecified members fall back to the real modules — the
  // same pattern buildRunEnv uses for its side-effect ports.
  loadState?(): Promise<RunStateBundle>;
  getAiStatus?(): Promise<AiStatusInfo>;
  requestDownload?(): Promise<boolean>;
  notifyNoData?(): void;
  scan?(container: Element): ScannedField[];
  readEnglishPage?(): boolean;
  // Lazy URL read. Every startup location.href read goes through this port at
  // the same moment the old inline reads happened; fixing a value at start
  // time would break SPA transitions, where href changes between the awaits
  // below. The env's deferred url port keeps deferring through this one.
  getHref?(): string;
  getVersion?(): string;
  confirmEgress?(rows: EgressRow[]): Promise<EgressDecision>;
  makeClassifier?(): FieldClassifier;
}

// Everything the preview wiring reads after start: the flow, its bundle and
// the resolved values that fed it. priorApproval is resolved at startup (the
// host read) but consumed later by the approval wiring.
export interface StartedRun {
  session: FillFlow;
  bundle: FillBundle;
  started: FillStart;
  effectiveClassifier: FieldClassifier | null;
  sessionProfiles: Profile[];
  sessionAddresses: Address[];
  metas: FieldMeta[];
  llmSkip: ReadonlySet<string> | undefined;
  priorApproval: ApprovalRecord | null;
}

// The one startup entry. Throws on failure — the caller's guard converts a
// throw into the button's error display, so swallowing here would turn a
// retryable failure into a silent no-op. Returns null only for the readiness
// early-return (no saved data and no guest): no scan, no gate, no status
// change, same as the old inline return.
export async function startRun(
  container: Element,
  button: ButtonHandle,
  deps: StartRunDeps,
): Promise<StartedRun | null> {
  const loadState = deps.loadState ?? loadRunState;
  const getAiStatus = deps.getAiStatus ?? getAiStatusViaBackground;
  const requestDownload = deps.requestDownload ?? requestDownloadViaBackground;
  const notifyNoData = deps.notifyNoData
    ?? (() => { void chrome.runtime.sendMessage(openOptionsRequest()); });
  const scan = deps.scan ?? ((el: Element) => scanContainer(el, document));
  const readEnglishPage = deps.readEnglishPage
    ?? (() => isEnglishPageText(document.body?.innerText ?? ''));
  const getHref = deps.getHref ?? (() => location.href);
  const getVersion = deps.getVersion ?? (() => chrome.runtime.getManifest().version);
  const confirmEgressGate = deps.confirmEgress ?? confirmEgress;
  const makeClassifier = deps.makeClassifier ?? (() => new BackgroundClassifier());

  // the run flow's whole state bundle comes from the one loader behind a
  // single batched read — the profile data, the last-used selection and the
  // per-site learned state. Which stores the flow needs lives there, not here.
  const { data, last, priorApprovals, assignments, activeMappings } = await loadState();
  // the guest bypasses the readiness gate — a one-shot fill needs
  // no saved profile, and the guest values overlay the (empty) stored
  // copies below. No guest and nothing saved stays the settings guidance.
  if (!isReady(data) && !deps.guest()) {
    notifyNoData();
    return null;
  }
  // the taught correction layer also gates the LLM pending
  // set below, so a field the user already corrected never sends its
  // metadata.
  const priorApproval = priorApprovals[hostOf(getHref())] ?? null;

  // 実行段階の進捗 (準備中→送信確認待ち→分類中)。文言は button 側の対応表が持ち、
  // ここは stage キーを渡すだけ (sniff しない)。preparing は guardedRun 側が
  // 同期的に立て、AI状態確認は通信を伴わないローカル計算のため段階を
  // 変えない（AIへの言及は通信の誤解を招くので文言に出さない）。
  const info = await getAiStatus();
  button.setStatus(info);
  // fire-and-forget: the download must not delay the run's startup; the
  // follow-up status read lands on the button when the request completes.
  if (info.provider === 'built-in' && info.status === 'downloadable') {
    void (async () => {
      await requestDownload();
      button.setStatus(await getAiStatus());
    })();
  }
  const classifier = info.status === 'available' ? makeClassifier() : null;
  // run passes intent only — which classifier to use. The reason
  // binding (attempt seam {map, failureReason} → return value) and the
  // apply ordering (consent→inject→persist→feedback→display) are owned by
  // the classify pipeline (runClassifyPipeline) and the fill flow — no
  // reporting wrapper and no `let failureReason` closure escape remain
  // here.
  // The pending split (ACCEPT_THRESHOLD) is owned by splitPending,
  // so only sub-threshold fields reach the LLM and the audit keeps one
  // record per attempt.

  const fields = scan(container);
  const byId = new Map(fields.map((f) => [f.meta.id, f]));
  const metas = fields.map((f) => f.meta);
  // the egress gate runs before any AI call. Rule classification
  // is local (pure), so the pending split is known before the gate without
  // any network. Suspect rows default to excluded; closing the gate
  // (Escape included) resolves as rule-only, so no choice means no send.
  let effectiveClassifier = classifier;
  // one classify pass shared by the gate and the send path. The
  // bundle below holds the pass's staged artifacts; the gate reads its
  // plan views and the send path receives it as premade, so the gate
  // shows exactly what runClassifyPipeline will send and a taught field's
  // metadata never reaches the LLM.
  let llmSkip: ReadonlySet<string> | undefined;
  const prepared = prepare(metas, {
    taughtKeys: new Set(
      activeMappings.filter((e) => e.domain === hostOf(getHref())).map((e) => e.fieldKey),
    ),
  });
  // one prepare pass — the gate plan is a thin EgressPlan view of
  // the same bundle the send path receives (no second classify pass, no
  // hand-built plan literal).
  const plan: EgressPlan = prepared;
  {
    llmSkip = plan.taughtIds.size > 0 ? plan.taughtIds : undefined;
    if (classifier && plan.pending.length > 0) {
      button.setBusy('egress');
      deps.closePanels();
      const decision = await confirmEgressGate(egressRowsFor(plan.pending));
      if (decision.mode === 'rule-only') {
        effectiveClassifier = null;
      } else {
        const unchecked = plan.pending.map((m) => m.id).filter((id) => !decision.send.has(id));
        llmSkip = mergeLlmSkip(plan.taughtIds, unchecked);
        if (shouldDisableClassifier(llmSkip, plan.nonConfidentCount)) effectiveClassifier = null;
      }
    }
  }
  const englishPage = readEnglishPage();
  // the guest REPLACES the stored data for that fill — stored and
  // guest values never mix, so the preview shows exactly what will fill.
  // The stored arrays are never mutated, so chrome.storage stays untouched
  // and the overlay dies with the tab.
  // the run keeps the snapshot taken here — the owner's later
  // writes (a guest set while this run is in flight, the one-shot
  // consumption below) never change what this run overlays.
  const activeGuest = deps.guest();
  // the assigned profile becomes the first candidate. A guest fill
  // has a single profile and no assignment.
  const assignedProfileId = activeGuest
    ? null
    : assignmentFor(getHref(), assignments, data.profiles.map((p) => p.id));
  const sessionProfiles = activeGuest
    ? [guestProfile(activeGuest)]
    : assignedFirst(data.profiles, assignedProfileId);
  const sessionAddresses = activeGuest ? [guestAddress(activeGuest)] : data.addresses;
  // the whole apply transaction (consent→inject→persist→
  // carryover→feedback→banner＋承認/割当/guest後処理) is assembled by
  // buildRunEnv. The values are the startup's own resolved locals; the only
  // thing that reaches buildRunEnv as a dependency is the side-effect port
  // set. recordApproval reads the session selection at apply time, but the
  // session only exists after the bundle — hence the late-bound getter over
  // the mutable holder below (startRun-internal wiring, not a deps port).
  let session: FillFlow;
  const bundle = buildRunEnv({
    profiles: sessionProfiles,
    addresses: sessionAddresses,
    lastProfileId: last.profileId,
    lastAddressId: last.addressId,
    assignedProfileId,
    carryover: deps.carryover(),
    metas,
    englishPage,
    run: prepared,
    activeMappings,
    effectiveClassifier,
    llmSkip,
    activeGuest,
    controlsById: byId,
    pageHref: getHref(),
    host: hostOf(getHref()),
    provider: info.provider,
    version: getVersion(),
    selection: () => ({ profileId: session.selectedProfileId, addressId: session.selectedAddressId }),
  }, {
    // side-effect ports only; anything with a real-module default is left
    // unspecified on purpose (fillField, cascade, openUrl, persist, storage,
    // checkConsent).
    isExcluded: deps.isExcluded,
    // the old implementation had the feedbackCtx / recordApproval /
    // recordAssignment / classify hosts read location.href at call time.
    // Late-bound getters keep that behavior: the URL is read at call time
    // even across SPA navigations while a preview is open (reads go
    // through the port, so the read itself is injectable).
    url: { href: () => getHref(), host: () => hostOf(getHref()) },
    tab: {
      mergeCarryover: deps.mergeCarryover,
      consumeGuest: deps.consumeGuest,
      stashUndo: (entries) => { deps.stashUndo(entries, hostOf(getHref())); },
      dropStashedUndo: deps.dropStashedUndo,
    },
  });
  session = createFillFlow(bundle);
  button.setBusy('classify');
  const started = await session.start();
  // The classifier keeps working rule-only when AI fails, so surface WHY it
  // failed (set-up vs retryable) instead of leaving the user to guess.
  // Raw statuses never leave the single table in ../ai/failure-text;
  // only these coarse guidance lines do.
  if (started.failureReason) {
    button.showError({ kind: 'transient', text: hintForButton(started.failureReason) });
  }
  // Last AI failure behind the current status (cleared on success): the
  // badge guide reads it so a failed-while-available run still points at
  // the AI判定画面の接続テスト instead of saying "available" alone.
  // Tab-scoped memory only — never persisted.
  deps.setLastFailure(started.failureReason);
  void getAiStatus().then((i) => button.setStatus(i));

  return {
    session,
    bundle,
    started,
    effectiveClassifier,
    sessionProfiles,
    sessionAddresses,
    metas,
    llmSkip,
    priorApproval,
  };
}
