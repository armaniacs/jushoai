# PBI: テスト・ビルド性能を再現可能に計測するベンチマークを追加する

## ユーザーストーリー
開発者として、テスト・ビルドの性能改善を同一条件で再現可能に計測したい、なぜなら前回の単発計測は他プロセスの負荷で大きくぶれ、改善幅を比較・共有しづらかったから

## 優先度
- 順位: 2026-12-19 自己採点フォローアップ 2
- RICEスコア: 40（Reach=20 / Impact=2 / Confidence=50% / Effort=0.5人週）
- 根拠: PBI-312/313 の計測は `time` と JSON レポートの単発値で、負荷・ウォームアップ・中央値の統制が無かった

## ビジネス価値
- 性能改善の前後比較を中央値・最小値・最大値・実行条件付きで残せる
- CI や依存更新後に「いつの計測か・どの Node/CPU か・何回実行したか」が追える
- 性能リグレッションを主観や単発値ではなく再現手順で議論できる

## BDD受け入れシナリオ

```gherkin
Scenario: 固定ワークロードを複数回実行して統計を出す
  Given ベンチマーク対象（Vitest の対象スイート / 両ブラウザビルド）が指定されている
  When ベンチマークコマンドを指定回数実行する
  Then ウォームアップ1回を除いた各回の所要時間と中央値・最小値・最大値が JSON とサマリーで出力される

Scenario: 実行環境とコミットを記録する
  Given ベンチマークを実行する
  When 結果を出力する
  Then Node バージョン・プラットフォーム・CPU コア数・git コミット SHA・実行コマンド・時刻が結果に含まれる

Scenario: 比較用に前回結果と差分を出せる
  Given 以前の結果 JSON が保存されている
  When 比較オプション付きでベンチマークを実行する
  Then 対象ごとに中央値の差分（ms / %）が表示される
```

## 受け入れ基準
- [x] `scripts/bench.mjs`（仮称）が Node 標準機能のみで実装され、追加の外部ベンチマーク CLI に依存しない
- [x] 固定ワークロードとして少なくとも「テスト（例: `npx vitest run`）」「ビルド（例: `node scripts/build-both.mjs`）」を計測できる
- [x] デフォルト実行回数（例: 3〜5回）とウォームアップ1回を持ち、`--runs` で変更できる
- [x] 結果に統計（median/min/max）と環境情報（Node・platform・arch・CPU数・git SHA）が含まれる
- [x] 結果 JSON を保存でき、`--compare` で前回との中央値差分を表示できる
- [x] 統計計算と引数パースが純粋関数として単体テストされている
- [x] `make bench`（または npm script）で実行でき、`make check` の必須ゲートには含めない（実行時間が長いため）
- [x] 初回計測結果を PBI または docs に記録し、PBI-312/313 の改善幅を再測定する

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- なし（開発者向けローカルツール。実ワークロードの1回実行で CLI のスモークを確認）

### 統合テスト
- モックの子プロセス実行関数を注入し、指定回数＋ウォームアップ回数だけ実行されること、失敗時に非0終了することを検証する

### 単体テスト
- `median` / `min` / `max` の計算（偶数個・奇数個・同値・1サンプル）
- `--runs` のバリデーション（0以下・非整数を拒否）
- 比較差分の計算（増加・減少・対象追加/削除）
- 環境情報の整形（git SHA 取得失敗時も落ちない）

## 実装アプローチ
- **Outside-In**: まず統計・引数・比較の純粋関数テストを書き、失敗を確認してから CLI を組み立てる
- **Red-Green-Refactor**: `scripts/bench.mjs` は `runBench({ runner, env, now })` のように I/O を注入可能にし、テストでは実プロセスを起動しない
- **リファクタリング**: 計測対象は設定配列で表現し、テスト/ビルドを追加するときは1行追加で済む形にする

## 見積もり
0.5人週（要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし（Node 標準の `child_process`, `node:perf_hooks` 等のみ。`hyperfine` は環境依存のため使わない）
- テスタビリティ: `scripts/bench.mjs` から純粋関数を export し、`tests/scripts/bench.test.ts` でテストする
- 非機能要件: ベンチマーク実行は開発者が明示的に行う。`make check` / CI 通常テストには含めない
- 注意: バックグラウンド負荷の影響は完全には消せないため、結果には実行環境を併記し、単発値ではなく中央値と全サンプルを保存する

## 実装者向け注記

### 現状コードの確認
```bash
rg -n "hyperfine|performance\\.now|bench" Makefile package.json scripts tests | head -30
```
現状: 計測は `tests/core/nfkc-once.test.ts` と `tests/core/classify-rules.test.ts` の性能スモーク、および `tests/e2e` のタイムアウトに散在するだけで、横断的なベンチマークコマンドは存在しない。`make check` はテスト・ビルドを含むが実行時間を記録しない。

### 実装手順
1. `scripts/bench.mjs` を追加し、純粋関数 `computeStats(samples)` / `parseBenchArgs(argv)` / `diffStats(prev, next)` を export する
2. `tests/scripts/bench.test.ts` で統計・引数・比較の単体テストを先に書く
3. `node scripts/bench.mjs --runs 3` でテストと `build-both.mjs` を計測し、JSON を `tmp/bench-<timestamp>.json`（git 管理外）か指定パスへ保存する
4. `package.json` に `bench` script、Makefile に `bench` target（`make check` には依存させない）を追加する
5. PBI-312/313 の改善項目（`fastWaitFor` / site fixture / `build-both`）を同じコマンドで再計測し、中央値を実装記録に残す

### 落とし穴
- ビルドの初回実行は transform/cache のウォームアップで速くなるため、必ずウォームアップを1回入れてからサンプルを取る
- テスト実行プロセスの並列度はマシンのコア数に依存するため、CPU 数・Node バージョンを結果に残す
- `make check` にベンチを混ぜると CI 時間が増えるため、通常ゲートとは分離する
- 既存の `tmp/` は gitignore 済みか確認し、結果ファイルを誤ってコミットしない

## Definition of Done
- [x] 全BDDシナリオが自動テストまたは実行手順で確認できる
- [x] テストカバレッジが基準を満たす（統計・引数・比較・I/O 注入）
- [x] コードレビュー完了（2026-12-19 AI レビューで Approve 相当。PR #105 精査済み。中央値 0 の比較行の誤表示は #106 で修正・#107 で回帰ピン済み。ユーザー承認 2026-12-19（PR #110 の 'ok' コメント））
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み（README 開発者向け・PBI 実装記録）

## 実装記録

- `scripts/bench.mjs` を追加。純粋関数 `computeStats` / `parseArgs` / `runWorkloads`（execute 注入）/ `diffBenchmarks` / `formatSummary` / `collectEnvInfo` を export
- ワークロードは `tests`（`node node_modules/vitest/vitest.mjs run`）と `build`（`node scripts/build-both.mjs`）。デフォルト `runs=3` / `warmup=1`
- `--only` / `--out`（既定 `tmp/bench/<timestamp>.json`） / `--compare <prev.json>` / `--help`、引数バリデーション
- `package.json` に `bench`、Makefile に `bench` target を追加（`make check` には含めない）。README 開発者向けコマンドにも追記
- 単体テスト `tests/scripts/bench.test.ts` 22 件
- 初回実測（Node v26.15.1 / darwin-arm64 / 8 CPUs / git 2749fa1 / ノイズの多い実行環境）:
  - `make bench`（runs=3, warmup=1）: tests median **4079.9ms**（min 4054.6 / max 4122.2）、build median **727.5ms**（min 714.3 / max 933.6）
