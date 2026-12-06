import { fieldKeyFor } from './core/domain-mapping';
import type { FieldMeta } from './core/types';
import type { UndoEntry } from './dom/fill-plan';

// undo 履歴の退避契約 (wire 型と直列化/復号の境界)。ライブの UndoEntry は
// 要素への closure を持ち、content script の再起動で失われる。再起動をまたぐ
// 退避は値コピーだけを運ぶ: 欄の署名 (fieldKeyFor = name || htmlId) と注入実績
// の値。署名を持たない欄は再読み込み後に再解決できないため退避から外れる
// (carryover と同じ方針)。上限は現行メモリ版と同じ「直近の適用 1 履歴」で、
// 次の適用が前の退避を置き換える。送信先は拡張自身の背景 (タブ単位の揮発
// メモリ) だけで、ネットワークにも chrome.storage にも載らない。

export const UNDO_STASH_PUT = 'jushoai-undo-stash-put';
export const UNDO_STASH_PEEK = 'jushoai-undo-stash-peek';
export const UNDO_STASH_CLEAR = 'jushoai-undo-stash-clear';

// One stashed row: the field's signature (name || htmlId) and the value that
// was actually injected. A closure or an element reference never rides the
// wire — the type has exactly these two keys and the parser rejects more.
export interface StashedUndoEntry {
  fieldKey: string;
  value: string;
}

export interface UndoStashPayload {
  host: string;
  entries: StashedUndoEntry[];
}

// 退避口 (backing) の注入面: 値コピーの履歴を put/peek/clear する。peek は
// 応答の payload をそのまま返し、読めない (throw) と空 (null) を別の事実と
// して区別する。保持の規約 (タブ単位・揮発・直近 1 履歴) は実装側が担い、
// この契約は値の受け渡しの形だけを定める。
export interface UndoStashBacking {
  put(payload: UndoStashPayload): void;
  peek(host: string): Promise<UndoStashPayload | null>;
  clear(): void;
}

// 退避履歴の undo 実行 1 回の結果 (行単位の集計)。1 行以上の要素を戻せた行・
// 欄は存在するがどの要素も注入値を保持せず触れなかった行・欄が見つからず
// 再解決できなかった行を数える。復元側 (content/undo-restore) が埋め、
// チップ (ui/undo-chip) の結果表示が読む。
export interface UndoChipOutcome {
  restored: number;
  skipped: number;
  unresolved: number;
}

export interface UndoStashPutMessage {
  type: typeof UNDO_STASH_PUT;
  payload: UndoStashPayload;
}

// peek carries the requesting page's host: the background answers null for a
// stash recorded on another host, so the values never transit to a foreign
// host's content script.
export interface UndoStashPeekMessage {
  type: typeof UNDO_STASH_PEEK;
  host: string;
}

export interface UndoStashClearMessage {
  type: typeof UNDO_STASH_CLEAR;
}

export type UndoStashMessage = UndoStashPutMessage | UndoStashPeekMessage | UndoStashClearMessage;

export interface UndoStashReply {
  ok: boolean;
  payload?: UndoStashPayload | null;
}

// ライブ履歴 → 値コピー。fieldId はスキャンごとの id (再起動後は無効) なので、
// 同一スキャン由来の metasById で署名に写像する。写像できない行 (key なし欄)
// は黙って落とさず退避しない — それらは復元時にも再解決できないため、
// 「退避に載せない」ことが正直な扱いになる。
export function serializeUndoEntries(
  entries: readonly UndoEntry[],
  metasById: ReadonlyMap<string, FieldMeta>,
): StashedUndoEntry[] {
  const out: StashedUndoEntry[] = [];
  for (const e of entries) {
    const meta = metasById.get(e.fieldId);
    const key = meta ? fieldKeyFor(meta) : null;
    if (!key) continue;
    out.push({ fieldKey: key, value: e.value });
  }
  return out;
}

// wire から来た退避の復号。壊れたデータは null (正直な欠落) に倒す: 退避は
// 揮発メモリの上にだけあり、奇形データは「履歴なし」と同じ扱いで安全な方が
// いい。行は正確に fieldKey/value の 2 キー (closure を含む余計な参照は拒否)。
export function parseUndoStashPayload(raw: unknown): UndoStashPayload | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.host !== 'string' || r.host === '') return null;
  if (!Array.isArray(r.entries)) return null;
  const entries: StashedUndoEntry[] = [];
  for (const row of r.entries) {
    if (typeof row !== 'object' || row === null) return null;
    const keys = Object.keys(row);
    if (keys.length !== 2 || !keys.includes('fieldKey') || !keys.includes('value')) return null;
    const rec = row as Record<string, unknown>;
    if (typeof rec.fieldKey !== 'string' || rec.fieldKey === '') return null;
    if (typeof rec.value !== 'string') return null;
    entries.push({ fieldKey: rec.fieldKey, value: rec.value });
  }
  return { host: r.host, entries };
}
