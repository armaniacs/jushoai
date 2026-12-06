# PBI: undo 関連の重複型を統合しチップ文言を実態に合わせる

## ユーザーストーリー
拡張を修正する開発者として、undo の退避とチップの型が一箇所に定義されていてほしい、なぜなら構造的に同一の型が 2 箇所あると片方だけが更新されて、コンパイルは通ったまま意味論のずれが育つから。フォームを記入する利用者として、チップの結果表示が実際の結果を正しく述べてほしい、なぜなら件数の内訳が実態とずれると「元に戻す」の結果を誤解するから

## 優先度
- 順位: 5 / 6
- RICEスコア: 9 (Reach=2 / Impact=0.5 / Confidence=90% / Effort=0.1人週)
- 根拠: 型のみの重複 (挙動不変) と稀な edge での文言精度の合わせ。実害は限定的だが、undo 系を次に触るときの摩擦を減らす。import 方向の判断 (共有ホーム) が必要で 301 より手間が大きい

## BDD受け入れシナリオ

```gherkin
Scenario: 重複キーと同値の行でもチップの内訳が実態どおり
  Given 同じ欄キーと同じ値を持つ 2 行が退避されている
  When  チップから undo を実行する
  Then  表示は実際に復元された要素数と触らなかった要素数を正しく述べる

Scenario: 型は単一定義から流用される
  Given undo 関連の module 群
  When  UndoStashBacking と UndoChipOutcome の定義箇所を探す
  Then  それぞれ 1 箇所で定義されており、他の module は import している
```

## 受け入れ基準
- [x] `UndoStashBacking` (src/content/tab-scope.ts と src/content/undo-restore.ts の重複) と `UndoChipOutcome` (src/content/undo-restore.ts と src/ui/undo-chip.ts の重複) が単一定義に統合される (共有ホームは undo-stash.ts が候補。import 方向の判断と理由を実装記録に残す)
- [x] チップ文言が重複キー同値・reset-fields の edge で実態どおりになる (文言確定を実装記録に残す。既存 pin のアサーションは文言に追従)
- [x] 挙動不変 (`make check` 緑・`make eval` 3 passed)
- [x] CHANGELOG 記載の要否を判断して実装記録に残す (文言微調整のみの場合の判断)

## テスト戦略
- 単体: `tests/ui/undo-chip.test.ts` の文言 pin を新文言へ更新し、重複キー同値の edge ケースを追加
- 統合: `tests/integration/undo-restart.test.ts` の表示 assert が文言変更に追従していることを確認

## 見積もり
0.1人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -rn "UndoStashBacking\|UndoChipOutcome" src/ tests/
grep -n "追記後の" src/ui/undo-chip.ts
```
全体レビュー 297-c/d (ローカル進捗台帳から要点転記) による現状:

- `UndoStashBacking` が src/content/tab-scope.ts (43 行目付近) と src/content/undo-restore.ts (111 行目付近)、`UndoChipOutcome` が src/content/undo-restore.ts (14 行目付近) と src/ui/undo-chip.ts (11 行目付近) に構造的に同一の型定義 (type-only・挙動への影響なし)
- チップ文言「追記後のN件はそのままです」は、2 行が同 fieldKey・同値のとき 1 行目の undoFill が両要素を復元し 2 行目が skipped 扱いになる edge で不正確 (件数は要素レベルで正しい・8 秒表示の文言)

### 実装手順
1. 共有ホームを決める (候補: src/undo-stash.ts) し、import 方向の判断と理由を実装記録に残す
2. 4 ファイルの重複定義を削り import に置き換える
3. 文言を確定し (理由を記録)、pin を更新する
4. `make check` を緑にする

### 落とし穴
- import 方向で循環を作らない (undo-stash.ts は純粋関数の所在で、tab-scope / undo-restore / undo-chip から参照される向きが自然)
- 文言変更は undo-chip.test.ts の pin と undo-restart 統合テストの表示 assert に波及する (期待値の機械的置換ではなく、実態に合う文言を決める)
- コードコメントにタスク ID (PBI 番号等) を書かない (リポジトリ規約)

## Definition of Done
- [ ] 全BDDシナリオが自動テストとして実装されパスする
- [ ] コードレビュー完了（GitHub PR での approve を必須とする）
- [ ] import 方向の判断と文言確定の理由が実装記録に残っている
- [ ] ドキュメント更新済み（CHANGELOG 記載の要否を判断して記録）

## 出どころ
- PR #57 全体レビューのトリアージ 297-c「Duplicated type declarations: UndoStashBacking ×2 / UndoChipOutcome ×2 → follow-up PBI」・297-d「Chip result wording can mislabel a row in the duplicate-key same-value edge → follow-up PBI」(2026-12-05)

## 実装記録

- 実装コミット: 5190b38 (型統合) + 4cc293f (文言) (PR #59 でマージ済み 892a761)

### 共有ホームの決定と理由
- src/undo-stash.ts は実在する (wire 型・直列化と復号・退避の契約の所在) ので、候補どおりここを共有ホームにした。`UndoStashBacking` と `UndoChipOutcome` の両方をこの module に置き、tab-scope / undo-restore / undo-chip の 3 者は import する
- 理由: (1) 両型とも undo の契約を表す純データで、undo-stash.ts の「純粋関数と契約型の所在」という性格を保てる (2) tab-scope と undo-restore は既に undo-stash.ts を import しており、依存辺が増えない (3) 「undo-chip から undo-stash を参照される」向きにすることで、復元側 (content/undo-restore) が UI module (ui/undo-chip) の型を引く content→ui の依存を作らずに済む。3 辺とも undo-stash への集中で、循環はない
- UndoChipOutcome を表示側の ui/undo-chip.ts に置く案もあったが、復元側が型を引くと content→ui の依存が増えるため不採用
- 型の形状は変えていない (挙動不変)。tests/ui/undo-chip.test.ts と tests/content/undo-restore.test.ts の型 import を単一定義へ向けた

### 文言確定と理由
- skipped 節を「追記後のN件はそのままです」から「すでに戻ったか値が変わったN件は触れていません」へ変えた
- 理由: skipped の行は (a) ユーザーの追記や書き換え (b) サイト側の reset (c) 同じ欄キー・同値の別行の undo ですでに復元済み、のいずれかが理由で、旧文言の「追記後」も「そのまま」も (b)(c) では偽になる。特に (c) では 1 行目の undoFill が両要素を空状態へ戻しているので、欄がそのまま残っているかのような主張は実態と逆になる。(a)(b)(c) に共通の事実は「実行時点で欄が注入値を保持していない」ことなので、理由を「すでに戻ったか値が変わった」へ一般化し、欄の最終状態を主張する「そのまま」を、その行の undo が何もしなかったことを述べる「触れていません」へ変えた。(c) の読み手には「すでに戻った」が実態の説明になる
- 行単位の集計 (restored / skipped / unresolved) は復元ロジックに属するため変えていない。文言は行単位の事実 (その行の復元が行われなかった) を述べる
- tests/ui/undo-chip.test.ts の文言 pin を新文言へ追従した。tests/integration/undo-restart.test.ts はチップの文言を assert していないため変更なし (確認済み)
- edge のテストは 2 箇所に置いた: tests/content/undo-restore.test.ts に「同じ欄キーと同じ値を持つ 2 行は 1 行目で両要素を戻し 2 行目は skipped」という runStashedUndo の内訳 (表示の前提) の pin、tests/ui/undo-chip.test.ts にその内訳を受け取った表示が「そのまま」と主張しないことの pin

### 関連箇所の確認
- src/ui/preview.ts (パネル側の undo 結果表示) は同じ「追記後のN件はそのままです」を使うが、ライブ履歴の undo では 1 行が 1 要素に対応し、重複行が生じないため追記前提の文言が成立する。チップ (退避履歴の再解決) 固有の edge なので対象外として触れていない
- site/ はチップ文言を引用していない (grep で確認)。E2E (tests/e2e/scenarios.ts) が assert する文言はパネル側の「元に戻しました」のみで、チップの skipped 節は assert していない。E2E の実行はラウンド末にコントローラが両ブラウザで行う

### CHANGELOG
- チップの結果表示は利用者から見える変化なので [Unreleased] Fixed に追記した。チップ自体が未リリースとはいえ、Unreleased 内の Fixed に未リリース機能への修正を載せる既存の運用 (除外ページでのチップ残存の修正など) に合わせた

