import { describe, expect, it, vi } from 'vitest';
import { startRun, type StartRunDeps } from '../../src/content/start-run';
import { createUndoHistory } from '../../src/undo-history';
import type { ButtonHandle } from '../../src/ui/button';
import type { Address, Profile } from '../../src/core/types';
import { EMPTY_ADDRESS, EMPTY_PROFILE } from '../../src/core/types';
import type { RunStateBundle } from '../../src/content/flow-state';
import type { EgressRow } from '../../src/ai/egress-preview';
import type { EgressDecision } from '../../src/ui/egress-panel';
import type { FieldClassifier } from '../../src/core/classifier';
import type { ApprovalRecord } from '../../src/core/site-approval';
import type { ScannedField } from '../../src/dom/scan-fields';
import type { GuestValues } from '../../src/core/guest';
import { makeMeta } from '../helpers';

// startRun 統合テスト: egress ゲートが見た集合と送信集合の一致を、deps を
// 注入した実連鎖 (prepare → gate → llmSkip → buildRunEnv → session.start →
// runClassifyPipeline → sendSet → classifier.attempt) で貫く。gate 表示と
// 実送信を 1 つの起動段で観測する後継 pin。
//
// gate→send 不変条件は以前、純粋境界ごとに割れた parity テストで守られてい
// た。集約先 (startRun 統合テスト) が各面をどの観測点で引き受けたか:
// - tests/core/send-set.test.ts        → 実送信 = sendSet: classifier.attempt
//   の入力記録が実 wire を観測する (下の it 内の sent)。
// - tests/core/pending-split.test.ts   → ゲート pending 一覧 = 実送信:
//   confirmEgress への rows と sent の一致。unchecked は送信から抜け、taught
//   欄のメタデータはゲートにも LLM にも届かない → 「ゲート判断の分岐」の
//   unchecked 2 件と taught pin。
// - tests/core/classify-once.test.ts   → 1 パス共有・premade の first-class
//   受け渡し: prepare が返した同一 bundle が gate (plan ビュー) と送信経路
//   (premade) の両方に流れる (run-env.test.ts の premade pin と併存)。
// - tests/core/egress-plan.test.ts     → pending / taughtIds /
//   nonConfidentCount の意味: core レベルの純粋境界 pin として残留。
// core 4 件は純粋境界の pin として価値が残るため置き換えではなく併存で、
// 4 箇所に割れた分担を 1 interface で貫く退手的後継がこの統合テスト。

const profile: Profile = {
  ...EMPTY_PROFILE, id: 'p1', label: '自宅', lastName: '山田', firstName: '太郎',
  lastNameKana: 'ヤマダ', firstNameKana: 'タロウ', email: 'taro@example.jp', tel: '09012345678',
};
const address: Address = {
  ...EMPTY_ADDRESS, id: 'a1', label: '自宅', zip: '1000001',
  prefecture: '東京都', city: '千代田区', street: '千代田1-1',
};

function scanned(metas: ReturnType<typeof makeMeta>[]): ScannedField[] {
  return metas.map((meta) => ({
    meta,
    el: { isConnected: true, value: '' } as unknown as HTMLInputElement,
  }));
}

describe('startRun: gate→send 不変条件 (実連鎖)', () => {
  it('ゲートが見た pending だけが LLM に届き、taught 欄のメタデータは送られない', async () => {
    // k-last はルール確信 (姓)、b は未確信 (ゲート対象)、c は未確信かつ
    // taught (学習済み対応付けが llmSkip に入る)。
    const metas = [
      makeMeta({ id: 'k-last', label: '氏名（姓）' }),
      makeMeta({ id: 'b', name: 'b-field' }),
      makeMeta({ id: 'c', name: 'c-field' }),
    ];
    const approval: ApprovalRecord = {
      domain: 'example.jp', signature: 's1', profileId: 'p1', addressId: 'a1', digests: {},
    };
    const state: RunStateBundle = {
      data: { profiles: [profile], addresses: [address] },
      last: {},
      priorApprovals: { 'example.jp': approval },
      assignments: {},
      activeMappings: [{ domain: 'example.jp', fieldKey: 'c-field', category: 'lastName' }],
    };
    // the send-side observation point: the pipeline hands the real send set
    // to classifier.attempt, so recording its input records what crosses.
    const sent: string[][] = [];
    const classifier: FieldClassifier = {
      classify: async (fields) => new Map(fields.map((f) => [f.id, 'unknown' as const])),
      attempt: async (fields) => {
        sent.push(fields.map((f) => f.id));
        return { map: new Map(), failureReason: null };
      },
    };
    const gateViews: EgressRow[][] = [];
    const decision: EgressDecision = { mode: 'ai', send: new Set(['b']) };
    const button = {
      setStatus: vi.fn(),
      showError: vi.fn(),
      setBusy: vi.fn(),
      clearBusy: vi.fn(),
      pulseBusy: vi.fn(),
      reposition: () => {},
      destroy: () => {},
    } as unknown as ButtonHandle;
    const deps: StartRunDeps = {
      guest: () => null,
      carryover: () => ({}),
      setLastFailure: () => {},
      tab: {
        mergeCarryover: () => {},
        consumeGuest: () => {},
        undoHistory: () => createUndoHistory(),
      },
      closePanels: () => {},
      isExcluded: () => false,
      loadState: async () => state,
      getAiStatus: async () => ({ status: 'available', provider: 'openai' }),
      requestDownload: async () => true,
      notifyNoData: () => {},
      scan: () => scanned(metas),
      readEnglishPage: () => false,
      getHref: () => 'https://example.jp/form',
      getVersion: () => '0.0.0-test',
      confirmEgress: async (rows) => {
        gateViews.push(rows);
        return decision;
      },
      makeClassifier: () => classifier,
    };

    const run = await startRun(document.body, button, deps);

    expect(run).not.toBeNull();
    // ゲートの pending 一覧: 確信欄と taught 欄は載らない (taught meta は
    // ゲートにも LLM にも届かない)。
    expect(gateViews).toHaveLength(1);
    expect(gateViews[0]!.map((r) => r.id)).toEqual(['b']);
    // 実送信集合 = ゲートが承認した集合 (同一 pass の sendSet が決める)。
    expect(sent).toEqual([['b']]);
    // taught id は llmSkip に乗り、送信に含まれない。
    expect(run!.llmSkip).toContain('c');
    expect(run!.llmSkip).not.toContain('b');
    // 実連鎖の成果物: セッションが開始し、承認記録が起動段で解決済み。
    expect(run!.started.excluded).toBe(false);
    // The union's excluded arm has no rows: assert on the started arm only
    // through the narrowing guard (same pattern as fill-flow-session).
    if (!run!.started.excluded) expect(run!.started.rows.length).toBeGreaterThan(0);
    expect(run!.priorApproval).toBe(approval);
    expect(run!.effectiveClassifier).not.toBeNull();
    expect(button.setStatus).toHaveBeenCalled();
    expect(button.showError).not.toHaveBeenCalled();
  });
});

// --- 起動段の分岐単体テスト -------------------------------------------------
// AI 無効・readiness 打ち切り・guest 解決・割当て・download・SPA 遷移・失敗表
// 示を、deps モックで起動段 1 段として検証する。URL はすべて getHref port 経
// 由の遅延読みで、起動時に固定しないことが分岐テストで守られる。

function baseState(over: Partial<RunStateBundle> = {}): RunStateBundle {
  return {
    data: { profiles: [profile], addresses: [address] },
    last: {},
    priorApprovals: {},
    assignments: {},
    activeMappings: [],
    ...over,
  };
}

function baseButton(): ButtonHandle {
  return {
    setStatus: vi.fn(),
    showError: vi.fn(),
    setBusy: vi.fn(),
    clearBusy: vi.fn(),
    pulseBusy: vi.fn(),
    reposition: () => {},
    destroy: () => {},
  } as unknown as ButtonHandle;
}

// 既定は AI 無効 (unavailable) の起動: classifier を作らず gate も開かない。
function baseDeps(over: Partial<StartRunDeps> = {}, state: RunStateBundle = baseState()): StartRunDeps {
  return {
    guest: () => null,
    carryover: () => ({}),
    tab: {
      mergeCarryover: () => {},
      consumeGuest: () => {},
      undoHistory: () => createUndoHistory(),
    },
    setLastFailure: () => {},
    closePanels: () => {},
    isExcluded: () => false,
    loadState: async () => state,
    getAiStatus: async () => ({ status: 'unavailable', provider: 'none' }),
    requestDownload: async () => true,
    notifyNoData: () => {},
    scan: () => [],
    readEnglishPage: () => false,
    getHref: () => 'https://example.jp/form',
    getVersion: () => '0.0.0-test',
    confirmEgress: async () => ({ mode: 'rule-only' }),
    makeClassifier: () => newFakeClassifier(),
    ...over,
  };
}

function newFakeClassifier(): FieldClassifier {
  return {
    classify: async (fields) => new Map(fields.map((f) => [f.id, 'unknown' as const])),
    attempt: async () => ({ map: new Map(), failureReason: null }),
  };
}

describe('startRun: 起動段の分岐', () => {
  it('AI 無効では classifier を作らず rule-only で起動する', async () => {
    // 未確信欄があっても gate は開かない (gate は classifier がある時だけ)。
    const metas = [makeMeta({ id: 'b', name: 'b-field' })];
    const makeClassifier = vi.fn(() => {
      throw new Error('classifier should not be created');
    });
    const confirmEgress = vi.fn(async (): Promise<EgressDecision> => ({ mode: 'rule-only' }));
    const button = baseButton();
    const run = await startRun(document.body, button, baseDeps({
      makeClassifier: makeClassifier as unknown as () => FieldClassifier,
      confirmEgress,
      scan: () => scanned(metas),
    }));
    expect(run).not.toBeNull();
    expect(makeClassifier).not.toHaveBeenCalled();
    expect(confirmEgress).not.toHaveBeenCalled();
    expect(run!.effectiveClassifier).toBeNull();
    expect(run!.bundle.input.canReanalyze).toBe(false);
    expect(run!.started.excluded).toBe(false);
    // status は button に反映される。
    expect(button.setStatus).toHaveBeenCalledWith({ status: 'unavailable', provider: 'none' });
    expect(button.showError).not.toHaveBeenCalled();
  });

  it('保存データもゲストも無ければ起動せず設定案内を出す', async () => {
    const notifyNoData = vi.fn();
    const scan = vi.fn(() => scanned([makeMeta({ id: 'b', name: 'b-field' })]));
    const run = await startRun(document.body, baseButton(), baseDeps({
      loadState: async () => baseState({ data: { profiles: [], addresses: [] } }),
      notifyNoData,
      scan,
      getAiStatus: async () => {
        throw new Error('status should not be read');
      },
    }));
    // readiness 打ち切り: scan も status 読みも起きない。
    expect(run).toBeNull();
    expect(notifyNoData).toHaveBeenCalledTimes(1);
    expect(scan).not.toHaveBeenCalled();
  });

  it('ゲストがいれば保存データ無しでも起動し、stored と混ぜない', async () => {
    const guest: GuestValues = { profile: { lastName: '客' }, address: { zip: '1500001' } };
    const consumeGuest = vi.fn();
    const run = await startRun(document.body, baseButton(), baseDeps({
      loadState: async () => baseState({
        data: { profiles: [], addresses: [] },
        // 割当てが残っていても guest の起動では使わない。
        assignments: { 'example.jp': 'p1' },
      }),
      guest: () => guest,
      tab: { mergeCarryover: () => {}, consumeGuest, undoHistory: () => createUndoHistory() },
      scan: () => scanned([makeMeta({ id: 'b', name: 'b-field' })]),
    }));
    expect(run).not.toBeNull();
    // guest が stored を置き換える (ゲスト id の単一 profile/address)。
    expect(run!.bundle.input.profiles).toHaveLength(1);
    expect(run!.bundle.input.profiles[0]!.id).toBe('guest');
    expect(run!.bundle.input.profiles[0]!.lastName).toBe('客');
    expect(run!.bundle.input.addresses[0]!.zip).toBe('1500001');
    expect(run!.bundle.input.assignedProfileId).toBeNull();
    // 消費は apply 後 (onApplied) で、起動では消さない。
    expect(consumeGuest).not.toHaveBeenCalled();
  });

  it('ゲストは guest 解決の時点で一度だけ読み、snapshot を使い続ける', async () => {
    const guest: GuestValues = { profile: { lastName: '客' }, address: {} };
    const guestReader = vi.fn(() => guest);
    const run = await startRun(document.body, baseButton(), baseDeps({
      guest: guestReader,
      scan: () => scanned([makeMeta({ id: 'b', name: 'b-field' })]),
    }));
    expect(run).not.toBeNull();
    // readiness は ready データで短絡するため、読みは guest 解決の 1 回だけ。
    // 以後の overlay はこの snapshot で、後発の guest 変更は反映しない。
    expect(guestReader).toHaveBeenCalledTimes(1);
    expect(run!.bundle.input.profiles[0]!.lastName).toBe('客');
    expect(run!.bundle.input.profiles[0]!.id).toBe('guest');
  });

  it('割当て済みプロファイルが先頭候補になり初期選択になる', async () => {
    const p2: Profile = { ...EMPTY_PROFILE, id: 'p2', label: '勤務先' };
    const run = await startRun(document.body, baseButton(), baseDeps({
      loadState: async () => baseState({
        data: { profiles: [profile, p2], addresses: [address] },
        assignments: { 'example.jp': 'p2' },
      }),
      scan: () => scanned([makeMeta({ id: 'b', name: 'b-field' })]),
    }));
    expect(run).not.toBeNull();
    expect(run!.bundle.input.assignedProfileId).toBe('p2');
    expect(run!.bundle.input.profiles[0]!.id).toBe('p2');
    expect(run!.session.selectedProfileId).toBe('p2');
  });

  it('download は起動を待たせない (未解決でも起動は完走する)', async () => {
    const requestDownload = vi.fn(() => new Promise<boolean>(() => {}));
    const confirmEgress = vi.fn(async (): Promise<EgressDecision> => ({ mode: 'rule-only' }));
    const run = await startRun(document.body, baseButton(), baseDeps({
      getAiStatus: async () => ({ status: 'downloadable', provider: 'built-in' }),
      requestDownload,
      // downloadable は available ではない: classifier を作らず gate も開かない。
      confirmEgress,
      scan: () => scanned([makeMeta({ id: 'b', name: 'b-field' })]),
    }));
    expect(run).not.toBeNull();
    // download 起動は fire-and-forget: 未解決でも起動は完走する。
    expect(requestDownload).toHaveBeenCalledTimes(1);
    expect(run!.effectiveClassifier).toBeNull();
    expect(run!.bundle.input.canReanalyze).toBe(false);
    expect(confirmEgress).not.toHaveBeenCalled();
  });

  it('起動中の SPA 遷移で承認と taughtKeys が呼出時点の host を使う', async () => {
    // priorApproval の読み (最初の getHref) は遷移前、taughtKeys の読み
    // (status 取得の await の後) は遷移後になる。
    let navigated = false;
    const approval: ApprovalRecord = {
      domain: 'after.example', signature: 's1', profileId: 'p1', addressId: 'a1', digests: {},
    };
    const run = await startRun(document.body, baseButton(), baseDeps({
      getAiStatus: async () => {
        navigated = true;
        return { status: 'unavailable', provider: 'none' };
      },
      getHref: () => (navigated ? 'https://after.example/form' : 'https://before.example/form'),
      loadState: async () => baseState({
        priorApprovals: { 'after.example': approval },
        activeMappings: [{ domain: 'after.example', fieldKey: 'b-field', category: 'lastName' }],
      }),
      scan: () => scanned([makeMeta({ id: 'b', name: 'b-field' })]),
    }));
    expect(run).not.toBeNull();
    // 遷移前に読んだ承認は before host では解決しない。
    expect(run!.priorApproval).toBeNull();
    // 遷移後に読んだ taughtKeys: after host の対応付けが llmSkip に乗る。
    expect(run!.llmSkip).toContain('b');
  });

  it('起動後の href 変化を env の遅延読みが追う', async () => {
    let href = 'https://before.example/form';
    const metas = [makeMeta({ id: 'm1', name: 'mail-field', label: 'メール', type: 'email' })];
    const run = await startRun(document.body, baseButton(), baseDeps({
      getHref: () => href,
      loadState: async () => baseState({
        activeMappings: [{ domain: 'after.example', fieldKey: 'mail-field', category: 'tel1' }],
      }),
      scan: () => scanned(metas),
    }));
    expect(run).not.toBeNull();
    // 起動完了後に SPA 遷移する。
    href = 'https://after.example/other';
    // feedbackContext は呼出時点の href を読む (構築時 snapshot を閉じない)。
    expect(run!.bundle.env.feedbackContext().pageHref).toBe('https://after.example/other');
    // classify も呼出時点の host で mapping を当てる: after 側の対応付けが
    // 当たるのは readHost が遷移後の host を返した証拠。
    const res = await run!.bundle.env.classify(metas, {});
    expect(res.items[0]!.cls.category).toBe('tel1');
  });

  it('分類失敗の理由を button に表示し tabMemory に記録する', async () => {
    const metas = [makeMeta({ id: 'b', name: 'b-field' })];
    const attempt = vi.fn(async () => ({ map: new Map(), failureReason: 'network' }));
    const classifier: FieldClassifier = {
      classify: async (fields) => new Map(fields.map((f) => [f.id, 'unknown' as const])),
      attempt,
    };
    const setLastFailure = vi.fn();
    const showError = vi.fn();
    const button = {
      setStatus: vi.fn(),
      showError,
      setBusy: vi.fn(),
      clearBusy: vi.fn(),
      pulseBusy: vi.fn(),
      reposition: () => {},
      destroy: () => {},
    } as unknown as ButtonHandle;
    const run = await startRun(document.body, button, baseDeps({
      getAiStatus: async () => ({ status: 'available', provider: 'openai' }),
      makeClassifier: () => classifier,
      scan: () => scanned(metas),
      confirmEgress: async () => ({ mode: 'ai', send: new Set(['b']) }),
      setLastFailure,
    }));
    expect(run).not.toBeNull();
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(setLastFailure).toHaveBeenCalledWith('network');
    // transient 表示: 再試行可能な失敗は起動直後に理由が見える。
    expect(showError).toHaveBeenCalledTimes(1);
    expect(showError.mock.calls[0]![0]).toMatchObject({ kind: 'transient' });
  });
});

describe('startRun: ゲート判断の分岐', () => {
  it('ゲートで rule-only を選ぶと classifier を外し LLM を呼ばない', async () => {
    const order: string[] = [];
    const metas = [makeMeta({ id: 'b', name: 'b-field' })];
    const attempt = vi.fn(async () => ({ map: new Map(), failureReason: null }));
    const classifier: FieldClassifier = {
      classify: async (fields) => new Map(fields.map((f) => [f.id, 'unknown' as const])),
      attempt,
    };
    const run = await startRun(document.body, baseButton(), baseDeps({
      getAiStatus: async () => ({ status: 'available', provider: 'openai' }),
      makeClassifier: () => classifier,
      scan: () => scanned(metas),
      closePanels: () => { order.push('closePanels'); },
      confirmEgress: async () => {
        order.push('confirmEgress');
        return { mode: 'rule-only' };
      },
      setLastFailure: () => { order.push('setLastFailure'); },
    }));
    expect(run).not.toBeNull();
    // closePanels は egress ダイアログの直前 (panel 隅調整の順序)。
    expect(order).toEqual(['closePanels', 'confirmEgress', 'setLastFailure']);
    // rule-only: classifier は外れ、attempt は走らない。再分析もできない。
    expect(run!.effectiveClassifier).toBeNull();
    expect(run!.bundle.input.canReanalyze).toBe(false);
    expect(attempt).not.toHaveBeenCalled();
    expect(await run!.session.reanalyze()).toBeNull();
  });

  it('ゲートで外した欄は実送信から抜け、taught 欄と合わせて skip に乗る', async () => {
    const metas = [
      makeMeta({ id: 'b1', name: 'b1-field' }),
      makeMeta({ id: 'b2', name: 'b2-field' }),
      // c は未確信かつ taught (学習済み対応付け)。
      makeMeta({ id: 'c', name: 'c-field' }),
    ];
    const sent: string[][] = [];
    const classifier: FieldClassifier = {
      classify: async (fields) => new Map(fields.map((f) => [f.id, 'unknown' as const])),
      attempt: async (fields) => {
        sent.push(fields.map((f) => f.id));
        return { map: new Map(), failureReason: null };
      },
    };
    const gateViews: EgressRow[][] = [];
    const run = await startRun(document.body, baseButton(), baseDeps({
      getAiStatus: async () => ({ status: 'available', provider: 'openai' }),
      makeClassifier: () => classifier,
      loadState: async () => baseState({
        activeMappings: [{ domain: 'example.jp', fieldKey: 'c-field', category: 'lastName' }],
      }),
      scan: () => scanned(metas),
      confirmEgress: async (rows) => {
        gateViews.push(rows);
        return { mode: 'ai', send: new Set(['b1']) };
      },
    }));
    expect(run).not.toBeNull();
    // ゲートには taught を除いた pending (b1・b2) が載る。
    expect(gateViews[0]!.map((r) => r.id)).toEqual(['b1', 'b2']);
    // 実送信は承認した b1 だけ: unchecked の b2 は送信から抜け、taught の c
    // のメタデータは LLM に届かない。
    expect(sent).toEqual([['b1']]);
    expect(run!.llmSkip).toContain('b2');
    expect(run!.llmSkip).toContain('c');
    // 1 欄でも送るので classifier は生きたまま。
    expect(run!.effectiveClassifier).not.toBeNull();
  });

  it('ゲートで全欄を外すと classifier が外れ LLM を呼ばない', async () => {
    const metas = [
      makeMeta({ id: 'b1', name: 'b1-field' }),
      makeMeta({ id: 'b2', name: 'b2-field' }),
    ];
    const attempt = vi.fn(async () => ({ map: new Map(), failureReason: null }));
    const classifier: FieldClassifier = {
      classify: async (fields) => new Map(fields.map((f) => [f.id, 'unknown' as const])),
      attempt,
    };
    const run = await startRun(document.body, baseButton(), baseDeps({
      getAiStatus: async () => ({ status: 'available', provider: 'openai' }),
      makeClassifier: () => classifier,
      scan: () => scanned(metas),
      confirmEgress: async () => ({ mode: 'ai', send: new Set<string>() }),
    }));
    expect(run).not.toBeNull();
    // skip が全 non-confident 欄を覆う: attempt 自体が走らない。
    expect(run!.llmSkip).toContain('b1');
    expect(run!.llmSkip).toContain('b2');
    expect(run!.effectiveClassifier).toBeNull();
    expect(attempt).not.toHaveBeenCalled();
  });
});

describe('startRun: 実行段階の進捗表示', () => {
  it('AI確認→送信確認→分類の順に段階を更新する (文言の sniff なし)', async () => {
    const metas = [makeMeta({ id: 'b', name: 'b-field' })];
    const stages: string[] = [];
    const attempt = vi.fn(async () => ({ map: new Map(), failureReason: null }));
    const classifier: FieldClassifier = {
      classify: async (fields) => new Map(fields.map((f) => [f.id, 'unknown' as const])),
      attempt,
    };
    const button = {
      setStatus: vi.fn(),
      showError: vi.fn(),
      setBusy: vi.fn((stage: string) => { stages.push(stage); }),
      clearBusy: vi.fn(),
      pulseBusy: vi.fn(),
      reposition: () => {},
      destroy: () => {},
    } as unknown as ButtonHandle;
    const run = await startRun(document.body, button, baseDeps({
      getAiStatus: async () => ({ status: 'available', provider: 'openai' }),
      makeClassifier: () => classifier,
      scan: () => scanned(metas),
      confirmEgress: async () => ({ mode: 'ai', send: new Set(['b']) }),
    }));
    expect(run).not.toBeNull();
    // preparing は guardedRun 側の所有: startRun は分類以降の段階だけを更新する。
    expect(stages).toEqual(['egress', 'classify']);
  });

  it('readiness 打ち切りでは段階を更新しない', async () => {
    const setBusy = vi.fn();
    const button = {
      setStatus: vi.fn(),
      showError: vi.fn(),
      setBusy,
      clearBusy: vi.fn(),
      pulseBusy: vi.fn(),
      reposition: () => {},
      destroy: () => {},
    } as unknown as ButtonHandle;
    const run = await startRun(document.body, button, baseDeps({
      loadState: async () => baseState({ data: { profiles: [], addresses: [] } }),
    }));
    expect(run).toBeNull();
    expect(setBusy).not.toHaveBeenCalled();
  });
});
