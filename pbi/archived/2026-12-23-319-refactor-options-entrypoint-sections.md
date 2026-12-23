# PBI: options エントリーポイントからカード描画と試用ロジックを分離する

## ユーザーストーリー
JushoAI の保守者として、options ページのエントリーポイントが起動配線だけを持っていてほしい、なぜなら 1 ファイルにカード描画・試用・取り込み・保存・起動が同居していると、どの変更がどこに波及するか読めず、直近 3 か月で 50 回変更されているホットスポットになっているから

## ビジネス価値
- options ページの変更理由をファイル単位に分け、修正時の読解範囲を狭める
- 測定方法: `src/entrypoints/options/main.ts` が起動・状態・ハンドラのみになり、描画は `cards.ts`、試用は `trial-sample.ts` に分かれること。既存の options パリティテストが無変更 (import 元の変更を除く) で緑であること

## 出どころ
- 2026-12-23 の大局的コードレビュー (holistic-code-review) テーマ 2
- 現状確認 (2026-12-23): `main.ts` は 498 行。フィールド組み立て :100-128、ページ描画 :130-211、試用 :213-331、取り込み :354-401、保存 :403-421、起動配線 :423-498。試用の純粋関数は既に export されテストされている (分離可能であることの証拠)

## 優先度
- 順位: 1 / 3 (改善ラウンド 2026-12-23)
- RICE スコア: 14 (Reach=3 / Impact=1 / Confidence=95% / Effort=0.2人週)
- 根拠: 影響は保守性のみだが、機械的な移動で完結しリスクが低い Quick Win

## BDD受け入れシナリオ

```gherkin
Scenario: 描画と試用が独立したモジュールから提供される
  Given options ページのコードを見る
  When  renderProfilePage / renderAddressPage / withTrialSample の定義元を探す
  Then  main.ts ではなく cards.ts / trial-sample.ts にあり、main.ts はそれを呼ぶだけになっている

Scenario: 画面の見た目と試用の意味が変わらない
  Given 既存の options パリティテスト (カード・フッター・セレクト・試用)
  When  分離後にテストを走らせる
  Then  import 元の更新以外の変更なしで全件緑
```

## 受け入れ基準
- [x] `options/cards.ts` にフィールド組み立て・プロファイル/住所ページ描画・セレクトビルダーが移動している
- [x] `options/trial-sample.ts` に試用の純粋関数群 (`withTrialSample` / `applyTrialSampleToProfile` / `applyTrialSampleToAddress`) が移動している
- [x] `main.ts` は状態・ハンドラ・`render()`・起動配線のみで、移動分の再実装や重複した定義がない
- [x] 依存の循環がない (cards.ts は main.ts を import しない。コールバックは引数で受け取る)
- [x] `make check` 緑

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- なし (既存の options DOM パリティテストが代替)

### 統合テスト
- `tests/options/card-builders-parity.test.ts`: main を読み込み DOM を検査 (無変更で緑)
- `tests/options/select-builders-parity.test.ts`: import 元のみ更新
- `tests/options/trial-apply-parity.test.ts`: import 元のみ更新

### 単体テスト
- 既存のパリティテスト群が無変更で緑であることが挙動不変の pin

## 実装アプローチ
- **挙動不変の移動**: テストを先に緑のまま維持し、移動のたびに options テストを走らせる
- **Red-Green-Refactor**: 振る舞い変更なしのため既存テストが安全網。移動後に `make check`

## 見積もり
1 SP （要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし
- テスタビリティ: 既存テストは main.ts を動的 import するため、移動するシンボルの import 元だけを更新する
- 非機能要件: なし

## 実装者向け注記

### 現状コードの確認
（2026-12-23 作成時に現存確認済み。着手時に再確認すること）
```bash
wc -l src/entrypoints/options/main.ts
grep -n "renderProfilePage\|renderAddressPage\|withTrialSample" src/entrypoints/options/main.ts
grep -rn "options/main'" tests/options
```

### 実装手順
1. `options/cards.ts` を作り、appendPlainField / appendProfileField / renderProfilePage / renderAddressPage / prefectureSelect / genderSelect / ownerSelect を移す。render 関数は `{ rerender, onSave, onImport }` を引数で受け取る (main への import を作らない)
2. `options/trial-sample.ts` を作り、withFilledHead / applyTrialSampleToProfile / applyTrialSampleToAddress / withTrialSample を移す
3. `main.ts` から移動分を削除し、cards/trial-sample から import する。`render()` と `onSaveSide` / `onImportDraft` の呼び出し配線は main に残す
4. `tests/options/select-builders-parity.test.ts` と `tests/options/trial-apply-parity.test.ts` の動的 import 元を新しいモジュールに変える
5. `npx vitest run tests/options` で全緑を確認し、`make check`

### 落とし穴
- `renderProfilePage` / `renderAddressPage` は `onSaveSide` と `onImportDraft().catch(onImportFailed)` を直接参照している。main への import にすると循環するので必ずコールバック注入にする
- `card-builders-parity` は main を副作用 import して DOM を見る。main の render 経由で同じ DOM が出るように呼び出しを保つ
- 移動先で `SIDE_SPECS` や `saveData` を持ち込まない (保存は main の責務のまま)

## Definition of Done
- [x] 全 BDD シナリオが自動テストとして実装されパスする
- [x] テストカバレッジが基準を満たす (既存パリティ網)
- [x] コードレビュー完了（2026-12-24 AI レビューで Approve 相当。#116 精査済み。ユーザー承認待ち）
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み (本 PBI の実装記録)

## 実装記録
- 2026-12-23。`options/cards.ts`(フィールド組み立て・2 ページ描画・セレクトビルダー・OVERSEAS_FIELDS)と `options/trial-sample.ts`(試用の純粋関数群)を切り出した。`main.ts` は 498 行から 251 行へ減り、状態・ハンドラ・render・起動配線のみになった
- ページ描画の保存/取り込み入口は `CardPageDeps` で注入し、cards.ts から main.ts への import はない (循環なし)
- テストは import 元の更新のみ (select-builders-parity → cards、trial-apply-parity → trial-sample)。options 21 files / 220 tests 緑、`make check` 緑
- コードレビュー: 2026-12-24 に AI レビューで Approve 相当（#116 精査済み）。分離後の描画順・上書き規則は不変。`onTrialSaveSide` の保存前 `state` 代入は分離前からの非対称（`onTrialSave` は保存成功時のみ反映）で、回帰ではないため次ラウンドの候補として記録
- GitHub PR での approve はユーザー作業
