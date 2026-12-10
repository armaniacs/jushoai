import { describe, expect, it, vi } from 'vitest';
import type { Address, FieldMeta, Item, Profile } from '../../src/core/types';
import { EMPTY_ADDRESS, EMPTY_PROFILE } from '../../src/core/types';
import type { PlanItem } from '../../src/core/planner';
import { createFillFlow, decideDisplay, type FillFlowEnv } from '../../src/content/fill-flow';
import type { SessionClassifyResult } from '../../src/content/fill-types';
import type { ClassifyFailure } from '../../src/core/classifier-failures';
import { hintForButton } from '../../src/ai/failure-text';
import type { FillReport, FillSummary, UndoEntry } from '../../src/dom/fill-plan';
import { makeMeta, fakeFillUndo } from '../helpers';

// The flow object's caller-facing behavior, moved from the removed
// content-session facade to its real owner (createFillFlow): selection
// resolution, the reason binding, display composition, the approval seam and
// undo. The apply *transaction order* is pinned separately in fill-flow.test.ts.
const profile1: Profile = {
  ...EMPTY_PROFILE, id: 'p1', label: '自宅', lastName: '山田', firstName: '太郎',
  lastNameKana: 'ヤマダ', firstNameKana: 'タロウ', email: 'taro@example.jp', tel: '0312345678',
};
const profile2: Profile = {
  ...EMPTY_PROFILE, id: 'p2', label: '実家', lastName: '鈴木', firstName: '一郎',
  lastNameKana: 'スズキ', firstNameKana: 'イチロウ', email: 'ichiro@example.jp', tel: '0398765432',
};
const address1: Address = {
  ...EMPTY_ADDRESS, id: 'a1', label: '自宅', zip: '1000001',
  prefecture: '東京都', city: '千代田区', street: '千代田1-1',
};

function baseItems(): Item[] {
  return [
    { meta: makeMeta({ id: 'f-last', label: '氏名（姓）' }), cls: { category: 'lastName', confidence: 0.9, source: 'rule' } },
    { meta: makeMeta({ id: 'f-first', label: '氏名（名）' }), cls: { category: 'firstName', confidence: 0.9, source: 'rule' } },
  ];
}

function metas(): FieldMeta[] {
  return baseItems().map((i) => i.meta);
}

function metasById(list: FieldMeta[]): Map<string, FieldMeta> {
  return new Map(list.map((m) => [m.id, m]));
}

const fullSummary = (filled: number, unapplied: number): FillSummary => ({
  filled,
  unapplied,
  total: filled + unapplied,
  byResult: {
    filled, 'skipped-status': 0, 'missing-target': 0, detached: 0,
    'already-filled': 0, 'no-option': 0, 'cascade-wait': 0, 'cascade-timeout': 0,
    'cascade-mismatch': 0, error: 0,
  },
});

const reportOf = (summary: FillSummary, undo: UndoEntry[] = []): FillReport => ({
  outcomes: [], byId: new Map(), summary, undo,
});

const panel = { getApplyPoint: () => ({ x: 1, y: 2 }), getHost: () => ({}) as Element, setApplying: () => {} };

function setup(opts: {
  excluded?: boolean; consent?: boolean; reItems?: Item[]; canReanalyze?: boolean;
  lastProfileId?: string; lastAddressId?: string; summary?: { filled: number; unapplied: number };
  failReason?: ClassifyFailure | null;
  assignedProfileId?: string | null;
} = {}) {
  const ms = metas();
  const classify = vi.fn(async (_m: FieldMeta[], o?: { force?: boolean }): Promise<SessionClassifyResult> =>
    ({ items: (o?.force && opts.reItems ? opts.reItems : baseItems()), failureReason: opts.failReason ?? null }));
  const env: FillFlowEnv = {
    classify,
    checkConsent: () => (opts.consent === false
      ? { ok: false as const, reason: '覆われているため中止' }
      : { ok: true as const }),
    injectPlan: vi.fn((): FillReport => reportOf(fullSummary(opts.summary?.filled ?? 2, opts.summary?.unapplied ?? 0))),
    persistSelection: vi.fn(),
    openUrl: vi.fn(),
    feedbackContext: () => ({ pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' }),
    isExcluded: () => opts.excluded === true,
    undoHistory: fakeFillUndo(),
  };
  const flow = createFillFlow({
    input: {
      profiles: [profile1, profile2],
      addresses: [address1],
      lastProfileId: opts.lastProfileId,
      lastAddressId: opts.lastAddressId,
      assignedProfileId: opts.assignedProfileId,
      metas: ms,
      metasById: metasById(ms),
      englishPage: false,
      canReanalyze: opts.canReanalyze ?? true,
    },
    env,
  });
  return { session: flow, env, classify };
}

describe('fill flow: start and replan', () => {
  it('resolves the last-used selection and returns preview rows', async () => {
    const { session } = setup({ lastProfileId: 'p2', lastAddressId: 'a1' });
    const started = await session.start();
    expect(started).toMatchObject({ excluded: false });
    expect(session.selectedProfileId).toBe('p2');
    expect(session.selectedAddressId).toBe('a1');
    if (!started.excluded) expect(started.rows.length).toBeGreaterThan(0);
  });

  it('prefers the per-site assignment over the last-used selection', async () => {
    const { session } = setup({ lastProfileId: 'p2', assignedProfileId: 'p1' });
    await session.start();
    expect(session.selectedProfileId).toBe('p1');
  });

  it('falls back to the last-used selection when the assigned profile is gone', async () => {
    const { session } = setup({ lastProfileId: 'p2', assignedProfileId: 'gone' });
    await session.start();
    expect(session.selectedProfileId).toBe('p2');
  });

  it('falls back to the first profile and address without stored selection', async () => {
    const { session } = setup();
    await session.start();
    expect(session.selectedProfileId).toBe('p1');
    expect(session.selectedAddressId).toBe('a1');
  });

  it('relinks the address when the profile changes', async () => {
    const { session } = setup();
    await session.start();
    const rows = session.selectProfile('p2');
    expect(session.selectedProfileId).toBe('p2');
    expect(session.selectedAddressId).toBe('a1');
    expect(rows.length).toBeGreaterThan(0);
    expect(session.selectAddress('a1').length).toBeGreaterThan(0);
  });

  it('does not open a panel when an exclusion landed mid-classify', async () => {
    const { session, env, classify } = setup({ excluded: true });
    const started = await session.start();
    expect(classify).toHaveBeenCalledOnce();
    expect(started).toEqual({ excluded: true, failureReason: null });
    expect(env.injectPlan).not.toHaveBeenCalled();
  });

  it('carries the failure reason even when an exclusion landed mid-classify', async () => {
    const { session } = setup({ excluded: true, failReason: 'auth' });
    const started = await session.start();
    expect(started).toEqual({ excluded: true, failureReason: 'auth' });
  });
});

describe('fill flow: apply', () => {
  it('injects the plan and persists the selection on consent', async () => {
    const { session, env } = setup();
    await session.start();
    const result = await session.apply({ sendFeedback: false, panel });
    expect(result).toMatchObject({ applied: true });
    expect(env.persistSelection).toHaveBeenCalledWith({ profileId: 'p1', addressId: 'a1' });
    expect(env.injectPlan).toHaveBeenCalledOnce();
    expect(env.openUrl).not.toHaveBeenCalled();
  });

  it('injects before persisting and returns the fill summary', async () => {
    const { session, env } = setup({ summary: { filled: 1, unapplied: 1 } });
    await session.start();
    const order: string[] = [];
    vi.mocked(env.injectPlan).mockImplementation(() => { order.push('inject'); return reportOf(fullSummary(1, 1)); });
    vi.mocked(env.persistSelection).mockImplementation(() => { order.push('persist'); });
    const result = await session.apply({ sendFeedback: false, panel });
    expect(order).toEqual(['inject', 'persist']);
    expect(result).toMatchObject({ applied: true, summary: { filled: 1, unapplied: 1, total: 2 } });
  });

  it('composes the display decision with and without a failure hint', async () => {
    const { session } = setup({ summary: { filled: 1, unapplied: 1 } });
    await session.start();
    expect(await session.apply({ sendFeedback: false, panel })).toMatchObject({
      applied: true,
      display: { banner: { kind: 'partial', text: '一部のみ適用（1/2件）' } },
    });
  });

  it('composes the banner from the flow-owned reason without caller threading', async () => {
    const { session } = setup({ summary: { filled: 1, unapplied: 1 }, failReason: 'network' });
    await session.start();
    // No hint argument: the flow binds the seam reason internally.
    expect(await session.apply({ sendFeedback: false, panel })).toMatchObject({
      applied: true,
      display: { banner: { kind: 'partial', text: `${hintForButton('network')}。一部のみ適用（1/2件）` } },
    });
  });

  it('stays silent on full application', () => {
    expect(decideDisplay(fullSummary(2, 0))).toEqual({ banner: null });
  });

  it('passes the partial banner kind as a type for the button timer', () => {
    expect(decideDisplay(fullSummary(1, 1))).toEqual({
      banner: { kind: 'partial', text: '一部のみ適用（1/2件）' },
    });
  });

  it('leaves the session open for retry when consent fails', async () => {
    const { session, env } = setup({ consent: false });
    await session.start();
    const blocked = await session.apply({ sendFeedback: false, panel });
    expect(blocked).toEqual({ applied: false, reason: '覆われているため中止' });
    expect(env.injectPlan).not.toHaveBeenCalled();
    expect(env.persistSelection).not.toHaveBeenCalled();
  });

  it('opens a feedback report only after a reanalysis with opt-in', async () => {
    const reItems: Item[] = [
      { meta: makeMeta({ id: 'f-last', label: '氏名（姓）' }), cls: { category: 'lastName', confidence: 0.5, source: 'llm' } },
      { meta: makeMeta({ id: 'f-first', label: '氏名（名）' }), cls: { category: 'firstName', confidence: 0.5, source: 'llm' } },
    ];
    const { session, env } = setup({ reItems });
    await session.start();
    const res = await session.reanalyze();
    expect(res?.rows.length).toBeGreaterThan(0);
    await session.apply({ sendFeedback: true, panel });
    expect(env.openUrl).toHaveBeenCalledOnce();
    expect(vi.mocked(env.openUrl).mock.calls[0]![0]).toContain('https://github.com/');
  });

  it('skips reanalysis without a classifier and sends no report', async () => {
    const { session, env } = setup({ canReanalyze: false });
    await session.start();
    expect(await session.reanalyze()).toBeNull();
    await session.apply({ sendFeedback: true, panel });
    expect(env.openUrl).not.toHaveBeenCalled();
  });
});

describe('fill flow: aggregated apply ordering', () => {
  it('runs consent→inject→push→persist→stash→feedback in one flow-owned order', async () => {
    const order: string[] = [];
    const ms = metas();
    const env: FillFlowEnv = {
      classify: async () => { order.push('classify'); return { items: baseItems(), failureReason: 'network' }; },
      checkConsent: () => { order.push('checkConsent'); return { ok: true as const }; },
      injectPlan: () => { order.push('inject'); return reportOf(fullSummary(1, 1)); },
      persistSelection: () => { order.push('persist'); },
      openUrl: () => { order.push('openUrl'); },
      feedbackContext: () => { order.push('feedbackContext'); return { pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' }; },
      isExcluded: () => false,
      undoHistory: fakeFillUndo(order),
    };
    const session = createFillFlow({
      input: {
        profiles: [profile1, profile2], addresses: [address1],
        metas: ms, metasById: metasById(ms), englishPage: false, canReanalyze: true,
      },
      env,
    });
    await session.start();
    await session.reanalyze();
    order.length = 0;
    const result = await session.apply({ sendFeedback: true, panel });
    expect(result).toMatchObject({ applied: true });
    expect(order).toEqual(['checkConsent', 'inject', 'historyPush', 'persist', 'historyStash', 'feedbackContext', 'openUrl']);
  });

  it('sends no feedback and persists nothing when consent fails', async () => {
    const order: string[] = [];
    const ms = metas();
    const env: FillFlowEnv = {
      classify: async () => ({ items: baseItems(), failureReason: null }),
      checkConsent: () => { order.push('checkConsent'); return { ok: false as const, reason: '覆われているため中止' }; },
      injectPlan: () => { order.push('inject'); return reportOf(fullSummary(2, 0)); },
      persistSelection: () => { order.push('persist'); },
      openUrl: () => { order.push('openUrl'); },
      feedbackContext: () => ({ pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' }),
      isExcluded: () => false,
      undoHistory: fakeFillUndo(order),
    };
    const session = createFillFlow({
      input: {
        profiles: [profile1, profile2], addresses: [address1],
        metas: ms, metasById: metasById(ms), englishPage: false, canReanalyze: true,
      },
      env,
    });
    await session.start();
    expect(await session.apply({ sendFeedback: true, panel })).toEqual({ applied: false, reason: '覆われているため中止' });
    expect(order).toEqual(['checkConsent']);
  });

  it('keeps the stored reason across retries until a newer run overwrites it', async () => {
    const { session } = setup({ summary: { filled: 1, unapplied: 1 }, failReason: 'network' });
    await session.start();
    const first = await session.apply({ sendFeedback: false, panel });
    const second = await session.apply({ sendFeedback: false, panel });
    // apply() never clears the reason: a retry shows the same hint.
    expect(second).toEqual(first);
    expect(second).toMatchObject({
      display: { banner: { kind: 'partial', text: `${hintForButton('network')}。一部のみ適用（1/2件）` } },
    });
  });

  it('lets the latest run overwrite the stored reason', async () => {
    let reason: ClassifyFailure | null = 'network';
    const ms = metas();
    const env: FillFlowEnv = {
      classify: async () => ({ items: baseItems(), failureReason: reason }),
      checkConsent: () => ({ ok: true as const }),
      injectPlan: () => reportOf(fullSummary(1, 1)),
      persistSelection: () => {},
      openUrl: () => {},
      feedbackContext: () => ({ pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' }),
      isExcluded: () => false,
      undoHistory: fakeFillUndo(),
    };
    const session = createFillFlow({
      input: {
        profiles: [profile1, profile2], addresses: [address1],
        metas: ms, metasById: metasById(ms), englishPage: false, canReanalyze: true,
      },
      env,
    });
    await session.start();
    expect((await session.start()).failureReason).toBe('network');
    reason = null;
    const res = await session.reanalyze();
    expect(res?.failureReason).toBeNull();
    // The newer (successful) run clears the hint from the banner composition.
    expect(await session.apply({ sendFeedback: false, panel })).toMatchObject({
      display: { banner: { kind: 'partial', text: '一部のみ適用（1/2件）' } },
    });
  });
});

// レビュー指摘: apply の承認（approvedAbbrevs）が全テストで未テストだった。
describe('fill flow: apply approval seam', () => {
  const buildingAddress: Address = {
    ...EMPTY_ADDRESS, id: 'a1', label: '自宅', zip: '1000001',
    prefecture: '東京都', city: '千代田区', street: '千代田1-1',
    building: 'サンプルパークマンション',
  };
  const buildingItems = (): Item[] => [
    {
      meta: makeMeta({ id: 'f-bldg', label: '建物名', maxLength: 10 }),
      cls: { category: 'building', confidence: 0.8, source: 'rule' },
    },
  ];
  const buildingMetas = (): FieldMeta[] => buildingItems().map((i) => i.meta);

  function buildingSetup(consentOk: () => boolean) {
    const injected: PlanItem[][] = [];
    const env: FillFlowEnv = {
      classify: async () => ({ items: buildingItems(), failureReason: null }),
      checkConsent: () => (consentOk()
        ? { ok: true as const }
        : { ok: false as const, reason: '覆われているため中止' }),
      injectPlan: (p: PlanItem[]) => { injected.push(p); return reportOf(fullSummary(1, 0)); },
      persistSelection: () => {},
      openUrl: () => {},
      feedbackContext: () => ({ pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' }),
      isExcluded: () => false,
      undoHistory: fakeFillUndo(),
    };
    const ms = buildingMetas();
    const session = createFillFlow({
      input: {
        profiles: [profile1], addresses: [buildingAddress],
        metas: ms, metasById: metasById(ms), englishPage: false, canReanalyze: false,
      },
      env,
    });
    return { session, env, injected };
  }

  it('apply の承認セットで injectPlan に置換後の plan が渡る', async () => {
    const { session, injected } = buildingSetup(() => true);
    await session.start();
    const result = await session.apply({ sendFeedback: false, panel, approvedAbbrevs: new Set(['f-bldg']) });
    expect(result).toMatchObject({ applied: true });
    expect(injected).toHaveLength(1);
    expect(injected[0]![0]).toMatchObject({
      fieldId: 'f-bldg', value: 'サンプルパーク邸', status: 'ok',
    });
  });

  it('承認セットが空のままの apply は元の plan（未昇格）を渡す', async () => {
    const { session, injected } = buildingSetup(() => true);
    await session.start();
    await session.apply({ sendFeedback: false, panel });
    expect(injected[0]![0]).toMatchObject({ fieldId: 'f-bldg', value: '', status: 'warn-maxlength' });
  });

  it('consent 失敗時は plan を置換しない（承認なしの再 apply で元の plan が注入される）', async () => {
    let consentOk = false;
    const { session, injected } = buildingSetup(() => consentOk);
    await session.start();
    const blocked = await session.apply({ sendFeedback: false, panel, approvedAbbrevs: new Set(['f-bldg']) });
    expect(blocked).toEqual({ applied: false, reason: '覆われているため中止' });
    expect(injected).toHaveLength(0);
    consentOk = true;
    await session.apply({ sendFeedback: false, panel });
    expect(injected[0]![0]).toMatchObject({ fieldId: 'f-bldg', value: '', status: 'warn-maxlength' });
  });
});

describe('undoLast', () => {
  const undoEntry = (fieldId: string, value: string, snapshot: string, restoreEmpty = vi.fn()): UndoEntry => ({
    fieldId, value, snapshot: () => snapshot, restoreEmpty,
  });

  it('keeps the latest fill history in memory and consumes it on undoLast', async () => {
    const { session, env } = setup();
    await session.start();
    expect(session.undoCount).toBe(0);
    const restore = vi.fn();
    vi.mocked(env.injectPlan).mockImplementation(() =>
      reportOf(fullSummary(1, 1), [undoEntry('jai-1', '山田', '山田', restore)]));
    await session.apply({ sendFeedback: false, panel });
    expect(session.undoCount).toBe(1);
    const r = session.undoLast();
    expect(r?.restored).toEqual(['jai-1']);
    expect(r?.skipped).toEqual([]);
    expect(restore).toHaveBeenCalledOnce();
    // One-shot: the entries are consumed.
    expect(session.undoCount).toBe(0);
    expect(session.undoLast()).toBeNull();
  });

  it('skips user-edited fields and never restores them', async () => {
    const { session, env } = setup();
    await session.start();
    const restore = vi.fn();
    vi.mocked(env.injectPlan).mockImplementation(() =>
      reportOf(fullSummary(2, 0), [
        undoEntry('jai-1', '山田', '山田太郎', restore),
        undoEntry('jai-2', '東京都', '東京都', restore),
      ]));
    await session.apply({ sendFeedback: false, panel });
    const r = session.undoLast();
    expect(r?.restored).toEqual(['jai-2']);
    expect(r?.skipped).toEqual(['jai-1']);
    expect(restore).toHaveBeenCalledTimes(1);
  });

  it('overwrites the history on a later apply (undo is always the 直後の注入)', async () => {
    const { session, env } = setup();
    await session.start();
    vi.mocked(env.injectPlan).mockImplementationOnce(() =>
      reportOf(fullSummary(1, 0), [undoEntry('jai-1', '山田', '山田')]));
    await session.apply({ sendFeedback: false, panel });
    expect(session.undoCount).toBe(1);
    vi.mocked(env.injectPlan).mockImplementationOnce(() =>
      reportOf(fullSummary(1, 0), [undoEntry('jai-9', '東京', '東京')]));
    await session.apply({ sendFeedback: false, panel });
    const r = session.undoLast();
    expect(r?.restored).toEqual(['jai-9']);
  });
});
