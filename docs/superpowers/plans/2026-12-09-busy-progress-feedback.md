# 実行中フィードバック強化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 青ボタン押下後の長時間待ちでも「動いている」と分かるよう、スピナー・経過秒・再押下の強調応答を追加する

**Architecture:** タイマーと表示は `src/ui/button.ts` 内に閉じる（`errorTimer` の前例に倣う）。呼び出し側（`guarded-run.ts`、`start-run.ts`）は無変更。スピナーは DOM を増やさず `.wrap.busy::before` の CSS 回転で実現し、既存の「ボタンは textContent のみ」制約を守る

**Tech Stack:** TypeScript, Vitest (fake timers), Shadow DOM CSS, `prefers-reduced-motion`

---

## File Structure

- Modify: `src/ui/button.ts` — 進捗表示の所有者。`busyTimer`・`busyStartedAt` の追加、秒数文言、スピナー用 `busy` クラス、`pulse` 強調クラスの管理。`destroy` での解放
- Modify: `tests/ui/button.test.ts` — 新規テストの追加と、タイマー進行で変わる既存期待値2件の更新
- Modify: `CHANGELOG.md` — Unreleased に1行追記
- No change: `src/content/guarded-run.ts`, `src/content/start-run.ts`（シグネチャ不変のため）

---

### Task 1: スピナー表示（CSS のみ、DOM 不変）

**Files:**
- Modify: `src/ui/button.ts:71-128` (CSS ブロック)
- Modify: `src/ui/button.ts:338-360` (`setBusy`/`clearBusy`/`pulseBusy`)
- Test: `tests/ui/button.test.ts` (`busy progress` describe 内に追記。既存の `mount()` ヘルパーを使う)

- [ ] **Step 1: Write the failing test**

```typescript
it('shows a spinner while busy without adding DOM children to the button', () => {
  const { handle, button, wrap, css } = mount();
  handle.setBusy('classify');
  // スピナーは .wrap の busy クラス＋::before で表現し、button の子は増やさない
  // （innerHTML 禁止の既存 pin を守る）。
  expect(wrap().classList.contains('busy')).toBe(true);
  expect(button().children).toHaveLength(0);
  expect(css()).toMatch(/\.wrap\.busy::before \{[^}]*animation: jushoai-spin/);
  expect(css()).toContain('@media (prefers-reduced-motion: reduce)');
  handle.clearBusy();
  expect(wrap().classList.contains('busy')).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui/button.test.ts -t "shows a spinner"`
Expected: FAIL with "expected false to be true" (busy クラスが存在しない)

- [ ] **Step 3: Write minimal implementation**

CSS ブロック（`.hint` の後など適所）に追記：

```css
.wrap.busy::before { content: ''; flex: none; width: 12px; height: 12px; border-radius: 50%;
  border: 2px solid rgba(255,255,255,.35); border-top-color: var(--jushoai-banner-fg);
  animation: jushoai-spin 0.9s linear infinite; }
@keyframes jushoai-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .wrap.busy::before { animation: none; border-top-color: rgba(255,255,255,.35); opacity: .7; }
}
```

`setBusy` に1行、`clearBusy` に1行を追加：

```typescript
setBusy(stage) {
  busyStage = stage;
  button.textContent = RUN_STAGE_TEXT[stage];
  wrap.classList.add('busy');
  handle.reposition();
},
clearBusy() {
  busyStage = null;
  wrap.classList.remove('busy');
  if (button.textContent !== IDLE_BUTTON_LABEL) button.textContent = IDLE_BUTTON_LABEL;
  handle.reposition();
},
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/ui/button.test.ts -t "shows a spinner"`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ui/button.ts tests/ui/button.test.ts
git commit -m "feat: show a CSS spinner on the banner while busy"
```

---

### Task 2: 経過秒数の表示（タイマーはボタン内に閉じる）

**Files:**
- Modify: `src/ui/button.ts:291-360` (`busyTimer`・`busyStartedAt` の追加と `setBusy`/`clearBusy`/`destroy` の拡張)
- Test: `tests/ui/button.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
it('appends elapsed seconds while busy and keeps counting across stages', () => {
  vi.useFakeTimers();
  const { handle, button } = mount();
  handle.setBusy('preparing');
  // 呼び直後は秒なし（既存の同期的文言を維持）。
  expect(button().textContent).toBe('準備中…');
  vi.advanceTimersByTime(1000);
  expect(button().textContent).toBe('準備中… 1秒');
  // 段階遷移ではカウンタをリセットしない（総経過時間）。
  handle.setBusy('classify');
  expect(button().textContent).toBe('分類中… 1秒');
  vi.advanceTimersByTime(7000);
  expect(button().textContent).toBe('分類中… 8秒');
});

it('stops the busy timer on clearBusy and destroy', () => {
  vi.useFakeTimers();
  const { handle, button } = mount();
  handle.setBusy('classify');
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(3000);
  expect(button().textContent).toBe('分類中… 3秒');
  handle.clearBusy();
  expect(button().textContent).toBe('JushoAI で入力');
  expect(vi.getTimerCount()).toBe(0);
  handle.setBusy('classify');
  expect(vi.getTimerCount()).toBe(1);
  handle.destroy();
  expect(vi.getTimerCount()).toBe(0);
});

it('does not announce elapsed progress through aria-live', () => {
  vi.useFakeTimers();
  const { handle, button } = mount();
  handle.setBusy('classify');
  vi.advanceTimersByTime(5000);
  expect(button().hasAttribute('aria-live')).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui/button.test.ts -t "elapsed seconds"`
Expected: FAIL with "expected '分類中…' to be '分類中… 1秒'" のように秒が付かない

- [ ] **Step 3: Write minimal implementation**

`errorTimer` の隣に状態を追加：

```typescript
let busyTimer: number | undefined;
let busyStartedAt = 0;
const renderBusy = () => {
  if (!busyStage) return;
  const sec = Math.max(0, Math.floor((Date.now() - busyStartedAt) / 1000));
  button.textContent = sec === 0 ? RUN_STAGE_TEXT[busyStage] : `${RUN_STAGE_TEXT[busyStage]} ${sec}秒`;
  handle.reposition();
};
```

`setBusy` を書き換え（初回だけ計時開始、段階遷移では継続）：

```typescript
setBusy(stage) {
  const first = busyStage === null;
  busyStage = stage;
  if (first) {
    busyStartedAt = Date.now();
    window.clearTimeout(busyTimer);
    busyTimer = window.setInterval(renderBusy, 1000);
  }
  renderBusy();
  wrap.classList.add('busy');
  handle.reposition();
},
clearBusy() {
  busyStage = null;
  window.clearInterval(busyTimer);
  busyTimer = undefined;
  wrap.classList.remove('busy');
  if (button.textContent !== IDLE_BUTTON_LABEL) button.textContent = IDLE_BUTTON_LABEL;
  handle.reposition();
},
```

`destroy` に `window.clearInterval(busyTimer);` を `window.clearTimeout(errorTimer);` の隣に追加する。

注意：`vi.useFakeTimers()` 下では `Date.now()` も mock されるため、`advanceTimersByTime(1000)` で秒が進む。`renderBusy` 内の `handle.reposition()` は既存の `setBusy` と同じ呼び出しで、テストの位置アサーションに影響しない（幅スタブが定数のため）。

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/ui/button.test.ts -t "busy"`
Expected: PASS（ただし下記 Step 4b の既存テスト更新が必要になる）

- [ ] **Step 4b: Fix existing expectations that advance time while busy**

タイマー導入により、fake timers で時間を進める既存テスト2件の期待値が変わる。文言を更新する（動作の変更ではなくテストの追従）：

```typescript
// 'keeps the busy wording when the error display restores the badge to the last status'
// 変更前: expect(button().textContent).toBe('分類中…');（4000ms 進行後の行）
// 変更後:
expect(button().textContent).toBe('分類中… 4秒');
```

```typescript
// 'keeps the busy wording on pulseBusy without touching the badge'
// このテストは時間を進めないため変更不要。確認だけする。
```

該当箇所を更新したら `npx vitest run tests/ui/button.test.ts` 全件を通す。

- [ ] **Step 5: Commit**

```bash
git add src/ui/button.ts tests/ui/button.test.ts
git commit -m "feat: show elapsed seconds on the busy banner"
```

---

### Task 3: 再押下の強調応答（`pulseBusy` の可視化）

**Files:**
- Modify: `src/ui/button.ts:71-128` (CSS に `.wrap.pulse` を追加)
- Modify: `src/ui/button.ts:354-360` (`pulseBusy`)
- Test: `tests/ui/button.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
it('emphasizes visibly on pulseBusy and then settles back', () => {
  vi.useFakeTimers();
  const { handle, wrap, button, badge } = mount();
  handle.setStatus({ status: 'available', provider: 'built-in' });
  handle.setBusy('classify');
  handle.pulseBusy();
  expect(wrap().classList.contains('pulse')).toBe(true);
  expect(button().textContent).toBe('分類中…');
  expect(badge().textContent).toBe('AI 有効');
  vi.advanceTimersByTime(400);
  expect(wrap().classList.contains('pulse')).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui/button.test.ts -t "emphasizes visibly"`
Expected: FAIL with "expected false to be true"（pulse クラスがない）

- [ ] **Step 3: Write minimal implementation**

CSS に追記：

```css
.wrap.pulse { filter: brightness(1.25); }
```

`pulseBusy` を書き換え：

```typescript
pulseBusy() {
  // Re-press while running: no double run. Re-asserting the busy wording
  // is itself the visible answer (the display never goes idle mid-run),
  // plus a brief emphasis and a reposition so a layout shift cannot strand it.
  if (busyStage) button.textContent = RUN_STAGE_TEXT[busyStage];
  wrap.classList.remove('pulse');
  // アニメーション再発火のためのリフロー強制ではなくクラスの付け直しで十分
  // （transition のない単発強調のため）。
  wrap.classList.add('pulse');
  window.clearTimeout(pulseTimer);
  pulseTimer = window.setTimeout(() => wrap.classList.remove('pulse'), 300);
  handle.reposition();
},
```

`pulseTimer: number | undefined` を `errorTimer` の隣に宣言し、`destroy` で `window.clearTimeout(pulseTimer);` を追加する。

注意：経過秒タイマーが回っている最中の `pulseBusy` は秒数文言を上書きしないこと。上の実装は `RUN_STAGE_TEXT[busyStage]`（秒なし）を書き込むため、実行から1秒以上経過後の再押下では表示が `分類中…` に戻ってしまう。これを避けるため、`renderBusy()` を呼ぶ形にする：

```typescript
pulseBusy() {
  renderBusy();
  wrap.classList.remove('pulse');
  wrap.classList.add('pulse');
  window.clearTimeout(pulseTimer);
  pulseTimer = window.setTimeout(() => wrap.classList.remove('pulse'), 300);
  handle.reposition();
},
```

`renderBusy` は Task 2 で定義済み。`pulseTimer` の宣言を忘れないこと。

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/ui/button.test.ts`
Expected: PASS（全件）

- [ ] **Step 5: Commit**

```bash
git add src/ui/button.ts tests/ui/button.test.ts
git commit -m "feat: emphasize the busy banner on re-press"
```

---

### Task 4: 回帰確認（呼び出し側・E2E・全体）

**Files:**
- Test only（変更が出たら修正する）
- Modify: `CHANGELOG.md`（Unreleased 追記）

- [ ] **Step 1: 呼び出し側に変更が不要なことを確認する**

`guarded-run.ts` と `start-run.ts` は `setBusy(stage)` シグネチャ不変のため変更なし。以下で裏付ける：

Run: `npx vitest run tests/content/guarded-run.test.ts tests/content/start-run.test.ts`
Expected: PASS（`fakeButton` の `setBusy: vi.fn()` がシグネチャ差異を吸収する）

- [ ] **Step 2: E2E で文言を参照している箇所を探す**

Run: `grep -rn "準備中\|分類中\|送信確認待ち" tests/e2e/ src/ --include="*.ts" | grep -v "button.test\|button.ts\|start-run.ts\|guarded-run\|RUN_STAGE_TEXT"`
Expected: ヒットがあれば、そのテストが秒数付き文言でも通るか確認し、必要なら期待値を更新する。ヒットなしなら何もしない。

- [ ] **Step 3: 全体検証**

Run: `npx tsc --noEmit && npx oxlint --deny-warnings src/ui/button.ts && npx vitest run tests/ui/button.test.ts`
Expected: すべて PASS

- [ ] **Step 4: CHANGELOG に1行追記する**

```markdown
- 青ボタン押下後の待ち時間に進捗が見えるようにした（回転表示・段階＋経過秒・再押下の応答）。実行内容の変更はない
```

- [ ] **Step 5: Commit**

```bash
git add CHANGELOG.md
git commit -m "docs: changelog for busy progress feedback"
```

---

## Self-Review

- **Spec coverage（PBI `pbi/2026-12-09-292-feat-busy-progress-feedback.md` との対応）:**
  - 長時間待ちの可視化（段階＋秒＋スピナー）→ Task 1・2 ✅
  - 再押下は二重実行せず再提示 → Task 3（`pulseBusy`、ガード本体は `guarded-run` の既存動作を維持）✅
  - reduced-motion 静止 → Task 1（CSS のみ）✅
  - 全経路タイマー停止・文言復帰 → Task 2（`clearBusy`/`destroy`）＋ Task 4 ✅
  - `aria-live` 禁止・バッジ不変 → Task 2 のテストで pin ✅
  - バッジ層不変 → 触っていない ✅
- **Placeholder scan:** 具体コード・コマンド・期待出力を各ステップに記載済み。「適宜」等の曖昧表現なし ✅
- **Type consistency:** `renderBusy`・`busyTimer`・`busyStartedAt`・`pulseTimer` の命名を Task 1〜3 で統一。`RUN_STAGE_TEXT`・`IDLE_BUTTON_LABEL` は既存定義を流用 ✅
- 既存テストへの影響は Task 2 Step 4b で明示的に対処（二重実行抑止など他テストは fake timers 下でも秒更新の影響を受けないことを確認済みの範囲で記載）
