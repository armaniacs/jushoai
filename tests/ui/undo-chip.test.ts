import { afterEach, describe, expect, it, vi } from 'vitest';
import { showUndoChip } from '../../src/ui/undo-chip';
import type { UndoChipOutcome } from '../../src/undo-stash';

// 元に戻すフローティングチップ。閉じた Shadow DOM の UI インフラに乗る追加の
// undo 入口。pin する契約: ページ由来の文字列を innerHTML に入れない、
// クリックで undo を実行して結果件数を正直に表示する、一定時間で自動で消える
// (チップの寿命は有界)、close() で即座に消えてタイマーも解除される。

const outcome = (over: Partial<UndoChipOutcome> = {}): UndoChipOutcome => ({
  restored: 2, skipped: 1, unresolved: 1, ...over,
});

describe('showUndoChip', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  function open(opts: {
    onUndo?: () => UndoChipOutcome | null;
    autoHideMs?: number;
    resultMs?: number;
  } = {}) {
    let root!: ShadowRoot;
    const attach = HTMLElement.prototype.attachShadow;
    vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (this: HTMLElement) {
      root = attach.call(this, { mode: 'open' });
      return root;
    });
    const handle = showUndoChip({ onUndo: opts.onUndo ?? (() => outcome()), ...opts });
    return { handle, root, host: document.body.lastElementChild as HTMLElement };
  }

  it('閉じたShadow DOMの固定位置ホストに元に戻すボタンを浮かべる', () => {
    const { root, host } = open();
    // バナー側のマウントフック属性は持たない: チップはバナーより先に現れるため、
    // ホストを属性で探索する側にバナー類と誤認されてはいけない。
    expect(host.hasAttribute('data-jushoai')).toBe(false);
    expect(host.style.position).toBe('fixed');
    expect(root.querySelector('button')!.textContent).toBe('元に戻す');
    // アクセシブルな名前は呼び出し側の静的な説明 (ページ由来の文字列を Scrape しない)。
    expect(host.getAttribute('aria-label')).toContain('元に戻す');
  });

  it('ページ由来の文字列を組み立てない（innerHTML不使用）', () => {
    const { root } = open();
    expect(root.innerHTML).not.toContain('<i>');
    expect(root.querySelector('button')!.textContent).toBe('元に戻す');
  });

  it('クリックでundoを実行し、結果件数を正直に表示する', () => {
    const onUndo = vi.fn(() => outcome({ restored: 2, skipped: 1, unresolved: 1 }));
    const { root } = open({ onUndo });
    root.querySelector('button')!.click();
    expect(onUndo).toHaveBeenCalledOnce();
    // 戻した件数・追記で触れていない件数・取り消せない件数をすべて報告する。
    expect(root.textContent).toContain('元に戻しました（2件）');
    expect(root.textContent).toContain('1件はそのままです');
    expect(root.textContent).toContain('取り消せ');
    expect(root.querySelector('button')).toBeNull();
  });

  it('全行取り消せなければ、戻せた0件と取り消せない件数を明示する', () => {
    const { root } = open({ onUndo: () => outcome({ restored: 0, skipped: 0, unresolved: 2 }) });
    root.querySelector('button')!.click();
    expect(root.textContent).toContain('元に戻せる欄がありませんでした');
    expect(root.textContent).toContain('2');
  });

  it('履歴が空ならその旨を表示する（二度押し・消費済み）', () => {
    const onUndo = vi.fn(() => null);
    const { root } = open({ onUndo });
    root.querySelector('button')!.click();
    expect(root.textContent).toContain('取り消せる履歴がありませんでした');
  });

  it('結果表示は一定時間で消える', () => {
    vi.useFakeTimers();
    const { root, host } = open({ resultMs: 4000 });
    root.querySelector('button')!.click();
    expect(document.body.contains(host)).toBe(true);
    vi.advanceTimersByTime(4000);
    expect(document.body.contains(host)).toBe(false);
  });

  it('一定時間で自動で消える（チップの寿命は有界）', () => {
    vi.useFakeTimers();
    const { host } = open({ autoHideMs: 60_000 });
    expect(document.body.contains(host)).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(document.body.contains(host)).toBe(false);
  });

  it('自動で消える前にundoしても、二重のタイマーで壊れない', () => {
    vi.useFakeTimers();
    const { root, host } = open({ autoHideMs: 60_000, resultMs: 4000 });
    root.querySelector('button')!.click();
    vi.advanceTimersByTime(60_000);
    // 結果表示のタイマーが先に来ても、消済みホストの二重除去はしない。
    vi.advanceTimersByTime(4000);
    expect(document.body.contains(host)).toBe(false);
  });

  it('close()で即座に消え、以後のタイマーも何もしない', () => {
    vi.useFakeTimers();
    const { handle, host } = open({ autoHideMs: 60_000 });
    handle.close();
    expect(document.body.contains(host)).toBe(false);
    vi.advanceTimersByTime(120_000);
    expect(document.body.contains(host)).toBe(false);
  });

  it('クリック後に結果をrole=statusで報告する（SRに届く）', () => {
    const { root } = open();
    root.querySelector('button')!.click();
    expect(root.querySelector('[role="status"]')).not.toBeNull();
  });
});
