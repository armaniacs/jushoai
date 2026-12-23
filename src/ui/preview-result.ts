import { fillResultLabel, type FillSummary } from '../dom/fill-plan';
import { undoChipResultText } from './undo-chip';

// The preview's post-apply views: the result breakdown with its report/undo
// actions and the post-undo confirmation. Extracted from preview.ts so the
// result wording and the consent/row rendering change independently; the
// mounted panel (focus trap, Escape handling) stays owned by the caller.

export interface ResultView {
  // Post-apply result mode: replaces the panel content with the countable
  // breakdown and a one-click report button. The undo option renders the
  // 元に戻す button.
  showResult(summary: FillSummary, onReport: () => void, undo?: { count: number; onUndo(): void }): void;
  // Post-undo confirmation: the restored/skipped counts and the close button only.
  showUndoResult(restored: number, skipped: number): void;
}

export function createResultView(opts: {
  panel: HTMLElement;
  title: HTMLElement;
  // The panel closes idempotently through the same teardown as cancel.
  onClose(): void;
  // Called when the content is swapped: the caller flips its result-mode flag
  // (setRows must stop re-rendering a detached list afterwards).
  onSwap(): void;
}): ResultView {
  const { panel, title, onClose } = opts;
  // the result-view seam. showResult and showUndoResult share the
  // title/head assembly, the content swap, and the resultMode flip; the
  // breakdown and the undo wording stay with the callers.
  const swapToResult = (headText: string, ...rest: HTMLElement[]): void => {
    title.textContent = '入力結果';
    const head = document.createElement('p');
    head.className = 'empty';
    head.textContent = headText;
    panel.replaceChildren(title, head, ...rest);
    opts.onSwap();
  };
  // The result views' close button — same teardown as cancel: the panel
  // closes idempotently and the caller drops its handle, so a later open
  // starts from a clean state.
  const doneButton = (): HTMLButtonElement => {
    const done = document.createElement('button');
    done.type = 'button';
    done.textContent = '閉じる';
    done.addEventListener('click', () => onClose());
    return done;
  };

  const showResult = (summary: FillSummary, onReport: () => void, undo?: { count: number; onUndo(): void }): void => {
    const breakdown = document.createElement('ul');
    breakdown.replaceChildren(
      ...Object.entries(summary.byResult)
        .filter(([, n]) => n > 0)
        // Stable order: applied first, then the rest alphabetically, so the
        // same summary always renders the same list.
        .sort(([a], [b]) => (a === 'filled' ? -1 : b === 'filled' ? 1 : a < b ? -1 : 1))
        .map(([result, n]) => {
          const li = document.createElement('li');
          const label = document.createElement('span');
          label.className = 'label';
          label.textContent = fillResultLabel(result);
          const value = document.createElement('span');
          value.className = 'value';
          value.textContent = `${n}件`;
          li.append(label, value);
          return li;
        }),
    );
    const report = document.createElement('button');
    report.type = 'button';
    report.className = 'report';
    report.textContent = '内訳をissueで報告';
    report.title = '件数内訳入りのGitHub issue下書きを開きます（プロファイル値は含みません）';
    report.addEventListener('click', () => onReport());
    const resultActions = document.createElement('div');
    resultActions.className = 'actions';
    // the undo button only when the latest apply recorded history.
    // The callback resolves through the caller (session.undoLast), and the
    // view swaps to the undo confirmation from there.
    if (undo && undo.count > 0) {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      // Its own class, not 'report': both buttons once shared 'report' and an
      // E2E selector for the issue-report button kept landing on this one.
      undoBtn.className = 'undo';
      undoBtn.textContent = '元に戻す';
      undoBtn.title = 'JushoAIが入れた欄だけ注入前の空状態に戻します（追記した欄は触りません）';
      undoBtn.addEventListener('click', () => undo.onUndo());
      resultActions.append(undoBtn);
    }
    resultActions.append(report, doneButton());
    swapToResult(
      `適用済み ${summary.filled} / ${summary.total}件（未適用 ${summary.unapplied}件）`,
      breakdown, resultActions,
    );
    // the removed apply button keeps DOM focus otherwise, stranding
    // keyboard users on <body>. Move it to the primary action of this view.
    report.focus();
  };

  // post-undo confirmation — the restored/skipped counts and close
  // only. The breakdown report is gone because the history was consumed.
  // The wording rides the chip's single source (undoChipResultText): the
  // panel's skipped set (user/site value changes) is a subset of the chip's
  // reason set, so the generalized sentence stays true here, and the two
  // surfaces can never drift apart again. unresolved is always 0 on the
  // live path — elements resolve live, nothing is left unresolvable.
  const showUndoResult = (restored: number, skipped: number): void => {
    const actions = document.createElement('div');
    actions.className = 'actions';
    const done = doneButton();
    actions.append(done);
    swapToResult(undoChipResultText({ restored, skipped, unresolved: 0 }), actions);
    // The pressed undo button is gone with the result view, so keyboard focus
    // would strand on the page behind without this move (same rationale as
    // the report focus in showResult).
    done.focus();
  };

  return { showResult, showUndoResult };
}
