import { undoFill, type UndoEntry, type UndoReport } from './dom/fill-plan';
import type { StashedUndoEntry, UndoStashBacking, UndoStashPayload } from './undo-stash';

// The undo history behind one owner. The latest apply's live entries and the
// restart-surviving stash share one lifetime rule set, so one module states
// them all:
//
// - One history only. A later apply replaces the earlier one — the same
//   "one history" limit the in-memory version always had.
// - The live entries are one-shot: the first consume wins, a second finds
//   nothing. Consuming the live history drops the stash with it, so one undo
//   never leaves a half-consumed history behind.
// - The stash carries the latest apply's history as a VALUE COPY (the field
//   signature and the injected value, never a closure or an element), so
//   元に戻す survives a content-script restart (page reload). The backing
//   store is injected (the same tab lifetime, kept by the extension's own
//   background per tab), and a same-launch mirror covers the window where the
//   backing is unreachable. A restart starts a new instance, so the mirror is
//   empty then — that loss is honest loss.
// - restoreStashed answers the backing when reachable (that answer is truth,
//   the mirror is not read), and falls back to the mirror only when the
//   backing cannot be reached. A consumed history stays consumed on both.
// - Tab lifetime only. Nothing here reaches chrome.storage (no write, no
//   read), the audit log, or the export/import.
//
// The stash host rides each call: the same tab visits many hosts, and the
// restore filters by the requesting host. The fill path never learns the
// host itself — its env binds the late-bound read (see run-env).

export interface UndoHistory {
  // The latest apply's live entries replace whatever was there (push).
  pushLive(entries: UndoEntry[]): void;
  // how many fields the latest apply recorded for undo (0 when nothing
  // filled yet or everything was a by-design skip).
  readonly liveCount: number;
  // One-shot consume of the live history (consume). The stashed copy goes
  // with it. Returns null when nothing is left.
  consumeLive(): UndoReport | null;
  // The latest apply's value copy rides the stash (stash). The next stash
  // replaces the previous history.
  stash(entries: readonly StashedUndoEntry[], host: string): void;
  // Restores the stash for a host (peek). A host mismatch, an empty stash,
  // or a consumed history all read as null.
  restoreStashed(host: string): Promise<StashedUndoEntry[] | null>;
  // Consumes the history without undoing (drop): the backing and the mirror
  // both go.
  drop(): void;
}

export function createUndoHistory(backing?: UndoStashBacking): UndoHistory {
  let live: UndoEntry[] = [];
  // undo stash の同一起動内ミラー。退避口が揮発している (SW が wake できない・
  // 送信が失敗した) 間も同じ起動内の undo が届くようにする。再起動後は
  // 別インスタンスなので空 — その場合の欠落は正直な欠落。
  let stashMirror: { host: string; entries: StashedUndoEntry[] } | null = null;
  let stashDropped = false;

  return {
    pushLive: (entries) => {
      live = [...entries];
    },
    get liveCount(): number { return live.length; },
    consumeLive: () => {
      if (live.length === 0) return null;
      const report = undoFill(live);
      live = [];
      stashDropped = true;
      stashMirror = null;
      backing?.clear();
      return report;
    },
    stash: (entries, host) => {
      stashDropped = false;
      stashMirror = { host, entries: [...entries] };
      backing?.put({ host, entries: [...entries] });
    },
    restoreStashed: async (host) => {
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
    drop: () => {
      live = [];
      stashDropped = true;
      stashMirror = null;
      backing?.clear();
    },
  };
}
