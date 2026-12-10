import { mergeCarryover } from '../core/carryover';
import type { CarryEntry, Carryover } from '../core/carryover';
import type { GuestValues } from '../core/guest';
import type { ClassifyFailure } from '../core/classifier-failures';
import type { StashedUndoEntry, UndoStashBacking } from '../undo-stash';
import { createUndoHistory, type UndoHistory } from '../undo-history';

// the content script's tab-scoped memory behind one owner. The
// one-shot guest, the wizard carryover and the last AI
// failure used to live as three closure variables in main() with their
// lifetime rules spread over four-plus comments and the FillFlow env
// callbacks. This object is the single owner of all three, and this comment
// is the single place that states the rules they share:
//
// - Tab lifetime only. A tab close destroys every value below; nothing here
//   reaches chrome.storage (no write, no read), the audit log, or the
//   export/import. The module imports no store and sends no message — the
//   only way a value leaves is a peek return.
// - The guest is one-shot: the guest panel sets it, a run
//   snapshots it into the session's throwaway profile copies (guestProfile /
//   guestAddress), and the apply of the run that snapshotted a guest
//   consumes it. consumeGuest takes that run's snapshot, not a live read: a
//   run without a guest never clears a guest set after its snapshot.
// - The carryover carries the earlier pages' approved values for
//   this tab. mergeCarryover REPLACES the carried object (the core copy
//   semantics) instead of mutating a previously returned one, so a snapshot
//   read at run start (FillBundle input.carryover) stays at its build-time
//   value while getter reads (the fill-one deps) always see the latest.
// - The last AI failure backs the badge guide (cleared on success): a
//   failed-while-available run still points at the AI判定画面の接続テスト
//   instead of saying "available" alone.
// - The undo history (live entries plus the restart-surviving stash) rides
//   the UndoHistory module; this owner only holds the instance. Its lifetime
//   rules live there, not here.

export interface TabScopeMemory {
  // The current one-shot guest, or null while none is set (peek).
  guest(): GuestValues | null;
  // The guest panel's decision replaces whatever was set before (set).
  setGuest(values: GuestValues | null): void;
  // One-shot consumption (consume): the apply of a run that snapshotted a
  // guest clears the slot. The argument is that run's activeGuest snapshot.
  consumeGuest(snapshot: GuestValues | null): void;
  // The carryover map for this tab (peek). Merges never mutate a previously
  // returned object, so a run-start snapshot keeps its build-time value.
  carryover(): Carryover;
  // The filled entries of an apply merge into the carryover, keyed by the
  // field signature; a signature learned twice keeps the latest value
  // (merge). A tab close destroys the map — nothing persists or is sent.
  mergeCarryover(entries: readonly CarryEntry[]): void;
  // The last AI failure behind the current status, or null after a clean
  // run (peek).
  lastFailure(): ClassifyFailure | null;
  // A failed run stores its reason; success stores null (set).
  setLastFailure(failure: ClassifyFailure | null): void;
  // 直近の適用 1 履歴の値コピーを退避口へ載せ、同一起動内のミラーにも置く。
  // 次の stash が前の履歴を置き換える (現行メモリ版と同じ上限)。
  stashUndo(entries: readonly StashedUndoEntry[], host: string): void;
  // 退避口から復元する。host が一致した履歴だけ返す。退避口が読めない
  // (throw) 間は同一起動内のミラーに落ちる。退避口が「空」と答えた場合は
  // それが真実 (タブ閉じ・消費済み) — ミラーには落ちない。
  restoreUndo(host: string): Promise<StashedUndoEntry[] | null>;
  // 履歴の消費 (undo 実行)。退避口とミラーの両方を消す。
  dropUndo(): void;
  // undo 履歴の所有者。fill 側はこの履歴を env 経由で使う。
  undoHistory(): UndoHistory;
}

export function createTabScopeMemory(backing?: UndoStashBacking): TabScopeMemory {
  let guest: GuestValues | null = null;
  let carryover: Carryover = {};
  let lastFailure: ClassifyFailure | null = null;
  // undo 履歴の所有者は UndoHistory。退避口の注入 (背景のタブ記憶) もそちら
  // の引数に渡すだけ — ミラーと消費済みフラグの真実表はあちらが持つ。
  const undo = createUndoHistory(backing);

  return {
    guest: () => guest,
    setGuest: (values) => { guest = values; },
    consumeGuest: (snapshot) => { if (snapshot) guest = null; },
    carryover: () => carryover,
    mergeCarryover: (entries) => {
      carryover = mergeCarryover(carryover, entries);
    },
    lastFailure: () => lastFailure,
    setLastFailure: (failure) => { lastFailure = failure; },
    undoHistory: () => undo,
    stashUndo: (entries, host) => {
      undo.stash(entries, host);
    },
    restoreUndo: (host) => undo.restoreStashed(host),
    dropUndo: () => {
      undo.drop();
    },
  };
}
