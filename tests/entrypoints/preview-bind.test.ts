import { describe, it, expect, vi, afterEach } from 'vitest';
import { bindPreview } from '../../src/content/preview-bind';
import type { ApplyDecisions, FillFlow } from '../../src/content/fill-flow';
import type { SessionPanel } from '../../src/content/fill-types';
import type { ButtonHandle } from '../../src/ui/button';
import type { FillResult, FillSummary } from '../../src/dom/fill-plan';
import type { Profile } from '../../src/core/types';
import { EMPTY_PROFILE } from '../../src/core/types';
import type { PersonRole } from '../../src/core/types';
import { hintForButton } from '../../src/ai/failure-text';
import { FEEDBACK_REPO } from '../../src/feedback/issue-url';
import { attachOpenShadow, buttonIn, makeRow } from '../helpers';
import type { PreviewRow } from '../../src/ui/preview';

// Wiring test for the preview binding extracted from run() (PBI-64): the real
// preview mounts in jsdom (same pattern as tests/ui/preview.test.ts) and a
// fake flow / button pins the contract bindPreview owes each side — the
// reanalyzable gate, the teardown paths, and the partial-apply result mode.
type ReanalyzeResult = Awaited<ReturnType<FillFlow['reanalyze']>>;
type ApplyResult = Awaited<ReturnType<FillFlow['apply']>>;

const summary = (filled: number, total: number): FillSummary => ({
  filled, unapplied: total - filled, total,
  byResult: {
    filled,
    'skipped-status': 0, 'missing-target': 0, detached: 0,
    'already-filled': total - filled, 'no-option': 0, 'cascade-wait': 0, 'cascade-timeout': 0, error: 0,
  } satisfies Record<FillResult, number>,
});

const fakeSession = (overrides: Partial<FillFlow> = {}): FillFlow => ({
  selectedProfileId: 'p1',
  selectedAddressId: 'a1',
  selectedRoleProfileIds: {},
  categoryFor: () => 'unknown',
  start: async () => ({ excluded: false, rows: [], failureReason: null }),
  reanalyze: async () => null,
  selectProfile: () => [],
  selectAddress: () => [],
  selectRoleProfile: () => [],
  recategorize: () => [],
  apply: () => Promise.resolve({ applied: false, reason: 'unused' }),
  undoCount: 0,
  undoLast: () => null,
  ...overrides,
});

function bind(session: FillFlow, reanalyzable = true, profiles: Profile[] = []) {
  const sh = attachOpenShadow();
  const buttonHandle: ButtonHandle = {
    setStatus: vi.fn(), showError: vi.fn(), reposition: vi.fn(), destroy: vi.fn(),
  };
  const input = {
    session,
    button: buttonHandle,
    rows: [makeRow('ok', '初期値')],
    addresses: [],
    profiles,
    reanalyzable,
    feedbackContext: () => ({ pageHref: 'https://example.com/form', provider: 'none', version: '0.1.20' }),
    openFeedbackUrl: vi.fn(),
    onClosed: vi.fn(),
  };
  const preview = bindPreview(input);
  return { root: sh.root, buttonHandle, input, preview };
}

afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ''; });

describe('bindPreview (PBI-64 wiring)', () => {
  it('wires the reanalyze path only when a classifier is present', () => {
    const withClassifier = bind(fakeSession(), true);
    expect(buttonIn(withClassifier.root, 'AI で分析')).toBeTruthy();
    const without = bind(fakeSession(), false);
    expect(buttonIn(without.root, 'AI で分析')).toBeUndefined();
  });

  it('routes reanalysis results to the button hint and the rows', async () => {
    const session = fakeSession({
      reanalyze: vi.fn(async (): Promise<ReanalyzeResult> => ({ rows: [makeRow('ok', '山田')], failureReason: 'network' })),
    });
    const { root, buttonHandle } = bind(session, true);
    buttonIn(root, 'AI で分析')!.click();
    await vi.waitFor(() => expect(buttonHandle.showError).toHaveBeenCalledWith(
      { kind: 'transient', text: hintForButton('network') },
    ));
    expect(root.textContent).toContain('山田');
  });

  it('reports a reanalysis failure to onFailure for the badge guide', async () => {
    const onFailure = vi.fn();
    const sh = attachOpenShadow();
    const buttonHandle: ButtonHandle = {
      setStatus: vi.fn(), showError: vi.fn(), reposition: vi.fn(), destroy: vi.fn(),
    };
    bindPreview({
      session: fakeSession({
        reanalyze: vi.fn(async (): Promise<ReanalyzeResult> => ({ rows: [], failureReason: 'auth' })),
      }),
      button: buttonHandle,
      rows: [makeRow('ok', '初期値')],
      addresses: [],
      profiles: [],
      reanalyzable: true,
      feedbackContext: () => ({ pageHref: 'https://example.com/form', provider: 'none', version: '0.1.20' }),
      openFeedbackUrl: vi.fn(),
      onClosed: vi.fn(),
      onFailure,
    });
    expect(sh.root).toBeTruthy();
    buttonIn(sh.root, 'AI で分析')!.click();
    await vi.waitFor(() => expect(onFailure).toHaveBeenCalledWith('auth'));
  });

  it('surfaces the abort reason on the button and keeps the panel for retry', async () => {
    const session = fakeSession({
      apply: vi.fn(async (): Promise<ApplyResult> => ({ applied: false, reason: 'パネルが隠れています' })),
    });
    const { root, buttonHandle, input } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    await vi.waitFor(() => expect(buttonHandle.showError).toHaveBeenCalledWith({ kind: 'transient', text: 'パネルが隠れています' }));
    expect(session.apply).toHaveBeenCalledOnce();
    expect(input.onClosed).not.toHaveBeenCalled();
    expect(root.host.isConnected).toBe(true);
  });

  it('hands the preview handle to apply and closes on a clean apply', async () => {
    let receivedPanel: SessionPanel | null = null;
    const session = fakeSession({
      apply: vi.fn(async (decisions: ApplyDecisions): Promise<ApplyResult> => {
        receivedPanel = decisions.panel;
        return { applied: true, summary: summary(2, 2), display: { banner: null }, undoCount: 0 };
      }),
    });
    const { root, input } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    // The consent gate reads the same handle the preview returned (last trust point).
    await vi.waitFor(() => expect(receivedPanel).not.toBeNull());
    expect(receivedPanel!.getHost()).toBe(root.host);
    expect(input.onClosed).toHaveBeenCalled();
    expect(root.host.isConnected).toBe(false);
  });

  it('keeps a partial apply in result mode and reports on demand', async () => {
    const session = fakeSession({
      apply: vi.fn(async (): Promise<ApplyResult> => ({ applied: true, summary: summary(1, 2), display: { banner: null }, undoCount: 0 })),
    });
    const { root, input } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    // Partial apply: result mode instead of close (PBI-55).
    await vi.waitFor(() => expect(buttonIn(root, '内訳をissueで報告')).toBeTruthy());
    expect(input.onClosed).not.toHaveBeenCalled();
    const report = buttonIn(root, '内訳をissueで報告');
    expect(report).toBeTruthy();
    report!.click();
    expect(input.openFeedbackUrl).toHaveBeenCalledOnce();
    const url = new URL(String(input.openFeedbackUrl.mock.calls[0]![0]));
    expect(`${url.origin}${url.pathname}`).toBe(`${FEEDBACK_REPO}/issues/new`);
    const body = url.searchParams.get('body') ?? '';
    expect(body).toContain('Applied: 1 / 2');
    // The minimized public label (PBI-63), never the raw href with queries.
    expect(body).toContain('Page: https://example.com/form');
    expect(body).not.toContain('token=');
    expect(input.onClosed).toHaveBeenCalled();
    expect(root.host.isConnected).toBe(false);
  });

  it('closes through cancel and stops the re-entrant chain', () => {
    const { root, input } = bind(fakeSession(), false);
    buttonIn(root, 'キャンセル')!.click();
    // The re-entrant chain (close → onClose → onCancel → teardown) re-runs the
    // idempotent onClosed bookkeeping twice per close, so this pins "at least
    // once"; the stable observable is the detached host below.
    expect(input.onClosed).toHaveBeenCalled();
    expect(root.host.isConnected).toBe(false);
  });
});

describe('bindPreview applying lock', () => {
  it('locks the panel for a pending transaction and resolves into the open panel', async () => {
    let resolveApply!: (r: ApplyResult) => void;
    const session = fakeSession({
      apply: vi.fn(() => new Promise<ApplyResult>((r) => { resolveApply = r; })),
    });
    const { root, input, preview } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    // The transaction is pending: the apply button shows the wait and the
    // live region announces it.
    await vi.waitFor(() => expect(buttonIn(root, '入力中…')).toBeTruthy());
    expect(buttonIn(root, '入力中…')!.disabled).toBe(true);
    expect(root.querySelector('[role="status"]')!.textContent).toBe('入力中…');
    // Every dismissal path is inert during the wait — cancel button, Escape,
    // and the caller-side external close (closeOpenPanels) alike — so the
    // undo history the transaction records stays reachable through this panel.
    buttonIn(root, 'キャンセル')!.click();
    expect(input.onClosed).not.toHaveBeenCalled();
    expect(root.host.isConnected).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(root.host.isConnected).toBe(true);
    expect(input.onClosed).not.toHaveBeenCalled();
    preview.close();
    expect(root.host.isConnected).toBe(true);
    expect(input.onClosed).not.toHaveBeenCalled();
    // A second 適用 click runs no second transaction; the disabled button
    // surfaces the wait instead of leaving the re-click silently swallowed.
    buttonIn(root, '入力中…')!.click();
    expect(session.apply).toHaveBeenCalledOnce();
    // The wait resolves into the normal clean-apply close.
    resolveApply({ applied: true, summary: summary(2, 2), display: { banner: null }, undoCount: 0 });
    await vi.waitFor(() => expect(root.host.isConnected).toBe(false));
    expect(input.onClosed).toHaveBeenCalled();
  });

  it('keeps the undo reachable through result mode after the wait', async () => {
    let resolveApply!: (r: ApplyResult) => void;
    const session = fakeSession({
      apply: vi.fn(() => new Promise<ApplyResult>((r) => { resolveApply = r; })),
      undoCount: 1,
      undoLast: () => ({ restored: ['f1'], skipped: [] }),
    });
    const { root, input } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    await vi.waitFor(() => expect(buttonIn(root, '入力中…')).toBeTruthy());
    // A mid-wait cancel must not close the panel out from under the pending
    // transaction.
    buttonIn(root, 'キャンセル')!.click();
    expect(input.onClosed).not.toHaveBeenCalled();
    // Partial apply with undo history: result mode with 元に戻す renders.
    resolveApply({ applied: true, summary: summary(1, 2), display: { banner: null }, undoCount: 1 });
    await vi.waitFor(() => expect(buttonIn(root, '元に戻す')).toBeTruthy());
    buttonIn(root, '元に戻す')!.click();
    await vi.waitFor(() => expect(buttonIn(root, '閉じる')).toBeTruthy());
    // Dismissal works again immediately after the resolution.
    buttonIn(root, '閉じる')!.click();
    expect(root.host.isConnected).toBe(false);
    expect(input.onClosed).toHaveBeenCalled();
  });

  it('releases the lock when the transaction rejects and keeps the panel closable', async () => {
    const session = fakeSession({
      apply: vi.fn(() => Promise.reject(new Error('boom'))),
    });
    const { root, input } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    // The failed transaction restores the button label; the panel stays open
    // for retry and dismissal works (the error only reaches the console).
    await vi.waitFor(() => expect(buttonIn(root, '入力する')).toBeTruthy());
    expect(buttonIn(root, '入力する')!.disabled).toBe(false);
    buttonIn(root, 'キャンセル')!.click();
    expect(root.host.isConnected).toBe(false);
    expect(input.onClosed).toHaveBeenCalled();
  });
});

describe('bindPreview role selection', () => {
  const prof = (id: string, label: string): Profile => ({ ...EMPTY_PROFILE, id, label });
  const twoProfiles = [prof('p1', 'メイン'), prof('p2', '子ども')];

  const roleRows = (childId: string, guardianId: string): PreviewRow[] => [
    { ...makeRow('ok', '鈴木'), role: 'child', profileId: childId },
    { ...makeRow('ok', '田中'), role: 'guardian', profileId: guardianId },
  ];

  it('applies the role defaults and wires role changes when the two-select gate passes', () => {
    const selectRoleProfile = vi.fn(() => roleRows('p1', 'p2'));
    const session = fakeSession({ selectRoleProfile });
    const { root } = bind(session, false, twoProfiles);
    // 既定割当て: 児童と本人=1件目、保護者=2件目。
    expect(selectRoleProfile.mock.calls).toEqual([
      ['self', 'p1'], ['child', 'p1'], ['guardian', 'p2'],
    ]);
    const selects = [...root.querySelectorAll('select')];
    expect(selects).toHaveLength(2);
    expect(selects.map((s) => s.closest('label')?.querySelector('span')?.textContent)).toEqual(['児童用', '保護者用']);
    expect(selects.map((s) => s.value)).toEqual(['p1', 'p2']);
    // 切替えでその役割だけ再計画した行を再構築する。
    selects[0]!.value = 'p2';
    selects[0]!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(selectRoleProfile).toHaveBeenLastCalledWith('child', 'p2');
  });

  it('reverts the role defaults and keeps the single select when no role rows appear', () => {
    const selectRoleProfile = vi.fn((_role: PersonRole, _id: string | null): PreviewRow[] => [makeRow('ok', '山田')]);
    const session = fakeSession({ selectRoleProfile });
    const { root } = bind(session, false, twoProfiles);
    // 2択にならないフォームでは載せた分だけ null で戻す。
    expect(selectRoleProfile.mock.calls.filter((c) => c[1] !== null)).toEqual([
      ['self', 'p1'], ['child', 'p1'], ['guardian', 'p2'],
    ]);
    expect(selectRoleProfile.mock.calls.filter((c) => c[1] === null)).toEqual([
      ['self', null], ['child', null], ['guardian', null],
    ]);
    const selects = [...root.querySelectorAll('select')];
    expect(selects).toHaveLength(1);
    expect(selects[0]!.closest('label')?.querySelector('span')?.textContent).toBe('プロファイル');
  });

  it('does not touch the role selection with a single profile', () => {
    const selectRoleProfile = vi.fn((_role: PersonRole, _id: string | null): PreviewRow[] => []);
    const session = fakeSession({ selectRoleProfile });
    bind(session, false, [prof('p1', 'メイン')]);
    expect(selectRoleProfile).not.toHaveBeenCalled();
  });

  it('keeps a seeded role selection and defaults only the unset roles', () => {
    const selectRoleProfile = vi.fn(() => roleRows('p2', 'p2'));
    const session = fakeSession({ selectedRoleProfileIds: { child: 'p2' }, selectRoleProfile });
    const { root } = bind(session, false, twoProfiles);
    // シードの載っている役割は触らず、未載の本人と保護者だけ既定を載せる。
    expect(selectRoleProfile.mock.calls).toEqual([['self', 'p1'], ['guardian', 'p2']]);
    const selects = [...root.querySelectorAll('select')];
    expect(selects.map((s) => s.value)).toEqual(['p2', 'p2']);
  });
});
