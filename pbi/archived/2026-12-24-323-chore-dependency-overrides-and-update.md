# PBI: スコープ付き overrides で dependabot の推移依存アラートを解消し、依存も通常更新する

## ユーザーストーリー
JushoAI の保守者として、dev ツールチェーンの推移依存に出ている dependabot の指摘を、ツールを壊さずに解消したい、なぜなら親ツール (web-ext・wxt・eslint) は既に最新で修正版が semver 範囲に入らず、放置するとアラートが常態化して本物の指摘が埋もれるから

## ビジネス価値
- セキュリティ指摘のノイズを減らし、次に出た指摘を本物として扱える状態を保つ
- 測定方法: マージ後に dependabot の該当 6 件が closed になり、`make check` と両ブラウザ e2e が緑であること

## 出どころ
- 2026-12-24 の /brainstorming（ユーザー判断: 方針 1 = スコープ付き overrides、+ 依存の通常更新）
- 現状確認 (2026-12-24): dependabot の open は 6 件（domutils ×3 のうち high 1、minimatch ×2、css-what ×1）。すべて root の package-lock の推移依存
  - domutils 3.2.2（脆弱範囲 <=4.0.2、修正版 4.1.2）: cheerio 1.2.0 と htmlparser2 10 と css-select 5、linkedom の css-select 7 / htmlparser2 が引く
  - css-what 6.2.2 / 8.0.0（脆弱範囲 <=8.0.0、修正版 8.1.0）: css-select 5 と css-select 7 が引く
  - minimatch 10.2.6（脆弱範囲 7.0.0-11.0.7、修正版 11.0.8+）: multimatch 8 が引く。eslint の minimatch 3.1.5 は脆弱範囲外
  - 親ツール web-ext 10.10.0・cheerio 1.2.0 は最新で、`npm audit` の提案は web-ext 10.8.0 へのダウングレード（採らない）

## 優先度
- RICE スコア: 5 (Reach=1 / Impact=1 / Confidence=90% / Effort=0.2人週)
- 根拠: dev 専用の推移依存で拡張機能には同梱されない。ただし 6 件のノイズを消し、次回の依存更新の障害にならないようにする価値はある

## BDD受け入れシナリオ

```gherkin
Scenario: overrides 適用後に修正版だけが解決される
  Given package.json にスコープ付き overrides がある
  When  npm install して npm ls で domutils / css-what / minimatch を確認する
  Then  domutils は 4.1.2、css-what は 8.1.0、multimatch 配下の minimatch は 11.0.8 以上のみ
  And   eslint 配下の minimatch 3 は変わらない

Scenario: overrides がツールを壊さない
  Given overrides を適用した
  When  make check を実行する
  Then  web-ext lint（cheerio/domutils/css-what を実走）と eslint（minimatch）が成功し、テストとビルドも緑

Scenario: 通常の依存更新
  Given markdown-it 15.2.1 と oxlint 1.99.0 が利用可能
  When  依存を更新する
  Then  lockfile の resolved URL は npm.flatt.tech のままで make check が緑

Scenario: override がツールを壊したときは外す
  Given ある override で make check が失敗する
  When  PBI の記録に従ってその override を外す
  Then  残りの override で再検証し、外した理由が PBI に記録されている
```

## 受け入れ基準
- [x] `package.json` に overrides が入っている（domutils は互換性検証の結果、除外。下の実装記録）
- [ ] `npm ls domutils css-what minimatch` で該当パッケージが修正版のみになる（css-what 8.1.0・multimatch 配下 minimatch 11.0.22 は達成。domutils は cheerio が domutils 3 を要求するため未達）
- [x] root の依存が更新済み（markdown-it 15.2.1・oxlint 1.99.0 以上）
- [x] `video/remotion` の lockfile が現行（Remotion 4.0.551・Playwright 1.66.8）で `npm audit` 0 件のまま
- [x] lockfile の resolved URL が `npm.flatt.tech` ミラー（guard テスト緑）
- [x] `make check` 緑
- [x] `HEADLESS=1 make e2e-chrome` と `make e2e-firefox` 緑
- [ ] マージ後に dependabot の該当件数が closed（css-what 1 件 + minimatch 2 件。domutils 3 件は残る見込み）

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- 既存の chrome / firefox E2E を無変更で実行（ツールチェーン変更がプロダクト挙動に波及していないこと）

### 統合テスト
- `make check` 内の web-ext lint と eslint が overrides 後のツールチェーンを実走する
- lockfile ミラー guard（tests/build/agent-context-guard.build.ts）

### 単体テスト
- 追加なし（設定と lockfile の変更）。既存テスト群が回帰網

## 実装アプローチ
- **順序立てて 1 変更ずつ検証**: 通常更新 → check、overrides → check、e2e。混ぜて失敗したときに原因を切り分けられるようにする
- **Red-Green-Refactor の対応**: 失敗した override は個別に外して再検証（フォールバック）

## 見積もり
1 SP （要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし
- テスタビリティ: overrides の正しさは `npm ls` + ツール実走（lint）+ e2e で確認する
- 非機能要件: プロダクトの実行時依存は変えない（すべて devDependencies の推移依存）

## 実装者向け注記

### 現状コードの確認
（2026-12-24 作成時に現存確認済み。着手時に再確認すること）
```bash
npm ls domutils css-what minimatch
gh api repos/armaniacs/jushoai/dependabot/alerts -q '.[] | select(.state=="open") | .dependency.package.name'
```

### 実装手順
1. root を更新する: `npm update markdown-it oxlint`（または `npm install -D markdown-it@15.2.1 oxlint@1.99.0`）→ `make check`
2. `package.json` に overrides を追加する:
   ```json
   "overrides": {
     "multimatch": { "minimatch": "^11.0.8" },
     "cheerio": {
       "domutils": "^4.1.2",
       "css-select": { "css-what": "^8.1.0" }
     },
     "linkedom": {
       "domutils": "^4.1.2",
       "css-select": { "css-what": "^8.1.0" }
     }
   }
   ```
3. `npm install` → `npm ls domutils css-what minimatch` で修正版のみか確認
4. `rg -c "https://registry.npmjs.org/" package-lock.json` で upstream URL が無いことを確認（あればミラーに戻す）
5. `make check` → `HEADLESS=1 make e2e-chrome` → `make e2e-firefox`
6. マージ後に `gh api` で dependabot の該当 6 件が closed か確認

### 落とし穴
- ネスト override が効かない場合がある。そのときはトップレベルにバージョン範囲付きキー（例 `"domutils@^3": "4.1.2"`）で書き換える
- eslint の minimatch 3 を 11 にしない（multimatch 配下だけを override する）
- `npm install` は resolved URL を upstream に書き換えることがある（PR #100 で実際に起きた）。install のたびにミラーを確認する
- `npm update` は他の推移依存も動かしうる。lockfile diff を確認し、意図しないメジャー更新が混ざったら戻す
- video/remotion は React 18 系を維持する（React 19 へ上げない）
- e2e が使う chromedriver のキャッシュを node_modules 再生成で壊さない

## Definition of Done
- [x] 全 BDD シナリオが自動テストまたは実行手順で確認できる
- [x] テストカバレッジが基準を満たす（既存テスト群 + lint 実走）
- [x] コードレビュー完了（2026-12-24 AI レビューで Approve 相当。#123 精査済み。ユーザー承認待ち）
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み（本 PBI の実装記録・CHANGELOG の該当行）

## 実装記録
- 2026-12-24。root を `markdown-it` 15.2.1・`oxlint` 1.99.0 に更新し、package.json の範囲は維持。npm install が resolved URL を upstream に書き換えたためミラーへ復元（今回 21 + 8 行）。`make check` 緑
- overrides は最終的に `css-what: ^8.1.0`（トップレベル）と `multimatch.minimatch: ^11.0.8` の 2 つ。`npm ls` で css-what 8.1.0 全箇所・multimatch 配下 minimatch 11.0.22・eslint 配下 minimatch 3.1.5 不変を確認
- **domutils 4.1.2 は試して巻き戻した**: ネスト override では hoist されたインスタンスに届かず、トップレベル override にすると `make lint-firefox` が `adapter.isTag is not a function`（css-select 5 が domutils 3 の isTag に依存。domutils 4 は isTag を domhandler へ移している）で失敗した。フォールバック規則どおり domutils override を外し、残り 3 アラートは upstream（cheerio/addons-linter が domutils 4 へ移行）待ちとした
- 検証: `make check` 緑（web-ext lint が css-what 8 の cheerio 経路を実走）・`HEADLESS=1 make e2e-chrome` 28 tests・`HEADLESS=1 make e2e-firefox` 25 tests 緑
- CHANGELOG の [Unreleased] に依存更新の行を追加
- コードレビュー: 2026-12-24 に AI レビューで Approve 相当（#123 精査済み）。css-what は cheerio-select 配下まで 8.1.0、minimatch は multimatch 配下のみ。domutils を外した判断は `make lint-firefox` の実測（`adapter.isTag is not a function`）と一致。npm audit に未計上の parse5 high（GHSA-wp8c-jm64-5g84）を確認し、domutils と同じ受容判断とした
- GitHub PR での approve はユーザー作業
