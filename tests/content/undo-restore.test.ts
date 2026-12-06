import { describe, expect, it, vi } from 'vitest';
import { fillField } from '../../src/dom/fill';
import { scanFields } from '../../src/dom/scan-fields';
import { restoreStashedUndoChip, runStashedUndo } from '../../src/content/undo-restore';
import type { StashedUndoEntry, UndoChipOutcome } from '../../src/undo-stash';

// 再起動後に退避から復元した履歴の undo。要素の再解決はクリック時点の最新
// スキャンに対して行うこと (起動時に解決しない: 遅描画のフォームでも届く)、
// 消えた欄は「取り消せない」として正直に数えること、追記された欄は触れない
// こと (既存の undoFill 規約) を pin する。

const stashed = (fieldKey: string, value: string): StashedUndoEntry => ({ fieldKey, value });

const inputHtml = (name: string): string => `<input name="${name}" type="text">`;

function scanDeps() {
  return {
    scan: () => scanFields(document.body),
    fill: fillField,
  };
}

describe('runStashedUndo: 再解決と正直な報告', () => {
  it('取り消せる行だけ空状態に戻し、消えた欄は取り消せないとして数える', () => {
    document.body.innerHTML = `<form>${inputHtml('last-name')}${inputHtml('tel')}</form>`;
    const [last, tel] = document.querySelectorAll('input');
    last!.value = '山田';
    tel!.value = '0312345678';
    // 再読み込み後に姓の欄だけページから消えている。
    last!.remove();
    const outcome = runStashedUndo(
      [stashed('last-name', '山田'), stashed('tel', '0312345678')],
      scanDeps(),
    );
    expect(outcome).toEqual({ restored: 1, skipped: 0, unresolved: 1 });
    expect(tel!.value).toBe('');
  });

  it('追記した欄は触れず、skippedとして数える（undoFillの既存規約）', () => {
    document.body.innerHTML = `<form>${inputHtml('last-name')}${inputHtml('tel')}</form>`;
    const [, tel] = document.querySelectorAll('input');
    // JushoAI が注入した直後、ユーザーが自分で上書きした: snapshot が一致
    // しないため触らない。
    tel!.value = '09011112222';
    const outcome = runStashedUndo([stashed('tel', '山田')], scanDeps());
    expect(outcome).toEqual({ restored: 0, skipped: 1, unresolved: 0 });
    expect(tel!.value).toBe('09011112222');
  });

  it('同じ欄キーと同じ値を持つ2行は、1行目で両要素を戻し2行目はskippedになる', () => {
    // 同じ署名 (name) を持つ欄が 2 つあり、同じ値が注入されている形。退避は
    // 行単位なので 2 行に分かれるが、1 行目の undoFill が両要素を空状態へ戻す
    // ため、2 行目はどの要素も注入値を保持せず skipped になる。欄自体は
    // どちらも戻っている — この内訳が表示側の文言の前提になる。
    document.body.innerHTML = `<form>${inputHtml('last-name')}${inputHtml('last-name')}</form>`;
    const [a, b] = document.querySelectorAll('input');
    a!.value = '山田';
    b!.value = '山田';
    const outcome = runStashedUndo(
      [stashed('last-name', '山田'), stashed('last-name', '山田')],
      scanDeps(),
    );
    expect(outcome).toEqual({ restored: 1, skipped: 1, unresolved: 0 });
    expect(a!.value).toBe('');
    expect(b!.value).toBe('');
  });

  it('radioグループも再解決して空状態に戻す', () => {
    document.body.innerHTML = '<form><input type="radio" name="sex" value="m"><input type="radio" name="sex" value="f"></form>';
    const male = document.querySelector<HTMLInputElement>('input[value="m"]')!;
    male.checked = true;
    const outcome = runStashedUndo([stashed('sex', 'm')], scanDeps());
    expect(outcome).toEqual({ restored: 1, skipped: 0, unresolved: 0 });
    expect(male.checked).toBe(false);
  });

  it('ページに一致する欄が1つもなければ全行取り消せない', () => {
    document.body.innerHTML = '<form></form>';
    const outcome = runStashedUndo([stashed('last-name', '山田')], scanDeps());
    expect(outcome).toEqual({ restored: 0, skipped: 0, unresolved: 1 });
  });
});

describe('restoreStashedUndoChip: 起動時の復元とチップの入口', () => {
  let chipActions: { onUndo(): UndoChipOutcome | null } | null;

  function makeDeps(over: {
    stashed?: StashedUndoEntry[] | null;
    excluded?: () => boolean;
  } = {}) {
    return {
      peek: vi.fn(async () => over.stashed ?? null),
      host: () => 'example.jp',
      isExcluded: over.excluded ?? (() => false),
      showChip: (actions: { onUndo(): UndoChipOutcome | null }) => { chipActions = actions; },
      consume: vi.fn(),
      ...scanDeps(),
    };
  }

  it('退避があればチップを出し、クリックでundoが実行される', async () => {
    document.body.innerHTML = `<form>${inputHtml('last-name')}</form>`;
    document.querySelector('input')!.value = '山田';
    chipActions = null;
    await restoreStashedUndoChip(makeDeps({ stashed: [stashed('last-name', '山田')] }));
    expect(chipActions).not.toBeNull();
    const outcome = chipActions!.onUndo();
    expect(outcome).toEqual({ restored: 1, skipped: 0, unresolved: 0 });
    expect(document.querySelector('input')!.value).toBe('');
  });

  it('要素の解決はクリック時点のスキャンに対して行われる（起動時に解決しない）', async () => {
    // 起動時点でフォームがまだ描画されていないページでも、クリックまでに
    // 描画されていればundoが届く。
    document.body.innerHTML = '<div></div>';
    chipActions = null;
    await restoreStashedUndoChip(makeDeps({ stashed: [stashed('last-name', '山田')] }));
    expect(chipActions).not.toBeNull();
    document.body.innerHTML = `<form>${inputHtml('last-name')}</form>`;
    document.querySelector('input')!.value = '山田';
    expect(chipActions!.onUndo()).toEqual({ restored: 1, skipped: 0, unresolved: 0 });
  });

  it('undoの実行後、履歴を1回だけ消費する', async () => {
    document.body.innerHTML = `<form>${inputHtml('last-name')}</form>`;
    document.querySelector('input')!.value = '山田';
    chipActions = null;
    const deps = makeDeps({ stashed: [stashed('last-name', '山田')] });
    await restoreStashedUndoChip(deps);
    chipActions!.onUndo();
    expect(deps.consume).toHaveBeenCalledOnce();
  });

  it('退避が空ければチップを出さない', async () => {
    chipActions = null;
    await restoreStashedUndoChip(makeDeps({ stashed: null }));
    expect(chipActions).toBeNull();
    await restoreStashedUndoChip(makeDeps({ stashed: [] }));
    expect(chipActions).toBeNull();
  });

  it('除外ページではチップを出さない', async () => {
    chipActions = null;
    await restoreStashedUndoChip(makeDeps({ stashed: [stashed('last-name', '山田')], excluded: () => true }));
    expect(chipActions).toBeNull();
  });

  it('peekの待ちの間に除外が効いた場合もチップを出さない', async () => {
    let excluded = false;
    chipActions = null;
    const pending = restoreStashedUndoChip(
      makeDeps({ stashed: [stashed('last-name', '山田')], excluded: () => excluded }),
    );
    // peek はマイクロタスクで解決する: 同期段のこの書き換えは再判定より前に入る。
    excluded = true;
    await pending;
    expect(chipActions).toBeNull();
  });
});
