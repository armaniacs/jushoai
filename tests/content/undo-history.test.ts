import { describe, expect, it, vi } from 'vitest';
import { createUndoHistory } from '../../src/undo-history';
import type { UndoStashPayload } from '../../src/undo-stash';
import type { UndoEntry } from '../../src/dom/fill-plan';

// Lifetime pins for the undo history: one-history replacement, the
// reachable-backing-vs-mirror truth table, one-shot live consume (which
// drops the stash with it), and host filtering. Moved here from tab-scope:
// the memory owns the rules now, the tab only holds the instance.
describe('undoHistory stash: value copies and restore', () => {
  const entries = [{ fieldKey: 'last-name', value: '山田' }];

  // 退避口のフェイク: 実装は背景 (service worker) への丸投げで、このテストは
  // owner 側の規約 (host 一致・ミラー・1履歴) を pin する。
  function fakeBacking() {
    let stored: UndoStashPayload | null = null;
    return {
      put: vi.fn((payload: UndoStashPayload) => { stored = payload; }),
      peek: vi.fn(async () => (stored ? { ...stored, entries: [...stored.entries] } : null)),
      clear: vi.fn(() => { stored = null; }),
    };
  }

  it('stashは退避口へ値コピーを載せる（closureや参照は渡らない）', () => {
    const backing = fakeBacking();
    const history = createUndoHistory(backing);
    history.stash(entries, 'example.jp');
    expect(backing.put).toHaveBeenCalledWith({ host: 'example.jp', entries });
  });

  it('restoreStashedは退避口から読み、hostが一致しなければnull', async () => {
    const backing = fakeBacking();
    const history = createUndoHistory(backing);
    history.stash(entries, 'example.jp');
    expect(await history.restoreStashed('other.example.jp')).toBeNull();
    expect(await history.restoreStashed('example.jp')).toEqual(entries);
  });

  it('上限: 2回目のstashで1履歴が置き換わる', async () => {
    const history = createUndoHistory(fakeBacking());
    history.stash(entries, 'example.jp');
    history.stash([{ fieldKey: 'last-name', value: '鈴木' }], 'example.jp');
    expect(await history.restoreStashed('example.jp')).toEqual([{ fieldKey: 'last-name', value: '鈴木' }]);
  });

  it('退避口が読めなくても同一起動内ではミラーに落ちる', async () => {
    // 背景が読めない (SW が wake できない・送信が失敗した) 際も、同じ起動内の
    // undo はミラーで届く。退避口が「空」と答えた場合はそれが真実 (タブ閉じ・
    // 消費済み) なのでミラーには落とさない。再起動後はミラーが空なので null。
    const backing = fakeBacking();
    const history = createUndoHistory(backing);
    history.stash(entries, 'example.jp');
    backing.peek.mockRejectedValue(new Error('sw asleep'));
    expect(await history.restoreStashed('example.jp')).toEqual(entries);
    expect(await history.restoreStashed('other.example.jp')).toBeNull();
  });

  it('dropは退避口とミラーの両方を消す', async () => {
    const backing = fakeBacking();
    const history = createUndoHistory(backing);
    history.stash(entries, 'example.jp');
    history.drop();
    expect(backing.clear).toHaveBeenCalledOnce();
    backing.peek.mockResolvedValue({ host: 'example.jp', entries });
    // 退避口から読めてもミラーが空なら出さない (消費済み)。
    expect(await history.restoreStashed('example.jp')).toBeNull();
  });

  it('退避口なしでも1履歴だけミラーに載る（既定はタブ内メモリ）', async () => {
    const history = createUndoHistory();
    history.stash(entries, 'example.jp');
    history.stash([{ fieldKey: 'tel', value: '0312345678' }], 'example.jp');
    expect(await history.restoreStashed('example.jp'))
      .toEqual([{ fieldKey: 'tel', value: '0312345678' }]);
    history.drop();
    expect(await history.restoreStashed('example.jp')).toBeNull();
  });

  it('dropはliveも一緒に消す（片方だけ残さない）', async () => {
    // one-shot の片割れ: live だけ残ると次の起動で「戻せる」が残り、
    // stash だけ残ると「履歴なし」の表示と矛盾する。drop は両方消す。
    const history = createUndoHistory();
    const live: UndoEntry[] = [
      { fieldId: 'f-last', value: '山田', snapshot: () => '山田', restoreEmpty: () => {} },
    ];
    history.pushLive(live);
    history.stash([{ fieldKey: 'last-name', value: '山田' }], 'example.jp');
    history.drop();
    expect(history.liveCount).toBe(0);
    expect(history.consumeLive()).toBeNull();
    expect(await history.restoreStashed('example.jp')).toBeNull();
  });
});

describe('undoHistory live entries: one-shot consume', () => {
  const liveEntry = (fieldId: string, value: string): UndoEntry => ({
    fieldId, value, snapshot: () => value, restoreEmpty: () => {},
  });

  it('pushLiveが最新の1履歴に置き換わり、liveCountが数える', () => {
    const history = createUndoHistory();
    expect(history.liveCount).toBe(0);
    history.pushLive([liveEntry('f-last', '山田')]);
    expect(history.liveCount).toBe(1);
    history.pushLive([liveEntry('f-last', '山田'), liveEntry('f-first', '太郎')]);
    expect(history.liveCount).toBe(2);
  });

  it('consumeLiveは1回だけ戻し、退避も一緒に消す', async () => {
    const history = createUndoHistory();
    history.pushLive([liveEntry('f-last', '山田')]);
    history.stash([{ fieldKey: 'last-name', value: '山田' }], 'example.jp');
    const report = history.consumeLive();
    expect(report?.restored).toEqual(['f-last']);
    expect(history.liveCount).toBe(0);
    // 2回目は空 — 退避も一緒に消えている。
    expect(history.consumeLive()).toBeNull();
    expect(await history.restoreStashed('example.jp')).toBeNull();
  });

  it('live が空の consumeLive は null（退避には触らない）', async () => {
    const history = createUndoHistory();
    history.stash([{ fieldKey: 'last-name', value: '山田' }], 'example.jp');
    expect(history.consumeLive()).toBeNull();
    expect(await history.restoreStashed('example.jp')).toEqual([{ fieldKey: 'last-name', value: '山田' }]);
  });
});
