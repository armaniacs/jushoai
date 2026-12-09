import { applyMapping, fieldKeyFor, type MappingEntry } from '../core/domain-mapping';
import { upsertMapping } from '../mapping-store';
import { recordFor } from '../core/site-approval';
import type { GuestValues } from '../core/guest';
import type { Address, FieldMeta, Profile, RunContext } from '../core/types';
import type { FieldClassifier } from '../core/classifier';
import { runClassifyPipeline } from '../classify-pipeline/pipeline';
import type { SessionPanel } from './fill-types';
import type { GatePorts, PersistPort, StorePorts, TabPorts, UrlPorts, FillPort } from './ports';
import { applyIfConsented, defaultConsentCheckDeps } from './consent-check';
import { fillField } from '../dom/fill';
import { fillPlanCascade, targetsFromControls, type CascadeWait } from '../dom/fill-plan';
import type { PlanItem } from '../core/planner';
import type { Control } from '../dom/scan-fields';
import { persistWrite } from './persist-write';
import { saveLastUsed } from '../storage';
import { upsertApproval } from '../approval-store';
import { upsertAssignment } from '../assignment-store';
import { createUndoHistory } from '../undo-history';
import { createFillFlow, type FillBundle, type FillFlow } from './fill-flow';

// The assembly half of the run spine (the startup half lives in start-run):
// the startup's resolved values (snapshot) plus the side-effect ports flow
// in, and the bundle together with its session flow out. Assembling reads no
// DOM, chrome, or tab memory: side effects run only when the returned
// closures are called. Ports carry side effects only (storage・UI・遅延 URL・
// tabMemory・DOM 注入・gate 読み); values the startup resolves itself ride
// the snapshot. Unspecified ports default to the same real modules the old
// run() used — only tests inject fakes.

// startRun が解決して渡す値。guest 上書き・割当先頭・carryover snapshot の解
// 決は startRun 側で済んでおり、ここは値の受け渡しのみ。派生値 (metasById・
// canReanalyze) は組み立てが導出するため載せない。
export interface FillSessionSnapshot {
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
  // 構築時 snapshot。遅延 URL 口 (ports.url) が未指定のときだけ使う。
  pageHref: string;
  host: string;
  provider: string;
  version: string;
}

// 副作用口だけの注入面。既定は元の run() と同一 (未指定 = 実モジュール)。
// 共有の形は ports が所有し、ここでは組み立てるだけ。
export interface FillSessionPorts {
  // DOM 注入: prototype の value setter 経由の値注入。
  fillField?: FillPort;
  // The wait seam for parent-child selects. Bounded polling by default;
  // jsdom tests cannot fire ajax, so they inject a fake that rewrites
  // the options and resolves immediately.
  cascade?: { wait?: CascadeWait; timeoutMs?: number };
  // gate 読み: 除外ページでは panel を開かない。
  isExcluded: GatePorts['isExcluded'];
  // UI: フィードバック URL を開く。
  openUrl?: (url: string) => void;
  // 書き込み報告ラッパ (失敗を unhandled rejection にしない)。
  persist?: PersistPort;
  // storage 3 口 (最終使用・承認・割当) を 1 つの port に束ねる。
  storage?: StorePorts;
  // tabMemory 3 口 (carryover merge・guest 消費・undo 履歴)。所有は
  // content.ts のまま、渡すのは参照 (fillOne とメッセージハンドラが同一
  // インスタンスを共有)。undo 履歴の stash host は env が遅延 URL 読みで
  // 束ねるため、ここでは素の履歴を渡す。
  tab?: Partial<TabPorts>;
  // 遅延 URL 読み。旧実装の feedbackCtx / recordApproval / recordAssignment /
  // classify は location.href を呼出時に読む遅延クロージャだった。preview 表
  // 示中の SPA 遷移でも呼出時点の URL が使われる意味論を保つため、呼出元は読
  // み取り口を渡す。未指定時は snapshot の構築時 snapshot に落ちるため既存テ
  // ストはそのまま通る。
  url?: Partial<UrlPorts>;
  // テスト用 seam。既定は元の run() と同一の同意語彙。
  checkConsent?: (panel: SessionPanel) => { ok: true } | { ok: false; reason: string };
}

// One place to add a store: the snapshot carries every resolved value, the
// ports carry every side effect, and the bundle/session pair comes out whole.
// recordApproval reads the session selection at apply time, but the session
// only exists after the bundle — hence the late-bound read over the session
// below (assembly-internal wiring, not a ports member).
export function assembleFillSession(
  snapshot: FillSessionSnapshot,
  ports: FillSessionPorts = { isExcluded: () => false },
): { bundle: FillBundle; session: FillFlow } {
  const fillOneField = ports.fillField ?? fillField;
  const persist = ports.persist ?? persistWrite;
  const storage = ports.storage ?? {};
  const doSaveLastUsed = storage.saveLastUsed ?? saveLastUsed;
  const doUpsertApproval = storage.upsertApproval ?? upsertApproval;
  const doUpsertAssignment = storage.upsertAssignment ?? upsertAssignment;
  const doUpsertMapping = storage.upsertMapping ?? upsertMapping;
  const openFeedbackUrl = ports.openUrl ?? ((url: string) => { window.open(url, '_blank', 'noopener'); });
  const tab = ports.tab ?? {};
  // undo 履歴の所有者はタブメモリ。未指定ならメモリ内のみの履歴 (テスト用)
  // になり、再起動をまたぐ退避は働かない。
  const history = tab.undoHistory?.() ?? createUndoHistory();
  const checkConsent = ports.checkConsent ?? ((p: SessionPanel) => {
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
  const readHref = ports.url?.href ?? (() => snapshot.pageHref);
  const readHost = ports.url?.host ?? (() => snapshot.host);
  const feedbackCtx = () => ({
    pageHref: readHref(),
    provider: snapshot.provider,
    version: snapshot.version,
  });

  // 派生値は interface を通さずここで導出する。
  const metasById = new Map(snapshot.metas.map((m) => [m.id, m]));
  const canReanalyze = snapshot.effectiveClassifier !== null;

  const bundle: FillBundle = {
    input: {
      profiles: snapshot.profiles,
      addresses: snapshot.addresses,
      lastProfileId: snapshot.lastProfileId,
      lastAddressId: snapshot.lastAddressId,
      assignedProfileId: snapshot.assignedProfileId,
      // the carryover read at bundle-build time. The owner
      // replaces (never mutates) the map on merge, so this stays the
      // run's build-time snapshot while the fill-one getter sees the
      // latest.
      carryover: snapshot.carryover,
      metas: snapshot.metas,
      metasById,
      englishPage: snapshot.englishPage,
      canReanalyze,
      // the run's shared pass. The session attaches it to every
      // classify call, so the env below passes it through first-class.
      run: snapshot.run,
    },
    env: {
      // the taught mapping rides as a correction layer on top of
      // whatever classification path ran — the learned pair wins over the
      // rule, and an excluded page never gets here (the session returns
      // excluded before opening any panel).
      classify: (ms, opts) =>
        runClassifyPipeline(snapshot.effectiveClassifier, ms, {
          ...opts,
          llmSkip: snapshot.llmSkip,
          // the run's shared pass. The flow calls classify without
          // the pass, so the env attaches the run's own one here; an explicit
          // opts.run (first-class hand-over, pinned in tests) still wins. No
          // metas-identity check: a copied/filtered metas array resolves to
          // the same pass.
          premade: opts.run ?? snapshot.run,
        }).then((res) => ({
          ...res,
          items: applyMapping(res.items, snapshot.activeMappings, readHost()),
        })),
      checkConsent,
      injectPlan: async (plan: PlanItem[]) => {
        const report = await fillPlanCascade(
          plan,
          targetsFromControls(snapshot.controlsById, fillOneField),
          { wait: ports.cascade?.wait, timeoutMs: ports.cascade?.timeoutMs },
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
      isExcluded: ports.isExcluded,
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
          const record = recordFor(readHref(), snapshot.metas, rows, session.selectedProfileId, session.selectedAddressId);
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
      // the taught correction pair persists only when the caller approved
      // remembering it. The stored pair is a field signature → category,
      // never a profile or correction value. A field without a signature
      // cannot be re-resolved later, so it persists nothing.
      learnMapping: (fieldId, category) => {
        persist('覚えた対応付け', async () => {
          const meta = metasById.get(fieldId);
          const fieldKey = meta ? fieldKeyFor(meta) : null;
          if (!fieldKey) return;
          await doUpsertMapping({ domain: readHost(), fieldKey, category });
        });
      },
      // the guest is one-shot — the fill consumes it. Without this
      // the run would keep overlaying the stored data for every later
      // press on the same tab (BDD: タブを閉じるか完了する→破棄).
      onApplied: () => {
        // Only the run that snapshotted a guest consumes it: a non-guest
        // run's apply never clears a guest set after its snapshot.
        tab.consumeGuest?.(snapshot.activeGuest);
      },
      // 直近の適用履歴は履歴所有者が持つ (タブメモリ; 再起動後の undo 用)。
      // stash の host は遅延 URL 読みで束ねる — fill 側は host を知らない。
      undoHistory: {
        pushLive: (entries) => { history.pushLive(entries); },
        get liveCount(): number { return history.liveCount; },
        consumeLive: () => history.consumeLive(),
        stash: (entries) => { history.stash(entries, readHost()); },
      },
    },
  };

  // The selection the env reads at apply time lives on the session, which
  // only exists after the bundle — hence the deferred read here. Deferred
  // to call time like the URL reads above, so an SPA navigation mid-preview
  // still records the selection the user approved.
  const session = createFillFlow(bundle);
  return { bundle, session };
}
