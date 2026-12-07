# PBI: パネル側 undo 結果文言をチップ側の実態に合わせる（または判断を記録する）

## ユーザーストーリー
拡張を修正する開発者として、undo 結果の文言がパネルとチップで同じ事実を述べてほしい、なぜなら 302 でチップ文言を skipped 分類の理由集合と一致させたあとパネル側に旧文言が残ると、同じ state に対する 2 つの説明が並び、次に触る人がどちらが正しいかを再調査することになるから。フォームを記入する利用者として、undo の結果表示が実際の結果を正しく述べてほしい、なぜなら 件数の内訳が実態とずれると「元に戻す」の結果を誤解するから

## 優先度
- 順位: 3 / 3
- RICEスコア: 9 (Reach=1 / Impact=0.5 / Confidence=90% / Effort=0.05人週)
- 根拠: 誤ラベルが起こるのは注入後〜undo 間のサイト JS による書き換え（snapshot 不一致 → skipped）で発生は稀。ただし文言の 2 元化は将来の調査コストを生むため、修正するか won't-fix と明示する判断だけでも価値がある

## BDD受け入れシナリオ

```gherkin
Scenario: reset 後のパネル undo でも文言が実態どおり
  Given 注入後〜undo の間にサイト JS が欄を書き換えた (snapshot 不一致 → skipped)
  When  パネルの undo を実行する
  Then  結果表示は触れなかった行を実態どおりに述べる (チップ側 302 と同じ理由集合)

Scenario: 通常時の文言は判断どおり
  Given すべての行が復元に成功している
  When  パネルの undo を実行する
  Then  表示は現行の正常系文言のままである (修正する場合のみ更新)
```

## 受け入れ基準
- [ ] src/ui/preview.ts の showUndoResult（全体レビュー時点 :630・行番号は着手時に再確認）の文言について、チップ側 302 と同じ理由集合で述べるように修正するか、パネルは 1 行＝1 要素のため現文言が妥当と won't-fix とするかを判断し実装記録に残す
- [ ] 修正する場合: 既存のパネル undo 表示 assert を新文言へ追従し、reset 経路の edge ケースを追加する（302 の 2 層 pin のうち表示側に相当）
- [ ] won't-fix の場合: 判断と理由（302 実装記録の (c) 論証との関係を含む）を PBI 台帳に記録して本 PBI を閉じる
- [ ] `make check` 緑

## テスト戦略
- 単体: `tests/ui/preview.test.ts` の undo 表示 assert（`grep -n "元に戻しました\|showUndoResult" src/ui/preview.ts tests/` で所在確定）
- E2E: パネル側は「元に戻しました」のみ assert（tests/e2e/scenarios.ts:170 付近）で文言未 assert のため影響なし（着手時に再確認）

## 見積もり
0.05人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -n "追記後の\|showUndoResult\|元に戻しました" src/ui/preview.ts src/ui/undo-chip.ts
```

302 実装記録（`pbi/archived/2026-12-06-302-refactor-undo-type-dedup-chip-wording.md`・ローカル報告書から要点転記）による現状:

- チップ側は「すでに戻ったか値が変わったN件は触れていません」へ変更済み（skipped 分類の理由集合 = 追記・reset・先行行による復元済み の 3 経路で真）
- パネル側 showUndoResult は旧文言「追記後のN件はそのままです」のまま。ライブ履歴は 1 行＝1 要素で先行行の復元ずれは生じない ((c) の論証) が、サイト側 reset（snapshot 不一致 → skipped）はパネルでも起こり得て ((b))、その場合「追記後」は誤ラベルになる（全体レビュー Minor 3）

### 実装手順
1. パネル undo の分類ロジック（skipped 判定）を読み、チップ側と同じ理由集合が成り立つか確認する
2. 修正する場合は文言を確定して理由を実装記録に残し、pin を更新する（機械的置換ではなく実態に合う文言を決める）
3. won't-fix の場合は判断と理由を台帳に記録して閉じる（判断なしの放置を避けるのが本 PBI の目的）
4. `make check` を緑にする

### 落とし穴
- 文言変更の対象 pin は undo-chip.test.ts ではなく preview.test.ts（と関連統合テスト）側
- won't-fix 判断を採る場合も 302 の (b) 論証（reset 経路がパネルでも起こり得る）に対する反論を明示すること
- コードコメントにタスク ID（PBI 番号等）を書かない（リポジトリ規約）

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする（修正の場合の表示 pin＋reset 経路 edge。won't-fix ではないため判断記録は修正側）
- [x] コードレビュー完了（ユーザー approve をチャットで確認のうえ、ユーザーが PR #72 をマージ済み 194b03b。自己 PR のため reviewDecision は空のまま残る。DoD の approve 必須を充足）
- [x] 判断（修正 / won't-fix）と理由が実装記録に残っている
- [x] ドキュメント更新済み（文言変更は利用者可視のため CHANGELOG [Unreleased] Fixed に1行。302 の chip 文言変更と同一運用）

## 実装記録
- 判断（2026-12-07・chore/306-panel-undo-wording-decision）: 修正する。won't-fix は採らない。理由: (b) サイト側 reset はパネル live 経路でも起こり得る（undoFill は snapshot 不一致を原因不問で skipped にするため、reset だけを除外できない）。(b) への反論は成立しないため、旧文言「追記後のN件はそのままです」を残す選択肢はない。(302 実装記録の (c) 論証＝live 履歴は1行1要素で先行行の復元ずれなし、は維持する。パネルの skipped 理由集合は {(a) 追記・編集、(b) reset} であり、チップの {(a),(b),(c)} の部分集合なので、チップ側の一般文言はパネルでも真のままである）
- 修正: `showUndoResult` の文言組み立てを `undoChipResultText({restored, skipped, unresolved: 0})` へ一本化（文字列の重複排除・302 の単一化の精神。live 経路の unresolved は常に 0）。skipped=0 の正常系文言「元に戻しました（N件）」は不変
- テスト: 表示 pin を全文一致へ強化（追記文言の回帰を検出）＋ reset 経路 edge を preview-bind 統合テストで追加（undoLast が skipped を返す→パネルに共有文言）。Red（2件失敗）→ Green（80 passed、undo-chip 既存 pin 無変更で緑）。e2e は「元に戻しました」の部分一致 assert のため影響なし（着手時再確認どおり）。CI 1回目は chrome E2E の partial banner テストのみ失敗（TimeoutError・本変更の経路外）→ 失敗 job 再実行で全緑のためフレイキーと判定（5 Whys 記録: 部分バナーは showError 経路で本変更の showUndoResult 経路と無関係・同一コードの直前 PR #71 では緑）

## 出どころ
- 302 実装記録の範囲外申告（preview.ts 側の同文言が reset 時に技術的に不正確・アーカイブ `pbi/archived/2026-12-06-302-refactor-undo-type-dedup-chip-wording.md`）
- ラウンド D 全体レビュー Minor 3（2026-12-06、進捗台帳 `.superpowers/sdd/progress.md`）
