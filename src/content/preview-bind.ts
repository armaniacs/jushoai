import { buildPartialIssueUrl, FEEDBACK_REPO } from '../feedback/issue-url';
import { hintForButton } from '../ai/failure-text';
import { changedRows } from '../core/site-approval';
import type { ApprovalRecord } from '../core/site-approval';
import type { Address, PersonRole, Profile } from '../core/types';
import type { ClassifyFailure } from '../core/classifier-failures';
import type { ButtonHandle } from '../ui/button';
import { hasRoleSelect, showPreview, type PreviewHandle, type PreviewRow } from '../ui/preview';
import type { FillFlow } from './fill-flow';

export interface PreviewBindInput {
  session: FillFlow;
  button: ButtonHandle;
  rows: PreviewRow[];
  addresses: Address[];
  profiles: Profile[];
  reanalyzable: boolean;
  feedbackContext(): { pageHref: string; provider: string; version: string };
  openFeedbackUrl(url: string): void;
  // Called when the panel closes (cancel button, Escape, or report flow),
  // so the caller drops its panel handle and a later open starts clean.
  onClosed(): void;
  // Called with the reanalysis failure reason (if any) so the caller can
  // keep the badge guide failure-aware; the button hint is still shown here.
  onFailure?(reason: ClassifyFailure | null): void;
  // the preview's 分類を直す flow. The handler opens the chooser, runs
  // the correction through the session and decides whether the site learns it.
  onFix?(fieldId: string, label: string, preview: PreviewHandle): void | Promise<void>;
  // a matching per-site approval record shortens the preview to the
  // changed rows; the record save runs after a successful apply.
  approval?: ApprovalRecord | null;
  // 適用成功後にフローティングチップを出す入口。undo 履歴がある適用のあとに
  // 呼ぶ (パネルの undo 行と同じ履歴を消費する追加の入口)。
  showUndoChip?(): void;
  // Post-apply writes (recordApproval/recordAssignment/onApplied) ride the
  // FillFlow transaction; this view only shortens rows via approval.
}

// Preview wiring extracted from the entrypoint run(): reanalysis,
// profile/address switching, apply (with the result mode), and cancel.
// run() keeps classification, the panel-open decision, and the exclusion
// guard; everything after showPreview lives here. Behavior is unchanged —
// this is a move, verified by the existing E2E suite.
export function bindPreview(input: PreviewBindInput): PreviewHandle {
  const { session, button } = input;
  // 役割別選択の既定割当て(児童と本人=1件目、保護者=2件目)。選択欄を出す条件
  // (hasRoleSelect)を満たす行になったときだけ採用し、それ以外のフォームは
  // 載せた分だけ null で戻して単一選択の経路を1文字も変えない。既に選択の
  // 載っている役割(シード)は上書きしない。
  const rowsWithRoleDefaults = (): PreviewRow[] => {
    if (input.profiles.length < 2) return input.rows;
    const seeded = session.selectedRoleProfileIds;
    const assigned: PersonRole[] = [];
    let rows = input.rows;
    const assign = (role: PersonRole, id: string): void => {
      if (seeded[role] !== undefined) return;
      assigned.push(role);
      rows = session.selectRoleProfile(role, id);
    };
    assign('self', input.profiles[0]!.id);
    assign('child', input.profiles[0]!.id);
    assign('guardian', input.profiles[1]!.id);
    if (assigned.length === 0) return input.rows;
    if (hasRoleSelect(rows, input.profiles)) return rows;
    for (const role of assigned) session.selectRoleProfile(role, null);
    return input.rows;
  };
  const rows = rowsWithRoleDefaults();
  // a matching approval collapses the unchanged rows into one muted
  // line. The plan itself is untouched — the apply still injects the full
  // plan; only the view shortens.
  const shortRows = (): PreviewRow[] => {
    if (!input.approval) return rows;
    const changed = changedRows(rows, input.approval);
    const hidden = rows.length - changed.length;
    if (hidden === 0 || changed.length === 0) return rows;
    return [
      ...changed,
      {
        label: '前回と同じ',
        display: `${hidden}件を前回の承認どおりに入力します`,
        status: 'ok',
        source: 'rule',
        synthetic: true,
      },
    ];
  };
  // Single teardown for every close path (cancel, report flow, clean apply):
  // close the panel, then let the caller drop its handle.
  // teardown reads the `preview` declared below, which stays in the temporal
  // dead zone until showPreview returns. Safe only because every callback
  // fires on user interaction, never synchronously during construction.
  let closed = false;
  // One apply transaction at a time: a second 適用 click while a cascade plan
  // is still waiting would run a second fill against the same fields.
  let applying = false;
  const teardown = (): void => {
    // A pending apply must resolve into the open panel: its undo history is
    // only reachable through the panel it was approved in, so every dismissal
    // (cancel button, Escape, external close) stays inert during the wait.
    // The panel view refuses closes at the same time (setApplying below);
    // this guard keeps the bookkeeping (closed/onClosed) consistent with it.
    if (applying) return;
    closed = true;
    preview.close();
    input.onClosed();
  };
  const preview = showPreview({
    rows: shortRows(),
    addresses: input.addresses,
    selectedAddressId: session.selectedAddressId,
    onReanalyze: input.reanalyzable ? () => {
      // 完了を表す promise をビューに返す。ビューの busy ロック（分析中…表示と
      // ボタン・選択欄の無効化）はこの解決まで維持され、失敗結果も reject も
      // 同じ経路でロックを開ける。ここで promise を握り潰すとロックが押下直後
      // のマイクロタスクで解放され、分析中にパネル操作ができてしまう。
      return session.reanalyze().then((res) => {
        if (res?.failureReason) {
          button.showError({ kind: 'transient', text: hintForButton(res.failureReason) });
        }
        input.onFailure?.(res?.failureReason ?? null);
        if (res) preview.setRows(res.rows);
      });
    } : undefined,
    profiles: input.profiles,
    selectedProfileId: session.selectedProfileId,
    // 役割別の選択。表示条件は preview 側の hasRoleSelect が担うので、ここでは
    // 常に渡す。切替えでその役割だけ再計画した行を再構築する。
    roleSelection: {
      onChange: (role, id) => {
        preview.setRows(session.selectRoleProfile(role, id));
      },
    },
    onProfileChange: (id) => {
      const replanned = session.selectProfile(id);
      preview.setAddressId(session.selectedAddressId);
      preview.setRows(replanned);
    },
    onAddressChange: (id) => {
      preview.setRows(session.selectAddress(id));
    },
    onFix: input.onFix
      ? (fieldId, label) => { void input.onFix!(fieldId, label, preview); }
      : undefined,
    onExpandAll: input.approval ? () => preview.setRows(rows) : undefined,
    onApply: (sendFeedback, approvedAbbrevs) => {
      // Dumb view: the FillFlow transaction owns the whole apply
      // order (consent→…→banner＋承認/割当/guest後処理). This side only
      // digests the result — abort reason, banner, then result/teardown.
      // The abbreviation approvals ride the same call: only rows
      // the user explicitly checked in the preview promote into the fill plan.
      // The transaction is async (a cascade plan waits for the child's
      // options), so re-entry is blocked while one runs and the panel locks
      // itself for the wait: dismissal is inert and the apply button shows
      // 入力中…, so the transaction always resolves into the open panel and
      // its undo entry stays reachable.
      // The main-loop fills happen synchronously inside apply, before the
      // first await, so the consent check's timing is unchanged.
      if (applying) return;
      applying = true;
      preview.setApplying(true);
      try {
        void session.apply({ sendFeedback, panel: preview, approvedAbbrevs })
          .then((result) => {
            applying = false;
            preview.setApplying(false);
            // Defense only: dismissal is inert while applying, so `closed`
            // cannot be set between the click and this resolution.
            if (closed) return;
            if (!result.applied) {
              button.showError({ kind: 'transient', text: result.reason });
              return;
            }
            // The banner arrives with its kind; this side only displays it.
            if (result.display.banner) button.showError(result.display.banner);
            // a partial apply (not everything filled) keeps the preview
            // open in result mode with a one-click breakdown report; a
            // clean apply with undo history also keeps it open so 元に戻す is
            // reachable right after the injection. The banner above still fires
            // for true runtime failures independently of this view.
            const undoCount = session.undoCount;
            // 適用成功後、フローティングチップも undo の入口として出す
            // (パネルの undo 行と同じ履歴。パネルが閉じられても入口が残る)。
            if (undoCount > 0) input.showUndoChip?.();
            if (result.summary.filled < result.summary.total || undoCount > 0) {
              const ctx = input.feedbackContext();
              const onReport = () => {
                input.openFeedbackUrl(buildPartialIssueUrl(
                  FEEDBACK_REPO,
                  {
                    pageHref: ctx.pageHref,
                    provider: ctx.provider,
                    version: ctx.version,
                    filled: result.summary.filled,
                    unapplied: result.summary.unapplied,
                    total: result.summary.total,
                    byResult: result.summary.byResult,
                  },
                ));
                teardown();
              };
              preview.showResult(
                result.summary,
                onReport,
                undoCount > 0
                  ? {
                      count: undoCount,
                      onUndo: () => {
                        // One-shot: the session consumes the entries. The view
                        // swaps to the undo confirmation from here.
                        const r = session.undoLast();
                        preview.showUndoResult(r?.restored.length ?? 0, r?.skipped.length ?? 0);
                      },
                    }
                  : undefined,
              );
              return;
            }
            teardown();
          })
          .catch((e) => {
            // Same surface as the sync path's throw reaching the click handler:
            // the console keeps it, the panel stays open for retry.
            applying = false;
            preview.setApplying(false);
            console.debug('[JushoAI] apply failed', e);
          });
      } catch (e) {
        // A synchronous failure of session.apply itself must not leave the
        // lock engaged: the view would veto every close forever.
        applying = false;
        preview.setApplying(false);
        throw e;
      }
    },
    // Re-entrant by design: preview.close() fires the panel onClose, which
    // is this onCancel, which calls preview.close() again. The chain always
    // stops at the second close because the panel close is idempotent — do
    // not remove that guard without unwinding this cycle first.
    onCancel: () => {
      teardown();
    },
  });
  return preview;
}
