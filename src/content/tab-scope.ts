import { mergeCarryover } from '../core/carryover';
import type { CarryEntry, Carryover } from '../core/carryover';
import type { GuestValues } from '../core/guest';
import type { ClassifyFailure } from '../core/classifier-failures';
import type { StashedUndoEntry, UndoStashPayload } from '../undo-stash';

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
// - The undo stash carries the latest apply's history as a VALUE COPY (the
//   field signature and the injected value, never a closure or an element),
//   so 元に戻す survives a content-script restart (page reload). The backing
//   store is injected (the same tab lifetime, kept by the extension's own
//   background per tab), and a same-launch mirror covers the window where the
//   backing is unreachable. The latest apply replaces the stash — the same
//   "one history" limit the in-memory version always had.

// 退避口: 値コピーの undo 履歴を再起動をまたいで保持する保管。所有者は値
// コピーを put/clear し、peek は応答の payload をそのまま返す。読めない
// (throw) と空 (null) は別の事実として区別される。このモジュールは store を
// import せずメッセージも送らない — backing は注入で受ける。
export interface UndoStashBacking {
  put(payload: UndoStashPayload): void;
  peek(host: string): Promise<UndoStashPayload | null>;
  clear(): void;
}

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
}

export function createTabScopeMemory(backing?: UndoStashBacking): TabScopeMemory {
  let guest: GuestValues | null = null;
  let carryover: Carryover = {};
  let lastFailure: ClassifyFailure | null = null;
  // undo stash の同一起動内ミラー。退避口が揮発している (SW が wake できない・
  // 送信が失敗した) 間も同じ起動内の undo が届くようにする。再起動後は
  // 別インスタンスなので空 — その場合の欠落は正直な欠落。
  let stashMirror: { host: string; entries: StashedUndoEntry[] } | null = null;
  let stashDropped = false;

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
    stashUndo: (entries, host) => {
      stashDropped = false;
      stashMirror = { host, entries: [...entries] };
      backing?.put({ host, entries: [...entries] });
    },
    restoreUndo: async (host) => {
      let payload: UndoStashPayload | null = null;
      let reachable = false;
      if (backing) {
        try {
          payload = await backing.peek(host);
          reachable = true;
        } catch {
          reachable = false;
        }
      }
      if (reachable) {
        // 背景が答えた: その答えが真実。ミラーは当てにならない (別起動の
        // 残骸の可能性があるため読まない)。消費済みフラグが立っていれば
        // 背景に残っていたとしても出さない。
        if (!payload || stashDropped) return null;
        return payload.host === host ? [...payload.entries] : null;
      }
      // 背景が読めない: 同一起動内のミラーに落ちる。
      if (stashDropped || !stashMirror || stashMirror.host !== host) return null;
      return [...stashMirror.entries];
    },
    dropUndo: () => {
      stashDropped = true;
      stashMirror = null;
      backing?.clear();
    },
  };
}
