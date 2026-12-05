import { createShadowHost } from './host';
import { SHADOW_TOKENS } from './overlay';

// 元に戻すフローティングチップ: パネルの undo 行と同じ履歴を消費する追加の
// 入口。閉じた Shadow DOM の既存インフラ (createShadowHost) に乗り、ページの
// 右下に浮かぶ。ページの隅と言っても排他の対象は右上のパネル類だけなので、
// closeOpenPanels の管理外で寿命を自分で持つ (有界: 一定時間で自動で消える)。
// ページ由来の文字列は一切組み立てない — 出す文言は固定ラベルと呼び出し側の
// 実行結果の件数だけ (textContent のみ、innerHTML は使わない)。

export interface UndoChipOutcome {
  restored: number;
  skipped: number;
  unresolved: number;
}

export interface UndoChipHandle {
  close(): void;
}

// チップの寿命は有界。適用直後・再起動後の復元時に出て、この時間で消える。
export const UNDO_CHIP_AUTO_HIDE_MS = 60_000;
// undo の結果表示も有界 (出したままにしない)。
export const UNDO_CHIP_RESULT_MS = 8_000;

// 結果件数の正直な報告: 戻せた行・追記で触れなかった行・取り消せなかった行を
// すべて載せる。1 行も戻せなかったときはその旨を先に言う (「0件」の前に理由)。
export function undoChipResultText(o: UndoChipOutcome): string {
  if (o.restored === 0 && o.skipped === 0 && o.unresolved > 0) {
    return `元に戻せる欄がありませんでした（取り消せない欄が${o.unresolved}件）`;
  }
  const parts = [`元に戻しました（${o.restored}件）`];
  if (o.skipped > 0) parts.push(`追記後の${o.skipped}件はそのままです`);
  if (o.unresolved > 0) parts.push(`取り消せない欄が${o.unresolved}件`);
  return parts.join('。');
}

const CHIP_CSS = `
  ${SHADOW_TOKENS}
  button {
    all: initial; box-sizing: border-box; display: inline-block;
    font: 13px/1.4 system-ui, sans-serif; padding: 6px 14px;
    border-radius: 999px; border: 1px solid var(--jushoai-border);
    background: var(--jushoai-panel-bg); color: var(--jushoai-panel-fg);
    cursor: pointer; box-shadow: 0 4px 12px rgba(0,0,0,.25);
  }
  p {
    all: initial; box-sizing: border-box; display: inline-block;
    font: 13px/1.5 system-ui, sans-serif; padding: 6px 12px;
    border-radius: 8px; border: 1px solid var(--jushoai-border);
    background: var(--jushoai-panel-bg); color: var(--jushoai-panel-fg);
    box-shadow: 0 4px 12px rgba(0,0,0,.25);
  }
`;

export function showUndoChip(opts: {
  onUndo(): UndoChipOutcome | null;
  autoHideMs?: number;
  resultMs?: number;
}): UndoChipHandle {
  const { host, root } = createShadowHost({ position: 'fixed', mountHook: false });
  // バナー側のマウントフック属性を持たない: チップはバナーより先に現れ、
  // パネルより長く生きるため、ホストを属性で探索する側 (同意ゲートの host
  // 解決など) にチップをバナー類の 1 つとして見せてはいけない。
  // パネル類が占める右上の隅を避けて右下に置く。
  host.style.setProperty('bottom', '16px', 'important');
  host.style.setProperty('right', '16px', 'important');
  // div host 単体では名前を持たないため、内側のボタン (固定ラベル) が実際の
  // アクセシブルな名前。host の aria-label は付属の説明。
  host.setAttribute('aria-label', '元に戻す');

  const style = document.createElement('style');
  style.textContent = CHIP_CSS;
  const box = document.createElement('div');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '元に戻す';
  const line = document.createElement('p');
  line.setAttribute('role', 'status');

  let removed = false;
  let autoTimer: number | undefined;
  let resultTimer: number | undefined;
  // 二重のタイマー (自動消去と結果表示) が重なっても壊れない: 除去は冪等で、
  // 閉じた後のタイマー発火は何もしない。
  const remove = (): void => {
    if (removed) return;
    removed = true;
    window.clearTimeout(autoTimer);
    window.clearTimeout(resultTimer);
    host.remove();
  };

  button.addEventListener('click', () => {
    const outcome = opts.onUndo();
    line.textContent = outcome === null
      ? '取り消せる履歴がありませんでした'
      : undoChipResultText(outcome);
    // ボタンは結果表示と入れ替わる: 連打の入口を残さない。
    box.replaceChildren(line);
    resultTimer = window.setTimeout(remove, opts.resultMs ?? UNDO_CHIP_RESULT_MS);
  });

  box.appendChild(button);
  root.appendChild(style);
  root.appendChild(box);
  document.body.appendChild(host);
  autoTimer = window.setTimeout(remove, opts.autoHideMs ?? UNDO_CHIP_AUTO_HIDE_MS);
  return { close: remove };
}
