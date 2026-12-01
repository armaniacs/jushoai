# ドキュメントサイトのリデザイン 設計書

`site/` 配下で生成しているドキュメントサイト(ja/en)を、「帳票の紙 × 朱印」の方向性で全面的にデザインし直す。ビルド機構、i18n の対称性検査、site テストが固定する DOM 構造、アクセシビリティの現状は維持する。

## 目的とスコープ

現行サイトは「白背景 + 赤アクセント + カードのグリッド」で機能するが、(1) 眉毛チップ、(2) ヒーローの CTA 3 つ、(3) 全セクションが枠付きカードの壁、(4) 目立たないヒーロー、という課題がある。デザインガイドラインに照らしてこれらを解消し、製品(日本式フォームへの自動入力)の題材を視覚言語に取り込む。

### 含める

- `site/assets/site.css` の全面的な書き直し(デザイントークン、ヒーロー、各セクション、prose、nav、フッター)
- `site/lib/landing.ts` のヒーロー再構成(製品ステージの新設)とセクションのマークアップ調整
- `site/i18n/ja.json` と `site/i18n/en.json` から `hero.eyebrow` と `hero.ctaFeedback` の削除(両言語対称)
- ヘッドレス Chrome によるデスクトップ・モバイル・ダークのスクリーンショット検査と修正

### 含めない

- `site/lib/layout.ts`、`site/lib/mocks.ts`、`site/lib/guides-index.ts`、`site/lib/feedback.ts`、`site/lib/site.ts`、`site/lib/markdown.ts`、ビルド機構の変更
- ガイド本文 Markdown(`site/content/`)の文言変更
- 外部フォント・CDN・画像の追加(外部リクエストは現状より増やさない)
- i18n 辞書の他の文字列の変更(1 字も変えない)
- 拡張機能本体(`src/`)への影響

## デザイントークン

- 色。ライトの `--bg: #ffffff` とダークの `--bg: #14161b` は `tests/site/layout.test.ts` が theme-color メタの固定値として Pin しているため維持する。朱赤はライト `#d63a3a`、ダーク `#ff5757`(現行値)をブランドとして維持し、強調語・主ボタン・手順番号・リンク・フォーカスリングに限って使う
- 罫線。1px の罫線(`--line`)でセクション内の項目を区切る。枠付きカードは原則やめ、余白と罫線でグループ化する。ヒーロー背景にのみ帳票の罫を表す repeating-linear-gradient を敷き、上端まで到達させる
- 角丸。`--radius` は 12px から 8px へ。モック UI の影は製品の実物描写として残す
- タイポグラフィ。外部フォントは読み込まない。システム日本語スタックを 1 ファミリーとして使い、(1) 見出し(h2 と h3 で共通の clamp、h3 はウェイトで区別)、(2) 本文、(3) 注記の 3 サイズ+ヒーロー display(規約上カウント外)に整理する。ヒーローは `clamp(2.5rem, 6vw, 4.5rem)`、`font-feature-settings: "palt"`、行間 1.2 程度、`text-wrap: balance`。カードやリスト項目の見出しは本文と同サイズでウェイト 700 だけ承担り替える

## ランディングの構造(site/lib/landing.ts)

- ヒーロー。eyebrow チップを削除する。h1、タグライン、主 CTA 1 つ(「インストール方法」)+ テキストリンク 1 つ(「ガイドを読む」)の中央構成。要望 CTA はヒーローから外す(nav とフィードバックセクションに残る)。ヒーロー下部に製品ステージを新設する: 紙フォーム風のホストパネルに入力後のフォームモック(`mockForm(true)`)を敷き、浮かぶ「JushoAI で入力」ボタン(`mockButton()`)とプレビューモック(`mockPreview()`)を重ねる。モックは `role="img"` と aria-label を既に持つため caption なしで置き、新しい辞書キーは不要
- 特徴(6 項目)。`features` セクションのカードの壁を、罫線区切りの 2 列エディトリアル形式へ変更する。3 つのモックショーケースはこの帯に残す
- 動画(demo)。タイトルとリードを左揃えに変え、GIF と動画ファサードは現状の機能(クリックまで YouTube に触れない)を維持
- 手順(steps)。順序が本物のシーケンスなので番号は残す。番号を朱印風の赤い丸タイルにし、デスクトップは 4 列の横フロー+細い接続線、モバイルは縦積み
- 対応欄(fields)。赤いマーカー付き 2 列リスト(枠線なし)へ
- AI プロバイダ(providers)。3 枚のカードを 1 つの枠内の行形式へ。モックショーケースを残す
- 安全性(safety)とプライバシー(privacy)。8 枚+3 枚のカードを罫線区切りの 2 列リストへ。両セクションはソフトな帯で背景を分ける
- インストール(install)。ストア 4 リンク(Chrome・Edge・AMO・Releases)を行形式に整理する。URL は各ストアへのリンクが正確に 1 回ずつというテスト制約を維持
- 要望(feedback)とライセンス。3 枚のカードを行形式へ、ライセンスは狭いテキストブロックのまま
- FAQ。details/summary は罫線区切りに変更。既存の開閉アニメーション(`::details-content`、reduced-motion 対応)は維持
- セクション見出し。中央揃えをやめ、左揃え+短い朱色の罫に統一する

## CSS の書き直し(site/assets/site.css)

- 既存の機能セレクタはすべて維持する: `.skip`、`.prose`、`.code`、`.copy`、`.tip`、`.video-facade-*`、`.mock*`、`.feedback-box`、`.guide-list`、`.guide-group`、`details.faq`、`.table-wrapper`
- `transition` は明示的なプロパティ名のみ(現状維持)。hover は 150ms 前後の ease-out
- ヒーローの入場アニメーション(translateY+opacity の一段階の stagger)を CSS のみで付ける。JS 不要で、`prefers-reduced-motion: reduce` では無効。最終状態は必ず可視(opacity 1 で静止)
- nav、skip リンク、aria-current の下線マーカー、言語切替の pill は現状の構造で見た目だけ調整する。ワードマーク(JushoAI)のウェイトを上げて存在感を強める

## テストと検証への影響

- `tests/site/landing.test.ts`: セクション id(features、demo、steps、fields、providers、safety、privacy、install、faq)、h1 が 1 個、ストア URL が各 1 回、demo の DOM 順、ui-note は en のみ、辞書文字列の escape、`guide-group` と `guide-list` のクラス名を維持する
- `tests/site/layout.test.ts`: logo img の 28x28 属性、feature-request URL が layout 内でちょうど 2 回、theme-color の固定値を維持する(layout.ts を変更しないことで満たす)
- 辞書は ja/en で同じ形を保つ(`validateStrings` の diffShape)。削除は両言語で対称に行う
- `check-site.ts`: 全 img に alt、h1 が 1 個、アンカーとリンクの存在。hero の新しいモック配置でも壊れない
- 検証手順: `make site`(build+check)、`npx tsc -p site/tsconfig.json`、`npx vitest run tests/site`。その後ヘッドレス Chrome で ja/en トップ(上画面+全画面)、ガイド一覧、ガイド本文、404、390x844 モバイル、ダークモードをスクリーンショットし、崩れを 1 パスで修正する

## 実装の進め方

AGENTS.md の方針に従いサブエージェント駆動で行う。タスクは (1) i18n と landing.ts の構造変更、(2) site.css の書き直し、(3) スクリーンショット検査と修正の 3 つに分け、各タスクをサブエージェントに委譲して報告を確認してから次へ進む。site/lib は Node の組込型除去で動くため、消去可能な構文のみを使う。
