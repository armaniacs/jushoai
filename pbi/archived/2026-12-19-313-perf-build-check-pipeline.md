# PBI: ビルドと `make check` の固定費を削る

## ユーザーストーリー
開発者として、Chrome/Firefox ビルドと `make check` の起動待ちを短くしたい、なぜなら細かな修正のたびに WXT の起動と型生成を重複して払うとフィードバックが遅くなるから

## 優先度
- 順位: 性能調査ラウンド 2（ビルド・検証パイプライン層）
- RICEスコア: 60（Reach=20 / Impact=2 / Confidence=75% / Effort=0.5人週）
- 根拠: Chrome/Firefox を別プロセスでビルドすると WXT/Vite の起動・設定読み込みを2回払い、`typecheck` も `.wxt` が存在するのに毎回 `wxt prepare` を実行していた

## BDD受け入れシナリオ

```gherkin
Scenario: Chrome と Firefox を1プロセスでビルドする
  Given 両ブラウザ向けの配布物を作りたい
  When make build-all（または make test-build）を実行する
  Then WXT の起動を1回に抑えつつ dist/chrome-mv3 と dist/firefox-mv3 の両方が生成される

Scenario: 生成済みの WXT 型を再生成しない
  Given .wxt/tsconfig.json と .wxt/wxt.d.ts が存在する
  When make typecheck を実行する
  Then npx wxt prepare を実行せずに型検査だけを行う

Scenario: クリーン環境では型生成が走る
  Given .wxt が存在しない（npm ci --ignore-scripts 直後など）
  When make typecheck または CI の明示ステップを実行する
  Then wxt prepare が実行されて型が生成される
```

## 受け入れ基準
- [x] `scripts/build-both.mjs` が WXT の `build()` API で Chrome → Firefox を1プロセスでビルドする
- [x] `npm run build:all` / `make build-all` を追加し、`make test-build` は `build-all` を使う
- [x] `make typecheck` は `.wxt/tsconfig.json` と `.wxt/wxt.d.ts` が無いときだけ `npx wxt prepare` を実行する
- [x] `.github/workflows/check.yml` のコメントを実装に合わせ、明示的な `wxt prepare` は維持する
- [x] 生成された両 manifest が `test:build` と `make check` で緑

## テスト戦略
- E2E: なし
- 統合: `make test-build` → 7 build tests / 62 tests パス、`make check` 全体パス
- 単体: 特になし（ビルド成果物と manifest 検査で担保）

## 見積もり
0.5人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
```bash
rg -n "wxt prepare" Makefile .github/workflows package.json
cat Makefile
```

### 実装手順
1. `scripts/build-both.mjs` を追加し、`wxt` の `build({ browser })` を順に呼ぶ
2. `package.json` に `build:all` を追加し、Makefile の `build-all` / `test-build` を差し替える
3. Makefile の `typecheck` を条件付き prepare に変更する
4. CI の明示 prepare はクリーン環境用に残す

### 落とし穴
- WXT の `build()` は既定 root/config を解決するため、リポジトリルートで実行する必要がある（npm script 経由で担保）
- Firefox は `manifestVersion: 3` を明示する（`wxt build -b firefox --mv3` と同等）
- CI の `npm ci --ignore-scripts` では postinstall が走らないため、明示的な `npx wxt prepare` を消してはいけない

## Definition of Done
- [x] 全BDDシナリオが自動テスト（ビルド検査・manifest 検査）と実測でパスする
- [x] 既存の個別ビルド `npm run build` / `npm run build:firefox` は維持
- [x] コードレビュー完了
- [x] ドキュメント更新済み（CHANGELOG Unreleased）

## 実装記録・計測

- 2ブラウザビルド: 別プロセス連続（`npm run build && npm run build:firefox`）user 時間 約1.77s → `node scripts/build-both.mjs` 約1.15s（同一環境の実測。約0.6s短縮）
- `wxt prepare` の重複実行を削減（単体計測 約0.5〜1.0s。生成済みファイルがある通常の `make check` ではスキップ）
- `make check` 緑（3686 tests + 62 build tests、web-ext lint 警告2件は既知）
- 見送り: `node_modules/.vitest-cache` の CI `actions/cache` 永続化は、キャッシュ restore/save のオーバーヘッドが import/transform 短縮を上回る可能性があり、効果測定できるまで未導入
