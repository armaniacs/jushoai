import {
  UNDO_STASH_CLEAR, UNDO_STASH_PEEK, UNDO_STASH_PUT, parseUndoStashPayload,
} from './undo-stash';
import type { UndoStashPayload } from './undo-stash';

// 背景側 (service worker) のタブ単位 undo 退避。キーは sender の tab.id で、
// 内容は content script が直列化した値コピーだけ。永続化しない揮発メモリで、
// SW の休止/再起動で消える (best-effort: その場合は復元側が正直な欠落として
// チップを出さない)。タブが閉じたら tabs.onRemoved で落とす — これがタブ
// スコープの寿命の実装であり、cross-tab 参照も cross-session 残留もない。

export interface UndoStashStore {
  put(tabId: number, payload: UndoStashPayload): void;
  peek(tabId: number): UndoStashPayload | null;
  clear(tabId: number): void;
}

// 上限は現行メモリ版と同じ: Map の set が置き換えるため、常に直近の適用の
// 1 履歴だけが載る (積まない)。onRemoved は登録口としてだけ受ける — タブの
// 後片付けをこのストアの規約から外さないため、登録は生成時に一回行う。
export function createUndoStashStore(opts?: {
  onRemoved?: (cb: (tabId: number) => void) => void;
}): UndoStashStore {
  const byTab = new Map<number, UndoStashPayload>();
  opts?.onRemoved?.((tabId) => { byTab.delete(tabId); });
  return {
    put: (tabId, payload) => { byTab.set(tabId, payload); },
    peek: (tabId) => byTab.get(tabId) ?? null,
    clear: (tabId) => { byTab.delete(tabId); },
  };
}

export type UndoStashReply =
  | { ok: true; payload?: UndoStashPayload | null }
  | { ok: false };

// stash 系メッセージの処理。stash 以外の形は null を返す — 呼び出し側の
// リスナはそのまま AI 経路 (handleMessage) へ流す。sender が拡張自身かの
// 検査は呼び出し側のリスナが担う。put の payload は復号を通す (壊れた退避
// は拒否し、既存の退避を汚さない)。peek は既定拒否で、文字列の host を伴い、
// 退避の host と一致する要求にだけ退避を返す (host なし・非文字列・別 host
// はどれも null — 値が別ページの content script へ流れない)。tabId が取れ
// ない要求は所属タブが不明なので退避しない。
export function handleUndoStashMessage(
  msg: unknown,
  tabId: number | undefined,
  store: UndoStashStore,
): UndoStashReply | null {
  if (typeof msg !== 'object' || msg === null) return null;
  const type = (msg as { type?: unknown }).type;
  if (type === UNDO_STASH_PUT) {
    const payload = parseUndoStashPayload((msg as { payload?: unknown }).payload);
    if (!payload || tabId === undefined) return { ok: false };
    store.put(tabId, payload);
    return { ok: true };
  }
  if (type === UNDO_STASH_PEEK) {
    if (tabId === undefined) return { ok: true, payload: null };
    const stored = store.peek(tabId);
    const host = (msg as { host?: unknown }).host;
    if (typeof host !== 'string' || (stored && stored.host !== host)) {
      return { ok: true, payload: null };
    }
    return { ok: true, payload: stored };
  }
  if (type === UNDO_STASH_CLEAR) {
    if (tabId !== undefined) store.clear(tabId);
    return { ok: true };
  }
  return null;
}
