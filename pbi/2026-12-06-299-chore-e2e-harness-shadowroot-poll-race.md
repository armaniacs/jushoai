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
- [ ] `shadowRootsOf` (tests/e2e/harness.ts の待ち seam) が、`findElements` と `getShadowRoot` の間に host が破棄されても throw しない (stale 要素を除外して再取得)
- [ ] `pollShadow` と `pollShadowOrNull` の意味論 (タイムアウト・null 許容) を維持する
- [ ] 製品コード (src/) は不変
- [ ] 両ブラウザの E2E (`HEADLESS=1 make e2e-firefox` / `HEADLESS=1 make e2e-chrome`) が緑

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
- [ ] 全BDDシナリオが自動テストとして実装されパスする
- [ ] コードレビュー完了（GitHub PR での approve を必須とする）
- [ ] 再取得方針の決定と理由が実装記録に残っている
- [ ] ドキュメント更新済み（製品挙動に触れないため CHANGELOG 不要の判断を記録）

## 出どころ
- PR #58 (undo チップ後退修正) の診断サブエージェント報告の第 2 問題「shadowRootsOf can throw mid-poll when a host is removed between findElements and getShadowRoot」(2026-12-05、進捗台帳に記録)
