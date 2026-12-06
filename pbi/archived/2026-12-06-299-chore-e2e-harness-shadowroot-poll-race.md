# PBI: E2E ハーネスの shadow root 待ちが UI 破棄と競合しても偽失敗しないようにする

## ユーザーストーリー
拡張の変更を E2E で検証する開発者として、ハーネスの待ち処理が拡張 UI の破棄と競合しても偽失敗しないでほしい、なぜなら flaky な赤は実後退の調査コストを増やし、後退の見逃しや審査の遅れにつながるから (PR #58 の後退調査でもハーネス由来のスタックが失敗ログに混入した)

## 優先度
- 順位: 2 / 6
- RICEスコア: 27 (Reach=3 / Impact=1 / Confidence=90% / Effort=0.1人週)
- 根拠: 機序は PR #58 の Chrome 側調査で実測 (失敗スタックに shadowRootsOf 経由の throw が混入)。テスト基盤のみの変更で製品コードに触れない。298 と同点だが製品コード直行ではないため下位

## BDD受け入れシナリオ

```gherkin
Scenario: 待ちの間に host が破棄されても偽失敗しない
  Given 拡張 UI の host が DOM に存在する
  When  poll の間にその host が破棄される (チップの自動消去など)
  Then  ハーネスは再取得で回復し、偽失敗を報告しない

Scenario: 対象が実在するときの待ちは今までどおり
  Given 拡張 UI が表示されている
  When  ハーネスが shadow root 内の要素を待つ
  Then  要素が見つかり、既存のアサーションは変わらない
```

## 受け入れ基準
- [x] `shadowRootsOf` (tests/e2e/harness.ts の待ち seam) が、`findElements` と `getShadowRoot` の間に host が破棄されても throw しない (stale 要素を除外して再取得)
- [x] `pollShadow` と `pollShadowOrNull` の意味論 (タイムアウト・null 許容) を維持する
- [x] 製品コード (src/) は不変
- [x] 両ブラウザの E2E (`HEADLESS=1 make e2e-firefox` / `HEADLESS=1 make e2e-chrome`) が緑

## テスト戦略
- E2E: 既存スイート全件が緑であること (ハーネス自体の意味論が変わっていない証拠)
- 単体: ハーネスは直接の単体を持たないため、競合を再現する小さい回帰ケースを harness 内 helper に置けるなら追加 (作り込みが必要なら追加しないと判断して記録)

## 見積もり
0.1人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -n "shadowRootsOf\|pollShadow" tests/e2e/harness.ts
```
PR #58 の診断 (ローカル進捗台帳から要点転記) による現状:

- harness.ts の 494 行目付近 `shadowRootsOf` は `findElements` の結果を使って `getShadowRoot` を呼ぶため、その間に host が破棄されると stale element 例外で throw する
- `pollShadowOrNull` は例外を握りつぶすが `pollShadow` はしないため、競合時の偽失敗になる
- チップの 60 秒自動消去がこの競合を到達可能にしている

### 実装手順
1. seam の再取得方針を決める (1 回の再試行 / stale 要素の除外など) し、実装記録に残す
2. 実装する
3. 両ブラウザの E2E を緑にする

### 落とし穴
- リトライでタイムアウトの意味論を変えない (上限時間は不変)
- 握りつぶしを広げすぎると本当の後退も飲むため、stale element 例外のみを対象にする
- コードコメントにタスク ID (PBI 番号等) を書かない (リポジトリ規約)

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [ ] コードレビュー完了（GitHub PR での approve を必須とする）
- [x] 再取得方針の決定と理由が実装記録に残っている
- [x] ドキュメント更新済み（製品挙動に触れないため CHANGELOG 不要の判断を記録）

## 出どころ
- PR #58 (undo チップ後退修正) の診断サブエージェント報告の第 2 問題「shadowRootsOf can throw mid-poll when a host is removed between findElements and getShadowRoot」(2026-12-05、進捗台帳に記録)

## 実装記録

- 実装コミット: 18f88ca (PR #59 でマージ済み 892a761)

### 再取得方針の決定と理由

- 方針: `shadowRootsOf` の host スキャンで `getShadowRoot` が host 破棄系の例外を投げたら、その host をスキップする。リトライループは入れず、再取得は既存の poll 機構に任せる (driver.wait が次の tick で `findElements` からやり直す)
- 理由: 破棄された host は読むべき UI を持たないので、その tick ではスキップして次の tick で取り直すのが待ちの意味論と素直に一致する。`pollShadow` / `pollShadowOrNull` のコードは変更せず、上限時間 (15 秒) と null 許容の契約は不変。スキップ後も同一 tick 内の残りの host は読み続けるため、破棄が 1 host だけのときは同一 tick で読みが完了する
- 対象外にした競合窓: `getShadowRoot` 成功後、read の内側 (`root.findElements` や `click`) で host が破棄される窓。PR #58 で実測されたのは host スキャン側のみで、read への保護はクリックの意味論にまで握りつぶしを広げることになるため、未実測のこの窓は触らない判断とした。必要になったら別途検討する

### stale 判定の実装

- `isDestroyedHostError` を harness に置き、host 破棄系の 2 クラスだけを対象にする
  - `error.StaleElementReferenceError` の instanceof (破棄された要素への標準的な応答)
  - Chrome が host の参照は解決するものの shadow root が切断されているときに返す `detached shadow root` 応答の判定
- `detached shadow root` は実行時の selenium-webdriver (4.54) が独自クラスにデコードするが、`@types/selenium-webdriver` (4.35) に型宣言が無いため、`err.name === 'DetachedShadowRootError'` で判定する (実行時のデコーダは例外の name にクラス名を入れるため、実クラスと同じ文字列で一致する)
- `no such shadow root` は握りつぶさない。UI の mount 自体が失敗している状態であり本当の後退のため、従来どおり失敗させる
- 家族外の例外はすべて従来どおり reader に伝播する

### 単体テスト

- `tests/e2e/harness.test.ts` を新設し、公開 reader の `panelElement` 経由で seam を叩く 3 ケースを追加した
  1. stale で落ちる host をスキップして、後続の生きている host から読みを取る
  2. detached shadow root も同様にスキップする
  3. 家族外の例外 (`no such shadow root`) は失敗を維持する
- driver・host・shadow root は最小フェイクで再現する。60 秒タイマに依存する実ブラウザでの競合再現は flaky になるため作り込まない判断とし、意味論が変わっていないことは既存 E2E 全件で担保する
- BDD シナリオとの対応: 「待ちの間に host が破棄されても偽失敗しない」が上記 1〜2、「対象が実在するときの待ちは今までどおり」が上記 3 と既存 E2E 全件の緑に対応する

### 検証結果

- `make check`: EXIT 0 (typecheck + lint + test 209 files / 3590 passed + 1 expected fail + 両ブラウザの build + manifest 検査 + web-ext lint)
- `HEADLESS=1 make e2e-firefox`: 25/25 passed (49.41 秒)、EXIT 0
- `HEADLESS=1 make e2e-chrome`: 28/28 passed (44.49 秒)、EXIT 0
- 製品コード (`src/`) は不変。変更はテスト基盤のみで製品挙動に触れないため、CHANGELOG は更新しないと判断した
