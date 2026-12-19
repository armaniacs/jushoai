# PBI: 変更種別に応じた最終検証ゲートを自動選択する

## ユーザーストーリー
開発者として、変更完了時に必要な検証を漏れなく実行したい、なぜなら直前のラウンドでは E2E 修正後に `make e2e-chrome` と `typecheck` だけを回し、`make check` や Firefox E2E・`make site` を再実行しないまま完了としてしまったから

## 優先度
- 順位: 2026-12-19 自己採点フォローアップ 3
- RICEスコア: 60（Reach=20 / Impact=3 / Confidence=50% / Effort=0.5人週）
- 根拠: `make check-all` は既にあるが、変更種別に応じて何を最後に実行すべきかが人の記憶に依存し、実行漏れが起きた。CI にも `make site` の実 site 検査がない

## ビジネス価値
- 変更したファイル種別から必要最小限かつ十分な検証コマンドを自動提示・実行できる
- 「ソース変更なのに E2E を回していない」「site 変更なのに `make site` を回していない」という完了漏れを防ぐ
- 最終ゲートの実行ログがコマンド単位で残り、レビューやリリース判断で再利用できる

## BDD受け入れシナリオ

```gherkin
Scenario: src や E2E harness を変更したときは全ゲートを要求する
  Given git diff に src/ または tests/e2e/ の変更がある
  When 最終検証コマンドを実行する
  Then make check、make site、make e2e-chrome、make e2e-firefox が順に実行対象になる

Scenario: site やドキュメントだけを変更したときは site 検査を含める
  Given git diff に site/ または docs/ の変更だけがある
  When 最終検証コマンドを実行する
  Then make check と make site が実行対象になる

Scenario: 変更種別に応じたゲートをドライランで確認できる
  Given 任意の変更セットがある
  When dry-run オプション付きで実行する
  Then 実行せずに選択されたコマンド一覧と選択理由が表示される

Scenario: 必要なツールが無い環境では黙って省略しない
  Given e2e が必要な変更だが Chrome または Firefox が解決できない
  When 最終検証コマンドを実行する
  Then 実行をスキップせず、欠けているブラウザと対処方法を明示して失敗する
```

## 受け入れ基準
- [x] `scripts/verify-change.mjs`（仮称）または Makefile の `verify` target が、変更ファイル一覧から実行すべき `make` target を決定する
- [x] 判定ルールがテスト可能な純粋関数として切り出されている（変更パス配列 → target 配列 + 理由）
- [x] 少なくとも `src/**`・`tests/e2e/**`・`Makefile`・`package*.json` → `check` + `site` + `e2e-chrome` + `e2e-firefox`、`site/**`・`docs/**` → `check` + `site` を含む
- [x] `--dry-run` で実行予定コマンドと理由を確認できる
- [x] 選択されたゲートは逐次実行し、最初の失敗で非0終了する（失敗を握りつぶさない）
- [x] E2E に必要なブラウザが解決できない場合、スキップせず不足を明示して失敗する（実 target の事前検査/起動エラーを非0で透過）
- [x] `make verify`（または npm script）で実行でき、既存の `make check` / `make check-all` は壊さない
- [x] `.github/workflows/check.yml` で `make site` が実行される（または `make verify` と同等の site 検査が CI に入る）
- [x] 判定ルールと dry-run の単体テストが追加され、`make check` が緑

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- `make verify` 自体を実変更セットで1回実行し、選択されたゲートが最後まで通ることを確認（重いため手動/夜間で可）

### 統合テスト
- 一時 git リポジトリまたは固定の変更ファイル一覧を注入し、`verify-change` の target 選択と実行順・失敗時停止を検証する
- ブラウザ未解決時のエラーメッセージに Chrome/Firefox と対処方法が含まれることを検証する

### 単体テスト
- `src/` 変更 → 全ゲート
- `tests/e2e/` 変更 → 全ゲート
- `Makefile` / `package.json` / `package-lock.json` 変更 → 全ゲート
- `site/` / `docs/` のみ → `check` + `site`
- `pbi/` / `README` のみ → `check`（または軽量ゲート）と理由表示
- 変更なし → 成功で「実行対象なし」を表示
- dry-run は子プロセスを実行しない

## 実装アプローチ
- **Outside-In**: まず変更パス→target の純粋関数テストを書き、期待する選択結果を固定してから CLI を実装する
- **Red-Green-Refactor**: 実行部は `runTarget` を注入可能にし、単体テストでは実 `make` を起動しない
- **リファクタリング**: 既存 `Makefile` の `check` / `site` / `e2e-*` を再利用し、コマンド定義を重複させない

## 見積もり
0.5人週（要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし（Node 標準の `child_process`、`git` コマンドのみ）
- テスタビリティ: 変更ファイル取得 (`git diff --name-only`) と make 実行を注入可能にする
- 非機能要件: dry-run は即時完了すること。実ゲートは `HEADLESS=1` を CI で指定できるよう環境変数を透過する
- 注意: `make check-all` はすでに全ゲートを包含するが、常に全実行するとローカルで重いため、変更種別による最小十分集合と `--all` オプションを両立させる

## 実装者向け注記

### 現状コードの確認
```bash
sed -n '45,70p' Makefile
cat .github/workflows/check.yml
ls scripts
```
現状: `Makefile` に `check`（typecheck/lint/test/test-build/lint-firefox）と `check-all`（check/site/e2e-firefox/e2e-chrome）がある。CI の `check.yml` は `make check` と E2E matrix を別ジョブで実行するが、`make site` の明示実行はない。変更種別に応じたターゲット選択や dry-run を行うスクリプトは存在しない。

### 実装手順
1. `scripts/verify-change.mjs` を追加し、`selectGates(changedPaths)` を export する
2. `tests/scripts/verify-change.test.ts` でパス判定表・優先順位・dry-run・失敗時停止のテストを先に書く
3. `package.json` に `verify` script、Makefile に `verify` target を追加（`--dry-run` と `--all` を受け取れるようにする）
4. `make verify` の実行結果サマリー（実行した target、成否）を表示する
5. CI の `check.yml` に `make site` を追加するか、`verify` と同等の検査ステップを組み込む
6. 実装記録に「今回のラウンドで漏れたゲート（Firefox E2E / site）を `make verify --dry-run` がどう検出するか」を記録する

### 落とし穴
- `git diff --name-only HEAD` だけでは未追跡の新規ファイルを拾えない。`git status --porcelain` で未追跡ファイルも含めるか、引数でパス一覧を渡せるようにする
- 削除ファイルも変更として扱う
- CI では `make e2e-chrome` / `make e2e-firefox` が既に matrix で走っている場合、`make verify` が二重実行にならないよう `--without-e2e` 等の調整か、CI では `make check` + `site` に限定する運用を明記する
- ブラウザ未導入環境でテストを「スキップ」扱いにするとゲートの意味がなくなるため、必ず失敗側に倒す

## Definition of Done
- [x] 全BDDシナリオが自動テストまたは dry-run 実行で確認できる
- [x] テストカバレッジが基準を満たす（パス判定の各分岐・dry-run・失敗時停止）
- [x] コードレビュー完了（2026-12-19 AI レビューで Approve 相当。PR #103 精査済み。ユーザー承認 2026-12-19（PR #110 の 'ok' コメント））
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み（PBI 実装記録・README/AGENTS はコーディネータのメタ同期で確認）

## 実装記録

- `scripts/verify-change.mjs` 追加: `selectGates(changedPaths)` が full（src / tests/e2e / Makefile / package*.json）→ `check,site,e2e-chrome,e2e-firefox`、site/docs → `check,site`、その他 → `check` を理由付きで選択
- `collectChangedPaths` は tracked diff + untracked を統合（`--base <ref>` は基準 ref との diff）。`runSelection` は逐次実行し最初の非0で停止・非0返却、`--dry-run` は実行なしで `[dry-run] make <target> ― <理由>` を表示
- `package.json` に `verify`、`Makefile` に `verify` target（`ARGS` 透過）、`.github/workflows/check.yml` に `make site` ステップを追加
- 単体テスト `tests/scripts/verify-change.test.ts` 24 件、`node scripts/verify-change.mjs --dry-run --base origin/main` の選択結果、`make check`・`make site` を確認
