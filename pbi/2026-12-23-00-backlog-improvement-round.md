# ラウンド台帳: 大局的コードレビュー改善ラウンド (2026-12-23)

## 出どころ
- ユーザー依頼「全体的に前にすすめるために考えて」→ 方向として「新しい改善ラウンド」を選択
- `holistic-code-review` で src 全体 (163 ファイル・約 2 万行) を地図化し、DRY / SoC / 拡張性 / 堅牢性の 4 観点で調査した

## レビュー結果サマリ
- 強み: 配線とロジックの分離、語彙・対応表の単一所有者と網羅性 (FILL_RESULTS / PLAN_STATUS_RESULT / CATEGORIES)、UI マウント継ぎ目 (host / panel / panel-shell)、KvSpec ベースの学習系ストア
- 課題: ビュー層の状態機械と DOM 組み立ての同居、options エントリポイントの責務混在、プロバイダ差分の分散

## 起票インベントリ (RICE 順)
| 順位 | PBI | テーマ | 影響度 | 難易度 | RICE | 結果 |
|---|---|---|---|---|---|---|
| 1 | 319 | options/main.ts からカード描画と試用ロジックを分離 | 中 | 低 | 14 | PR #116・merge c843a70 で完了・アーカイブ |
| 2 | 320 | preview の結果ビューと再計画セレクトを分離し、ロック対象を登録制に | 高 | 中 | 13 | PR #117・merge 5fdafb3 で完了・アーカイブ |
| 3 | 321 | ProviderRegistry のプロバイダ差分を記述子表に集約 | 中 | 中 | 3 | PR #118・merge a39e792 で完了・アーカイブ |

## やらないこと宣言
- `src/ui/button.ts` のドラッグ状態機械の seam 化は、2026-11-21 ラウンドの候補棚で「実ブラウザ E2E が flaky 化したら最優先」と判断済みのため再提案しない
- `src/ui/dismiss-dialog.ts` の分解は既存 PBI-253 / 262 が所有するため対象外
- 依存パッケージの監査アラートのうち root の dev ツールチェーン分 (domutils / css-what / minimatch) は、修正版が親の semver 範囲外で override がツールを壊すリスクが高いため upstream 更新待ち (dependabot で追跡)

## 検証
- 各 PBI の PR で `make check` + e2e (chrome / firefox) + CodeQL が緑
