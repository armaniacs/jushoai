import { applyMapping, type MappingEntry } from '../core/domain-mapping';
import { recordFor, type ApprovalRecord } from '../core/site-approval';
import type { CarryEntry } from '../core/carryover';
import type { GuestValues } from '../core/guest';
import type { Address, FieldMeta, Profile, RunContext } from '../core/types';
import type { FieldClassifier } from '../core/classifier';
import { runClassifyPipeline } from '../classify-pipeline/pipeline';
import type { SessionPanel } from './fill-types';
import { applyIfConsented, defaultConsentCheckDeps } from './consent-check';
import { fillField } from '../dom/fill';
import { fillPlanCascade, targetsFromControls, type CascadeWait } from '../dom/fill-plan';
import type { PlanItem } from '../core/planner';
import type { Control } from '../dom/scan-fields';
import { persistWrite } from './persist-write';
import { saveLastUsed } from '../storage';
import { upsertApproval } from '../approval-store';
import { upsertAssignment } from '../assignment-store';
import type { FillBundle } from './fill-flow';

// run() 内で毎回組み立てていた FillBundle (input + env クロージャ群)
// の純粋な組み立て。組み立て時に DOM・chrome・tabMemory を読まない: 呼び出し
// 元 (content.ts の run()) が解決済みの値を deps に渡し、副作用は返した
// クロージャの呼び出し時にだけ走る。既定の副作用口は元の run() と同一の実
// モジュールで、テストだけが fake を注入する。
export interface RunEnvDeps {
  // session 由来: FillBundle input の解決済み値。guest 上書き・割当先頭・
  // carryover snapshot の解決は run() 側に残し、ここでは field pass する。
  profiles: Profile[];
  addresses: Address[];
  lastProfileId?: string;
  lastAddressId?: string;
  // この host の割当 (無い・消滅時は null)。候補提示のみ。
  assignedProfileId: string | null;
  // bundle 構築時の carryover snapshot。owner が replace するため
  // この値は build 時のまま変わらない。
  carryover: Record<string, string> | undefined;
  metas: FieldMeta[];
  metasById: Map<string, FieldMeta>;
  englishPage: boolean;
  canReanalyze: boolean;
  // run の共有 pass。env.classify が first-class で受け渡す。
  run: RunContext;
  // tabMemory・run 由来: env クロージャが閉じる値。
  host: string;
  activeMappings: MappingEntry[];
  effectiveClassifier: FieldClassifier | null;
  llmSkip?: ReadonlySet<string>;
  // run が snapshot した guest。apply が消費するのはこの snapshot。
  activeGuest: GuestValues | null;
  controlsById: Map<string, { el: Control; radioInputs?: HTMLInputElement[] }>;
  pageHref: string;
  provider: string;
  version: string;
  // 旧実装 (content.ts の feedbackCtx / recordApproval / recordAssignment /
  // classify の applyMapping) はいずれも location.href を呼出時に読む遅延
  // クロージャだった。preview 表示中の SPA 遷移でも呼出時点の URL が使わ
  // れる意味論を復元するため、呼出元は読み取り口を渡す。未指定時は構築時
  // snapshot (pageHref / host) に落ちるため既存テストはそのまま通る。
  getPageHref?: () => string;
  getHost?: () => string;
  // FillFlow が apply 後に読む選択 (session.selectedProfileId/AddressId)。
  // session は bundle の後に作られるため late-bound getter で受け取る。
  getSelection: () => { profileId: string; addressId: string };
  // 副作用口。既定は元の run() と同一 (未指定 = 実モジュール)。
  fillField?: (el: Control, value: string) => void;
  // The wait seam for parent-child selects. Bounded polling by default;
  // jsdom tests cannot fire ajax, so they inject a fake that rewrites
  // the options and resolves immediately.
  cascadeWait?: CascadeWait;
  // The wait's ceiling in milliseconds. Defaults to fill-plan's default.
  cascadeTimeoutMs?: number;
  isExcluded: () => boolean;
  openUrl?: (url: string) => void;
  persist?: (what: string, write: () => Promise<void>) => void;
  saveLastUsed?: (sel: { profileId: string; addressId: string }) => Promise<void>;
  upsertApproval?: (record: ApprovalRecord) => Promise<void>;
  upsertAssignment?: (host: string, profileId: string) => Promise<void>;
  mergeCarryover?: (entries: readonly CarryEntry[]) => void;
  consumeGuest?: (snapshot: GuestValues | null) => void;
  // テスト用 seam。既定は元の run() と同一の同意語彙。
  checkConsent?: (panel: SessionPanel) => { ok: true } | { ok: false; reason: string };
}

export function buildRunEnv(deps: RunEnvDeps): FillBundle {
  const fillOneField = deps.fillField ?? fillField;
  const persist = deps.persist ?? persistWrite;
  const doSaveLastUsed = deps.saveLastUsed ?? saveLastUsed;
  const doUpsertApproval = deps.upsertApproval ?? upsertApproval;
  const doUpsertAssignment = deps.upsertAssignment ?? upsertAssignment;
  const openFeedbackUrl = deps.openUrl ?? ((url: string) => { window.open(url, '_blank', 'noopener'); });
  const checkConsent = deps.checkConsent ?? ((p: SessionPanel) => {
    let verdict: { ok: true } | { ok: false; reason: string } = { ok: false, reason: '' };
    // applyIfConsented reports through callbacks; the no-op apply keeps the
    // check side-effect free while reusing the single consent vocabulary.
    applyIfConsented(
      defaultConsentCheckDeps(() => p.getApplyPoint(), undefined, () => p.getHost()),
      () => { verdict = { ok: true }; },
      (reason) => { verdict = { ok: false, reason }; },
    );
    return verdict;
  });

  // the same context feeds the apply-time feedback and the
  // post-apply breakdown report, so the report URL cannot drift from it.
  // 旧実装と同様に呼出時に読み直す (構築時 snapshot を閉じない)。
  const readHref = deps.getPageHref ?? (() => deps.pageHref);
  const readHost = deps.getHost ?? (() => deps.host);
  const feedbackCtx = () => ({
    pageHref: readHref(),
    provider: deps.provider,
    version: deps.version,
  });

  return {
    input: {
      profiles: deps.profiles,
      addresses: deps.addresses,
      lastProfileId: deps.lastProfileId,
      lastAddressId: deps.lastAddressId,
      assignedProfileId: deps.assignedProfileId,
      // the carryover read at bundle-build time. The owner
      // replaces (never mutates) the map on merge, so this stays the
      // run's build-time snapshot while the fill-one getter sees the
      // latest.
      carryover: deps.carryover,
      metas: deps.metas,
      metasById: deps.metasById,
      englishPage: deps.englishPage,
      canReanalyze: deps.canReanalyze,
      // the run's shared pass. The session attaches it to every
      // classify call, so the env below passes it through first-class.
      run: deps.run,
    },
    env: {
      // the taught mapping rides as a correction layer on top of
      // whatever classification path ran — the learned pair wins over the
      // rule, and an excluded page never gets here (the session returns
      // excluded before opening any panel).
      classify: (ms, opts) =>
        runClassifyPipeline(deps.effectiveClassifier, ms, {
          ...opts,
          llmSkip: deps.llmSkip,
          // the run's shared pass. The flow calls classify without
          // the pass, so the env attaches the run's own one here; an explicit
          // opts.run (first-class hand-over, pinned in tests) still wins. No
          // metas-identity check: a copied/filtered metas array resolves to
          // the same pass.
          premade: opts.run ?? deps.run,
        }).then((res) => ({
          ...res,
          items: applyMapping(res.items, deps.activeMappings, readHost()),
        })),
      checkConsent,
      injectPlan: async (plan: PlanItem[]) => {
        const report = await fillPlanCascade(
          plan,
          targetsFromControls(deps.controlsById, fillOneField),
          { wait: deps.cascadeWait, timeoutMs: deps.cascadeTimeoutMs },
        );
        // Developer record: countable breakdown by reason.
        // Display decisions stay with onApply so the partial banner cannot
        // clobber the AI failure hint; the happy path stays silent.
        console.debug('[JushoAI] fill outcomes', report.summary);
        return report;
      },
      // a failed write is reported instead of becoming an
      // unhandled rejection; the typed error keeps it identifiable.
      persistSelection: (sel) => { persist('最終使用状態', () => doSaveLastUsed(sel)); },
      openUrl: openFeedbackUrl,
      feedbackContext: feedbackCtx,
      isExcluded: deps.isExcluded,
      // the filled values merge into this tab's carryover, so the
      // next page re-offers them. Tab-scoped memory only — never storage.
      recordCarryover: (entries) => {
        deps.mergeCarryover?.(entries);
      },
      // the per-site approval memory. A record for this host with
      // the same form shape and selection shortens the preview to the
      // changed rows; a clean apply records the shape (digests only — no
      // raw profile value, no raw label).
      recordApproval: (rows) => {
        // reported through persistWrite instead of an unhandled
        // rejection inside the `void` IIFE.
        persist('サイトごとの承認', async () => {
          const sel = deps.getSelection();
          const record = recordFor(readHref(), deps.metas, rows, sel.profileId, sel.addressId);
          if (!record.domain) return;
          await doUpsertApproval(record);
        });
      },
      // the profile used on this host is learned from use. Only the
      // host → profileId pair persists — never a profile value.
      recordAssignment: (profileId) => {
        // reported through persistWrite instead of an unhandled
        // rejection from the bare `void`.
        persist('サイトごとの割当て', () => doUpsertAssignment(readHost(), profileId));
      },
      // the guest is one-shot — the fill consumes it. Without this
      // the run would keep overlaying the stored data for every later
      // press on the same tab (BDD: タブを閉じるか完了する→破棄).
      onApplied: () => {
        // Only the run that snapshotted a guest consumes it: a non-guest
        // run's apply never clears a guest set after its snapshot.
        deps.consumeGuest?.(deps.activeGuest);
      },
    },
  };
}
