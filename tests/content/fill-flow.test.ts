import { describe, expect, it, vi } from 'vitest';
import type { Address, Category, FieldMeta, Item, Profile } from '../../src/core/types';
import { EMPTY_ADDRESS, EMPTY_PROFILE } from '../../src/core/types';
import type { PlanItem } from '../../src/core/planner';
import type { SessionClassifyResult, SessionPanel } from '../../src/content/fill-types';
import type { FillReport, FillSummary, UndoEntry } from '../../src/dom/fill-plan';
import type { PreviewRow } from '../../src/ui/preview-model';
import type { FillBundle, FillFlowEnv } from '../../src/content/fill-flow';
import { createFillFlow } from '../../src/content/fill-flow';
import { makeMeta, fakeFillUndo } from '../helpers';

// fake-env table tests for the FillFlow transaction. The order and
// conditions (consent→inject→push→persist→carryover→stash→feedback→banner＋承認/割当/guest
// 後処理) are pinned here so a reorder fails the suite, not a comment.
const profile1: Profile = {
  ...EMPTY_PROFILE, id: 'p1', label: '自宅', lastName: '山田', firstName: '太郎',
  lastNameKana: 'ヤマダ', firstNameKana: 'タロウ', email: 'taro@example.jp', tel: '0312345678',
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

const panel: SessionPanel = { getApplyPoint: () => ({ x: 1, y: 2 }), getHost: () => ({}) as Element, setApplying: () => {} };

function setup(opts: {
  consent?: boolean; persistThrows?: boolean; summary?: { filled: number; unapplied: number };
  undo?: UndoEntry[];
} = {}) {
  const order: string[] = [];
  const stashed: { fieldKey: string; value: string }[][] = [];
  const ms: FieldMeta[] = baseItems().map((i) => i.meta);
  const env: FillFlowEnv = {
    classify: async (): Promise<SessionClassifyResult> => ({ items: baseItems(), failureReason: null }),
    checkConsent: () => {
      order.push('checkConsent');
      return opts.consent === false ? { ok: false as const, reason: '覆われているため中止' } : { ok: true as const };
    },
    injectPlan: () => {
      order.push('inject');
      return reportOf(fullSummary(opts.summary?.filled ?? 2, opts.summary?.unapplied ?? 0), opts.undo ?? []);
    },
    persistSelection: () => {
      order.push('persist');
      if (opts.persistThrows) throw new Error('write failed');
    },
    openUrl: () => { order.push('openUrl'); },
    feedbackContext: () => {
      order.push('feedbackContext');
      return { pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' };
    },
    isExcluded: () => false,
    recordCarryover: () => { order.push('recordCarryover'); },
    undoHistory: fakeFillUndo(order),
    recordApproval: () => { order.push('recordApproval'); },
    recordAssignment: () => { order.push('recordAssignment'); },
    onApplied: () => { order.push('onApplied'); },
  };
  const bundle: FillBundle = {
    input: {
      profiles: [profile1], addresses: [address1],
      metas: ms, metasById: new Map(ms.map((m) => [m.id, m])),
      englishPage: false, canReanalyze: true,
    },
    env,
  };
  return { flow: createFillFlow(bundle), env, order, stashed };
}

describe('FillFlow transaction (fake-env table)', () => {
  it('consent拒否: 何も注入せず理由を返す', async () => {
    const { flow, order } = setup({ consent: false });
    const started = await flow.start();
    expect(started.excluded).toBe(false);
    const result = await flow.apply({ sendFeedback: false, panel });
    expect(result).toEqual({ applied: false, reason: '覆われているため中止' });
    expect(order).toEqual(['checkConsent']);
  });

  it('persist失敗: 注入済みで例外が伝播し、後段は止まる', async () => {
    const { flow, order } = setup({ persistThrows: true });
    await flow.start();
    // The transaction is async now (cascade plans hold it open), so the
    // persist failure surfaces as a rejection after the injection.
    await expect(flow.apply({ sendFeedback: false, panel })).rejects.toThrow('write failed');
    expect(order).toEqual(['checkConsent', 'inject', 'historyPush', 'persist']);
  });

  it('部分適用: banner合成＋承認/割当/guest後処理まで順序どおり', async () => {
    const { flow, order } = setup({ summary: { filled: 1, unapplied: 1 } });
    await flow.start();
    // after スナップショットを用意して feedback ありにする（recategorize は同期）。
    flow.recategorize('f-last', 'lastName');
    const result = await flow.apply({ sendFeedback: true, panel });
    expect(result).toMatchObject({
      applied: true,
      summary: { filled: 1, unapplied: 1, total: 2 },
      display: { banner: { kind: 'partial', text: '一部のみ適用（1/2件）' } },
    });
    expect(order).toEqual([
      'checkConsent', 'inject', 'historyPush', 'persist', 'recordCarryover', 'historyStash',
      'feedbackContext', 'openUrl',
      'recordApproval', 'recordAssignment', 'onApplied',
    ]);
  });

  it('undo: applyの履歴を1回だけ戻し、2回目は空', async () => {
    const restore = vi.fn();
    const undo: UndoEntry[] = [
      { fieldId: 'f-last', value: '山田', snapshot: () => '山田', restoreEmpty: restore },
    ];
    const { flow } = setup({ summary: { filled: 1, unapplied: 1 }, undo });
    await flow.start();
    const result = await flow.apply({ sendFeedback: false, panel });
    expect(result).toMatchObject({ applied: true, showChip: true, presentResult: true });
    expect(flow.undoCount).toBe(1);
    const r = flow.undoLast();
    expect(r?.restored).toEqual(['f-last']);
    expect(restore).toHaveBeenCalledOnce();
    expect(flow.undoCount).toBe(0);
    expect(flow.undoLast()).toBeNull();
  });

  it('適用のあと、undo履歴の値コピー（署名と値）を退避口へ流す', async () => {
    const ms: FieldMeta[] = [
      makeMeta({ id: 'f-last', label: '氏名（姓）', name: 'last-name' }),
      makeMeta({ id: 'f-first', label: '氏名（名）', htmlId: 'firstName' }),
    ];
    const stashedCapture: { fieldKey: string; value: string }[][] = [];
    const undo: UndoEntry[] = [
      { fieldId: 'f-last', value: '山田', snapshot: () => '山田', restoreEmpty: () => {} },
      { fieldId: 'f-first', value: '太郎', snapshot: () => '太郎', restoreEmpty: () => {} },
    ];
    const env: FillFlowEnv = {
      classify: async () => ({ items: baseItems(), failureReason: null }),
      checkConsent: () => ({ ok: true as const }),
      injectPlan: () => reportOf(fullSummary(2, 0), undo),
      persistSelection: () => {},
      openUrl: () => {},
      feedbackContext: () => ({ pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' }),
      isExcluded: () => false,
      undoHistory: {
        pushLive: () => {},
        get liveCount(): number { return 0; },
        consumeLive: () => null,
        stash: (entries) => { stashedCapture.push([...entries]); },
      },
    };
    const bundle: FillBundle = {
      input: {
        profiles: [profile1], addresses: [address1],
        metas: ms, metasById: new Map(ms.map((m) => [m.id, m])),
        englishPage: false, canReanalyze: true,
      },
      env,
    };
    const flow = createFillFlow(bundle);
    await flow.start();
    await flow.apply({ sendFeedback: false, panel });
    expect(stashedCapture).toEqual([[
      { fieldKey: 'last-name', value: '山田' },
      { fieldKey: 'firstName', value: '太郎' },
    ]]);
  });

  it('name/htmlIdの無い欄は退避に載せない（再起動後に再解決できない）', async () => {
    const stashedCapture: { fieldKey: string; value: string }[][] = [];
    const ms: FieldMeta[] = [
      makeMeta({ id: 'f-last', label: '氏名（姓）', name: 'last-name' }),
      makeMeta({ id: 'f-anon', label: '署名を持たない欄', name: '', htmlId: '' }),
    ];
    const undo: UndoEntry[] = [
      { fieldId: 'f-last', value: '山田', snapshot: () => '山田', restoreEmpty: () => {} },
      { fieldId: 'f-anon', value: 'x', snapshot: () => 'x', restoreEmpty: () => {} },
    ];
    const env: FillFlowEnv = {
      classify: async () => ({ items: baseItems(), failureReason: null }),
      checkConsent: () => ({ ok: true as const }),
      injectPlan: () => reportOf(fullSummary(2, 0), undo),
      persistSelection: () => {},
      openUrl: () => {},
      feedbackContext: () => ({ pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' }),
      isExcluded: () => false,
      undoHistory: {
        pushLive: () => {},
        get liveCount(): number { return 0; },
        consumeLive: () => null,
        stash: (entries) => { stashedCapture.push([...entries]); },
      },
    };
    const bundle: FillBundle = {
      input: {
        profiles: [profile1], addresses: [address1],
        metas: ms, metasById: new Map(ms.map((m) => [m.id, m])),
        englishPage: false, canReanalyze: true,
      },
      env,
    };
    const flow = createFillFlow(bundle);
    await flow.start();
    await flow.apply({ sendFeedback: false, panel });
    expect(stashedCapture).toEqual([[{ fieldKey: 'last-name', value: '山田' }]]);
  });

  it('undoの実行は履歴を1回だけ消費し、2回目のundoでは何もしない', async () => {
    const undo: UndoEntry[] = [
      { fieldId: 'f-last', value: '山田', snapshot: () => '山田', restoreEmpty: () => {} },
    ];
    const { flow, order } = setup({ undo });
    await flow.start();
    await flow.apply({ sendFeedback: false, panel });
    expect(flow.undoLast()).not.toBeNull();
    // 2回目のundoは履歴なし (one-shot は履歴が担い、退避も一緒に消える)。
    expect(flow.undoLast()).toBeNull();
    expect(order.filter((step) => step === 'historyConsume')).toHaveLength(2);
  });
});

describe('FillFlow apply lock (session-owned)', () => {
  function lockSetup(opts: { rejectInject?: boolean } = {}) {
    const locks: boolean[] = [];
    const lockPanel: SessionPanel = {
      getApplyPoint: () => ({ x: 1, y: 2 }),
      getHost: () => ({}) as Element,
      setApplying: (v) => { locks.push(v); },
    };
    let resolveInject!: (r: FillReport) => void;
    const ms: FieldMeta[] = baseItems().map((i) => i.meta);
    const injected: PlanItem[][] = [];
    const env: FillFlowEnv = {
      classify: async (): Promise<SessionClassifyResult> => ({ items: baseItems(), failureReason: null }),
      checkConsent: () => ({ ok: true as const }),
      injectPlan: (plan) => {
        injected.push(plan);
        if (opts.rejectInject) return Promise.reject(new Error('inject failed'));
        return new Promise<FillReport>((r) => { resolveInject = r; });
      },
      persistSelection: () => {},
      openUrl: () => {},
      feedbackContext: () => ({ pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' }),
      isExcluded: () => false,
      undoHistory: fakeFillUndo(),
    };
    const flow = createFillFlow({
      input: {
        profiles: [profile1], addresses: [address1],
        metas: ms, metasById: new Map(ms.map((m) => [m.id, m])),
        englishPage: false, canReanalyze: true,
      },
      env,
    });
    return { flow, lockPanel, locks, injected, resolveInject: (s: FillSummary) => resolveInject(reportOf(s)) };
  }

  it('refuses a re-entrant apply while a transaction runs (no second inject, silent)', async () => {
    const { flow, lockPanel, locks, injected, resolveInject } = lockSetup();
    await flow.start();
    const first = flow.apply({ sendFeedback: false, panel: lockPanel });
    expect(flow.isApplying).toBe(true);
    // The second call is refused by construction — no reason, no banner.
    await expect(flow.apply({ sendFeedback: false, panel: lockPanel })).resolves.toEqual({ applied: false, ignored: true });
    resolveInject(fullSummary(2, 0));
    await expect(first).resolves.toMatchObject({ applied: true, presentResult: false, showChip: false });
    expect(injected).toHaveLength(1);
    expect(flow.isApplying).toBe(false);
    expect(locks).toEqual([true, false]);
  });

  it('clears the panel lock when the transaction rejects', async () => {
    const { flow, lockPanel, locks } = lockSetup({ rejectInject: true });
    await flow.start();
    await expect(flow.apply({ sendFeedback: false, panel: lockPanel })).rejects.toThrow('inject failed');
    expect(flow.isApplying).toBe(false);
    expect(locks).toEqual([true, false]);
  });

  it('recategorizeAndLearn persists only when remembering', async () => {
    const learned: Array<[string, Category]> = [];
    const { flow, env } = setup();
    env.learnMapping = (fieldId, category) => { learned.push([fieldId, category]); };
    await flow.start();
    const rows = flow.recategorizeAndLearn('f-last', { category: 'firstName', remember: false });
    expect(rows).toHaveLength(2);
    expect(learned).toEqual([]);
    flow.recategorizeAndLearn('f-last', { category: 'firstName', remember: true });
    expect(learned).toEqual([['f-last', 'firstName']]);
  });
});

describe('FillFlow role selection', () => {
  const childProfile: Profile = {
    ...EMPTY_PROFILE, id: 'p-child', label: '児童', lastName: '鈴木', firstName: '一郎',
  };
  const guardianProfile: Profile = {
    ...EMPTY_PROFILE, id: 'p-guardian', label: '保護者', lastName: '田中', firstName: '花子',
  };

  function roleItems(): Item[] {
    return [
      { meta: makeMeta({ id: 'c-last', label: '児童氏名（姓）' }), cls: { category: 'lastName', confidence: 0.9, source: 'rule' }, role: 'child' },
      { meta: makeMeta({ id: 'g-last', label: '保護者氏名（姓）' }), cls: { category: 'lastName', confidence: 0.9, source: 'rule' }, role: 'guardian' },
    ];
  }

  function roleSetup(opts: { initialRoleProfileIds?: { child?: string; guardian?: string; self?: string } } = {}) {
    const injected: PlanItem[][] = [];
    const recorded: PreviewRow[][] = [];
    const ms: FieldMeta[] = roleItems().map((i) => i.meta);
    const env: FillFlowEnv = {
      classify: async (): Promise<SessionClassifyResult> => ({ items: roleItems(), failureReason: null }),
      checkConsent: () => ({ ok: true as const }),
      injectPlan: (plan) => {
        injected.push([...plan]);
        return reportOf(fullSummary(plan.length, 0));
      },
      persistSelection: () => {},
      openUrl: () => {},
      feedbackContext: () => ({ pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' }),
      isExcluded: () => false,
      recordApproval: (rows) => { recorded.push(rows); },
      undoHistory: fakeFillUndo(),
    };
    const bundle: FillBundle = {
      input: {
        profiles: [profile1, childProfile, guardianProfile], addresses: [address1],
        roleProfileIds: opts.initialRoleProfileIds,
        metas: ms, metasById: new Map(ms.map((m) => [m.id, m])),
        englishPage: false, canReanalyze: true,
      },
      env,
    };
    return { flow: createFillFlow(bundle), injected, recorded };
  }

  it('starts on the default profile with no provenance, then a role select re-plans that role only', async () => {
    const { flow, injected } = roleSetup();
    const started = await flow.start();
    if (started.excluded) throw new Error('unexpected exclusion');
    expect(flow.selectedRoleProfileIds).toEqual({});
    for (const r of started.rows) {
      expect('role' in r).toBe(false);
      expect('profileId' in r).toBe(false);
    }
    expect(started.rows.map((r) => r.display)).toEqual(['山田', '山田']);

    const rows = flow.selectRoleProfile('child', 'p-child');
    expect(flow.selectedRoleProfileIds).toEqual({ child: 'p-child' });
    expect(rows.map((r) => r.display)).toEqual(['鈴木', '山田']);
    expect(rows[0]).toMatchObject({ role: 'child', profileId: 'p-child' });
    // 未載の役割は既定プロファイルに倒れる(出どころも既定の id)。
    expect(rows[1]).toMatchObject({ role: 'guardian', profileId: 'p1' });
    // 役割の選択は共通住所に触らない(住所は全役割で同一の方針)。
    expect(flow.selectedAddressId).toBe('a1');
    expect(injected).toEqual([]);
  });

  it('seeds the initial role map from input and applies the merged plan', async () => {
    const { flow, injected } = roleSetup({ initialRoleProfileIds: { child: 'p-child' } });
    await flow.start();
    expect(flow.selectedRoleProfileIds).toEqual({ child: 'p-child' });
    await flow.apply({ sendFeedback: false, panel });
    expect(injected).toHaveLength(1);
    const byId = new Map(injected[0]!.map((p) => [p.fieldId, p]));
    expect(byId.get('c-last')).toMatchObject({ value: '鈴木', profileId: 'p-child' });
    expect(byId.get('g-last')).toMatchObject({ value: '山田' });
  });

  it('clears a role selection back to the default profile with null', async () => {
    const { flow } = roleSetup({ initialRoleProfileIds: { child: 'p-child' } });
    await flow.start();
    const cleared = flow.selectRoleProfile('child', null);
    expect(flow.selectedRoleProfileIds).toEqual({});
    expect(cleared.map((r) => r.display)).toEqual(['山田', '山田']);
    expect('role' in cleared[0]!).toBe(false);
  });

  it('drops a stale role id and falls back to the default profile', async () => {
    const { flow } = roleSetup({ initialRoleProfileIds: { child: 'gone' } });
    const started = await flow.start();
    if (started.excluded) throw new Error('unexpected exclusion');
    expect(started.rows.map((r) => r.display)).toEqual(['山田', '山田']);
  });

  it('records the post-replan rows so the approval matches the applied shape', async () => {
    const { flow, recorded } = roleSetup();
    const started = await flow.start();
    if (started.excluded) throw new Error('unexpected exclusion');
    // preview-bind の既定割当てプローブ相当: start の後に selectRoleProfile で
    // 再計画してから適用する。記録されるのは start 時の行ではなく、適用時に
    // 承認した再計画後の行(出どころ付き)。
    const replanned = flow.selectRoleProfile('child', 'p-child');
    await flow.apply({ sendFeedback: false, panel });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toEqual(replanned);
    expect(recorded[0]!.map((r) => r.display)).toEqual(['鈴木', '山田']);
    expect(recorded[0]![0]).toMatchObject({ role: 'child', profileId: 'p-child' });
  });
});

describe('FillFlow profile selection', () => {
  const profile2: Profile = {
    ...EMPTY_PROFILE, id: 'p2', label: '会社', lastName: '鈴木', firstName: '次郎',
  };

  function captureSetup() {
    const injected: PlanItem[][] = [];
    const recorded: PreviewRow[][] = [];
    const ms: FieldMeta[] = baseItems().map((i) => i.meta);
    const env: FillFlowEnv = {
      classify: async (): Promise<SessionClassifyResult> => ({ items: baseItems(), failureReason: null }),
      checkConsent: () => ({ ok: true as const }),
      injectPlan: (plan) => {
        injected.push([...plan]);
        return reportOf(fullSummary(2, 0));
      },
      persistSelection: () => {},
      openUrl: () => {},
      feedbackContext: () => ({ pageHref: 'https://example.jp/form', provider: 'none', version: '0.0.0-test' }),
      isExcluded: () => false,
      recordApproval: (rows) => { recorded.push(rows); },
      undoHistory: fakeFillUndo(),
    };
    const bundle: FillBundle = {
      input: {
        profiles: [profile1, profile2], addresses: [address1],
        metas: ms, metasById: new Map(ms.map((m) => [m.id, m])),
        englishPage: false, canReanalyze: false,
      },
      env,
    };
    return { flow: createFillFlow(bundle), injected, recorded };
  }

  it('通常の適用: select を変更してから適用すると変更後の plan を注入し、同じ行を記録する', async () => {
    const { flow, injected, recorded } = captureSetup();
    const started = await flow.start();
    if (started.excluded) throw new Error('unexpected exclusion');
    const replanned = flow.selectProfile('p2');
    expect(replanned.map((r) => r.display)).toEqual(['鈴木', '次郎']);
    await flow.apply({ sendFeedback: false, panel });
    const byId = new Map(injected[0]!.map((p) => [p.fieldId, p]));
    expect(byId.get('f-last')!.value).toBe('鈴木');
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toEqual(replanned);
  });
});
