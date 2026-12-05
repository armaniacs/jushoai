import { describe, expect, it, vi } from 'vitest';
import type { FieldMeta } from '../../src/core/types';
import type { UndoEntry } from '../../src/dom/fill-plan';
import {
  UNDO_STASH_CLEAR,
  UNDO_STASH_PEEK,
  UNDO_STASH_PUT,
  parseUndoStashPayload,
  serializeUndoEntries,
  type StashedUndoEntry,
  type UndoStashPayload,
} from '../../src/undo-stash';
import { createUndoStashStore, handleUndoStashMessage } from '../../src/undo-stash-store';
import { makeMeta } from '../helpers';

// undo 履歴の退避の境界。ライブの履歴 (closure つき UndoEntry) は content script
// のメモリにしか置けないため、再起動に備える値コピー (署名と値だけ) をここで
// 直列化/復号する。pin する契約: 値コピー (closure や要素への参照は渡らない)、
// 再解決できない欄 (name/htmlId 双方なし) は退避から外れる、保持は現行メモリ版
// と同じ 1 履歴 (次の適用で置き換わる)、タブが閉じたら消える。

const entry = (fieldId: string, value: string): UndoEntry => ({
  fieldId,
  value,
  snapshot: () => value,
  restoreEmpty: () => {},
});

describe('serializeUndoEntries: 値コピーの退避', () => {
  it('undo履歴を欄の署名と値のコピーへ直列化する', () => {
    const metas = new Map<string, FieldMeta>([
      ['f-last', makeMeta({ id: 'f-last', name: 'last-name' })],
    ]);
    const out = serializeUndoEntries([entry('f-last', '山田')], metas);
    expect(out).toEqual([{ fieldKey: 'last-name', value: '山田' }]);
    // 値コピー: closure も要素参照も載らない (双方向参照を作らない)。
    for (const row of out) {
      expect(Object.keys(row).sort()).toEqual(['fieldKey', 'value']);
    }
  });

  it('nameもhtmlIdも無い欄は退避から外れる（再読み込み後に再解決できない）', () => {
    const metas = new Map<string, FieldMeta>([
      ['f-anon', makeMeta({ id: 'f-anon', name: '', htmlId: '' })],
      ['f-named', makeMeta({ id: 'f-named', name: 'tel' })],
    ]);
    const out = serializeUndoEntries(
      [entry('f-anon', '0312345678'), entry('f-named', '0312345678')],
      metas,
    );
    expect(out).toEqual([{ fieldKey: 'tel', value: '0312345678' }]);
  });

  it('nameが空ならhtmlIdへフォールバックする', () => {
    const metas = new Map<string, FieldMeta>([
      ['f-id', makeMeta({ id: 'f-id', name: '', htmlId: 'lastName' })],
    ]);
    expect(serializeUndoEntries([entry('f-id', '山田')], metas))
      .toEqual([{ fieldKey: 'lastName', value: '山田' }]);
  });

  it('実際に注入された値を載せる（計画値ではなくentryの値）', () => {
    // 連動セレクトは照合で決まった option 値を entry に載せる。meta.value
    // (計画時の値) ではなく注入実績の方を退避する。
    const metas = new Map<string, FieldMeta>([
      ['f-city', makeMeta({ id: 'f-city', name: 'city', value: '計画時の値' })],
    ]);
    expect(serializeUndoEntries([entry('f-city', '千代田区')], metas))
      .toEqual([{ fieldKey: 'city', value: '千代田区' }]);
  });
});

describe('parseUndoStashPayload: 壊れた退避データの境界', () => {
  const payload: UndoStashPayload = {
    host: 'example.jp',
    entries: [{ fieldKey: 'last-name', value: '山田' }],
  };

  it('正しいpayloadを通す', () => {
    expect(parseUndoStashPayload(payload)).toEqual(payload);
  });

  it('payloadでなければnull', () => {
    expect(parseUndoStashPayload(null)).toBeNull();
    expect(parseUndoStashPayload('x')).toBeNull();
    expect(parseUndoStashPayload(42)).toBeNull();
  });

  it('entriesが配列でなければnull（壊れた退避データ）', () => {
    expect(parseUndoStashPayload({ host: 'example.jp' })).toBeNull();
    expect(parseUndoStashPayload({ host: 'example.jp', entries: 'x' })).toBeNull();
    expect(parseUndoStashPayload({ host: 'example.jp', entries: {} })).toBeNull();
  });

  it('行の形が崩れていればnull（欠落・非文字列・余計な参照）', () => {
    expect(parseUndoStashPayload({ host: 'example.jp', entries: [{ fieldKey: 'a' }] })).toBeNull();
    expect(parseUndoStashPayload({ host: 'example.jp', entries: [{ value: 'a' }] })).toBeNull();
    expect(parseUndoStashPayload({ host: 'example.jp', entries: [{ fieldKey: 1, value: 'a' }] })).toBeNull();
    // closure は wire を渡れない: 関数を含む行は壊れたデータとして拒否する。
    expect(parseUndoStashPayload({
      host: 'example.jp',
      entries: [{ fieldKey: 'a', value: 'a', snapshot: () => '' }],
    })).toBeNull();
  });

  it('hostが文字列でなければnull', () => {
    expect(parseUndoStashPayload({ entries: [] })).toBeNull();
    expect(parseUndoStashPayload({ host: 3, entries: [] })).toBeNull();
  });
});

describe('タブ退避ストア: 現行メモリ版と同じ1履歴', () => {
  const payloadA: UndoStashPayload = {
    host: 'example.jp',
    entries: [{ fieldKey: 'last-name', value: '山田' }],
  };
  const payloadB: UndoStashPayload = {
    host: 'example.jp',
    entries: [{ fieldKey: 'last-name', value: '鈴木' }],
  };

  it('put→peekで同じpayloadが戻る', () => {
    const store = createUndoStashStore();
    store.put(7, payloadA);
    expect(store.peek(7)).toEqual(payloadA);
  });

  it('上限: 2回目のputで1履歴が置き換わる（積まない）', () => {
    // 現行メモリ版 (state.lastUndo) と同一の上限: 履歴は常に直近の適用の
    // 1つだけ。2回目の適用が1回目の退避を置き換える。
    const store = createUndoStashStore();
    store.put(7, payloadA);
    store.put(7, payloadB);
    expect(store.peek(7)).toEqual(payloadB);
  });

  it('タブが閉じたら退避も消える（タブスコープ）', () => {
    const onRemoved = vi.fn();
    const store = createUndoStashStore({ onRemoved });
    store.put(7, payloadA);
    expect(onRemoved).toHaveBeenCalledOnce();
    onRemoved.mock.calls[0]![0](7);
    expect(store.peek(7)).toBeNull();
    // 別タブの退避は残る。
    store.put(8, payloadA);
    onRemoved.mock.calls[0]![0](7);
    expect(store.peek(8)).toEqual(payloadA);
  });

  it('clearで消える', () => {
    const store = createUndoStashStore();
    store.put(7, payloadA);
    store.clear(7);
    expect(store.peek(7)).toBeNull();
  });
});

describe('handleUndoStashMessage: 背景側の取り回し', () => {
  const payload: UndoStashPayload = {
    host: 'example.jp',
    entries: [{ fieldKey: 'last-name', value: '山田' }],
  };

  it('put→peek→clearを同じストアで回す', () => {
    const store = createUndoStashStore();
    expect(handleUndoStashMessage({ type: UNDO_STASH_PUT, payload }, 7, store)).toEqual({ ok: true });
    expect(handleUndoStashMessage({ type: UNDO_STASH_PEEK, host: 'example.jp' }, 7, store))
      .toEqual({ ok: true, payload });
    expect(handleUndoStashMessage({ type: UNDO_STASH_CLEAR }, 7, store)).toEqual({ ok: true });
    expect(handleUndoStashMessage({ type: UNDO_STASH_PEEK }, 7, store))
      .toEqual({ ok: true, payload: null });
  });

  it('壊れたpayloadのputは拒否され、ストアを汚さない', () => {
    const store = createUndoStashStore();
    expect(handleUndoStashMessage({ type: UNDO_STASH_PUT, payload: { host: 'x' } }, 7, store))
      .toEqual({ ok: false });
    expect(handleUndoStashMessage({ type: UNDO_STASH_PEEK }, 7, store))
      .toEqual({ ok: true, payload: null });
    // 以前の退避は壊れたputで消えない。
    store.put(7, payload);
    expect(handleUndoStashMessage({ type: UNDO_STASH_PUT, payload: null }, 7, store))
      .toEqual({ ok: false });
    expect(handleUndoStashMessage({ type: UNDO_STASH_PEEK, host: 'example.jp' }, 7, store))
      .toEqual({ ok: true, payload });
  });

  it('tabIdが取れない要求は退避しない（sender なしでは所属タブが分からない）', () => {
    const store = createUndoStashStore();
    expect(handleUndoStashMessage({ type: UNDO_STASH_PUT, payload }, undefined, store))
      .toEqual({ ok: false });
    expect(handleUndoStashMessage({ type: UNDO_STASH_PEEK }, undefined, store))
      .toEqual({ ok: true, payload: null });
  });

  it('stash以外のメッセージはnull（AI経路へそのまま流す）', () => {
    const store = createUndoStashStore();
    expect(handleUndoStashMessage({ type: 'ai-status', v: 1 }, 7, store)).toBeNull();
    expect(handleUndoStashMessage({}, 7, store)).toBeNull();
  });

  it('peekにhostが載っていれば一致しない退避はnull（値を別hostに渡さない）', () => {
    const store = createUndoStashStore();
    store.put(7, payload);
    expect(handleUndoStashMessage({ type: UNDO_STASH_PEEK, host: 'other.example.jp' }, 7, store))
      .toEqual({ ok: true, payload: null });
    expect(handleUndoStashMessage({ type: UNDO_STASH_PEEK, host: 'example.jp' }, 7, store))
      .toEqual({ ok: true, payload });
  });

  it('peekにhostが載っていなければ退避を渡さない（hostなしの要求は既定で拒否）', () => {
    const store = createUndoStashStore();
    store.put(7, payload);
    expect(handleUndoStashMessage({ type: UNDO_STASH_PEEK }, 7, store))
      .toEqual({ ok: true, payload: null });
  });

  it('wire型は互いに異なる', () => {
    expect(new Set([UNDO_STASH_PUT, UNDO_STASH_PEEK, UNDO_STASH_CLEAR]).size).toBe(3);
  });
});

describe('peek応答の復号', () => {
  it('背景のpeek応答からpayloadを復号できる（内容はputと同一）', () => {
    // put と peek は同じ codec を往復する: 応答側で壊れない。
    const store = createUndoStashStore();
    const payload: UndoStashPayload = {
      host: 'example.jp',
      entries: [{ fieldKey: 'last-name', value: '山田' }] satisfies StashedUndoEntry[],
    };
    handleUndoStashMessage({ type: UNDO_STASH_PUT, payload }, 7, store);
    const reply = handleUndoStashMessage({ type: UNDO_STASH_PEEK, host: 'example.jp' }, 7, store);
    expect(reply).toEqual({ ok: true, payload });
    expect(parseUndoStashPayload((reply as { payload: unknown }).payload)).toEqual(payload);
  });
});
