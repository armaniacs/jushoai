# PBI: Chrome E2E のブラウザ解決フォールバックを単体テストで固定する

## ユーザーストーリー
開発者として、Selenium Manager がキャッシュに解決した Chrome を起動に使う経路を単体テストで固定したい、なぜなら実ブラウザ E2E だけでは環境依存の回帰を見逃し、今回修正した `cannot find Chrome binary` が再発しうるから

## 優先度
- 順位: 2026-12-19 自己採点フォローアップ 1
- RICEスコア: 160（Reach=20 / Impact=2 / Confidence=80% / Effort=0.2人週）
- 根拠: 今回の修正は `tests/e2e/harness.ts` の I/O 配線だけで、`browserPath` フォールバックを直接検証する単体テストが存在しない

## ビジネス価値
- Chrome が `/Applications` に無く Selenium Manager のキャッシュだけに存在する環境での起動回帰を、ブラウザを起動せず高速に検出できる
- `CHROME_BIN` 優先・キャッシュフォールバック・解決不能時失敗の仕様がテストで文書化される

## BDD受け入れシナリオ

```gherkin
Scenario: 明示的な Chrome バイナリがあるときはそれを優先する
  Given CHROME_BIN または既知のインストールパスに Chrome がある
  When 起動バイナリを解決する
  Then そのパスが起動に使われ、Selenium Manager のキャッシュパスは使われない

Scenario: システムに Chrome が無いときは Selenium Manager のキャッシュを使う
  Given CHROME_BIN も既知のインストールパスも存在しない
  And Selenium Manager がブラウザとドライバをキャッシュに解決している
  When バージョン事前検査つきで起動バイナリを解決する
  Then 解決済みの browserPath が起動オプションへ渡される

Scenario: どの経路でも Chrome を解決できないときは起動前に失敗する
  Given 明示バイナリもインストール済み Chrome も Selenium Manager の解決結果も無い
  When 起動バイナリを解決する
  Then ブラウザを起動せず、事前検査の修復メッセージで失敗する
```

## 受け入れ基準
- [x] Chrome 起動バイナリの選択ロジックが、環境や実プロセスに依存しない純粋関数（または注入可能な小さなモジュール）として切り出されている
- [x] `tests/e2e/harness.ts` の `startChromeDriver` はその関数の結果を `options.setBinaryPath()` に渡し、判断が二重化されていない
- [x] `CHROME_BIN` / 既知パス優先、Selenium Manager の `browserPath` フォールバック、解決不能時失敗の単体テストが追加されている
- [x] 追加テストは実ブラウザ・ネットワークなしで実行できる
- [x] 既存の `tests/e2e/driver-version.test.ts`・`harness.test.ts`・`chrome-flags.test.ts` が緑
- [x] 実ブラウザで `make e2e-chrome` が緑

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- `make e2e-chrome` で実際の Chrome for Testing / システム Chrome 起動が回帰していないことを確認する（既存シナリオで担保）

### 統合テスト
- なし（`tests/e2e/harness.ts` は実ブラウザ起動の結合点であり、ロジックは純粋関数側へ寄せる）

### 単体テスト
- 候補一覧に存在するパスがある場合、それが選ばれること
- 候補が無く Selenium Manager 解決結果がある場合、`browserPath` が選ばれること
- 候補も Selenium Manager 結果も無い場合、`null` / 失敗状態になること
- `driverVersionFailureMessage` の既存 pin が変わらないこと

## 実装アプローチ
- **Outside-In**: 失敗する単体テストを先に追加し、`startChromeDriver` の I/O 配線が純粋関数を通るようリファクタリングする
- **Red-Green-Refactor**: 現在の `chromeBinary() ?? check.browserPath` の分岐をそのまま純粋関数へ移し、テスト緑後に `harness.ts` の重複を除去する
- **リファクタリング**: 既存の `DriverVersionCheck` の `browserPath` を入力に含め、バージョン判定とバイナリ選択の責務を混ぜない

## 見積もり
0.2人週（要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし（既存の `selenium-webdriver` / Node 標準のみ）
- テスタビリティ: `tsconfig` の対象に `tests/e2e` が含まれる。`tests/e2e/*.test.ts` は `npm test`（`tests/**/*.test.ts`）で実行される
- 非機能要件: 実ブラウザ起動なしで数百 ms 以内に完了すること

## 実装者向け注記

### 現状コードの確認
```bash
rg -n "chromeBinary|browserPath|setBinaryPath" tests/e2e
sed -n '35,50p' tests/e2e/harness.ts
sed -n '335,350p' tests/e2e/harness.ts
cat tests/e2e/driver-version.ts
```

現状: `tests/e2e/driver-version.test.ts` は `parseMajorVersion` / `driverVersionStatus` / 失敗メッセージのみを検証しており、`chromeBinary()` と `check.browserPath` の選択を検証するテストは無い。`browserPath` は今回追加されたばかりで、`harness.ts` の `startChromeDriver` 内に選択式が直書きされている。

### 実装手順
1. `tests/e2e/driver-version.ts` または新規の純粋モジュールへ、`resolveChromeBrowserPath({ explicit, candidates, seleniumManagerBrowserPath })` 相当の関数を定義する
   - 想定入力: `process.env.CHROME_BIN` 相当の値、既知パス候補、Selenium Manager の解決結果
   - 想定出力: 起動に使うパス（`string | null`）と、どの経路で選ばれたかを表す種別（optional）
2. 先に単体テストを追加して失敗を確認する（`tests/e2e/driver-version.test.ts` か新規 `chrome-launch.test.ts`）
3. `harness.ts` の `chromeBinary()` / `startChromeDriver()` を関数経由に置き換える。パス存在確認（`existsSync`）は I/O 側、選択順序は純粋関数側に分ける
4. `make typecheck` / `npx vitest run tests/e2e/*.test.ts` / `make e2e-chrome` を実行する

### 落とし穴
- 既存コメントの「`CHROME_BIN` wins, then known install locations」という優先順位を壊さない
- テスト内で実在する `/Applications/Google Chrome.app...` に依存しない（存在確認はテスト用に入力として渡す）
- Selenium Manager が空文字列 `browserPath: ''` を返す場合を `null` と同等に扱う

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] テストカバレッジが基準を満たす（分岐3ケース + 既存 version/flag テスト）
- [x] コードレビュー完了（2026-12-19 AI レビューで Approve 相当。PR #102 精査済み。ユーザー承認 2026-12-19（PR #110 の 'ok' コメント））
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み（PBI 実装記録）

## 実装記録

- `tests/e2e/chrome-path.ts` に `resolveChromeBrowserPath` を追加: `CHROME_BIN` → 既知のインストール候補（注入した存在確認）→ Selenium Manager の `browserPath` → `null` の優先順位
- `tests/e2e/chrome-path.test.ts` で 5 ケースを固定（明示優先 / 既知パス / SM キャッシュ / 空文字 / 解決不能）
- `tests/e2e/harness.ts` の `chromeBinary()` と `startChromeDriver()` が同じ純粋関数を使うよう統一
- 検証: `npx tsc --noEmit`、`npx vitest run tests/e2e/chrome-path.test.ts tests/e2e/driver-version.test.ts tests/e2e/harness.test.ts tests/e2e/chrome-flags.test.ts`、`HEADLESS=1 make e2e-chrome`、`make check` が緑
