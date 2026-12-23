import { describe, it, expect, vi, afterEach } from 'vitest';
import { bindPreview } from '../../src/content/preview-bind';
import { createFillFlow, type ApplyDecisions, type FillFlow, type FillFlowEnv } from '../../src/content/fill-flow';
import type { SessionClassifyResult, SessionPanel } from '../../src/content/fill-types';
import type { ButtonHandle } from '../../src/ui/button';
import type { FillReport, FillResult, FillSummary } from '../../src/dom/fill-plan';
import type { PlanItem } from '../../src/core/planner';
import type { Address, FieldMeta, Item, Profile } from '../../src/core/types';
import { EMPTY_ADDRESS, EMPTY_PROFILE } from '../../src/core/types';
import type { PersonRole } from '../../src/core/types';
import { hintForButton } from '../../src/ai/failure-text';
import { FEEDBACK_REPO } from '../../src/feedback/issue-url';
import { attachOpenShadow, buttonIn, fastWaitFor, makeRow, makeMeta, fakeFillUndo } from '../helpers';
import type { PreviewHandle } from '../../src/ui/preview';
import type { PreviewRow } from '../../src/ui/preview-model';

// Wiring test for the preview binding extracted from run(): the real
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
    'already-filled': total - filled, 'no-option': 0, 'cascade-wait': 0, 'cascade-timeout': 0,
    'cascade-mismatch': 0, error: 0,
  } satisfies Record<FillResult, number>,
});

const fakeSession = (overrides: Partial<FillFlow> = {}): FillFlow => ({
  selectedProfileId: 'p1',
  selectedAddressId: 'a1',
  selectedRoleProfileIds: {},
  categoryFor: () => 'unknown',
  isApplying: false,
  start: async () => ({ excluded: false, rows: [], failureReason: null }),
  reanalyze: async () => null,
  selectProfile: () => [],
  selectAddress: () => [],
  selectRoleProfile: () => [],
  recategorize: () => [],
  recategorizeAndLearn: () => [],
  apply: () => Promise.resolve({ applied: false, reason: 'unused' }),
  undoCount: 0,
  undoLast: () => null,
  ...overrides,
});

function bind(session: FillFlow, reanalyzable = true, profiles: Profile[] = []) {
  const sh = attachOpenShadow();
  const buttonHandle: ButtonHandle = {
    setStatus: vi.fn(), showError: vi.fn(), setBusy: vi.fn(), clearBusy: vi.fn(), pulseBusy: vi.fn(), reposition: vi.fn(), setHidden: vi.fn(), destroy: vi.fn(),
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

describe('bindPreview wiring', () => {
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
    await fastWaitFor(() => expect(buttonHandle.showError).toHaveBeenCalledWith(
      { kind: 'transient', text: hintForButton('network') },
    ));
    expect(root.textContent).toContain('山田');
  });

  it('reports a reanalysis failure to onFailure for the badge guide', async () => {
    const onFailure = vi.fn();
    const sh = attachOpenShadow();
    const buttonHandle: ButtonHandle = {
      setStatus: vi.fn(), showError: vi.fn(), setBusy: vi.fn(), clearBusy: vi.fn(), pulseBusy: vi.fn(), reposition: vi.fn(), setHidden: vi.fn(), destroy: vi.fn(),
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
    await fastWaitFor(() => expect(onFailure).toHaveBeenCalledWith('auth'));
  });

  it('surfaces the abort reason on the button and keeps the panel for retry', async () => {
    const session = fakeSession({
      apply: vi.fn(async (): Promise<ApplyResult> => ({ applied: false, reason: 'パネルが隠れています' })),
    });
    const { root, buttonHandle, input } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    await fastWaitFor(() => expect(buttonHandle.showError).toHaveBeenCalledWith({ kind: 'transient', text: 'パネルが隠れています' }));
    expect(session.apply).toHaveBeenCalledOnce();
    expect(input.onClosed).not.toHaveBeenCalled();
    expect(root.host.isConnected).toBe(true);
  });

  it('hands the preview handle to apply and closes on a clean apply', async () => {
    let receivedPanel: SessionPanel | null = null;
    const session = fakeSession({
      apply: vi.fn(async (decisions: ApplyDecisions): Promise<ApplyResult> => {
        receivedPanel = decisions.panel;
        return { applied: true, summary: summary(2, 2), display: { banner: null }, presentResult: false, showChip: false };
      }),
    });
    const { root, input } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    // The consent gate reads the same handle the preview returned (last trust point).
    await fastWaitFor(() => expect(receivedPanel).not.toBeNull());
    expect(receivedPanel!.getHost()).toBe(root.host);
    expect(input.onClosed).toHaveBeenCalled();
    expect(root.host.isConnected).toBe(false);
  });

  it('keeps a partial apply in result mode and reports on demand', async () => {
    const session = fakeSession({
      apply: vi.fn(async (): Promise<ApplyResult> => ({ applied: true, summary: summary(1, 2), display: { banner: null }, presentResult: true, showChip: false })),
    });
    const { root, input } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    // Partial apply: result mode instead of close.
    await fastWaitFor(() => expect(buttonIn(root, '内訳をissueで報告')).toBeTruthy());
    expect(input.onClosed).not.toHaveBeenCalled();
    const report = buttonIn(root, '内訳をissueで報告');
    expect(report).toBeTruthy();
    report!.click();
    expect(input.openFeedbackUrl).toHaveBeenCalledOnce();
    const url = new URL(String(input.openFeedbackUrl.mock.calls[0]![0]));
    expect(`${url.origin}${url.pathname}`).toBe(`${FEEDBACK_REPO}/issues/new`);
    const body = url.searchParams.get('body') ?? '';
    expect(body).toContain('Applied: 1 / 2');
    // The minimized public label, never the raw href with queries.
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
    // Models the session-owned lock the view consults: a static false would
    // let every mid-wait dismissal through, hiding the guard under test.
    let applying = false;
    const session = fakeSession({
      apply: vi.fn((decisions: ApplyDecisions) => {
        applying = true;
        decisions.panel.setApplying(true);
        return new Promise<ApplyResult>((r) => {
          resolveApply = (v) => { applying = false; decisions.panel.setApplying(false); r(v); };
        });
      }),
    });
    Object.defineProperty(session, 'isApplying', { get: () => applying });
    const { root, input, preview } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    // The transaction is pending: the apply button shows the wait and the
    // live region announces it.
    await fastWaitFor(() => expect(buttonIn(root, '入力中…')).toBeTruthy());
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
    resolveApply({ applied: true, summary: summary(2, 2), display: { banner: null }, presentResult: false, showChip: false });
    await fastWaitFor(() => expect(root.host.isConnected).toBe(false));
    expect(input.onClosed).toHaveBeenCalled();
  });

  it('keeps the undo reachable through result mode after the wait', async () => {
    let resolveApply!: (r: ApplyResult) => void;
    let applying = false;
    const session = fakeSession({
      apply: vi.fn((decisions: ApplyDecisions) => {
        applying = true;
        decisions.panel.setApplying(true);
        return new Promise<ApplyResult>((r) => {
          resolveApply = (v) => { applying = false; decisions.panel.setApplying(false); r(v); };
        });
      }),
      undoCount: 1,
      undoLast: () => ({ restored: ['f1'], skipped: [] }),
    });
    Object.defineProperty(session, 'isApplying', { get: () => applying });
    const { root, input } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    await fastWaitFor(() => expect(buttonIn(root, '入力中…')).toBeTruthy());
    // A mid-wait cancel must not close the panel out from under the pending
    // transaction.
    buttonIn(root, 'キャンセル')!.click();
    expect(input.onClosed).not.toHaveBeenCalled();
    // Partial apply with undo history: result mode with 元に戻す renders.
    resolveApply({ applied: true, summary: summary(1, 2), display: { banner: null }, presentResult: true, showChip: true });
    await fastWaitFor(() => expect(buttonIn(root, '元に戻す')).toBeTruthy());
    buttonIn(root, '元に戻す')!.click();
    await fastWaitFor(() => expect(buttonIn(root, '閉じる')).toBeTruthy());
    // Dismissal works again immediately after the resolution.
    buttonIn(root, '閉じる')!.click();
    expect(root.host.isConnected).toBe(false);
    expect(input.onClosed).toHaveBeenCalled();
  });

  it('reports a site-rewritten row with the shared undo wording, not as appended', async () => {
    let resolveApply!: (r: ApplyResult) => void;
    const session = fakeSession({
      apply: vi.fn((decisions: ApplyDecisions) => {
        decisions.panel.setApplying(true);
        return new Promise<ApplyResult>((r) => {
          resolveApply = (v) => { decisions.panel.setApplying(false); r(v); };
        });
      }),
      undoCount: 2,
      // Site JS rewrote f2 after the fill (snapshot mismatch → skipped):
      // not an append, so the appended-only wording would mislabel it.
      undoLast: () => ({ restored: ['f1'], skipped: ['f2'] }),
    });
    const { root } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    await fastWaitFor(() => expect(buttonIn(root, '入力中…')).toBeTruthy());
    resolveApply({ applied: true, summary: summary(1, 2), display: { banner: null }, presentResult: true, showChip: true });
    await fastWaitFor(() => expect(buttonIn(root, '元に戻す')).toBeTruthy());
    buttonIn(root, '元に戻す')!.click();
    await fastWaitFor(() => expect(buttonIn(root, '閉じる')).toBeTruthy());
    expect(root.querySelector('.empty')?.textContent).toBe(
      '元に戻しました（1件）。すでに戻ったか値が変わった1件は触れていません',
    );
  });

  it('shows the floating chip entry after an apply that left undo history', async () => {
    const sh = attachOpenShadow();
    const showUndoChip = vi.fn();
    const session = fakeSession({
      apply: vi.fn(async (): Promise<ApplyResult> => (
        { applied: true, summary: summary(2, 2), display: { banner: null }, presentResult: true, showChip: true }
      )),
      undoCount: 2,
      undoLast: vi.fn(() => ({ restored: ['f1', 'f2'], skipped: [] })),
    });
    bindPreview({
      session,
      button: { setStatus: vi.fn(), showError: vi.fn(), setBusy: vi.fn(), clearBusy: vi.fn(), pulseBusy: vi.fn(), reposition: vi.fn(), setHidden: vi.fn(), destroy: vi.fn() },
      rows: [makeRow('ok', '初期値')],
      addresses: [],
      profiles: [],
      reanalyzable: false,
      feedbackContext: () => ({ pageHref: 'https://example.com/form', provider: 'none', version: '0.1.20' }),
      openFeedbackUrl: vi.fn(),
      onClosed: vi.fn(),
      showUndoChip,
    });
    buttonIn(sh.root, '入力する')!.click();
    // The entry only SHOWS the chip; consuming the one-shot history is the
    // chip click's job (through session.undoLast), not the show's.
    await fastWaitFor(() => expect(showUndoChip).toHaveBeenCalledOnce());
    expect(session.undoLast).not.toHaveBeenCalled();
  });

  it('shows no chip entry on an apply that left no undo history', async () => {
    const sh = attachOpenShadow();
    const showUndoChip = vi.fn();
    const session = fakeSession({
      apply: vi.fn(async (): Promise<ApplyResult> => (
        { applied: true, summary: summary(2, 2), display: { banner: null }, presentResult: false, showChip: false }
      )),
    });
    const onClosed = vi.fn();
    bindPreview({
      session,
      button: { setStatus: vi.fn(), showError: vi.fn(), setBusy: vi.fn(), clearBusy: vi.fn(), pulseBusy: vi.fn(), reposition: vi.fn(), setHidden: vi.fn(), destroy: vi.fn() },
      rows: [makeRow('ok', '初期値')],
      addresses: [],
      profiles: [],
      reanalyzable: false,
      feedbackContext: () => ({ pageHref: 'https://example.com/form', provider: 'none', version: '0.1.20' }),
      openFeedbackUrl: vi.fn(),
      onClosed,
      showUndoChip,
    });
    buttonIn(sh.root, '入力する')!.click();
    await fastWaitFor(() => expect(onClosed).toHaveBeenCalled());
    expect(showUndoChip).not.toHaveBeenCalled();
  });

  it('releases the lock when the transaction rejects and keeps the panel closable', async () => {
    const session = fakeSession({
      apply: vi.fn(() => Promise.reject(new Error('boom'))),
    });
    const { root, input } = bind(session, false);
    buttonIn(root, '入力する')!.click();
    // The failed transaction restores the button label; the panel stays open
    // for retry and dismissal works (the error only reaches the console).
    await fastWaitFor(() => expect(buttonIn(root, '入力する')).toBeTruthy());
    expect(buttonIn(root, '入力する')!.disabled).toBe(false);
    buttonIn(root, 'キャンセル')!.click();
    expect(root.host.isConnected).toBe(false);
    expect(input.onClosed).toHaveBeenCalled();
  });
});

describe('bindPreview reanalysis busy lock', () => {
  it('holds the busy lock until the reanalysis settles', async () => {
    let resolveReanalyze!: (r: ReanalyzeResult) => void;
    const session = fakeSession({
      reanalyze: vi.fn(() => new Promise<ReanalyzeResult>((r) => { resolveReanalyze = r; })),
    });
    const { root } = bind(session, true, [
      { ...EMPTY_PROFILE, id: 'p1', label: 'メイン' },
      { ...EMPTY_PROFILE, id: 'p2', label: 'サブ' },
    ]);
    buttonIn(root, 'AI で分析')!.click();
    // 呼び出しから 1 マクロタスク超えても閉じたままを主張する。完了 promise
    // を握り潰す配線だと押下直後のマイクロタスクで解放され、ここで赤になる。
    await new Promise<void>((r) => setImmediate(r));
    expect(session.reanalyze).toHaveBeenCalledOnce();
    expect(buttonIn(root, '分析中…')!.disabled).toBe(true);
    expect(buttonIn(root, '入力する')!.disabled).toBe(true);
    expect(buttonIn(root, 'キャンセル')!.disabled).toBe(true);
    expect(root.querySelector('select')!.disabled).toBe(true);
    expect(root.querySelector('[role="status"]')!.textContent).toBe('分析中…');
    // 分析の完了で開く。
    resolveReanalyze({ rows: [makeRow('ok', '山田')], failureReason: null });
    await fastWaitFor(() => expect(buttonIn(root, 'AI で分析')!.disabled).toBe(false));
    expect(buttonIn(root, '入力する')!.disabled).toBe(false);
    expect(buttonIn(root, 'キャンセル')!.disabled).toBe(false);
    expect(root.querySelector('select')!.disabled).toBe(false);
    expect(root.textContent).toContain('山田');
  });

  it('releases the busy lock when the reanalysis completes with a failure', async () => {
    const session = fakeSession({
      reanalyze: vi.fn(async (): Promise<ReanalyzeResult> => ({ rows: [makeRow('ok', '山田')], failureReason: 'network' })),
    });
    const { root, buttonHandle } = bind(session, true);
    buttonIn(root, 'AI で分析')!.click();
    await fastWaitFor(() => expect(buttonHandle.showError).toHaveBeenCalledWith(
      { kind: 'transient', text: hintForButton('network') },
    ));
    expect(buttonIn(root, 'AI で分析')!.disabled).toBe(false);
    expect(buttonIn(root, '入力する')!.disabled).toBe(false);
    expect(buttonIn(root, 'キャンセル')!.disabled).toBe(false);
  });

  it('releases the busy lock when the reanalysis rejects and keeps the panel closable', async () => {
    const session = fakeSession({
      reanalyze: vi.fn(() => Promise.reject(new Error('boom'))),
    });
    const { root, input } = bind(session, true);
    buttonIn(root, 'AI で分析')!.click();
    await fastWaitFor(() => expect(buttonIn(root, 'AI で分析')!.disabled).toBe(false));
    expect(buttonIn(root, '入力する')!.disabled).toBe(false);
    expect(buttonIn(root, 'キャンセル')!.disabled).toBe(false);
    // パネルは開いたまま再試行でき、解除後の通常 close も効く。
    expect(root.host.isConnected).toBe(true);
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

// The apply window against the real flow: a held injectPlan stands in for the
// cascade wait (worst 10 s), and the recording seam (recordApproval) must stay
// on the rows the transaction actually injected. Same manual-promise technique
// as the applying-lock tests above.
describe('bindPreview apply window with the real flow', () => {
  const prof = (id: string, label: string, lastName: string, firstName: string): Profile => ({
    ...EMPTY_PROFILE, id, label, lastName, firstName,
  });
  const profiles = [prof('p1', '自宅', '山田', '太郎'), prof('p2', '会社', '鈴木', '次郎')];
  const address1: Address = {
    ...EMPTY_ADDRESS, id: 'a1', label: '自宅', zip: '1000001',
    prefecture: '東京都', city: '千代田区', street: '千代田1-1',
    // street 欄のある計画でのみ読まれる: 略記候補の行を作るための建物名。
    building: 'サンプルマンション',
  };

  function items(withStreet = false): Item[] {
    const base: Item[] = [
      { meta: makeMeta({ id: 'f-last', name: 'lastName', label: '氏名（姓）' }), cls: { category: 'lastName', confidence: 0.9, source: 'rule' } },
      { meta: makeMeta({ id: 'f-first', name: 'firstName', label: '氏名（名）' }), cls: { category: 'firstName', confidence: 0.9, source: 'rule' } },
    ];
    if (!withStreet) return base;
    // maxLength を住所+建物名より短くすると、略記候補の載る行になる
    // (候補と fieldId が行に乗るのは候補があるときだけなので、行内「直す」
    // ボタンと checkbox はこの行にしか現れない)。
    return [...base, {
      meta: makeMeta({ id: 'f-street', name: 'street', label: '住所', maxLength: 12 }),
      cls: { category: 'street', confidence: 0.9, source: 'rule' },
    }];
  }

  const reportOf = (s: FillSummary): FillReport => ({ outcomes: [], byId: new Map(), summary: s, undo: [] });

  async function realBind(opts: {
    classify?: FillFlowEnv['classify'];
    injectPlan?: FillFlowEnv['injectPlan'];
    reanalyzable?: boolean;
    withStreet?: boolean;
    onFix?: (fieldId: string, label: string, preview: PreviewHandle) => void | Promise<void>;
  } = {}) {
    const sh = attachOpenShadow();
    const buttonHandle: ButtonHandle = {
      setStatus: vi.fn(), showError: vi.fn(), setBusy: vi.fn(), clearBusy: vi.fn(), pulseBusy: vi.fn(), reposition: vi.fn(), setHidden: vi.fn(), destroy: vi.fn(),
    };
    const injected: PlanItem[][] = [];
    const recorded: PreviewRow[][] = [];
    const carried: { key: string; value: string }[] = [];
    const onClosed = vi.fn();
    const ms: FieldMeta[] = items(opts.withStreet === true).map((i) => i.meta);
    const env: FillFlowEnv = {
      classify: opts.classify
        ?? (async (): Promise<SessionClassifyResult> => ({ items: items(opts.withStreet === true), failureReason: null })),
      checkConsent: () => ({ ok: true as const }),
      injectPlan: (plan) => {
        injected.push([...plan]);
        return opts.injectPlan ? opts.injectPlan(plan) : reportOf(summary(plan.length, plan.length));
      },
      persistSelection: () => {},
      openUrl: () => {},
      feedbackContext: () => ({ pageHref: 'https://example.com/form', provider: 'none', version: '0.1.20' }),
      isExcluded: () => false,
      recordCarryover: (entries) => { carried.push(...entries); },
      recordApproval: (rows) => { recorded.push(rows); },
      undoHistory: fakeFillUndo(),
    };
    const flow = createFillFlow({
      input: {
        profiles, addresses: [address1],
        metas: ms, metasById: new Map(ms.map((m) => [m.id, m])),
        englishPage: false,
        canReanalyze: opts.reanalyzable === true,
      },
      env,
    });
    const started = await flow.start();
    if (started.excluded) throw new Error('unexpected exclusion');
    bindPreview({
      session: flow,
      button: buttonHandle,
      rows: started.rows,
      addresses: [address1],
      profiles,
      reanalyzable: opts.reanalyzable === true,
      feedbackContext: env.feedbackContext,
      openFeedbackUrl: vi.fn(),
      onClosed,
      onFailure: vi.fn(),
      onFix: opts.onFix,
    });
    return { injected, recorded, carried, onClosed, root: sh.root, session: flow };
  }

  it('closes the selects for the apply wait so the recorded approval stays the injected plan', async () => {
    let resolveInject!: (r: FillReport) => void;
    const injectPlan = vi.fn((): Promise<FillReport> => new Promise((r) => { resolveInject = r; }));
    const { injected, recorded, carried, root } = await realBind({ injectPlan });
    buttonIn(root, '入力する')!.click();
    // 連動待ちの代わりに手動解決 promise で待ちを固定する。
    await fastWaitFor(() => expect(buttonIn(root, '入力中…')).toBeTruthy());
    // 待ちの間、選択欄は他の操作要素と同じ規律で閉じる。変更できなければ
    // 再計画は走らず、記録は適用開始時の行に保たれる。
    const selects = [...root.querySelectorAll('select')];
    expect(selects).toHaveLength(1);
    expect(selects[0]!.disabled).toBe(true);
    // 注入を解放する: 承認記録も引き継ぎも、注入した plan と同じ時点の行。
    resolveInject(reportOf(summary(2, 2)));
    await fastWaitFor(() => expect(root.host.isConnected).toBe(false));
    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.map((r) => r.display)).toEqual(['山田', '太郎']);
    expect(carried.map((c) => c.value)).toEqual(['山田', '太郎']);
    const byId = new Map(injected[0]!.map((p) => [p.fieldId, p]));
    expect(byId.get('f-last')!.value).toBe('山田');
  });

  it('keeps the approval ledger on the apply-start plan when a chooser decides mid-wait', async () => {
    let resolveInject!: (r: FillReport) => void;
    const injectPlan = vi.fn((): Promise<FillReport> => new Promise((r) => { resolveInject = r; }));
    const { injected, recorded, carried, root, session } = await realBind({ injectPlan });
    buttonIn(root, '入力する')!.click();
    // 連動待ちの代わりに手動解決 promise で待ちを固定する。
    await fastWaitFor(() => expect(buttonIn(root, '入力中…')).toBeTruthy());
    // 開いたままの chooser で「決める」を押したつもり: 待ちの最中の
    // recategorize は注入 plan を作り直すが、帳簿は適用開始時の plan に
    // 留まらなければならない（注入値は開始時の plan の参照で凍っている）。
    session.recategorize('f-last', 'firstName');
    resolveInject(reportOf(summary(2, 2)));
    await fastWaitFor(() => expect(root.host.isConnected).toBe(false));
    const injectedById = new Map(injected[0]!.map((p) => [p.fieldId, p.value]));
    // 帳簿も引き継ぎも、注入したのと同じ開始時 plan の値を指す。
    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.map((r) => r.display)).toEqual([...injectedById.values()]);
    expect(carried.map((c) => c.value)).toEqual([...injectedById.values()]);
    expect(injectedById.get('f-last')).toBe('山田');
  });

  it('records a pre-apply recategorize in the ledger (the snapshot is taken at apply time)', async () => {
    const { recorded, root, session } = await realBind({});
    // 適用前の修正はユーザーの承認した形なので、帳簿に載らなければならない。
    // スナップショットは flow 開始時ではなくトランザクション開始時に取る。
    session.recategorize('f-last', 'firstName');
    buttonIn(root, '入力する')!.click();
    await fastWaitFor(() => expect(recorded).toHaveLength(1));
    expect(recorded[0]!.map((r) => [r.label, r.display])).toContainEqual(['氏名（姓）', '太郎']);
  });

  it('holds the select lock through the reanalysis so the approval records the injected plan', async () => {
    let resolveReanalyze!: (r: SessionClassifyResult) => void;
    const classify = vi.fn((_metas: FieldMeta[], opts: { force?: boolean }): Promise<SessionClassifyResult> =>
      opts.force
        ? new Promise<SessionClassifyResult>((r) => { resolveReanalyze = r; })
        : Promise.resolve({ items: items(), failureReason: null }));
    const { injected, recorded, root } = await realBind({ classify, reanalyzable: true });
    buttonIn(root, 'AI で分析')!.click();
    // 旧 pin は「飛行中の select 変更を完了後の再計画が吸収する」移行状態を
    // 見ていた。再分析の完了 promise がビューへ渡るようになったため、飛行中
    // は select も閉じたままになり、吸収させる経路は存在しない。仕様変更に
    // よる置き換えで、テストは弱めていない。1 マクロタスク超過で閉じている
    // ことを主張し、押下直後の解放を再び許さない。
    await new Promise<void>((r) => setImmediate(r));
    const selects = [...root.querySelectorAll('select')];
    expect(selects).toHaveLength(1);
    expect(selects[0]!.disabled).toBe(true);
    // 分析完了で開き、そのあとの選択変更と適用では記録＝注入を保つ。
    resolveReanalyze({
      items: [...items(), {
        meta: makeMeta({ id: 'f-tel', label: '電話番号' }),
        cls: { category: 'tel', confidence: 0.9, source: 'rule' },
      }],
      failureReason: null,
    });
    await fastWaitFor(() => expect(root.querySelectorAll('ul li')).toHaveLength(3));
    expect(selects[0]!.disabled).toBe(false);
    selects[0]!.value = 'p2';
    selects[0]!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(root.textContent).toContain('鈴木');
    buttonIn(root, '入力する')!.click();
    await fastWaitFor(() => expect(root.host.isConnected).toBe(false));
    const byId = new Map(injected[0]!.map((p) => [p.fieldId, p]));
    expect(byId.get('f-last')!.value).toBe('鈴木');
    expect(recorded[0]).toHaveLength(3);
    expect(recorded[0]!.slice(0, 2).map((r) => r.display)).toEqual(['鈴木', '次郎']);
  });

  it('closes the row fix entry for the apply wait so the recording stays the injected plan', async () => {
    let resolveInject!: (r: FillReport) => void;
    const injectPlan = vi.fn((): Promise<FillReport> => new Promise((r) => { resolveInject = r; }));
    let session!: FillFlow;
    const onFix = vi.fn((fieldId: string, _label: string, preview: PreviewHandle) => {
      // 本物の chooser 決定と同じ経路: 待ちの中で recategorize が走ると
      // 承認行が作り直され、記録が注入 plan からずれる。
      preview.setRows(session.recategorize(fieldId, 'building'));
    });
    const { recorded, carried, root, session: flow } = await realBind({ injectPlan, onFix, withStreet: true });
    session = flow;
    buttonIn(root, '入力する')!.click();
    // 連動待ちの代わりに手動解決 promise で待ちを固定する。
    await fastWaitFor(() => expect(buttonIn(root, '入力中…')).toBeTruthy());
    // 待ちの間、行内の「直す」と候補 checkbox は他の操作要素と同じ規律で閉じる。
    const fix = root.querySelector<HTMLButtonElement>('button.fix')!;
    const box = root.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(fix.disabled).toBe(true);
    expect(box.disabled).toBe(true);
    // 無効化された押下は chooser を開かない: 待ちの中に再計画の入口が残らない。
    fix.click();
    expect(onFix).not.toHaveBeenCalled();
    // 候補 checkbox も同じ規律: click は承認の状態を動かさない。
    box.click();
    expect(box.checked).toBe(false);
    // 注入を解放する: 承認記録は適用開始時の行のまま。
    resolveInject(reportOf(summary(3, 3)));
    await fastWaitFor(() => expect(root.host.isConnected).toBe(false));
    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.map((r) => r.display)).toEqual([
      '山田', '太郎', '千代田1-1 サンプルマンション → 千代田1-1 サンプル邸',
    ]);
    // 帳簿の片割れも待ちの中でずれない: 未承認の略記候補は値を持たないので、
    // 繰越は通常時と同じ 2 件のまま。
    expect(carried.map((c) => c.value)).toEqual(['山田', '太郎']);
  });

  it('completes the chooser flow before the apply so the approval records the corrected rows', async () => {
    let session!: FillFlow;
    const onFix = vi.fn((fieldId: string, _label: string, preview: PreviewHandle) => {
      // 本物の chooser 決定と同じ経路: 決定の recategorize が適用の前に走り、
      // 修正後の行が承認の形になる。
      preview.setRows(session.recategorize(fieldId, 'building'));
    });
    const { injected, recorded, carried, root, session: flow } = await realBind({ onFix, withStreet: true });
    session = flow;
    // 待ちのない通常時は行内の「直す」から chooser 決定まで完走する。
    root.querySelector<HTMLButtonElement>('button.fix')!.click();
    expect(onFix).toHaveBeenCalledOnce();
    // 決定で住所欄が建物名の分類に直り、行が作り直される。
    const values = [...root.querySelectorAll('ul li .value')].map((v) => v.textContent);
    expect(values).toEqual(['山田', '太郎', 'サンプルマンション']);
    // 適用は修正後の plan を注入し、帳簿 (承認・繰越) も同じ行に乗る。
    buttonIn(root, '入力する')!.click();
    await fastWaitFor(() => expect(root.host.isConnected).toBe(false));
    const byId = new Map(injected[0]!.map((p) => [p.fieldId, p]));
    expect(byId.get('f-street')!.value).toBe('サンプルマンション');
    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.map((r) => r.display)).toEqual(['山田', '太郎', 'サンプルマンション']);
    expect(carried.map((c) => c.value)).toEqual(['山田', '太郎', 'サンプルマンション']);
  });
});
