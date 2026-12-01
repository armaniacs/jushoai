# PBI: ドキュメントサイトを「帳票の紙 × 朱印」でリデザインする

## ユーザーストーリー
拡張機能を検討している利用者として、トップページとガイドが信頼できる第一印象で伝わってほしい、なぜなら個人情報を扱う拡張機能こそ、雑で汎用的なページより、落ち着いた整ったページの方が「丁寧に作られている」と感じて導入に進めるから

## 区分
改善 / サイト

## 優先度
- RICEスコア: 32 (Reach=10 / Impact=2 / Confidence=80% / Effort=0.5人週)
- 根拠: すべてのサイト訪問者が対象。新機能ではないため Impact は控えめだが、現行トップにはデザインガイドライン違反(眉毛チップ、CTA 3 つ、全セクションがカードの壁、存在感の弱いヒーロー)があり、信頼の第一印象を損なっている。設計は `docs/superpowers/specs/2026-12-02-site-redesign-design.md` で確定済み

## BDD受け入れシナリオ

```gherkin
Scenario: 初めての訪問者がトップページで製品を理解する
  Given 拡張機能を知らない利用者がトップページを開いている
  When  ページが表示される
  Then  大きな見出しと短い説明で何ができるかが分かり、導線の主ボタンが 1 つに絞られて見える
  And   拡張機能の実際の画面(プレビュー・フォーム・ボタン)がページ上で確認できる

Scenario: ダークモードの利用者でも崩れなく読める
  Given OS がダークモードに設定されている
  When  トップページとガイドを開く
  Then  背景・文字・アクセントのコントラストが保たれ、文字が背景に埋もれない

Scenario: 動きを減らしたい利用者でも全情報が読める
  Given OS が「視覚効果を減らす」に設定されている
  When  トップページを開く
  Then  入場アニメーションは発生せず、すべての情報が最初から表示される
```

## 受け入れ基準
- [x] トップページに眉毛チップや装飾バッジがなく、主 CTA ボタンが 1 つである(ピンテストとスクリーンショットで確認)
- [x] ヒーローに製品ステージ(フォーム・ボタン・プレビューのモックの重ね構成)がある(`stage-form` / `stage-side` / `stage-float` を pin 済み)
- [x] 各セクションがカードの壁でなく罫線と余白で構成され、セクション見出しが左揃え+朱色の罫になっている
- [x] `make site`(build + check-site)が緑(32 ページ + site check passed)
- [x] `npx tsc -p site/tsconfig.json` が緑(エラー 0 件)
- [x] `npx vitest run tests/site` が緑(11 ファイル / 135 テスト)
- [x] ja/en の i18n 形が対称のまま(`hero.eyebrow` と `hero.ctaFeedback` を両言語から削除。他の文字列は無変更。辞書の形対称 diffShape も緑)
- [x] スクリーンショット検査(デスクトップの上画面+全画面・モバイル 390x844・ダーク・ガイド一覧・ガイド本文・404・ja/en)を実施し、見つけた崩れを修正済み(指摘 4 件の詳細は下の「実装記録」)

## テスト戦略
- E2E 相当: ヘッドレス Chrome によるスクリーンショット検査(視覚の受け入れ。自動アサートはしない)
- 統合: `make site` の check-site(リンク切れ・alt・h1 数・アンカー)
- 単体: 既存 `tests/site/`(landing・layout・build など)が通ることに加え、リデザインの pin を `tests/site/landing.test.ts` に 1〜2 件追加(eyebrow クラスの不在、hero の primary ボタンが 1 つ)

## 見積もり
0.5人週(要チームでの見積もり)

## 技術的考慮事項
- 依存関係: なし(拡張機能本体 `src/` には触れない)
- 外部リクエスト: フォント・CDN を追加しない(動画ファサードの文化を維持)
- アクセシビリティ: skip リンク、aria-current、alt、h1 1 個、reduced-motion を維持

## 実装者向け注記

### 現状コードの確認
2026-12-02 時点で `site/` 配下を読了済み(landing.ts、layout.ts、site.css、mocks.ts、guides-index.ts、feedback.ts、i18n/ja・en.json、tests/site/)。リデザインの実装は存在しない(現行デザインが置き換え対象)。着手時は設計書 `docs/superpowers/specs/2026-12-02-site-redesign-design.md` を先に読むこと。

### 実装手順
AGENTS.md の方針によりサブエージェント駆動で行う。brief・report は `.superpowers/sdd/` に置く。

1. (赤) `tests/site/landing.test.ts` に pin を追加: eyebrow 用の class やチップを出力しないこと、hero の `.btn.primary` が 1 つであること
2. (緑) `site/i18n/ja.json` と `site/i18n/en.json` から `hero.eyebrow` と `hero.ctaFeedback` を対称に削除し、`site/lib/landing.ts` の `Strings` 型とヒーロー・各セクションの構造を設計書どおりに変更する
3. `site/assets/site.css` を設計書どおりに書き直す(機能セレクタ `.prose`、`.code`、`.copy`、`.tip`、`.video-facade-*`、`.mock*`、`.feedback-box`、`.guide-list`、`.guide-group`、`details.faq`、`.table-wrapper`、`.skip` はすべて維持)
4. `make site`、`npx tsc -p site/tsconfig.json`、`npx vitest run tests/site` を緑にする
5. ヘッドレス Chrome でスクリーンショット検査を行い、崩れを 1 パスで修正する

### 落とし穴
- `tests/site/layout.test.ts` が theme-color の `#ffffff` / `#14161b`、logo img の `width="28" height="28"`、feature-request URL が layout 内でちょうど 2 回、を pin している。色とロゴ属性を変えると落ちる
- `tests/site/landing.test.ts` がセクション id 9 種(features、demo、steps、fields、providers、safety、privacy、install、faq)、ストア URL 各 1 回、`guide-group` / `guide-list` クラス、demo の DOM 順(gif が先)を pin している
- hero から CTA を外すと辞書キーが未使用になる。`hero.ctaFeedback` は ja/en 両方から削除しないと `validateStrings` の diffShape が落ちる
- `site/lib` は Node の組込型除去で動くため、消去可能な構文のみ(enum、namespace、parameter properties は不可)。相対 import には `.ts` を付ける
- `site/lib/markdown.ts` が出力するクラス(table-wrapper、code、copy、tip、video-facade-link など)のスタイルを site.css から消さない
- コードコメントにタスク ID(PBI-292 等)を書かない

## Definition of Done
- [x] 全 BDD シナリオが自動テストまたは記録付きの確認として実施済み(シナリオ 1 は pin テストとスクリーンショット、シナリオ 2 はダークモードのスクリーンショット、シナリオ 3 は入場アニメを `prefers-reduced-motion: no-preference` でガードした CSS 実装のコード確認と、強制 reduced-motion 下での最終状態(無動)スクリーンショット)
- [x] `make site`、`npx tsc -p site/tsconfig.json`、`npx vitest run tests/site` が緑(最終確認で再実行。32 ページ + site check passed / エラー 0 件 / 11 ファイル 135 テスト)
- [x] スクリーンショット検査の結果を実装記録に記載(下記)
- [x] コードレビュー完了(各タスクのコード変更をサブエージェントがレビュー済み。Task 1〜3・5 は review clean、Task 4 はコミットなしの検証のみ)
- [x] 設計書からの逸脱があれば実装記録に記す(2 件あり、下記の「設計書からの逸脱」に記載)

## 実装記録

サブエージェント駆動で 6 タスクを実行(brief・report は `.superpowers/sdd/` 配下、branch `work/site-redesign-2026-12`)。設計書は `docs/superpowers/specs/2026-12-02-site-redesign-design.md`、実装計画は `docs/superpowers/plans/2026-12-02-site-redesign.md`。

### 変更ファイルとコミット

- `9bad28b` `test(site): ヒーローの再設計を pin するテストを追加する` — `tests/site/landing.test.ts` に pin を 1 件追加(eyebrow 用の class を出力しない、ヒーローの主 CTA が 1 つ、`stage-form` / `stage-side` / `stage-float` の存在)。追加直後は ja/en の 2 ケースが期待どおり赤(2 failed | 24 passed)。
- `39e83ff` `feat(site): ヒーローに製品ステージを置き、セクションを罫線構成に組み直す` — `site/lib/landing.ts` を全面置換し、ヒーローを `stage` / `stage-float` / `stage-body` / `stage-form` / `stage-side` の重ね構成に、セクションを `duo` / `panel` / `fieldlist` / `install-steps` / `storelist` の罫線構成に組み替え。セクション id 9 種・デモ動画ファサード・skip リンクは維持。`site/i18n/ja.json` と `site/i18n/en.json` から `hero.eyebrow` と `hero.ctaFeedback` を対称に削除。
- `a583d72`(計画書)+ `55d081e`(テスト)— ピンテストの主ボタン計数を `split('btn primary')` の部分文字列計数から `class="btn primary"` の属性一致に訂正。`stage-side` のプレビューモックが出す `mock-btn primary` を主 CTA と誤って数えるためで、計画書内部で pin テストとヒーロー markup が食い違っていた点の訂正。設計の意図(ヒーローの主 CTA は 1 つ)は不変。
- `5bba998` `feat(site): 帳票の紙×朱印のトークンと罫線構成を CSS に展開する` — `site/assets/site.css` を全面書き換え(238 行 → 307 行)。帳票の紙×朱印のトークン、罫線行と左揃え見出しの朱色の罫、シール式の番号、ヒーローの帳簿罫、`prefers-reduced-motion` ガード付きの入場アニメーション。機能セレクタ(`.prose`、`.code`、`.copy`、`.tip`、`.video-facade-*`、`.mock*`、`.feedback-box`、`.guide-list`、`.guide-group`、`details.faq`、`.table-wrapper`、`.skip`)はすべて維持し、`.eyebrow` と `.hero-mock` は消滅を確認。
- `3995409` `fix(site): スクリーンショット検査で見つかった崩れを直す` — 下記の指摘 4 件の修正(`site/assets/site.css` のみ、+8/-4)。

全検証のタスクでは修正が不要だったため、コミットは作成していない。

### 検証結果

- `npx tsc -p site/tsconfig.json`: エラー 0 件。
- `npx vitest run tests/site`: 11 ファイル / 135 テストすべて通過。
- `make site`: `built 32 pages` + `site check passed`。
- `make lint`(oxlint `--deny-warnings`): exit 0(警告 0 件)。

### スクリーンショット検査と修正

撮影範囲: ランディング ja/en の上画面+全画面、ガイド一覧、ガイド本文(getting-started)、404、モバイル 390x844、ダークモード全画面。横オーバーフローは目視でなく same-origin の計測ページで 1440 / 1024 / 768 / 390 / 320px の `scrollWidth` を数値確認した。入口アニメーションのために初回撮影が途中フレームになったため、全ショットを強制 reduced-motion で撮影して最終状態を確認した(アニメ自体は `prefers-reduced-motion: no-preference` でガード済みで、reduced-motion の利用者には入場アニメは発生しない)。

指摘 4 件はいずれも `site/assets/site.css` で修正し、再撮影で解消を確認:

1. 浮遊ボタンがプレビューモックの見出し「入力内容の確認」に被る(light/dark 共通) → `.stage-float` の `top` を `-1.15rem` から `-2.1rem` に引き上げ。
2. 320px 幅でのみ 4px の横オーバーフロー → `.showcase` を `minmax(min(100%, 300px), 1fr)` に(shrink ガード)。
3. フィードバックカードのボタンの縦位置が段落の行数で揃わない → `.card` を flex column にし、最終段落を `margin-top: auto` で下端に揃え。
4. 404 など短いページでフッターが viewport 途中に浮く → `body` を flex column + `min-height` に、`main` に `flex: 1`。

修正せず様子見としたもの: セクション末リンクの寄せ方(フル幅セクション末は中央、narrow の散文セクション末は左)は文脈に応じた使い分けと判断した。

### 設計書からの逸脱

2 件。設計書はフィードバック欄のカードを行形式に変えるとしていたが、`site/lib/feedback.ts` はこのブランチの対象外のためカードのまま(`.card` 付近の site.css コメントに記載済み)。手順セクションの 4 列をつなぐ細い罫線は実装せず、朱印の番号のみが順序を担う。ピンテストの計数方法の訂正(`a583d72` / `55d081e`)は計画詳細の訂正で、設計からの逸脱には数えない。
