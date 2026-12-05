import { describe, it, expect, vi, afterEach } from 'vitest';
import { createTabScopeMemory } from '../../src/content/tab-scope';
import type { GuestValues } from '../../src/core/guest';
import type { UndoStashPayload } from '../../src/undo-stash';

// the tab-scoped memory owner. The one-shot guest, the
// wizard carryover and the last AI failure used to live as three
// closure variables in content.ts main() with their lifetime rules scattered
// across comments and the FillFlow env callbacks. These tests pin the owner's
// peek/set/merge/consume surface and the rules that must keep holding: the
// one-shot consumption keyed by the run's snapshot, the replace-on-merge
// carryover (a run-start snapshot stays at its build-time value), and that
// nothing ever leaves the tab's memory. undo 履歴の退避は 4 つ目の持ち物で、
// 値コピーを退避口 (再起動をまたぐ背景側の保管) に載せ、復元は host 一致の
// ときだけ返す。退避口が読めない同一起動内ではミラーに落ちる。

const guest: GuestValues = {
  profile: { lastName: '山田', firstName: '太郎' },
  address: { zip: '1000001', prefecture: '東京都' },
};
const otherGuest: GuestValues = {
  profile: { lastName: '鈴木' },
  address: {},
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('guest: one-shot set/consume', () => {
  it('peeks null until the guest panel sets a decision', () => {
    const mem = createTabScopeMemory();
    expect(mem.guest()).toBeNull();
    mem.setGuest(guest);
    expect(mem.guest()).toEqual(guest);
  });

  it('setGuest replaces the previous decision', () => {
    const mem = createTabScopeMemory();
    mem.setGuest(guest);
    mem.setGuest(otherGuest);
    expect(mem.guest()).toEqual(otherGuest);
  });

  it('the apply of a guest run consumes the snapshot it overlaid', () => {
    const mem = createTabScopeMemory();
    mem.setGuest(guest);
    // The run snapshots at bundle-build time; its apply consumes that
    // snapshot — the slot is empty afterwards (one-shot).
    const activeGuest = mem.guest();
    mem.consumeGuest(activeGuest);
    expect(mem.guest()).toBeNull();
  });

  it('a non-guest run never clears a guest set after its snapshot', () => {
    // The run snapshotted null; the guest lands while it is in flight; its
    // apply must not wipe the new guest (the snapshot stays authoritative).
    const mem = createTabScopeMemory();
    const activeGuest = mem.guest();
    mem.setGuest(guest);
    mem.consumeGuest(activeGuest);
    expect(mem.guest()).toEqual(guest);
  });

  it('stays consumed until the panel sets a new decision (one-shot)', () => {
    const mem = createTabScopeMemory();
    mem.setGuest(guest);
    const activeGuest = mem.guest();
    mem.consumeGuest(activeGuest);
    // A later apply (no guest snapshot left) cannot resurrect anything.
    mem.consumeGuest(mem.guest());
    expect(mem.guest()).toBeNull();
  });

  it('the run-side snapshot survives later owner writes', () => {
    // activeGuest keeps the run-start meaning: a guest set or consumed while
    // the run is in flight never changes what that run overlays.
    const mem = createTabScopeMemory();
    mem.setGuest(guest);
    const activeGuest = mem.guest();
    mem.setGuest(otherGuest);
    mem.consumeGuest(otherGuest);
    expect(activeGuest).toEqual(guest);
  });
});

describe('carryover: merge/peek', () => {
  it('peeks empty until an apply records entries', () => {
    const mem = createTabScopeMemory();
    expect(mem.carryover()).toEqual({});
    mem.mergeCarryover([{ key: 'zip', value: '1000001' }]);
    expect(mem.carryover()).toEqual({ zip: '1000001' });
  });

  it('merges filled entries keyed by the signature, latest value wins', () => {
    const mem = createTabScopeMemory();
    mem.mergeCarryover([{ key: 'zip', value: '1000001' }, { key: 'email', value: 'a@b.jp' }]);
    mem.mergeCarryover([{ key: 'zip', value: '1020072' }]);
    expect(mem.carryover()).toEqual({ zip: '1020072', email: 'a@b.jp' });
  });

  it('mergeCarryover replaces the object — a run-start snapshot stays untouched', () => {
    // The fill-one deps read through the getter (always the latest), while
    // the run's input.carryover keeps its build-time value: a merge must
    // never mutate an object handed out earlier.
    const mem = createTabScopeMemory();
    mem.mergeCarryover([{ key: 'zip', value: '1000001' }]);
    const atRunStart = mem.carryover();
    mem.mergeCarryover([{ key: 'zip', value: '1020072' }]);
    expect(atRunStart).toEqual({ zip: '1000001' });
    expect(mem.carryover()).toEqual({ zip: '1020072' });
  });
});

describe('lastFailure: set/peek', () => {
  it('peeks null until a run stores a failure', () => {
    const mem = createTabScopeMemory();
    expect(mem.lastFailure()).toBeNull();
    mem.setLastFailure('bad-response');
    expect(mem.lastFailure()).toBe('bad-response');
  });

  it('success clears the stored failure (the guide falls back to "available")', () => {
    const mem = createTabScopeMemory();
    mem.setLastFailure('bad-response');
    mem.setLastFailure(null);
    expect(mem.lastFailure()).toBeNull();
  });

  it('a later failure replaces the earlier one', () => {
    const mem = createTabScopeMemory();
    mem.setLastFailure('bad-response');
    mem.setLastFailure('unavailable');
    expect(mem.lastFailure()).toBe('unavailable');
  });
});

describe('undo履歴の退避: 値コピーと復元', () => {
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

  it('stashUndoは退避口へ値コピーを載せる（closureや参照は渡らない）', () => {
    const backing = fakeBacking();
    const mem = createTabScopeMemory(backing);
    mem.stashUndo(entries, 'example.jp');
    expect(backing.put).toHaveBeenCalledWith({ host: 'example.jp', entries });
  });

  it('restoreUndoは退避口から読み、hostが一致しなければnull', async () => {
    const backing = fakeBacking();
    const mem = createTabScopeMemory(backing);
    mem.stashUndo(entries, 'example.jp');
    expect(await mem.restoreUndo('other.example.jp')).toBeNull();
    expect(await mem.restoreUndo('example.jp')).toEqual(entries);
  });

  it('上限: 2回目のstashUndoで1履歴が置き換わる（現行メモリ版と同じ）', async () => {
    const mem = createTabScopeMemory(fakeBacking());
    mem.stashUndo(entries, 'example.jp');
    mem.stashUndo([{ fieldKey: 'last-name', value: '鈴木' }], 'example.jp');
    expect(await mem.restoreUndo('example.jp')).toEqual([{ fieldKey: 'last-name', value: '鈴木' }]);
  });

  it('退避口が読めなくても同一起動内ではミラーに落ちる', async () => {
    // 背景が読めない (SW が wake できない・送信が失敗した) 際も、同じ起動内の
    // undo はミラーで届く。退避口が「空」と答えた場合はそれが真実 (タブ閉じ・
    // 消費済み) なのでミラーには落とさない。再起動後はミラーが空なので null。
    const backing = fakeBacking();
    const mem = createTabScopeMemory(backing);
    mem.stashUndo(entries, 'example.jp');
    backing.peek.mockRejectedValue(new Error('sw asleep'));
    expect(await mem.restoreUndo('example.jp')).toEqual(entries);
    expect(await mem.restoreUndo('other.example.jp')).toBeNull();
  });

  it('dropUndoは退避口とミラーの両方を消す', async () => {
    const backing = fakeBacking();
    const mem = createTabScopeMemory(backing);
    mem.stashUndo(entries, 'example.jp');
    mem.dropUndo();
    expect(backing.clear).toHaveBeenCalledOnce();
    backing.peek.mockResolvedValue({ host: 'example.jp', entries });
    // 退避口から読めてもミラーが空なら出さない (消費済み)。
    expect(await mem.restoreUndo('example.jp')).toBeNull();
  });

  it('退避口なしでも1履歴だけミラーに載る（既定はタブ内メモリ）', async () => {
    const mem = createTabScopeMemory();
    mem.stashUndo(entries, 'example.jp');
    mem.stashUndo([{ fieldKey: 'tel', value: '0312345678' }], 'example.jp');
    expect(await mem.restoreUndo('example.jp'))
      .toEqual([{ fieldKey: 'tel', value: '0312345678' }]);
    mem.dropUndo();
    expect(await mem.restoreUndo('example.jp')).toBeNull();
  });
});

describe('nothing leaves the tab', () => {
  it('never writes chrome.storage, sends a runtime message or reaches the audit log', async () => {
    const storageGet = vi.fn();
    const storageSet = vi.fn();
    const sendMessage = vi.fn();
    vi.stubGlobal('chrome', {
      storage: { local: { get: storageGet, set: storageSet } },
      runtime: { sendMessage },
    });
    const mem = createTabScopeMemory();
    mem.setGuest(guest);
    const activeGuest = mem.guest();
    mem.consumeGuest(activeGuest);
    mem.mergeCarryover([{ key: 'zip', value: '1000001' }]);
    mem.setLastFailure('bad-response');
    mem.setLastFailure(null);
    mem.stashUndo([{ fieldKey: 'last-name', value: '山田' }], 'example.jp');
    await mem.restoreUndo('example.jp');
    mem.dropUndo();

    // Every value stayed in memory: no storage read or write (the audit log
    // rides the same chrome.storage.local), no runtime message, so nothing
    // can reach the export/import either.
    expect(storageGet).not.toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
    // The values were never moved anywhere: they are still peekable here.
    expect(mem.guest()).toBeNull();
    expect(mem.carryover()).toEqual({ zip: '1000001' });
    expect(mem.lastFailure()).toBeNull();
  });

  it('exposes exactly the peek/set/merge/consume/stash surface — no export path', () => {
    const mem = createTabScopeMemory();
    expect(Object.keys(mem).sort()).toEqual([
      'carryover', 'consumeGuest', 'dropUndo', 'guest', 'lastFailure', 'mergeCarryover',
      'restoreUndo', 'setGuest', 'setLastFailure', 'stashUndo',
    ]);
  });
});
