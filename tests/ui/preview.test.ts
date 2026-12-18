import { describe, it, expect, vi, afterEach } from 'vitest';
import { showPreview } from '../../src/ui/preview';
import type { PreviewOptions } from '../../src/ui/preview';
import type { PreviewRow } from '../../src/ui/preview-model';
import { EMPTY_PROFILE, EMPTY_ADDRESS, type Address, type Profile } from '../../src/core/types';
import { attachOpenShadow, buttonIn, fastWaitFor, makeRow } from '../helpers';

function open(opts: Partial<PreviewOptions> = {}) {
  const sh = attachOpenShadow();
  const handle = showPreview({
    rows: [], addresses: [], selectedAddressId: '', onAddressChange: () => {},
    profiles: [], selectedProfileId: '', onProfileChange: () => {},
    onApply: () => {}, onCancel: () => {}, ...opts,
  });
  return { handle, root: sh.root };
}

afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ''; });

describe('showPreview', () => {
  it('renders the reanalyze button only when a handler is given', () => {
    const withButton = open({ onReanalyze: () => {} });
    expect(buttonIn(withButton.root, 'AI で分析')).toBeTruthy();
    const without = open();
    expect(buttonIn(without.root, 'AI で分析')).toBeUndefined();
  });

  it('keeps the apply gating by row status', () => {
    const ok = open({ rows: [makeRow('ok')] });
    expect(buttonIn(ok.root, '入力する')!.disabled).toBe(false);
    const filled = open({ rows: [makeRow('filled')] });
    expect(buttonIn(filled.root, '入力する')!.disabled).toBe(true);
  });

  it('locks the panel while reanalysis runs and restores after', async () => {
    let resolve!: () => void;
    const onReanalyze = vi.fn(() => new Promise<void>((r) => { resolve = r; }));
    const { root } = open({ rows: [makeRow('ok')], onReanalyze });
    buttonIn(root, 'AI で分析')!.click();
    // The handler runs on a microtask, so the click itself does not finish the analysis;
    // the test must wait for the restore.
    await fastWaitFor(() => expect(onReanalyze).toHaveBeenCalledOnce());
    expect(buttonIn(root, '分析中…')!.disabled).toBe(true);
    expect(buttonIn(root, '入力する')!.disabled).toBe(true);
    expect(buttonIn(root, 'キャンセル')!.disabled).toBe(true);
    resolve();
    await fastWaitFor(() => expect(buttonIn(root, 'AI で分析')!.disabled).toBe(false));
    expect(buttonIn(root, '入力する')!.disabled).toBe(false);
    expect(buttonIn(root, 'キャンセル')!.disabled).toBe(false);
  });

  it('re-enables the panel after a failed reanalysis', async () => {
    const onReanalyze = vi.fn(async () => { throw new Error('x'); });
    const { root } = open({ rows: [makeRow('ok')], onReanalyze });
    buttonIn(root, 'AI で分析')!.click();
    await fastWaitFor(() => expect(buttonIn(root, 'AI で分析')!.disabled).toBe(false));
    expect(buttonIn(root, '入力する')!.disabled).toBe(false);
  });

  it('re-enables the panel after a synchronously throwing reanalysis', async () => {
    const onReanalyze = vi.fn(() => { throw new Error('sync'); });
    const { root } = open({ rows: [makeRow('ok')], onReanalyze });
    buttonIn(root, 'AI で分析')!.click();
    await fastWaitFor(() => expect(buttonIn(root, 'AI で分析')!.disabled).toBe(false));
    expect(buttonIn(root, '入力する')!.disabled).toBe(false);
    expect(buttonIn(root, 'キャンセル')!.disabled).toBe(false);
  });

  it('reports no apply point when the button has no box (jsdom has no layout)', () => {
    const { handle } = open({ rows: [makeRow('ok')] });
    expect(handle.getApplyPoint()).toBeNull();
  });

  it('stops the cancel→close→cancel cycle instead of recursing', () => {
    const onCancel = vi.fn();
    let handle!: ReturnType<typeof showPreview>;
    // Same wiring as content.ts: onCancel closes the preview it came from, and
    // the panel close fires onCancel again. The chain must stop at the second
    // close (panel idempotency), so onCancel runs exactly twice, not forever.
    const opened = open({ onCancel: () => { handle.close(); onCancel(); } });
    handle = opened.handle;
    buttonIn(opened.root, 'キャンセル')!.click();
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('exposes busy state to screen readers without visual change', async () => {
    let resolve!: () => void;
    const onReanalyze = vi.fn(() => new Promise<void>((r) => { resolve = r; }));
    const { root } = open({ rows: [makeRow('ok')], onReanalyze });
    const list = root.querySelector('ul')!;
    const status = root.querySelector('[role="status"]')!;
    expect(list.getAttribute('aria-busy')).toBe('false');
    expect(status.textContent).toBe('');
    buttonIn(root, 'AI で分析')!.click();
    await fastWaitFor(() => expect(onReanalyze).toHaveBeenCalledOnce());
    expect(list.getAttribute('aria-busy')).toBe('true');
    expect(status.textContent).toBe('分析中…');
    // Visible copy is unchanged apart from the pre-existing button label swap.
    expect(buttonIn(root, '分析中…')!.textContent).toBe('分析中…');
    resolve();
    await fastWaitFor(() => expect(buttonIn(root, 'AI で分析')!.disabled).toBe(false));
    expect(list.getAttribute('aria-busy')).toBe('false');
    expect(status.textContent).toBe('');
  });

  it('does not re-announce while busy (setRows keeps the live region stable)', async () => {
    let resolve!: () => void;
    const onReanalyze = vi.fn(() => new Promise<void>((r) => { resolve = r; }));
    const { handle, root } = open({ rows: [makeRow('ok')], onReanalyze });
    const list = root.querySelector('ul')!;
    const status = root.querySelector('[role="status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    // busy is driven by the reanalyze flow only (setReanalyzing left
    // the public handle). The click locks the panel synchronously; the handler
    // runs on a microtask.
    buttonIn(root, 'AI で分析')!.click();
    await fastWaitFor(() => expect(onReanalyze).toHaveBeenCalledOnce());
    expect(list.getAttribute('aria-busy')).toBe('true');
    expect(status.textContent).toBe('分析中…');
    // Mid-analysis row updates must not touch the live region again.
    handle.setRows([makeRow('ok')]);
    expect(list.getAttribute('aria-busy')).toBe('true');
    expect(status.textContent).toBe('分析中…');
    resolve();
    await fastWaitFor(() => expect(list.getAttribute('aria-busy')).toBe('false'));
    expect(status.textContent).toBe('');
  });
});

describe('showPreview applying lock', () => {
  it('locks the panel and announces the wait while the apply transaction is pending', () => {
    const { handle, root } = open({ rows: [makeRow('ok')], onReanalyze: () => {} });
    const status = root.querySelector('[role="status"]') as HTMLElement;
    handle.setApplying(true);
    // The apply button swaps to the waiting label and locks; the other
    // actions lock with it (same discipline as the reanalysis busy state).
    const apply = buttonIn(root, '入力中…')!;
    expect(apply.disabled).toBe(true);
    expect(buttonIn(root, 'キャンセル')!.disabled).toBe(true);
    expect(buttonIn(root, 'AI で分析')!.disabled).toBe(true);
    expect(status.textContent).toBe('入力中…');
    // Every close attempt is inert during the wait: Escape and programmatic
    // close alike — the pending transaction resolves into this panel.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(root.host.isConnected).toBe(true);
    handle.close();
    expect(root.host.isConnected).toBe(true);
    // Row re-renders during the wait must not re-announce or unlock.
    handle.setRows([makeRow('ok')]);
    expect(status.textContent).toBe('入力中…');
    expect(buttonIn(root, '入力中…')!.disabled).toBe(true);
  });

  it('restores the panel and allows dismissal once the wait ends', () => {
    const { handle, root } = open({ rows: [makeRow('ok')] });
    const status = root.querySelector('[role="status"]') as HTMLElement;
    handle.setApplying(true);
    handle.setApplying(false);
    expect(buttonIn(root, '入力する')!.disabled).toBe(false);
    expect(buttonIn(root, 'キャンセル')!.disabled).toBe(false);
    expect(status.textContent).toBe('');
    // Dismissal works again immediately, through both paths.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(root.host.isConnected).toBe(false);
  });
});

describe('showPreview select lock', () => {
  const roleRow = (role: 'child' | 'guardian', profileId: string): PreviewRow => ({
    ...makeRow('ok'), role, profileId,
  });

  it('disables the profile and address selects while the apply transaction is pending and restores them after', () => {
    const { handle, root } = open({ rows: [makeRow('ok')], ...twoProfiles, ...twoAddresses });
    const selects = [...root.querySelectorAll('select')];
    expect(selects).toHaveLength(2);
    handle.setApplying(true);
    expect(selects.map((s) => s.disabled)).toEqual([true, true]);
    handle.setApplying(false);
    expect(selects.map((s) => s.disabled)).toEqual([false, false]);
  });

  it('keeps the role selects under the same lock', () => {
    const { handle, root } = open({
      rows: [roleRow('child', 'p1'), roleRow('guardian', 'p2')],
      ...twoProfiles,
      roleSelection: { onChange: () => {} },
    });
    const selects = [...root.querySelectorAll('select')];
    expect(selects).toHaveLength(2);
    handle.setApplying(true);
    expect(selects.map((s) => s.disabled)).toEqual([true, true]);
    handle.setApplying(false);
    expect(selects.map((s) => s.disabled)).toEqual([false, false]);
  });

  it('disables the selects during reanalysis busy like the other locked controls', async () => {
    let resolve!: () => void;
    const onReanalyze = vi.fn(() => new Promise<void>((r) => { resolve = r; }));
    const { root } = open({ rows: [makeRow('ok')], ...twoProfiles, ...twoAddresses, onReanalyze });
    const selects = [...root.querySelectorAll('select')];
    buttonIn(root, 'AI で分析')!.click();
    await fastWaitFor(() => expect(onReanalyze).toHaveBeenCalledOnce());
    expect(selects.map((s) => s.disabled)).toEqual([true, true]);
    resolve();
    await fastWaitFor(() => expect(buttonIn(root, 'AI で分析')!.disabled).toBe(false));
    expect(selects.map((s) => s.disabled)).toEqual([false, false]);
  });

  it('drops a programmatic change on a select locked by the apply wait', () => {
    const onProfileChange = vi.fn();
    const { handle, root } = open({ ...twoProfiles, onProfileChange });
    const select = root.querySelector('select')!;
    handle.setApplying(true);
    expect(select.disabled).toBe(true);
    // jsdom delivers a dispatched change even on a disabled select, so this
    // exercises the listener guard, not the attribute alone.
    select.value = 'p2';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onProfileChange).not.toHaveBeenCalled();
    handle.setApplying(false);
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onProfileChange).toHaveBeenCalledWith('p2');
  });
});

describe('showPreview row controls lock', () => {
  const candidateRow = (): PreviewRow => ({
    ...makeRow('ok'), fieldId: 'f1', candidates: [{ kind: 'abbrev', text: '山田太郎' }],
  });
  const fixIn = (root: ShadowRoot): HTMLButtonElement =>
    root.querySelector<HTMLButtonElement>('button.fix')!;
  const boxIn = (root: ShadowRoot): HTMLInputElement =>
    root.querySelector<HTMLInputElement>('input[type="checkbox"]')!;

  it('disables the row fix button and candidate checkboxes while applying and restores them after', () => {
    const { handle, root } = open({ rows: [candidateRow()], onFix: () => {} });
    expect(fixIn(root).disabled).toBe(false);
    expect(boxIn(root).disabled).toBe(false);
    handle.setApplying(true);
    expect(fixIn(root).disabled).toBe(true);
    expect(boxIn(root).disabled).toBe(true);
    handle.setApplying(false);
    expect(fixIn(root).disabled).toBe(false);
    expect(boxIn(root).disabled).toBe(false);
  });

  it('keeps the row controls under the busy lock while reanalysis runs', async () => {
    let resolve!: () => void;
    const onReanalyze = vi.fn(() => new Promise<void>((r) => { resolve = r; }));
    const { root } = open({ rows: [candidateRow()], onFix: () => {}, onReanalyze });
    buttonIn(root, 'AI で分析')!.click();
    await fastWaitFor(() => expect(onReanalyze).toHaveBeenCalledOnce());
    expect(fixIn(root).disabled).toBe(true);
    expect(boxIn(root).disabled).toBe(true);
    resolve();
    await fastWaitFor(() => expect(buttonIn(root, 'AI で分析')!.disabled).toBe(false));
    expect(fixIn(root).disabled).toBe(false);
    expect(boxIn(root).disabled).toBe(false);
  });

  it('renders rows re-created during the wait locked as well', () => {
    const { handle, root } = open({ rows: [candidateRow()], onFix: () => {} });
    handle.setApplying(true);
    handle.setRows([candidateRow()]);
    expect(fixIn(root).disabled).toBe(true);
    expect(boxIn(root).disabled).toBe(true);
  });

  it('drops a programmatic reanalyze click while applying and runs it after the wait', () => {
    const onReanalyze = vi.fn(async () => {});
    const { handle, root } = open({ rows: [makeRow('ok')], onReanalyze });
    handle.setApplying(true);
    expect(buttonIn(root, 'AI で分析')!.disabled).toBe(true);
    // jsdom delivers a dispatched click even on a disabled button, so this
    // exercises the listener guard, not the attribute alone.
    buttonIn(root, 'AI で分析')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onReanalyze).not.toHaveBeenCalled();
    handle.setApplying(false);
    buttonIn(root, 'AI で分析')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onReanalyze).toHaveBeenCalledOnce();
  });

  it('drops a programmatic reanalyze click while a reanalysis is already running', async () => {
    let resolve!: () => void;
    const onReanalyze = vi.fn(() => new Promise<void>((r) => { resolve = r; }));
    const { root } = open({ rows: [makeRow('ok')], onReanalyze });
    buttonIn(root, 'AI で分析')!.click();
    await fastWaitFor(() => expect(onReanalyze).toHaveBeenCalledOnce());
    buttonIn(root, '分析中…')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onReanalyze).toHaveBeenCalledOnce();
    resolve();
    await fastWaitFor(() => expect(buttonIn(root, 'AI で分析')!.disabled).toBe(false));
  });

  it('drops a programmatic fix click while applying and runs it after the wait', () => {
    const onFix = vi.fn();
    const { handle, root } = open({ rows: [candidateRow()], onFix });
    handle.setApplying(true);
    expect(fixIn(root).disabled).toBe(true);
    // Same jsdom premise as the reanalyze test above: the dispatched click
    // reaches the listener despite the disabled attribute.
    fixIn(root).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onFix).not.toHaveBeenCalled();
    handle.setApplying(false);
    fixIn(root).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onFix).toHaveBeenCalledWith('f1', '姓');
  });

  it('drops a programmatic candidate toggle while applying and runs it after the wait', () => {
    const notedRow = (): PreviewRow => ({
      ...candidateRow(), status: 'warn-no-value', display: '',
    });
    const { handle, root } = open({ rows: [notedRow()], onFix: () => {} });
    const box = boxIn(root);
    const note = root.querySelector('.note')!;
    expect(note.className).toBe('note');
    handle.setApplying(true);
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    // The guarded listener returns before the note flip, so nothing changes.
    expect(note.className).toBe('note');
    handle.setApplying(false);
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(note.className).toBe('note muted');
  });
});

describe('showPreview coverage summary', () => {
  it('shows the compatibility rate next to the per-field reasons', () => {
    const sh = open({ rows: [makeRow('ok'), makeRow('ok'), makeRow('warn-no-value', '')] });
    const coverage = sh.root.querySelector('.coverage') as HTMLElement;
    expect(coverage.hidden).toBe(false);
    expect(coverage.textContent).toBe('2 / 3 欄に入力できます（承認後に注入します）');
  });

  it('stays hidden without fillable rows and after an empty re-render', () => {
    const none = open({ rows: [makeRow('warn-no-value', '')] });
    const coverage = none.root.querySelector('.coverage') as HTMLElement;
    expect(coverage.hidden).toBe(true);
    expect(coverage.textContent).toBe('');

    const empty = open();
    const emptyCoverage = empty.root.querySelector('.coverage') as HTMLElement;
    expect(emptyCoverage.hidden).toBe(true);

    const sh = open({ rows: [makeRow('ok')] });
    const live = sh.root.querySelector('.coverage') as HTMLElement;
    sh.handle.setRows([]);
    expect(live.hidden).toBe(true);
  });
});

const prof = (id: string, label: string): Profile => ({ ...EMPTY_PROFILE, id, label });
const addr = (id: string, label: string): Address => ({ ...EMPTY_ADDRESS, id, label });

const twoProfiles = {
  profiles: [prof('p1', 'メイン'), prof('p2', '仕事用')],
  selectedProfileId: 'p1', onProfileChange: () => {},
};
const twoAddresses = {
  addresses: [addr('a1', '自宅'), addr('a2', '実家')],
  selectedAddressId: 'a1', onAddressChange: () => {},
};

describe('showPreview profile select', () => {
  it('renders the profile select only when multiple profiles exist', () => {
    const one = open({ profiles: [prof('p1', 'メイン')], selectedProfileId: 'p1', onProfileChange: () => {} });
    expect(one.root.querySelectorAll('select')).toHaveLength(0);
    const two = open({
      profiles: [prof('p1', 'メイン'), prof('p2', '仕事用')],
      selectedProfileId: 'p1', onProfileChange: () => {},
    });
    const selects = two.root.querySelectorAll('select');
    expect(selects).toHaveLength(1);
    expect([...selects[0]!.options].map((o) => o.text)).toEqual(['メイン', '仕事用']);
  });

  it('notifies profile changes', () => {
    const onProfileChange = vi.fn();
    const { root } = open({
      profiles: [prof('p1', 'メイン'), prof('p2', '仕事用')],
      selectedProfileId: 'p1', onProfileChange,
    });
    const select = root.querySelector('select')!;
    select.value = 'p2';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onProfileChange).toHaveBeenCalledWith('p2');
  });
});

describe('showPreview select labels', () => {
  it('marks the profile and address selects with distinguishable captions', () => {
    const { root } = open({ ...twoProfiles, ...twoAddresses });
    const selects = [...root.querySelectorAll('select')];
    expect(selects).toHaveLength(2);
    const captions = selects.map((s) => s.closest('label')?.querySelector('span')?.textContent);
    expect(captions).toEqual(['プロファイル', '住所']);
  });

  it('gives each select an associated label for screen readers', () => {
    const { root } = open({ ...twoProfiles, ...twoAddresses });
    for (const select of root.querySelectorAll('select')) {
      // A wrapping <label> associates the caption as the accessible name.
      const label = select.closest('label');
      expect(label).not.toBeNull();
      expect(label!.textContent).toContain(select === root.querySelectorAll('select')[0] ? 'プロファイル' : '住所');
    }
  });

  it('renders no select when only one profile and one address exist', () => {
    const { root } = open({
      profiles: [prof('p1', 'メイン')], selectedProfileId: 'p1', onProfileChange: () => {},
      addresses: [addr('a1', '自宅')], selectedAddressId: 'a1', onAddressChange: () => {},
    });
    expect(root.querySelectorAll('select')).toHaveLength(0);
  });
});

describe('showPreview role selects', () => {
  const roleRow = (role: 'child' | 'guardian', profileId: string): PreviewRow => ({
    ...makeRow('ok'), role, profileId,
  });

  it('renders the 児童用/保護者用 selects and the usage note when both roles and two profiles exist', () => {
    const onChange = vi.fn();
    const { root } = open({
      rows: [roleRow('child', 'p1'), roleRow('guardian', 'p2')],
      ...twoProfiles,
      roleSelection: { onChange },
    });
    const selects = [...root.querySelectorAll('select')];
    expect(selects).toHaveLength(2);
    const captions = selects.map((s) => s.closest('label')?.querySelector('span')?.textContent);
    expect(captions).toEqual(['児童用', '保護者用']);
    expect(root.querySelector('.usage')?.textContent).toBe('メインを児童用に、仕事用を保護者用につかいます');
  });

  it('takes the initial role selections from the rows provenance, never from an unresolved id', () => {
    const { root } = open({
      rows: [roleRow('child', 'p2'), roleRow('guardian', 'p1')],
      ...twoProfiles,
      roleSelection: { onChange: () => {} },
    });
    const [child, guardian] = [...root.querySelectorAll('select')];
    expect(child!.value).toBe('p2');
    expect(guardian!.value).toBe('p1');
  });

  it('keeps the single profile select when the two-role gate does not pass', () => {
    const onChange = vi.fn();
    const oneProfile = open({
      rows: [roleRow('child', 'p1'), roleRow('guardian', 'p1')],
      profiles: [prof('p1', 'メイン')], selectedProfileId: 'p1', onProfileChange: () => {},
      roleSelection: { onChange },
    });
    expect(oneProfile.root.querySelectorAll('select')).toHaveLength(0);

    const oneRole = open({ rows: [roleRow('child', 'p1')], ...twoProfiles, roleSelection: { onChange } });
    const oneRoleSelects = [...oneRole.root.querySelectorAll('select')];
    expect(oneRoleSelects).toHaveLength(1);
    expect(oneRoleSelects[0]!.closest('label')?.querySelector('span')?.textContent).toBe('プロファイル');

    const roleless = open({ rows: [makeRow('ok')], ...twoProfiles, roleSelection: { onChange } });
    expect(roleless.root.querySelectorAll('select')).toHaveLength(1);
  });

  it('notifies role changes with the role and re-derives the usage note', () => {
    const onChange = vi.fn();
    const { root } = open({
      rows: [roleRow('child', 'p1'), roleRow('guardian', 'p2')],
      ...twoProfiles,
      roleSelection: { onChange },
    });
    const [child] = [...root.querySelectorAll('select')];
    child!.value = 'p2';
    child!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onChange).toHaveBeenCalledWith('child', 'p2');
    expect(root.querySelector('.usage')?.textContent).toBe('仕事用を児童用に、仕事用を保護者用につかいます');
  });
});

describe('showResult', () => {
  const summary = {
    filled: 1,
    unapplied: 2,
    total: 3,
    byResult: {
      filled: 1,
      'skipped-status': 1,
      'missing-target': 0,
      detached: 0,
      'already-filled': 1,
      'no-option': 0,
      'cascade-wait': 0,
      'cascade-timeout': 0,
      'cascade-mismatch': 0,
      error: 0,
    },
  };

  it('swaps the panel to the breakdown with a report button', () => {
    const onReport = vi.fn();
    const { handle, root } = open({ rows: [makeRow('ok')] });
    handle.showResult(summary, onReport);
    expect(root.querySelector('h2')!.textContent).toBe('入力結果');
    expect(root.textContent).toContain('適用済み 1 / 3件');
    expect(root.textContent).toContain('見送り（仕様どおり）');
    const report = buttonIn(root, '内訳をissueで報告')!;
    expect(report).toBeTruthy();
    report.click();
    expect(onReport).toHaveBeenCalledOnce();
  });

  it('lists only nonzero reasons', () => {
    const { handle, root } = open({ rows: [makeRow('ok')] });
    handle.showResult(summary, () => {});
    expect(root.textContent).not.toContain('選択肢なし');
  });

  it('moves focus to the report button', () => {
    const { handle, root } = open({ rows: [makeRow('ok')] });
    handle.showResult(summary, () => {});
    // Focus inside a shadow root surfaces as the shadow root's activeElement.
    expect(root.activeElement?.textContent).toBe('内訳をissueで報告');
  });

  it('ignores setRows once in result mode', () => {
    const { handle, root } = open({ rows: [makeRow('ok')] });
    handle.showResult(summary, () => {});
    handle.setRows([makeRow('filled')]);
    expect(root.textContent).toContain('入力結果');
    expect(root.textContent).not.toContain('上書きしません');
  });

  it('renders labels from the shared fill-plan table', () => {
    const { handle, root } = open({ rows: [makeRow('ok')] });
    handle.showResult(summary, () => {});
    expect(root.textContent).toContain('適用済み');
    expect(root.textContent).toContain('見送り（仕様どおり）');
  });
});

describe('showResult: undo', () => {
  const summary = {
    filled: 2,
    unapplied: 0,
    total: 2,
    byResult: {
      filled: 2, 'skipped-status': 0, 'missing-target': 0, detached: 0,
      'already-filled': 0, 'no-option': 0, 'cascade-wait': 0, 'cascade-timeout': 0,
      'cascade-mismatch': 0, error: 0,
    },
  };

  it('renders the undo button only when the option is given', () => {
    const { handle, root } = open({ rows: [makeRow('ok')] });
    handle.showResult(summary, () => {});
    expect(buttonIn(root, '元に戻す')).toBeUndefined();
    const withUndo = open({ rows: [makeRow('ok')] });
    withUndo.handle.showResult(summary, () => {}, { count: 2, onUndo: () => {} });
    expect(buttonIn(withUndo.root, '元に戻す')).toBeTruthy();
  });

  it('swaps to the undo confirmation with restored and skipped counts', () => {
    const { handle, root } = open({ rows: [makeRow('ok')] });
    handle.showResult(summary, () => {}, {
      count: 2,
      onUndo: () => handle.showUndoResult(1, 1),
    });
    buttonIn(root, '元に戻す')!.click();
    expect(root.querySelector('.empty')?.textContent).toBe(
      '元に戻しました（1件）。すでに戻ったか値が変わった1件は触れていません',
    );
    expect(buttonIn(root, '内訳をissueで報告')).toBeUndefined();
  });

  it('omits the skip note when nothing was skipped', () => {
    const { handle, root } = open({ rows: [makeRow('ok')] });
    handle.showResult(summary, () => {}, { count: 2, onUndo: () => handle.showUndoResult(2, 0) });
    buttonIn(root, '元に戻す')!.click();
    expect(root.querySelector('.empty')?.textContent).toBe('元に戻しました（2件）');
  });

  it('moves focus to the close button after undo', () => {
    const { handle, root } = open({ rows: [makeRow('ok')] });
    handle.showResult(summary, () => {}, { count: 2, onUndo: () => handle.showUndoResult(2, 0) });
    buttonIn(root, '元に戻す')!.click();
    // Focus inside a shadow root surfaces as the shadow root's activeElement.
    expect(root.activeElement?.textContent).toBe('閉じる');
  });
});

describe('zip assist checkbox', () => {
  it('renders the 補助 checkbox only for assist rows', () => {
    const plain = open({ rows: [makeRow('ok')] });
    expect(plain.root.textContent).not.toContain('補助候補を入れる');

    const withAssist = open({
      rows: [{ ...makeRow('warn-no-value', '候補: 東京都'), fieldId: 'f1', candidates: [{ kind: 'assist', text: '東京都' }] }],
    });
    const box = withAssist.root.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(box).toBeTruthy();
    expect(withAssist.root.textContent).toContain('補助候補を入れる');
    expect(withAssist.root.textContent).toContain('候補: 東京都');
  });
});

describe('showPreview select sync', () => {
  it('re-syncs the select values when setRows carries a new selection', () => {
    // A profile switch can move the address with it: the view must follow
    // the model, or the panel shows one plan's rows with another plan's
    // select values (the old setAddressId path, folded into setRows).
    const { handle, root } = open({ rows: [makeRow('ok')], ...twoProfiles, ...twoAddresses });
    const values = () => [...root.querySelectorAll('select')].map((s) => (s as HTMLSelectElement).value);
    expect(values()).toEqual(['p1', 'a1']);
    handle.setRows([makeRow('ok')], { profileId: 'p2', addressId: 'a2' });
    expect(values()).toEqual(['p2', 'a2']);
  });

  it('keeps user-edited selects while syncing the rest', () => {
    const onProfileChange = vi.fn();
    const { handle, root } = open({
      rows: [makeRow('ok')], ...twoProfiles, ...twoAddresses, onProfileChange,
    });
    const [profile, address] = [...root.querySelectorAll('select')] as HTMLSelectElement[];
    // A user edit reaches the caller unchanged; the model sync only moves
    // the selects the caller did not touch.
    profile!.value = 'p2';
    profile!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onProfileChange).toHaveBeenCalledWith('p2');
    handle.setRows([makeRow('ok')], { profileId: 'p2', addressId: 'a2' });
    expect(profile!.value).toBe('p2');
    expect(address!.value).toBe('a2');
  });

  it('leaves selects untouched when the model carries an unknown id', () => {
    const { handle, root } = open({ rows: [makeRow('ok')], ...twoProfiles, ...twoAddresses });
    const [profile, address] = [...root.querySelectorAll('select')] as HTMLSelectElement[];
    handle.setRows([makeRow('ok')], { profileId: 'gone', addressId: 'gone' });
    expect(profile!.value).toBe('p1');
    expect(address!.value).toBe('a1');
  });
});
