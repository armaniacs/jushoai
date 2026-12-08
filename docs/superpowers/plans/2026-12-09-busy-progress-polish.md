# busy表示の仕上げ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 文言が変わらない秒ティックでは描画と位置再計算を省き、タイマー開始条件をコメントに残す

**Architecture:** 変更は `src/ui/button.ts` 内の `renderBusy` と `setBusy` に閉じる。`renderBusy` は変化の有無を真偽値で返し、呼び出し側の公開シグネチャ（`ButtonHandle`）は一切変えない

**Tech Stack:** TypeScript, Vitest (fake timers + `vi.spyOn`), Shadow DOM

---

## File Structure

- Modify: `src/ui/button.ts:306-311` (`renderBusy` — 真偽値返却＋早期 return)
- Modify: `src/ui/button.ts:355-371` (`setBusy` — 不変条件コメント。挙動変更なし)
- Test: `tests/ui/button.test.ts` (`busy progress` describe 内に2件追加。既存の `mount()` ヘルパーを使う)
- No change: `src/content/guarded-run.ts`, `src/content/start-run.ts`, E2E（表示・挙動不変のため）

---

### Task 1: 文言不変時の描画スキップ

**Files:**
- Modify: `src/ui/button.ts:306-311`
- Test: `tests/ui/button.test.ts`

- [ ] **Step 1: Write the failing tests**

`busy progress` describe の末尾に追加する（`mount()` は既存ヘルパー。`handle` はプレーンオブジェクトなので `vi.spyOn(handle, 'reposition')` が使える）：

```typescript
it('skips redraw when the busy text is unchanged', () => {
  vi.useFakeTimers();
  const { handle } = mount();
  const spy = vi.spyOn(handle, 'reposition');
  handle.setBusy('classify');
  spy.mockClear();
  // 同一段階・同一秒の再 setBusy: 文言は '分類中…' のまま変わらない。
  handle.setBusy('classify');
  // renderBusy 由来の再計算は省かれ、setBusy 本体の1回だけ残る。
  expect(spy).toHaveBeenCalledTimes(1);
});

it('recalculates when the busy text changes', () => {
  vi.useFakeTimers();
  const { handle, button } = mount();
  const spy = vi.spyOn(handle, 'reposition');
  handle.setBusy('classify');
  spy.mockClear();
  vi.advanceTimersByTime(1000);
  // 1秒経過で文言が '分類中… 1秒' に変わる: 更新＋再計算が行われる。
  expect(button().textContent).toBe('分類中… 1秒');
  expect(spy.mock.calls.length).toBeGreaterThanOrEqual(1);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/ui/button.test.ts -t "busy text"`
Expected: FAIL — 1件目が `expected 1, received 2`（現状は renderBusy も無条件に `reposition()` するため）

- [ ] **Step 3: Write minimal implementation**

`renderBusy` を真偽値返却に変える（内部関数のため公開シグネチャは不変）。呼び出し側（`setBusy` 本体・`pulseBusy`）のコードは変えない：

```typescript
const renderBusy = (): boolean => {
  if (!busyStage) return false;
  const sec = Math.max(0, Math.floor((Date.now() - busyStartedAt) / 1000));
  const next = sec === 0 ? RUN_STAGE_TEXT[busyStage] : `${RUN_STAGE_TEXT[busyStage]} ${sec}秒`;
  // 同文言の再描画は省く: textContent への同一値の書き換えも、
  // 幅が変わらない以上意味を持たない位置の再計算も行わない。
  if (button.textContent === next) return false;
  button.textContent = next;
  handle.reposition();
  return true;
};
```

`setBusy` 本体・`pulseBusy` 本体の `handle.reposition()` 呼び出しは残す（`pulseBusy` の強調応答は位置追従も兼ねる既存動作のため）。

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/ui/button.test.ts`
Expected: PASS（全件。既存の `分類中… 4秒` 期待値テストを含む）

Run: `npx tsc --noEmit && npx oxlint --deny-warnings src/ui/button.ts`
Expected: どちらも clean

- [ ] **Step 5: Commit**

```bash
git add src/ui/button.ts tests/ui/button.test.ts
git commit -m "refactor: skip busy redraw when the text is unchanged"
```

---

### Task 2: タイマー不変条件のコメント＋全体検証

**Files:**
- Modify: `src/ui/button.ts:355-371` (コメントのみ。挙動変更なし)
- Test: 既存テストで保護（新規テストなし）

- [ ] **Step 1: Add the invariant comment**

`setBusy` のタイマー開始ブロックに不変条件を明記する。コードの変更はコメント行のみ：

```typescript
setBusy(stage) {
  const first = busyStage === null;
  busyStage = stage;
  // The progress rides the main button's wording (textContent only —
  // stages come from the RUN_STAGE_TEXT table; page-derived strings
  // never reach here). The badge keeps the status layer untouched, so a
  // transient error restore cannot leak a busy wording into it.
  // No aria-live: progress must not chatter (errors alone are polite).
  // Timer invariant: the 1s ticker starts only on the first setBusy.
  // Stage transitions (preparing → egress → classify) keep busyStartedAt,
  // so the counter shows total elapsed, not per-stage elapsed.
  if (first) {
```

- [ ] **Step 2: Run the full verification**

Run: `npx vitest run tests/ui/button.test.ts tests/content/guarded-run.test.ts tests/content/start-run.test.ts`
Expected: PASS（呼び出し側の変更がないことの裏付け）

Run: `npx tsc --noEmit && npx oxlint --deny-warnings src/ui/button.ts`
Expected: どちらも clean

- [ ] **Step 3: Commit**

```bash
git add src/ui/button.ts
git commit -m "docs: note the busy timer invariant in setBusy"
```

---

## Self-Review

- **Spec coverage:** BDDシナリオ1（幅不変→スキップ）→ Task 1 の1件目テスト ✅。BDDシナリオ2（幅変化→追従、手動配置維持）→ Task 1 の2件目テスト＋既存の配置テスト群 ✅。不変条件の明文化 → Task 2 ✅。E2E/統合の省略判断 → PBI に記録済み、本プランでも対象外と明記 ✅
- **Placeholder scan:** 全ステップに具体コード・コマンド・期待出力を記載。「適宜」等の曖昧表現なし ✅
- **Type consistency:** `renderBusy(): boolean` の返却値を Task 1 内で完結して使用。`RUN_STAGE_TEXT`・`IDLE_BUTTON_LABEL`・`busyStage`・`busyTimer`・`busyStartedAt` は既存定義を流用し、Task 1 と Task 2 で同一 ✅。公開シグネチャ（`ButtonHandle`）の変更なし ✅
