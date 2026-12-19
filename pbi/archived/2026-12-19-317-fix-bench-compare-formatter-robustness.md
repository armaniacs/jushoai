# PBI: bench --compare 整形の境界入力で落ちないようにし中央値 0 の比較を回帰ピンする

## ユーザーストーリー
JushoAI の保守者として、`node scripts/bench.mjs --compare prev.json` の比較出力が境界入力でも壊れず、前回中央値 0 の差分が正しく表示され続けてほしい、なぜならベンチ比較は性能退行検出の根拠であり、出力がクラッシュしたり誤表示されたりすると計測のたびに手で裏取りが必要になるから

## ビジネス価値
- 性能比較を 1 コマンドで根拠として使える状態を保つ
- 測定方法: tests/scripts/bench.test.ts の回帰ピンが緑であること(旧実装だと落ちるピンを含む)

## 出どころ
- 2026-12-19 の /code-review (コード簡素化差分へのレビュー) 提案 1 と 2
- 現状確認 (2026-12-19): scripts/bench.mjs の formatComparisonRow は両中央値が非 null のとき c.deltaMs.toFixed を呼ぶ。diffBenchmarks は deltaMs null を「どちらかの中央値が null」のときだけ返すので通常の呼び出しでは到達しないが、手編集や旧版の JSON を --compare に渡すと TypeError になる
- 同レビューで前回中央値 0 (deltaPct null → n/a 表示) の分岐に回帰ピンがないことも確認。この分岐は旧実装が removed と誤表示していたバグの修正 (2026-12-19) で入ったばかりで、ピンがないと再発しても検出できない

## 優先度
- RICE スコア: 18 (Reach=2 / Impact=1 / Confidence=90% / Effort=0.1人週)
- 根拠: ベンチツールは現場で使われている (scripts/bench.mjs は PBI-315 で追加) が、落ちる入力は台帳外の手編集 JSON に限られる。影響は小さいが修正も微小

## BDD受け入れシナリオ

```gherkin
Scenario: 前回中央値が 0 の比較でも実差分が表示される
  Given 前回ベンチマークの tests ワークロードの中央値が 0ms である
  When  今回の結果と比較してサマリーを整形する
  Then  比較行は removed ではなく実差分と n/a のパーセントで表示される

Scenario: 台帳外の比較行でも例外にならない
  Given 比較行に previousMedian と currentMedian が両方あるのに deltaMs が null のエントリがある
  When  サマリーを整形する
  Then  TypeError にならず差分が n/a で表示される
```

## 受け入れ基準
- [x] 前回中央値 0 のケースのピンが tests/scripts/bench.test.ts に追加され、removed と誤表示する旧実装だと落ちる
- [x] 両中央値あり + deltaMs null の入力で formatSummary が例外を投げず差分を n/a 表示する
- [x] make check 緑

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- なし (拡張機能の挙動に触れない開発ツールのため)

### 統合テスト
- なし (IO は CLI 端に限られ、E2E 相当の表面がない)

### 単体テスト
- diffBenchmarks: 前回中央値 0 のワークロード対が deltaPct null を返すことの pin
- formatSummary: 前回中央値 0 の比較行が removed にならず n/a 表示になることの pin
- formatSummary: 両中央値あり + deltaMs null の比較行で例外にならないことの pin
- 境界値: 差分 0ms の符号 (+0.0ms) は既存ピンが担保

## 実装アプローチ
- **Outside-In**: このモジュールは純関数 (IO は CLI 端) のため単体テスト面が最外殻。テストを先に RED にしてから実装する
- **Red-Green-Refactor**: (1) ピン追加で RED (deltaMs null ケースは現状 TypeError で落ちることを確認) → (2) formatComparisonRow にガード追加で GREEN → (3) 表示文言を既存ピンと突き合わせて整理

## 見積もり
1 SP （要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし (2026-12-19 の簡素化差分が main に取り込まれていることが前提)
- テスタビリティ: formatComparisonRow は非 export。ピンは既存ピンと同じく formatSummary(diffBenchmarks(...)) の toContain 方式に揃え、内部関数に結合しない
- 非機能要件: なし

## 実装者向け注記

### 現状コードの確認
（2026-12-19 作成時に現存確認済み。着手時に再確認すること）
```bash
grep -n "formatComparisonRow" scripts/bench.mjs
grep -n "n/a" tests/scripts/bench.test.ts || echo "no pin yet"
```

既実装の可能性について: 2026-12-19 時点で n/a 分岐のピンは未実装、deltaMs null のガードも未実装であることをレビュー時に直接確認済み。

### 実装手順
1. tests/scripts/bench.test.ts の diffBenchmarks テストに前回中央値 0 のワークロード対を足し、deltaPct が null で返ることを pin する
2. formatSummary のテストに (a) 前回中央値 0 の比較行が removed と表示されないこと、(b) deltaMs null + 両中央値ありの入力で例外にならず差分が n/a になることを pin する (RED を確認)
3. scripts/bench.mjs の formatComparisonRow にガードを追加する (deltaMs が null のとき差分を n/a 表示)
4. npx vitest run tests/scripts/bench.test.ts で GREEN を確認し、その後 make check

### 落とし穴
- n/a 表示の行全体を厳密 pin すると文言調整のたびに壊れる。既存ピンと同じ toContain 方式で必要な断片だけを見る
- ガードを diffBenchmarks 側 (null を許さないバリデーション) に置く案もあるが、比較行を直接 formatSummary に渡す経路もあるので整形側で落ちないようにする
- 両中央値が null のエントリまで守ろうとすると過剰防衛になる。added/removed 判定の順序 (previousMedian null → currentMedian null → deltaMs null) を保てば自前の diffBenchmarks 経由では到達しない

## Definition of Done
- [x] 全 BDD シナリオが自動テストとして実装されパスする
- [x] テストカバレッジが基準を満たす (単体 pin 追加)
- [x] コードレビュー完了（2026-12-19 AI レビューで Approve 相当。PR #107 精査済み。ユーザー承認 2026-12-19（PR #110 の 'ok' コメント））
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み (本 PBI の実装記録)

## 実装記録
- 2026-12-19。RED: formatSummary に台帳外行(両中央値あり + deltaMs null)の pin を追加し TypeError(bench.mjs の formatComparisonRow)を確認。diffBenchmarks に前回中央値 0 で deltaPct null を返す pin、formatSummary に removed 誤表示がないことの回帰 pin を追加(いずれも旧実装だと落ちる)
- GREEN: formatComparisonRow に deltaMs null ガードを追加(差分を n/a 表示)。added/removed 判定の順序は不変
- tests/scripts/bench.test.ts 25 tests(追加 3 件)。make check 緑
- コードレビュー: 2026-12-19 に AI レビューで Approve 相当（PR #107 精査済み）。ユーザー承認 2026-12-19（PR #110 の 'ok' コメント）
