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
import type { StashedUndoEntry } from '../undo-stash';
import type { FillBundle } from './fill-flow';

// run 起動段 (startRun) が解決した値 (input) と副作用口 (deps) を受けて、
// FillBundle (input + env クロージャ群) を組み立てる純粋な組み立て。組み立て
// 時に DOM・chrome・tabMemory を読まない: 副作用は返したクロージャの呼び出し
// 時にだけ走る。deps は副作用口だけの注入面 (storage・UI・遅延 URL・
// tabMemory・DOM 注入・gate 読み) で、起動段が自前で解決する値は input の方
// に現れる。既定の副作用口は元の run() と同一の実モジュールで、テストだけが
// fake を注入する。

// startRun が解決して渡す値。guest 上書き・割当先頭・carryover snapshot の解
// 決は startRun 側で済んでおり、ここは値の受け渡しのみ。派生値 (metasById・
// canReanalyze) は buildRunEnv が導出するため載せない。
export interface RunEnvInput {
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
  englishPage: boolean;
  // run の共有 pass。env.classify が first-class で受け渡す。
  run: RunContext;
  activeMappings: MappingEntry[];
  effectiveClassifier: FieldClassifier | null;
  llmSkip?: ReadonlySet<string>;
  // run が snapshot した guest。apply が消費するのはこの snapshot。
  activeGuest: GuestValues | null;
  controlsById: Map<string, { el: Control; radioInputs?: HTMLInputElement[] }>;
  // 構築時 snapshot。遅延 URL 口 (deps.url) が未指定のときだけ使う。
  pageHref: string;
  host: string;
  provider: string;
  version: string;
  // apply 後に読む選択 (session.selectedProfileId/AddressId)。session は
  // bundle の後に作られるため、startRun が持つ mutable holder を閉じた
  // 遅延 getter を渡す。
  selection: () => { profileId: string; addressId: string };
}

// 副作用口だけの注入面。既定は元の run() と同一 (未指定 = 実モジュール)。
export interface RunEnvDeps {
  // DOM 注入: prototype の value setter 経由の値注入。
  fillField?: (el: Control, value: string) => void;
  // The wait seam for parent-child selects. Bounded polling by default;
  // jsdom tests cannot fire ajax, so they inject a fake that rewrites
  // the options and resolves immediately.
  cascade?: { wait?: CascadeWait; timeoutMs?: number };
  // gate 読み: 除外ページでは panel を開かない。
  isExcluded: () => boolean;
  // UI: フィードバック URL を開く。
  openUrl?: (url: string) => void;
  // 書き込み報告ラッパ (失敗を unhandled rejection にしない)。
  persist?: (what: string, write: () => Promise<void>) => void;
  // storage 3 口 (最終使用・承認・割当) を 1 つの port に束ねる。
  storage?: {
    saveLastUsed?: (sel: { profileId: string; addressId: string }) => Promise<void>;
    upsertApproval?: (record: ApprovalRecord) => Promise<void>;
    upsertAssignment?: (host: string, profileId: string) => Promise<void>;
  };
  // tabMemory 3 口 (carryover merge・guest 消費・undo 退避)。所有は
  // content.ts のまま、渡すのは参照 (fillOne とメッセージハンドラが同一
  // インスタンスを共有)。
  tab?: {
    mergeCarryover?: (entries: readonly CarryEntry[]) => void;
    consumeGuest?: (snapshot: GuestValues | null) => void;
    // undo 履歴の退避 (再起動をまたぐタブメモリ) と undo 実行時の消費。
    stashUndo?: (entries: readonly StashedUndoEntry[]) => void;
    dropStashedUndo?: () => void;
  };
  // 遅延 URL 読み。旧実装の feedbackCtx / recordApproval / recordAssignment /
  // classify は location.href を呼出時に読む遅延クロージャだった。preview 表
  // 示中の SPA 遷移でも呼出時点の URL が使われる意味論を保つため、呼出元は読
  // み取り口を渡す。未指定時は input の構築時 snapshot に落ちるため既存テスト
  // はそのまま通る。
  url?: {
    href?: () => string;
    host?: () => string;
  };
  // テスト用 seam。既定は元の run() と同一の同意語彙。
  checkConsent?: (panel: SessionPanel) => { ok: true } | { ok: false; reason: string };
}

export function buildRunEnv(input: RunEnvInput, deps: RunEnvDeps): FillBundle {
  const fillOneField = deps.fillField ?? fillField;
  const persist = deps.persist ?? persistWrite;
  const storage = deps.storage ?? {};
  const doSaveLastUsed = storage.saveLastUsed ?? saveLastUsed;
  const doUpsertApproval = storage.upsertApproval ?? upsertApproval;
  const doUpsertAssignment = storage.upsertAssignment ?? upsertAssignment;
  const openFeedbackUrl = deps.openUrl ?? ((url: string) => { window.open(url, '_blank', 'noopener'); });
  const tab = deps.tab ?? {};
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
  const readHref = deps.url?.href ?? (() => input.pageHref);
  const readHost = deps.url?.host ?? (() => input.host);
  const feedbackCtx = () => ({
    pageHref: readHref(),
    provider: input.provider,
    version: input.version,
  });

  // 派生値は interface を通さずここで導出する。
  const metasById = new Map(input.metas.map((m) => [m.id, m]));
  const canReanalyze = input.effectiveClassifier !== null;

  return {
    input: {
      profiles: input.profiles,
      addresses: input.addresses,
      lastProfileId: input.lastProfileId,
      lastAddressId: input.lastAddressId,
      assignedProfileId: input.assignedProfileId,
      // the carryover read at bundle-build time. The owner
      // replaces (never mutates) the map on merge, so this stays the
      // run's build-time snapshot while the fill-one getter sees the
      // latest.
      carryover: input.carryover,
      metas: input.metas,
      metasById,
      englishPage: input.englishPage,
      canReanalyze,
      // the run's shared pass. The session attaches it to every
      // classify call, so the env below passes it through first-class.
      run: input.run,
    },
    env: {
      // the taught mapping rides as a correction layer on top of
      // whatever classification path ran — the learned pair wins over the
      // rule, and an excluded page never gets here (the session returns
      // excluded before opening any panel).
      classify: (ms, opts) =>
        runClassifyPipeline(input.effectiveClassifier, ms, {
          ...opts,
          llmSkip: input.llmSkip,
          // the run's shared pass. The flow calls classify without
          // the pass, so the env attaches the run's own one here; an explicit
          // opts.run (first-class hand-over, pinned in tests) still wins. No
          // metas-identity check: a copied/filtered metas array resolves to
          // the same pass.
          premade: opts.run ?? input.run,
        }).then((res) => ({
          ...res,
          items: applyMapping(res.items, input.activeMappings, readHost()),
        })),
      checkConsent,
      injectPlan: async (plan: PlanItem[]) => {
        const report = await fillPlanCascade(
          plan,
          targetsFromControls(input.controlsById, fillOneField),
          { wait: deps.cascade?.wait, timeoutMs: deps.cascade?.timeoutMs },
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
        tab.mergeCarryover?.(entries);
      },
      // the per-site approval memory. A record for this host with
      // the same form shape and selection shortens the preview to the
      // changed rows; a clean apply records the shape (digests only — no
      // raw profile value, no raw label).
      recordApproval: (rows) => {
        // reported through persistWrite instead of an unhandled
        // rejection inside the `void` IIFE.
        persist('サイトごとの承認', async () => {
          const sel = input.selection();
          const record = recordFor(readHref(), input.metas, rows, sel.profileId, sel.addressId);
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
        tab.consumeGuest?.(input.activeGuest);
      },
      // 直近の適用履歴の値コピーを退避口へ流す (タブメモリ; 再起動後の
      // undo 用)。undo 実行時は退避も一緒に消費する。
      stashUndo: (entries) => { tab.stashUndo?.(entries); },
      dropStashedUndo: () => { tab.dropStashedUndo?.(); },
    },
  };
}
