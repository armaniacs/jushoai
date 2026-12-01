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
- [ ] トップページに眉毛チップや装飾バッジがなく、主 CTA ボタンが 1 つである
- [ ] ヒーローに製品ステージ(フォーム・ボタン・プレビューのモックの重ね構成)がある
- [ ] 各セクションがカードの壁でなく罫線と余白で構成され、セクション見出しが左揃え+朱色の罫になっている
- [ ] `make site`(build + check-site)が緑
- [ ] `npx tsc -p site/tsconfig.json` が緑
- [ ] `npx vitest run tests/site` が緑(既存の構造固定テストを壊さない)
- [ ] ja/en の i18n 形が対称のまま(`hero.eyebrow` と `hero.ctaFeedback` を両言語から削除。他の文字列は無変更)
- [ ] スクリーンショット検査(デスクトップの上画面+全画面・モバイル 390x844・ダーク・ガイド一覧・ガイド本文・404・ja/en)を実施し、見つけた崩れを修正済み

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
- [ ] 全 BDD シナリオが自動テストまたは記録付きの確認として実施済み(シナリオ 1 は pin テストとスクリーンショット、シナリオ 2 はダークモードのスクリーンショット、シナリオ 3 は reduced-motion の CSS 実装とコード確認)
- [ ] `make site`、`npx tsc -p site/tsconfig.json`、`npx vitest run tests/site` が緑
- [ ] スクリーンショット検査の結果を実装記録に記載
- [ ] コードレビュー完了
- [ ] 設計書からの逸脱があれば実装記録に記す
