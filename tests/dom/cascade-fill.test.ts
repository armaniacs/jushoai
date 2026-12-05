import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  DEFAULT_CASCADE_WAIT, fillPlan, fillPlanCascade, targetsFromControls, undoFill,
  type FillTarget,
} from '../../src/dom/fill-plan';
import type { PlanItem } from '../../src/core/planner';
import type { SelectOption } from '../../src/core/types';
import { fillField } from '../../src/dom/fill';

beforeEach(() => {
  document.body.innerHTML = `
    <select id="head"><option value="">選んでください</option><option value="東京都">東京都</option></select>
    <select id="child"><option value="">選んでください</option></select>
    <select id="grand"><option value="">選んでください</option></select>`;
});

afterEach(() => {
  document.body.innerHTML = '';
});

const ok = (fieldId: string, category: PlanItem['category'], value: string): PlanItem => ({
  fieldId, category, value, display: value, source: 'rule', status: 'ok',
});

const step = (
  fieldId: string, category: PlanItem['category'], value: string,
  cascadeOf: string, cascadeGroup = 0,
): PlanItem => ({
  fieldId, category, value, display: value, source: 'rule',
  status: 'cascade-wait', cascadeGroup, cascadeOf,
});

const targets = () => targetsFromControls(
  new Map(['head', 'child', 'grand'].map((id) => [id, { el: document.getElementById(id)! as HTMLSelectElement }])),
  fillField,
);

const byId = (plan: PlanItem[], report: Awaited<ReturnType<typeof fillPlanCascade>>) =>
  Object.fromEntries(plan.map((p) => [p.fieldId, report.byId.get(p.fieldId)]));

// A select target whose option list the test rewrites in place: the live read
// is counted, so the wait-start pins can show one read and no polling. The
// fill is a recorder — the native-setter discipline is fill's own test's job.
const scriptedSelect = (initial: SelectOption[]) => {
  let current = initial;
  const liveOptions = vi.fn(() => current);
  const filled: string[] = [];
  const target: FillTarget = {
    get connected() { return true; },
    get empty() { return filled.length === 0; },
    liveOptions,
    fill: (v) => { filled.push(v); },
    snapshot: () => filled[filled.length - 1] ?? '',
    restoreEmpty: () => { filled.length = 0; },
  };
  return {
    target,
    reads: () => liveOptions.mock.calls.length,
    render: (next: SelectOption[]) => { current = next; },
    value: () => filled[filled.length - 1] ?? '',
  };
};

// A wait seam that simulates the page's ajax: the response lands between the
// snapshot and the first poll, so the fake renders the options and resolves.
const ajaxSeam = (render: () => void) => {
  const wait = vi.fn(async () => {
    render();
    return true;
  });
  return wait;
};

// A head row whose sync outcome is a by-design skip: the chain below it must
// stop without waiting (the dom tests build PlanItems directly, so the dead
// head is expressed through its status, not through option matching).
const dead = (fieldId: string, category: PlanItem['category'], value: string): PlanItem => ({
  fieldId, category, value, display: value, source: 'rule', status: 'warn-no-option',
});

describe('fillPlanCascade', () => {
  it('fills a child whose options are already present without waiting', async () => {
    const wait = vi.fn(async () => true);
    document.getElementById('child')!.innerHTML =
      '<option value="">選んでください</option><option value="千代田区">千代田区</option>';
    const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
    const report = await fillPlanCascade(plan, targets(), { wait });
    expect(byId(plan, report)).toEqual({ head: 'filled', child: 'filled' });
    expect((document.getElementById('child') as HTMLSelectElement).value).toBe('千代田区');
    expect(wait).not.toHaveBeenCalled();
    expect(report.summary.filled).toBe(2);
  });

  it('waits for the parent-rendered options, then fills the matched value', async () => {
    const render = () => {
      document.getElementById('child')!.innerHTML =
        '<option value="">選んでください</option><option value="千代田区">千代田区</option>';
    };
    const wait = ajaxSeam(render);
    // The ajax has not landed when the continuation starts: the child still
    // rests on its placeholder, so the wait must be consulted.
    const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
    const report = await fillPlanCascade(plan, targets(), { wait });
    expect(byId(plan, report)).toEqual({ head: 'filled', child: 'filled' });
    expect((document.getElementById('child') as HTMLSelectElement).value).toBe('千代田区');
    expect(wait).toHaveBeenCalledOnce();
    expect(report.undo).toHaveLength(2);
  });

  it('resolves a chain in order: parent then child then grandchild', async () => {
    const render = () => {
      document.getElementById('child')!.innerHTML =
        '<option value="">選んでください</option><option value="千代田区">千代田区</option>';
      document.getElementById('grand')!.innerHTML =
        '<option value="">選んでください</option><option value="日比谷">都立日比谷高校</option>';
    };
    const plan = [
      ok('head', 'prefecture', '東京都'),
      step('child', 'city', '千代田区', 'head'),
      step('grand', 'school', '都立日比谷高校', 'child'),
    ];
    const report = await fillPlanCascade(plan, targets(), { wait: ajaxSeam(render) });
    expect(byId(plan, report)).toEqual({ head: 'filled', child: 'filled', grand: 'filled' });
    expect((document.getElementById('grand') as HTMLSelectElement).value).toBe('日比谷');
    expect(report.undo).toHaveLength(3);
  });

  it('marks the child cascade-timeout and leaves the select untouched when options never appear', async () => {
    const wait = vi.fn(async () => false);
    const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
    const report = await fillPlanCascade(plan, targets(), { wait });
    expect(byId(plan, report)).toEqual({ head: 'filled', child: 'cascade-timeout' });
    expect((document.getElementById('child') as HTMLSelectElement).value).toBe('');
    expect(report.summary.filled).toBe(1);
    // A timeout never enters the undo history: nothing was filled.
    expect(report.undo).toHaveLength(1);
  });

  it('stops the chain without waiting when the predecessor did not fill', async () => {
    const wait = vi.fn(async () => true);
    const plan = [dead('head', 'prefecture', '海の都'), step('child', 'city', '千代田区', 'head'), step('grand', 'school', '都立日比谷高校', 'child')];
    const report = await fillPlanCascade(plan, targets(), { wait });
    expect(byId(plan, report)).toEqual({ head: 'skipped-status', child: 'no-option', grand: 'no-option' });
    expect(wait).not.toHaveBeenCalled();
    expect((document.getElementById('child') as HTMLSelectElement).value).toBe('');
  });

  it('continues the chain when the user already chose the parent (already-filled)', async () => {
    const wait = vi.fn(async () => true);
    (document.getElementById('head') as HTMLSelectElement).value = '東京都';
    document.getElementById('child')!.innerHTML =
      '<option value="">選んでください</option><option value="千代田区">千代田区</option>';
    const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
    const report = await fillPlanCascade(plan, targets(), { wait });
    expect(byId(plan, report)).toEqual({ head: 'already-filled', child: 'filled' });
    expect((document.getElementById('child') as HTMLSelectElement).value).toBe('千代田区');
  });

  it('never overwrites a child the user already chose', async () => {
    document.getElementById('child')!.innerHTML =
      '<option value="">選んでください</option><option value="中央区">中央区</option><option value="千代田区">千代田区</option>';
    (document.getElementById('child') as HTMLSelectElement).value = '中央区';
    const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
    const report = await fillPlanCascade(plan, targets(), { wait: ajaxSeam(() => {}) });
    expect(byId(plan, report)).toEqual({ head: 'filled', child: 'already-filled' });
    expect((document.getElementById('child') as HTMLSelectElement).value).toBe('中央区');
  });

  it('fails a child whose rendered options hold no expected one, reading once and never waiting', async () => {
    const wait = vi.fn(async () => true);
    // 待ち開始時点で子の選択肢が描画済みだが、期待値 (千代田区) はこの描画に
    // 現れない。planner が計画時に warn-no-option に落とすのと同じ形なので、
    // 待ちに意味はない。
    const child = scriptedSelect([{ value: '', text: '選んでください' }, { value: '大阪市', text: '大阪市' }]);
    const head = scriptedSelect([{ value: '', text: '選んでください' }, { value: '東京都', text: '東京都' }]);
    const t = new Map([['head', head.target], ['child', child.target]]);
    const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
    const report = await fillPlanCascade(plan, t, { wait });
    expect(byId(plan, report)).toEqual({ head: 'filled', child: 'cascade-mismatch' });
    expect(wait).not.toHaveBeenCalled();
    // 開始時の 1 読みで判定が終わる: polling の追加読みは起きない。
    expect(child.reads()).toBe(1);
    expect(child.value()).toBe('');
    expect(report.summary.byResult['cascade-mismatch']).toBe(1);
  });

  it('keeps the bounded wait when the rendered options are only the manual-choice codes', async () => {
    const wait = vi.fn(async () => false);
    // 海外/その他 (特殊コード) だけが並んだ描画は不一致の確定ではない:
    // planner が特殊コードを候補外に置くのと同じで、待ち側の判定からも外す。
    const child = scriptedSelect([
      { value: '', text: '選んでください' },
      { value: '48', text: '海外（日本人学校・在外教育施設）' },
      { value: '99', text: 'その他（２段目も選択してください）' },
    ]);
    const head = scriptedSelect([{ value: '', text: '選んでください' }, { value: '東京都', text: '東京都' }]);
    const t = new Map([['head', head.target], ['child', child.target]]);
    const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
    const report = await fillPlanCascade(plan, t, { wait });
    expect(byId(plan, report)).toEqual({ head: 'filled', child: 'cascade-timeout' });
    expect(wait).toHaveBeenCalledOnce();
    expect(child.value()).toBe('');
  });

  it('keeps two chains independent: a failing chain never touches the other', async () => {
    document.body.innerHTML = `
      <select id="a1"><option value="">選んでください</option><option value="東京都">東京都</option></select>
      <select id="a2"><option value="">選んでください</option></select>
      <select id="b1"><option value="">選んでください</option><option value="埼玉県">埼玉県</option></select>
      <select id="b2"><option value="">選んでください</option></select>`;
    const t = targetsFromControls(
      new Map(['a1', 'a2', 'b1', 'b2'].map((id) => [id, { el: document.getElementById(id)! as HTMLSelectElement }])),
      fillField,
    );
    const renderB = () => {
      document.getElementById('b2')!.innerHTML =
        '<option value="">選んでください</option><option value="さいたま市">さいたま市</option>';
    };
    const plan = [
      dead('a1', 'prefecture', '海の都'), step('a2', 'city', '千代田区', 'a1'),
      ok('b1', 'prefecture', '埼玉県'), step('b2', 'city', 'さいたま市', 'b1'),
    ];
    const report = await fillPlanCascade(plan, t, { wait: ajaxSeam(renderB) });
    expect(byId(plan, report)).toEqual({
      a1: 'skipped-status', a2: 'no-option', b1: 'filled', b2: 'filled',
    });
    expect((document.getElementById('b2') as HTMLSelectElement).value).toBe('さいたま市');
  });

  it('records the continuation fills in the undo history and restores them', async () => {
    document.getElementById('child')!.innerHTML =
      '<option value="">選んでください</option><option value="千代田区">千代田区</option>';
    const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
    const report = await fillPlanCascade(plan, targets(), { wait: ajaxSeam(() => {}) });
    undoFill(report.undo);
    expect((document.getElementById('head') as HTMLSelectElement).value).toBe('');
    expect((document.getElementById('child') as HTMLSelectElement).value).toBe('');
  });

  it('reports detached when the child left the DOM', async () => {
    document.getElementById('child')!.innerHTML =
      '<option value="">選んでください</option><option value="千代田区">千代田区</option>';
    // Capture the element in the target closures before removing it, the way
    // a page that swaps its form between plan and apply detaches the node.
    const t = targets();
    document.getElementById('child')!.remove();
    const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
    const report = await fillPlanCascade(plan, t, { wait: ajaxSeam(() => {}) });
    expect(byId(plan, report)).toEqual({ head: 'filled', child: 'detached' });
  });
});

describe('fillPlan without the continuation', () => {
  it('reports the wait rows as cascade-wait and fills nothing', () => {
    const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
    const report = fillPlan(plan, targets());
    expect(byId(plan, report)).toEqual({ head: 'filled', child: 'cascade-wait' });
    expect((document.getElementById('child') as HTMLSelectElement).value).toBe('');
  });
});

describe('DEFAULT_CASCADE_WAIT', () => {
  it('resolves true on the first poll whose options differ from the snapshot', async () => {
    vi.useFakeTimers();
    try {
      const before = [{ value: '', text: '選んでください' }];
      let current = before;
      const read = vi.fn(() => current);
      const p = DEFAULT_CASCADE_WAIT(read, before, 10_000);
      current = [...before, { value: '千代田区', text: '千代田区' }];
      await vi.advanceTimersByTimeAsync(200);
      await expect(p).resolves.toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('resolves false when the bound elapses with unchanged options', async () => {
    vi.useFakeTimers();
    try {
      const before = [{ value: '', text: '選んでください' }];
      const read = vi.fn(() => before);
      const p = DEFAULT_CASCADE_WAIT(read, before, 10_000);
      await vi.advanceTimersByTimeAsync(10_000);
      await expect(p).resolves.toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops polling after resolving (the interval is cleared)', async () => {
    vi.useFakeTimers();
    try {
      const before = [{ value: '', text: '選んでください' }];
      const read = vi.fn(() => before);
      const p = DEFAULT_CASCADE_WAIT(read, before, 400);
      await vi.advanceTimersByTimeAsync(400);
      await expect(p).resolves.toBe(false);
      const calls = read.mock.calls.length;
      await vi.advanceTimersByTimeAsync(1_000);
      expect(read.mock.calls.length).toBe(calls);
    } finally {
      vi.useRealTimers();
    }
  });
});

// The production wiring: fillPlanCascade with no injected seam runs the
// bounded poll. The three wait-start shapes pin the same verdicts the
// planner makes at plan time — mismatched-and-rendered fails without the
// poll, an empty child keeps the bounded wait either way.
describe('fillPlanCascade with the default wait', () => {
  const placeholder = { value: '', text: '選んでください' };
  const tokyo = { value: '東京都', text: '東京都' };
  const chiyoda = { value: '千代田区', text: '千代田区' };
  const osaka = { value: '大阪市', text: '大阪市' };

  const chain = (head: ReturnType<typeof scriptedSelect>, child: ReturnType<typeof scriptedSelect>) =>
    new Map([['head', head.target], ['child', child.target]]);

  it('fails a populated mismatched child without ever starting the poll', async () => {
    vi.useFakeTimers();
    try {
      // 待ちに入るとタイマーを進めるまで解決しない。進めずに解決するのは、
      // 待ちが始まっていないことの証拠になる。
      const child = scriptedSelect([placeholder, osaka]);
      const head = scriptedSelect([placeholder, tokyo]);
      const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
      const report = await fillPlanCascade(plan, chain(head, child));
      expect(byId(plan, report)).toEqual({ head: 'filled', child: 'cascade-mismatch' });
      expect(child.reads()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('fills a child whose options land while the default poll waits', async () => {
    vi.useFakeTimers();
    try {
      const child = scriptedSelect([placeholder]);
      const head = scriptedSelect([placeholder, tokyo]);
      const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
      const p = fillPlanCascade(plan, chain(head, child));
      // 待ち開始後に ajax 応答が選択肢を描画する (jsdom に ajax は無い)。
      child.render([placeholder, chiyoda]);
      await vi.advanceTimersByTimeAsync(200);
      const report = await p;
      expect(byId(plan, report)).toEqual({ head: 'filled', child: 'filled' });
      expect(child.value()).toBe('千代田区');
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports cascade-timeout when the bound elapses with the child still empty', async () => {
    vi.useFakeTimers();
    try {
      const child = scriptedSelect([placeholder]);
      const head = scriptedSelect([placeholder, tokyo]);
      const plan = [ok('head', 'prefecture', '東京都'), step('child', 'city', '千代田区', 'head')];
      const p = fillPlanCascade(plan, chain(head, child));
      await vi.advanceTimersByTimeAsync(10_000);
      const report = await p;
      expect(byId(plan, report)).toEqual({ head: 'filled', child: 'cascade-timeout' });
      expect(child.value()).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });
});
