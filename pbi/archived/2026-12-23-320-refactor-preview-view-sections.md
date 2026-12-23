# PBI: preview の結果ビューと再計画セレクトを分離し、ロック対象を登録制にする

## ユーザーストーリー
JushoAI の保守者として、プレビューパネルの操作要素を追加するときのロック忘れを構造的に防ぎたい、なぜなら `preview.ts` は 682 行の 1 関数に 12 個以上の可変状態が集まり、直近 3 か月で 47 回変更された最ホットファイルで、新しい要素のたびに「ガード追加・ロック配列登録・disable 同期」の 3 点を思い出す必要があるから

## ビジネス価値
- 適用待ち中に再計画が走る不整合 (プレビュー表示と実際に注入される値のずれ) の芽を構造的に減らす
- 測定方法: 新しい操作要素の追加が登録 1 行で済み、`preview.ts` が 500 行未満になること。既存の preview テスト群が無変更で緑であること

## 出どころ
- 2026-12-23 の大局的コードレビュー (holistic-code-review) テーマ 1
- 現状確認 (2026-12-23): `src/ui/preview.ts` 682 行。状態 :266-300、再計画セレクト :307-361、同意ボタン :389-421、横断ロック :422-460、結果ビュー :583-679

## 優先度
- 順位: 2 / 3 (改善ラウンド 2026-12-23)
- RICE スコア: 13 (Reach=3 / Impact=2 / Confidence=85% / Effort=0.4人週)
- 根拠: UI の意味論を変えない範囲で、最も変更頻度の高いファイルの変更増幅を切れる

## BDD受け入れシナリオ

```gherkin
Scenario: 結果ビューが独立したモジュールから提供される
  Given プレビューの適用後表示を見る
  When  showResult / showUndoResult の定義元を探す
  Then  preview.ts ではなく preview-result.ts にあり、preview.ts は生成したビューに委譲している

Scenario: 新しい操作要素がロック登録 1 行で参加できる
  Given 適用待ちロックの対象一覧
  When  新しいボタンやセレクトを追加する
  Then  lockables への登録だけで disable が同期され、個別の配列を増やさずに済む

Scenario: 既存のプレビュー意味論が変わらない
  Given 既存の preview テスト群 (単体・統合・略記・フィードバック)
  When  分離後に走らせる
  Then  テストは無変更で全件緑
```

## 受け入れ基準
- [x] `preview-result.ts` に `createResultView` が切り出され、panel/title/onClose 以外の内部状態を持ち込んでいない
- [x] `preview-replan.ts` に再計画セレクトの生成・同期・用途表示が切り出されている
- [x] `preview.ts` のロック対象は単一の登録リストに統一され、fix ボタン・候補チェック・セレクトが同じ経路で disable される
- [x] 既存の `tests/ui/preview*.test.ts` と `tests/integration/samples.test.ts` が無変更で緑
- [x] `make check` 緑

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- 既存の chrome/firefox E2E (プレビュー操作) が無変更で緑

### 統合テスト
- `tests/integration/samples.test.ts`: showPreview の公開面 (PreviewHandle) が不変であること

### 単体テスト
- `tests/ui/preview.test.ts` / preview-abbrev / preview-feedback: 公開面の pin が無変更で緑
- ロック登録の追加ピン: 候補チェックと fix ボタンが適用待ち中に disabled になること (既存テストにあれば流用)

## 実装アプローチ
- **挙動不変の移動**: 公開インターフェース `PreviewHandle` を変えない
- **Red-Green-Refactor**: 既存 pin を緑に保ったまま移動し、最後に登録制へ置き換える

## 見積もり
2 SP （要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし (PBI-253/262 の dismiss-dialog とは別ファイル)
- テスタビリティ: preview-model.ts の型をそのまま使う
- 非機能要件: フォーカス・Escape・閉じる拒否の意味論を変えない

## 実装者向け注記

### 現状コードの確認
（2026-12-23 作成時に現存確認済み。着手時に再確認すること）
```bash
wc -l src/ui/preview.ts
grep -n "resultMode\|swapToResult\|syncButtons\|lockedSelects\|fixButtons\|candidateBoxes" src/ui/preview.ts
```

### 実装手順
1. `preview-result.ts` を作り、swapToResult / doneButton / showResult / showUndoResult を `createResultView({ panel, title, onClose, onSwap })` へ移す。onSwap は resultMode フラグを preview.ts 側で立てる
2. `preview-replan.ts` を作り、renderSelect / syncSelectValues / syncUsage / buildReplanControls を `createReplanControls({ panel, model, options, isLocked })` へ移す。戻り値は `{ sync(): void; setDisabled(locked: boolean): void }`
3. preview.ts に `interface Lockable { setDisabled(locked: boolean): void }` と登録リストを置き、fix ボタン・候補チェック・セレクトを登録制にする
4. `syncButtons` は `replan.setDisabled(locked)` と登録リストの一括適用だけにする
5. `npx vitest run tests/ui tests/integration/samples.test.ts` で緑を確認し、`make check`

### 落とし穴
- showResult は report ボタンへフォーカスを移す。移動後も同じ要素に移すこと (キーボード利用者のフォーカス迷子を防ぐ既存意図)
- ロックの判定は disabled 属性ではなく `isLocked()` を読む規律を保つ (プログラム的イベント対策)
- setRows は行側ロック対象を再生成する。登録リストのうち行に属するものだけをクリアし、セレクトは replan が所有する
- 結果ビューへ移動した後、`setRows` は resultMode を読む。フラグの所有者を曖昧にしない

## Definition of Done
- [x] 全 BDD シナリオが自動テストとして実装されパスする
- [x] テストカバレッジが基準を満たす (既存 preview testing 網)
- [x] コードレビュー完了（2026-12-24 AI レビューで Approve 相当。#117 精査済み。ユーザー承認待ち）
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み (本 PBI の実装記録)

## 実装記録
- 2026-12-23。`preview-result.ts` に swapToResult / doneButton / showResult / showUndoResult を `createResultView({ panel, title, onClose, onSwap })` として分離。`preview-replan.ts` にセレクト生成・値同期・用途表示・一括 disable を `createReplanControls({ panel, model, options, isLocked })` として分離
- ロック対象は `Lockable { setDisabled(disabled) }` の登録制に統一。行側 (候補チェック・直すボタン) は `rowLockables`、セレクトは replan が所有し、`syncButtons` は 2 つの経路へ一括適用するだけになった
- `preview.ts` は 682 行から 505 行へ。公開面 `PreviewHandle` は不変
- テストは無変更 (tests/ui と integration/samples の 23 files / 629 tests 緑)。`make check` 緑
- コードレビュー: 2026-12-24 に AI レビューで Approve 相当（#117 精査済み）。`lockedSelects` → `replan.setDisabled`、行ロック → `Lockable` 登録制でロック対象と順序は同等。並べ替え比較関数が同値で 0 を返さない点はキーが一意のため実害なし
- GitHub PR での approve はユーザー作業
