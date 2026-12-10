import { describe, expect, it, vi } from 'vitest';
import { buildPlan } from '../../src/core/planner';
import type { PlanItem } from '../../src/core/planner';
import type { Address, FieldMeta, Profile, RunContext } from '../../src/core/types';
import { EMPTY_ADDRESS, EMPTY_PROFILE } from '../../src/core/types';
import type { FieldClassifier } from '../../src/core/classifier';
import { assembleFillSession, type FillSessionPorts, type FillSessionSnapshot } from '../../src/content/fill-session';
import { createFillFlow } from '../../src/content/fill-flow';
import type { SessionPanel } from '../../src/content/fill-types';
import type { ApprovalRecord } from '../../src/core/site-approval';
import { makeMeta } from '../helpers';

// assembleFillSession の等価テスト。注入面は「startRun が解決した値 (snapshot)」と
// 「副作用口 (ports)」の 2 つに分かれている: ports に現れるのは副作用口だけで、起
// 動段が自前で解決する値 (profiles・metas・englishPage 等) は snapshot 側に乗る。
// fixture 要件 (tel3分割・zip2分割・fullName2欄・入力済み混在・呼び順・遅延読
// み) を固定する。tel/zip/fullName は同一ラベル + 同一 nearby の exact-size
// グループで refine 分割される (SPLIT_POLICIES の label 系)。

const TEL_LABEL = '電話番号';
const ZIP_LABEL = '郵便番号';
const NAME_LABEL = '氏名';

function fixtureMetas(): FieldMeta[] {
  return [
    makeMeta({ id: 't1', label: TEL_LABEL, type: 'tel' }),
    makeMeta({ id: 't2', label: TEL_LABEL, type: 'tel' }),
    makeMeta({ id: 't3', label: TEL_LABEL, type: 'tel' }),
    makeMeta({ id: 'z1', label: ZIP_LABEL, type: 'text' }),
    makeMeta({ id: 'z2', label: ZIP_LABEL, type: 'text' }),
    makeMeta({ id: 'n1', label: NAME_LABEL, type: 'text' }),
    makeMeta({ id: 'n2', label: NAME_LABEL, type: 'text' }),
  ];
}

const profile: Profile = {
  ...EMPTY_PROFILE, id: 'p1', label: '自宅', lastName: '山田', firstName: '太郎',
  lastNameKana: 'ヤマダ', firstNameKana: 'タロウ', email: 'taro@example.jp', tel: '09012345678',
};
const address: Address = {
  ...EMPTY_ADDRESS, id: 'a1', label: '自宅', zip: '1000001',
  prefecture: '東京都', city: '千代田区', street: '千代田1-1',
};

import type { GuestValues } from '../../src/core/guest';

const guestValues: GuestValues = { profile: { lastName: '客' }, address: {} };

const panel: SessionPanel = { getApplyPoint: () => ({ x: 1, y: 2 }), getHost: () => ({}) as Element, setApplying: () => {} };

function fakeControl(value = '') {
  return { el: { isConnected: true, value } as unknown as HTMLInputElement };
}

// assembleFillSession の inject 配線 (targetsFromControls + fillPlan) を固定するための
// fill。setter discipline 自体は dom/fill の責務なのでここでは値代入のみ。
function fakeFillField(el: unknown, value: string): void {
  (el as { value: string }).value = value;
}

// 適用経路に入るテストだけが観測用に上書きする同意語彙の既定。
const consentOk = (): { ok: true } => ({ ok: true });

const emptyRun: RunContext = {
  ruled: [], unconfident: [], pending: [], taughtIds: new Set<string>(), nonConfidentCount: 0,
};

function makeSnapshot(over: Partial<FillSessionSnapshot> = {}): FillSessionSnapshot {
  const metas = over.metas ?? fixtureMetas();
  return {
    profiles: [profile],
    addresses: [address],
    assignedProfileId: null,
    carryover: {},
    metas,
    englishPage: false,
    run: emptyRun,
    activeMappings: [],
    effectiveClassifier: null,
    activeGuest: null,
    controlsById: new Map(metas.map((m) => [m.id, fakeControl()])),
    pageHref: 'https://example.jp/form',
    host: 'example.jp',
    provider: 'none',
    version: '0.0.0-test',
    ...over,
  };
}

function makePorts(over: Partial<FillSessionPorts> = {}): FillSessionPorts {
  return { isExcluded: () => false, ...over };
}

describe('assembleFillSession: fixture 等価 (tel3・zip2・fullName2)', () => {
  it('classify が refine 分割と等価 (tel1/2/3・zip1/2・lastName/firstName)', async () => {
    const metas = fixtureMetas();
    const { bundle } = assembleFillSession(makeSnapshot({ metas }), makePorts({ checkConsent: consentOk }));
    // classifier 無し (rule-only) の起動は再分析できない: 派生値の導出 pin。
    expect(bundle.input.canReanalyze).toBe(false);
    const res = await bundle.env.classify(metas, {});
    expect(res.items.map((i) => i.meta.id)).toEqual(['t1', 't2', 't3', 'z1', 'z2', 'n1', 'n2']);
    expect(res.items.map((i) => i.cls.category)).toEqual([
      'tel1', 'tel2', 'tel3', 'zip1', 'zip2', 'lastName', 'firstName',
    ]);
  });

  it('input が解決済み session 値と等価 (profile/address・carryover・run パススルー・派生値の導出)', async () => {
    const metas = fixtureMetas();
    const carryover = { '触れた欄': '値' };
    const run: RunContext = {
      ruled: [], unconfident: [], pending: [], taughtIds: new Set<string>(), nonConfidentCount: 0,
    };
    const classifier: FieldClassifier = {
      classify: async (fields) => new Map(fields.map((f) => [f.id, 'unknown' as const])),
      attempt: async () => ({ map: new Map(), failureReason: null }),
    };
    const { bundle } = assembleFillSession(
      makeSnapshot({
        profiles: [profile], addresses: [address],
        lastProfileId: 'p1', lastAddressId: 'a1',
        carryover, metas, run, effectiveClassifier: classifier,
      }),
      makePorts({ checkConsent: consentOk }),
    );
    expect(bundle.input.profiles).toEqual([profile]);
    expect(bundle.input.addresses).toEqual([address]);
    expect(bundle.input.carryover).toBe(carryover);
    expect(bundle.input.metas).toBe(metas);
    // metasById は input に載らない派生値: metas から assembleFillSession が導出する。
    expect(bundle.input.metasById.get('t1')).toBe(metas[0]);
    expect(bundle.input.metasById.get('n2')).toBe(metas[6]);
    // canReanalyze も派生: classifier がいれば再分析できる。
    expect(bundle.input.canReanalyze).toBe(true);
    expect(bundle.input.englishPage).toBe(false);
    expect(bundle.input.run).toBe(run);
    expect(bundle.input.assignedProfileId).toBeNull();
    // premade パススルー: opts.run が classify に届く (first-class 継承)。
    const res = await bundle.env.classify(metas, { run });
    expect(res.failureReason).toBeNull();
  });
});

describe('assembleFillSession: 入力済み混在', () => {
  it('入力済み欄は already-filled で残し他は filled', async () => {
    const metas = fixtureMetas();
    const { bundle } = assembleFillSession(
      makeSnapshot({
        metas,
        // z1 だけ入力済み (値を保持): 注入せず already-filled。
        controlsById: new Map(metas.map((m) => [m.id, fakeControl(m.id === 'z1' ? '100' : '')])),
      }),
      makePorts({ fillField: fakeFillField, checkConsent: consentOk }),
    );
    const res = await bundle.env.classify(metas, {});
    const plan = buildPlan(res.items, { profile, address });
    expect(plan.length).toBe(7);
    const report = await bundle.env.injectPlan(plan);
    expect(report.byId.get('z1')).toBe('already-filled');
    for (const id of ['t1', 't2', 't3', 'z2', 'n1', 'n2']) {
      expect(report.byId.get(id)).toBe('filled');
    }
  });
});

describe('assembleFillSession: 連動 select の待ち', () => {
  it('値入りのまま不一致の子 select は待ち seam を呼ばずに失敗する', async () => {
    // 実 select 要素で組む: targetsFromControls が select にだけ生やす
    // liveOptions を通じて待ちの実挙動が乗る。子は描画済みだが期待値
    // (千代田区) を含まない: 待ちに意味のない形。
    const head = document.createElement('select');
    head.innerHTML = '<option value="">選んでください</option><option value="東京都">東京都</option>';
    const child = document.createElement('select');
    child.innerHTML = '<option value="">選んでください</option><option value="大阪市">大阪市</option>';
    // targetsFromControls の connected は el.isConnected を読むため DOM に繋ぐ。
    document.body.append(head, child);
    const wait = vi.fn(async () => true);
    const { bundle } = assembleFillSession(
      makeSnapshot({
        controlsById: new Map([
          ['head', { el: head }],
          ['child', { el: child }],
        ]),
      }),
      makePorts({ fillField: fakeFillField, checkConsent: consentOk, cascade: { wait } }),
    );
    const plan: PlanItem[] = [
      { fieldId: 'head', category: 'prefecture', value: '東京都', display: '東京都', source: 'rule', status: 'ok' },
      {
        fieldId: 'child', category: 'city', value: '千代田区', display: '千代田区',
        source: 'rule', status: 'cascade-wait', cascadeGroup: 0, cascadeOf: 'head',
      },
    ];
    const report = await bundle.env.injectPlan(plan);
    expect(report.byId.get('head')).toBe('filled');
    expect(report.byId.get('child')).toBe('cascade-mismatch');
    expect(wait).not.toHaveBeenCalled();
    expect(child.value).toBe('');
    head.remove();
    child.remove();
  });
});

describe('assembleFillSession: 呼び順', () => {
  it('apply 取引が consent→inject→persist→carryover→feedback→承認/割当/guest の順', async () => {
    const order: string[] = [];
    const metas = fixtureMetas();
    const { bundle } = assembleFillSession(
      makeSnapshot({ metas, activeGuest: guestValues }),
      makePorts({
        checkConsent: () => { order.push('checkConsent'); return { ok: true as const }; },
        fillField: fakeFillField,
        persist: (what, write) => { order.push(`persist:${what}`); void write(); },
        storage: {
          saveLastUsed: async () => { order.push('persist-selection'); },
          upsertApproval: async () => { order.push('recordApproval'); },
          upsertAssignment: async () => { order.push('recordAssignment'); },
        },
        tab: {
          mergeCarryover: () => { order.push('recordCarryover'); },
          consumeGuest: () => { order.push('onApplied'); },
        },
        openUrl: () => { order.push('openUrl'); },
      }),
    );
    // feedbackContext は assembleFillSession の純粋組み立てなので順序観測用に巻く。
    const innerFeedback = bundle.env.feedbackContext;
    bundle.env.feedbackContext = () => { order.push('feedbackContext'); return innerFeedback(); };
    const innerInject = bundle.env.injectPlan;
    bundle.env.injectPlan = (plan) => { order.push('inject'); return innerInject(plan); };

    const flow = createFillFlow(bundle);
    const started = await flow.start();
    expect(started.excluded).toBe(false);
    // after スナップショットを用意して feedback ありにする (fill-flow と同型)。
    flow.recategorize('n1', 'lastName');
    const result = await flow.apply({ sendFeedback: true, panel });
    expect(result.applied).toBe(true);
    expect(order).toEqual([
      'checkConsent', 'inject',
      'persist:最終使用状態', 'persist-selection',
      'recordCarryover', 'feedbackContext', 'openUrl',
      'persist:サイトごとの承認', 'recordApproval',
      'persist:サイトごとの割当て', 'recordAssignment',
      'onApplied',
    ]);
  });

  it('onApplied は snapshot した guest だけを消費する', async () => {
    const consumed: unknown[] = [];
    const guest = guestValues;
    const { bundle } = assembleFillSession(
      makeSnapshot({ activeGuest: guest }),
      makePorts({ tab: { consumeGuest: (snapshot) => { consumed.push(snapshot); } } }),
    );
    bundle.env.onApplied?.();
    expect(consumed).toEqual([guest]);
  });
});

describe('assembleFillSession: 副作用口の既定', () => {
  it('url 口が未指定なら input の構築時 snapshot に落ちる', async () => {
    const writes: Array<() => Promise<void>> = [];
    let assignedHost: string | undefined;
    const { bundle } = assembleFillSession(
      makeSnapshot({
        pageHref: 'https://example.jp/form',
        host: 'example.jp',
        provider: 'openai',
        version: '0.0.0-test',
      }),
      makePorts({
        persist: (_what, write) => { writes.push(write); },
        storage: { upsertAssignment: async (host) => { assignedHost = host; } },
      }),
    );
    expect(bundle.env.feedbackContext()).toEqual({
      pageHref: 'https://example.jp/form',
      provider: 'openai',
      version: '0.0.0-test',
    });
    bundle.env.recordAssignment!('p1');
    await writes[0]!();
    expect(assignedHost).toBe('example.jp');
  });
});

describe('assembleFillSession: 遅延読み (旧 feedbackCtx と等価)', () => {
  // 旧実装は location.href を呼出時に読む遅延クロージャだった。preview
  // 表示中の SPA 遷移でも呼出時点の href/host が使われることを固定する。
  it('feedbackContext・承認・割当・classify が呼出時点の href/host を使う', async () => {
    const { hostOf } = await import('../../src/core/domain-mapping');
    let currentHref = 'https://before.example/form';
    const metas = [
      makeMeta({ id: 'm1', label: 'メール', type: 'email', name: 'mail-field' }),
    ];
    const writes: Array<() => Promise<void>> = [];
    let approvedDomain: string | undefined;
    let assignedHost: string | undefined;
    const { bundle } = assembleFillSession(
      makeSnapshot({
        metas,
        activeMappings: [
          { domain: 'after.example', fieldKey: 'mail-field', category: 'tel1' },
        ],
        pageHref: 'https://before.example/form',
        host: 'before.example',
      }),
      makePorts({
        url: { href: () => currentHref, host: () => hostOf(currentHref) },
        persist: (_what, write) => { writes.push(write); },
        storage: {
          upsertApproval: async (record) => { approvedDomain = record.domain; },
          upsertAssignment: async (host) => { assignedHost = host; },
        },
      }),
    );
    // preview 表示中の SPA 遷移を再現: 組み立て後に href が変わる。
    // 遷移前は after 側の mapping が当たらない (rule 分類のまま)。
    expect((await bundle.env.classify(metas, {})).items[0]!.cls.category).not.toBe('tel1');
    currentHref = 'https://after.example/other';
    expect(bundle.env.feedbackContext().pageHref).toBe('https://after.example/other');
    // classify は呼出時点の host で mapping を当てる (after 側が勝つ)。
    const res = await bundle.env.classify(metas, {});
    expect(res.items[0]!.cls.category).toBe('tel1');
    bundle.env.recordApproval!([]);
    await writes[0]!();
    expect(approvedDomain).toBe('after.example');
    bundle.env.recordAssignment!('p1');
    await writes[1]!();
    expect(assignedHost).toBe('after.example');
  });

  it('learnMapping が呼出時点の host で署名→分類の対を書き、署名なしは書かない', async () => {
    const { hostOf } = await import('../../src/core/domain-mapping');
    let currentHref = 'https://before.example/form';
    const metas = [
      makeMeta({ id: 'm1', label: 'メール', type: 'email', name: 'mail-field' }),
      makeMeta({ id: 'm2', label: '署名なし' }),
    ];
    const writes: Array<() => Promise<void>> = [];
    const written: Array<{ domain: string; fieldKey: string; category: string }> = [];
    const { bundle } = assembleFillSession(
      makeSnapshot({
        metas,
        pageHref: 'https://before.example/form',
        host: 'before.example',
      }),
      makePorts({
        url: { href: () => currentHref, host: () => hostOf(currentHref) },
        persist: (_what, write) => { writes.push(write); },
        storage: { upsertMapping: async (e) => { written.push(e); } },
      }),
    );
    // preview 表示中の SPA 遷移を再現: 組み立て後に href が変わる。
    currentHref = 'https://after.example/other';
    bundle.env.learnMapping?.('m1', 'tel1');
    bundle.env.learnMapping?.('m2', 'firstName');
    await writes[0]!();
    await writes[1]!();
    // 署名を持つ欄だけが呼出時点の host で残り、署名なしは書かない。
    expect(written).toEqual([{ domain: 'after.example', fieldKey: 'mail-field', category: 'tel1' }]);
  });
});

describe('assembleFillSession: session assembly', () => {
  it('creates the session from the bundle and records the live selection', async () => {
    const approvals: ApprovalRecord[] = [];
    const writes: Array<() => Promise<void>> = [];
    const { session } = assembleFillSession(
      makeSnapshot({}),
      makePorts({
        checkConsent: () => ({ ok: true }),
        persist: (_what, write) => { writes.push(write); },
        storage: {
          saveLastUsed: async () => {},
          upsertApproval: async (r) => { approvals.push(r); },
          upsertAssignment: async () => {},
        },
      }),
    );
    const started = await session.start();
    expect(started.excluded).toBe(false);
    await session.apply({ sendFeedback: false, panel });
    for (const write of writes) await write();
    // The approval ledger reads the session's live selection at apply time —
    // the assembly closes the session over the bundle, no holder in between.
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({ domain: 'example.jp', profileId: 'p1', addressId: 'a1' });
  });
});
