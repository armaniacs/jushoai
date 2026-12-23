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
  - 追記 (2026-12-24): css-what と minimatch は PBI-323 の overrides で解消した。domutils は 4 系が `isTag` を削除して cheerio の css-select 5 を壊すため受容し、parse5 も同様に受容して cheerio / addons-linter の更新時に再訪する

## 検証
- 各 PBI の PR で `make check` + e2e (chrome / firefox) + CodeQL が緑

## AI レビュー記録（2026-12-24、PR #116〜#125）

対象は #116 (319) / #117 (320) / #118 (321) / #121 (322) / #123 (323) / #125 (1.0 ゲート再点検の pin 追記)。差分を読み、現在の main（ebc4598）で `make check` と `make eval` が緑であることを再確認した。判定はいずれも Approve 相当（ユーザー承認待ち）。

- #116: 分離後の描画順と上書き規則は不変。`onTrialSaveSide` が保存前に `state` を書き換える点は分離前からの挙動で、保存成功時のみ反映する `onTrialSave` と非対称。回帰ではないため記録に留め、次ラウンドの候補にした
- #117: `lockedSelects` が `replan.setDisabled`、行ロックが `Lockable` 登録制に置き換わり、ロック対象と順序は同等。`showResult` の並べ替えは同値で 0 を返さないが、キーが一意なので実害なし
- #118: `none` が `validateAiSettings` を経ずに not-configured を返すようになったが、旧実装も同じ結論に到達していた。`settingsValid` の抽出で cloud 2 社の判定は不変
- #121: 破棄から非表示への転換は `display: none !important` と host の `all: initial !important` の優先順位までテストで固定されている。破棄前提の古いコメント 2 箇所（`src/entrypoints/content.ts` の dismissForm、`src/ui/dismiss-dialog.ts`）が残っていたので修正した
- #123: overrides は css-what を cheerio-select 配下まで 8.1.0 に揃え、minimatch は multimatch 配下のみ。domutils を外した判断は `make lint-firefox` の実測（`adapter.isTag is not a function`）と一致する
- #125: `make eval-pin` の生成行そのままで、pin 表と corpus のずれが解消している
- 差分外の観測: 2026-12-24 時点の `npm audit` は domutils の 6  advisory に加えて parse5 の high（GHSA-wp8c-jm64-5g84、cheerio 経由の 7.3.0）を報告する。dependabot のアラート一覧には未計上で、修正版 8.1.1 は cheerio の要求範囲外。dev 専用のため domutils と同じ判断で受容し、cheerio / addons-linter の更新時に再訪する
