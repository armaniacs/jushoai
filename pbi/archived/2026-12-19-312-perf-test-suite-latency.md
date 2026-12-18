# PBI: テストスイートの待ち時間を減らす

## ユーザーストーリー
開発者として、テスト実行の待ち時間を短くしたい、なぜなら変更のたびに `npm test` / `make check` を回すフィードバックループが遅いと開発とレビューの速度が落ちるから

## 優先度
- 順位: 性能調査ラウンド 1（テスト層）
- RICEスコア: 80（Reach=20 / Impact=2 / Confidence=80% / Effort=0.4人週）
- 根拠: ローカル計測で全テストの所要時間の大半が `vi.waitFor` の 50ms ポーリング待ちと、fixture の再生成・タイマー待ちだった

## BDD受け入れシナリオ

```gherkin
Scenario: 非同期UIの待機が 50ms 単位で遅くならない
  Given クリックや保存の完了を vi.waitFor で待つテストがある
  When 結果がマイクロタスク内で確定する
  Then ポーリング間隔 1ms で完了し、同じテストがパスする

Scenario: site テストが毎回同じ fixture を作り直さない
  Given buildSite / checkSite のテストが複数ある
  When テストファイル内で共有できる fixture を使う
  Then 検証内容は変えずに各テストのビルドとファイル書き込みが減る

Scenario: 非同期チェーンの待機を実時間タイマーに依存しない
  Given AI 設定や options のテストが setTimeout(0) で settle している
  When setImmediate ベースの同じマクロタスク待ちにする
  Then 全テストが同じ挙動でパスし、実行時間が短くなる
```

## 受け入れ基準
- [x] `vi.waitFor` の利用箇所が 1ms 間隔の共有ヘルパー `fastWaitFor` を使う（10 ファイル・76 箇所）
- [x] site テストが fixture site（実 i18n + 最小 asset）と共有 content を使い、1.6MB の demo.gif や guide 群を毎テスト作らない
- [x] `ai-section` 系・`audit-section`・`transfer-section`・options 各 parity テストが `setImmediate` で settle する
- [x] vocab import guard の oxlint 実行を `execFile` の並列テストにし、一時ディレクトリをテストごとに後始末する
- [x] 本番コード `src/` は変更しない
- [x] `make check` が緑

## テスト戦略
- E2E: なし（テスト基盤のみの変更）
- 統合: 変更した各テストファイルを単体実行し、全 217 ファイルのスイートで回帰確認
- 単体: `fastWaitFor` と `setImmediate` の settle は既存アサーションのまま挙動を固定

## 見積もり
0.4人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
```bash
rg -n "vi\.waitFor" tests
rg -n "setTimeout\(r, 0\)|setTimeout\(\(r\), 0\)" tests
```

### 実装手順
1. `tests/helpers.ts` の `fastWaitFor` を `interval: 1` で使い、各テストの `vi.waitFor` を置換
2. `tests/site/helpers.ts` に `writeFixtureSite` を追加し、`check.test.ts` / `build.test.ts` で共有 fixture を使う
3. 反復 settle は `setImmediate` に置換（`Promise.resolve` だけではマイクロタスク数が足りない箇所があるため）
4. `vocab-import-guard.test.ts` は `describe.concurrent` + async `execFile` にし、テストごとの temp dir を `finally` で削除

### 落とし穴
- `Promise.resolve()` だけの settle は非同期チェーンが深いテストで足りない（ai-section の保存失敗系で確認済み）。`setImmediate` が同じマクロタスク境界を保つ
- `vi.waitFor` を置き換えないまま `Promise.resolve` にすると「1マクロタスク経過後も閉じたまま」の検証条件が変わるため、preview-bind の2箇所は `setImmediate` を使う

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] テストカバレッジが基準を満たす（既存アサーションを維持）
- [x] コードレビュー完了（自己レビュー + make check）
- [x] リファクタリング完了
- [x] ドキュメント更新済み（CHANGELOG Unreleased）

## 実装記録・計測

- `tests/entrypoints/preview-bind.test.ts` 単体のテスト実行: 約1.52s → 約0.53s（`interval: 1` の試作計測）
- 全テスト: 217 files / 3686 passed + 1 expected fail、`npm test` 実測 約4.1s duration / 約4.7s wall（負荷の高い環境での計測）
- `make check` 緑（build/submit なしのローカル検証。3686 tests + 62 build tests、web-ext lint 警告2件は既知）
