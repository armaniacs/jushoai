import { afterEach, describe, expect, it, vi } from 'vitest';
import { fillField } from '../../src/dom/fill';
import { fillPlan, targetsFromControls } from '../../src/dom/fill-plan';
import { scanFields } from '../../src/dom/scan-fields';
import { createTabScopeMemory } from '../../src/content/tab-scope';
import { createBackgroundUndoStash, restoreStashedUndoChip } from '../../src/content/undo-restore';
import { serializeUndoEntries } from '../../src/undo-stash';
import { showUndoChip, type UndoChipHandle } from '../../src/ui/undo-chip';
import type { PlanItem } from '../../src/core/planner';

// 再読み込み (content script の再起動) を挟んでも undo が届くことの統合検証。
// 本物の経路に近い形でつなぐ: 実 fillPlan が作った履歴 → 実 serialize → 実
// 背景 (実ストア + 実リスナ) → 実 backing の peek → 実復元 → 実チップ →
// 実 undoFill。フェイクは chrome のトランスポート (sender.tab と onMessage
// の配線) だけ。タブを閉じたら消える・別タブに漏れないことも同じ配線で pin する。

type Listener = (
  msg: unknown,
  sender: { id?: string; tab?: { id?: number } },
  sendResponse: (res: unknown) => void,
) => boolean;

const listeners: Listener[] = [];
const tabRemovedCbs: Array<(tabId: number) => void> = [];
let loaded = false;
let savedListener: Listener | null = null;

const wireTabId = 7;

async function setupBackground(): Promise<void> {
  listeners.length = 0;
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'ext-id',
      onMessage: { addListener: (fn: Listener) => { listeners.push(fn); } },
      onInstalled: { addListener: () => {} },
      // 送信はすべて実リスナへ回す。tabId は wireTabId 固定 (同じタブの再起動想定)。
      sendMessage: (msg: unknown) => new Promise<unknown>((resolve) => {
        listeners[0]!(msg, { id: 'ext-id', tab: { id: wireTabId } }, (res) => resolve(res));
      }),
    },
    tabs: { onRemoved: { addListener: (cb: (tabId: number) => void) => { tabRemovedCbs.push(cb); } } },
    contextMenus: {
      create: () => {},
      removeAll: (cb: () => void) => cb(),
      onClicked: { addListener: () => {} },
    },
    storage: {
      local: { get: async () => ({}), set: async () => {} },
      onChanged: { addListener: () => {} },
    },
  });
  vi.stubGlobal('defineBackground', (fn: () => void) => fn());
  if (!loaded) {
    await import('../../src/entrypoints/background');
    loaded = true;
    savedListener = listeners[0] ?? null;
  }
  // モジュールは一度しか読まれない: リスナ登録は定義時の一回きりなので、
  // 以降のテストでは保存した実リスナを同じ配線に戻す。
  if (savedListener) listeners.push(savedListener);
  // closed shadow root はテストから覗けない: 実チップの中身 (元に戻すボタン) を
  // 探すテストだけ attachShadow を open に差し替える (実装経路は変わらない)。
  const attach = HTMLElement.prototype.attachShadow;
  vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (this: HTMLElement) {
    return attach.call(this, { mode: 'open' });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

const inputHtml = (name: string): string => `<input name="${name}" type="text">`;

const planFor = (metas: ReturnType<typeof scanFields>[number]['meta'][], values: string[]): PlanItem[] =>
  metas.map((meta, i) => ({
    fieldId: meta.id,
    category: i === 0 ? 'lastName' : i === 1 ? 'tel1' : 'zip1',
    source: 'rule' as const,
    value: values[i]!,
    display: values[i]!,
    status: 'ok' as const,
  }));

function fillAll(values: string[]) {
  const fields = scanFields(document.body);
  const metas = fields.map((f) => f.meta);
  const targets = targetsFromControls(
    new Map(fields.map((f) => [f.meta.id, { el: f.el, radioInputs: f.radioInputs }])),
    fillField,
  );
  const report = fillPlan(planFor(metas, values), targets);
  return { report, metas };
}

function stashOf(report: ReturnType<typeof fillPlan>, metas: ReturnType<typeof scanFields>[number]['meta'][]) {
  const mem = createTabScopeMemory(createBackgroundUndoStash());
  mem.stashUndo(serializeUndoEntries(report.undo, new Map(metas.map((meta) => [meta.id, meta]))), 'example.jp');
  return mem;
}

describe('再読み込み後もundoが届く（タブメモリ退避の統合）', () => {
  it('注入→退避→再起動→復元→チップのundoで欄が空状態に戻る', async () => {
    await setupBackground();
    document.body.innerHTML = `<form>${inputHtml('last-name')}${inputHtml('tel1')}${inputHtml('zip1')}</form>`;

    // --- 1回目の content script コンテキスト: 適用と退避 ---
    const { report, metas } = fillAll(['山田', '0312345678', '1000001']);
    expect(report.summary.filled).toBe(3);
    expect((document.querySelector('input[name="last-name"]') as HTMLInputElement).value).toBe('山田');
    stashOf(report, metas);

    // --- 再起動: JS コンテキストの作り直し (新しい tabMemory と backing)。
    // ページの DOM は再読み込み後も存続する (bfcache 復元などで値も残る)。---
    let chipHandle: UndoChipHandle | null = null;
    await restoreStashedUndoChip({
      peek: (host) => createTabScopeMemory(createBackgroundUndoStash()).restoreUndo(host),
      host: () => 'example.jp',
      isExcluded: () => false,
      consume: () => {},
      showChip: (actions) => { chipHandle = showUndoChip(actions); },
      scan: () => scanFields(document.body),
      fill: fillField,
    });
    expect(chipHandle).not.toBeNull();

    // --- チップの undo 入口から実行 ---
    // チップのホストはバナー側のマウントフック属性を持たない。この配線には
    // バナーがいないので、属性探索は 0 件であること自体が新不変条件の pin。
    expect(document.querySelectorAll('[data-jushoai]')).toHaveLength(0);
    // チップの中身は直接ホストを経由して探す (attachShadow は open に差し替え済み)。
    const chipHost = document.body.lastElementChild as HTMLElement;
    const chipButton = [...(chipHost.shadowRoot?.querySelectorAll('button') ?? [])]
      .find((b) => b.textContent === '元に戻す');
    expect(chipButton).toBeDefined();
    chipButton!.click();
    expect((document.querySelector('input[name="last-name"]') as HTMLInputElement).value).toBe('');
    expect((document.querySelector('input[name="tel1"]') as HTMLInputElement).value).toBe('');
    expect((document.querySelector('input[name="zip1"]') as HTMLInputElement).value).toBe('');
  });

  it('undoの実行後に履歴は消費され、次の再起動でチップは出ない', async () => {
    await setupBackground();
    document.body.innerHTML = `<form>${inputHtml('last-name')}</form>`;
    const { report, metas } = fillAll(['山田']);
    stashOf(report, metas);

    const mem2 = createTabScopeMemory(createBackgroundUndoStash());
    let chipActions: { onUndo(): { restored: number; skipped: number; unresolved: number } | null } | null = null;
    await restoreStashedUndoChip({
      peek: (host) => mem2.restoreUndo(host),
      host: () => 'example.jp',
      isExcluded: () => false,
      consume: () => { mem2.dropUndo(); },
      showChip: (actions) => { chipActions = actions; },
      scan: () => scanFields(document.body),
      fill: fillField,
    });
    expect(chipActions).not.toBeNull();
    chipActions!.onUndo();

    // 履歴は消費済み: 再起動してもチップは出ない。
    expect(await mem2.restoreUndo('example.jp')).toBeNull();
    let shownAgain = false;
    await restoreStashedUndoChip({
      peek: (host) => createTabScopeMemory(createBackgroundUndoStash()).restoreUndo(host),
      host: () => 'example.jp',
      isExcluded: () => false,
      consume: () => {},
      showChip: () => { shownAgain = true; },
      scan: () => scanFields(document.body),
      fill: fillField,
    });
    expect(shownAgain).toBe(false);
  });

  it('消えた欄は取り消せないと報告し、残った欄だけ戻る', async () => {
    await setupBackground();
    document.body.innerHTML = `<form>${inputHtml('last-name')}${inputHtml('tel1')}</form>`;
    const { report, metas } = fillAll(['山田', '0312345678']);
    stashOf(report, metas);
    // 再読み込み後に tel1 の欄がページから消えている。
    (document.querySelector('input[name="tel1"]') as HTMLInputElement).remove();

    let undoOutcome: { restored: number; skipped: number; unresolved: number } | null = null;
    await restoreStashedUndoChip({
      peek: (host) => createTabScopeMemory(createBackgroundUndoStash()).restoreUndo(host),
      host: () => 'example.jp',
      isExcluded: () => false,
      consume: () => {},
      showChip: (actions) => { undoOutcome = actions.onUndo(); },
      scan: () => scanFields(document.body),
      fill: fillField,
    });
    expect(undoOutcome).toEqual({ restored: 1, skipped: 0, unresolved: 1 });
    expect((document.querySelector('input[name="last-name"]') as HTMLInputElement).value).toBe('');
  });

  it('別タブの履歴は漏れない（タブスコープの規約）', async () => {
    await setupBackground();
    document.body.innerHTML = `<form>${inputHtml('last-name')}</form>`;
    const { report, metas } = fillAll(['山田']);
    const mem1 = stashOf(report, metas);

    // タブ B (別の tabId) から同じサイトを開いても履歴は見えない。
    listeners[0]!(
      { type: 'jushoai-undo-stash-peek' },
      { id: 'ext-id', tab: { id: 99 } },
      (res) => { expect(res).toEqual({ ok: true, payload: null }); },
    );
    // タブ A には残っている。
    expect(await mem1.restoreUndo('example.jp')).not.toBeNull();
  });

  it('タブを閉じたら退避も消える', async () => {
    await setupBackground();
    document.body.innerHTML = `<form>${inputHtml('last-name')}</form>`;
    const { report, metas } = fillAll(['山田']);
    const mem1 = stashOf(report, metas);
    expect(await mem1.restoreUndo('example.jp')).not.toBeNull();

    // タブ A を閉じる: 背景の tabs.onRemoved が退避を落とす。
    for (const cb of tabRemovedCbs) cb(wireTabId);
    expect(await mem1.restoreUndo('example.jp')).toBeNull();
  });
});
