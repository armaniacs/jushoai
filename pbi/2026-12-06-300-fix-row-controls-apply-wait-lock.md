# PBI: 適用の待ち時間中に行内「直す」と候補 checkbox を閉じる

## ユーザーストーリー
フォームへの記入を承認する利用者として、適用の待ち時間中や再分析中に行単位の「直す」や候補 checkbox を触っても、記録される承認行が実際に注入された行と一致していてほしい、なぜなら select は閉じられたが行内の操作口が残っており、同じ記録ずれが別の入口から再現するから

## 優先度
- 順位: 3 / 6
- RICEスコア: 24 (Reach=3 / Impact=1 / Confidence=80% / Effort=0.1人週)
- 根拠: 293 と同じ窓 (applying / busy) と同じ機序の残存ベクトルで、全体レビューが「記録ずれの最後の残存ベクトル」と位置づけた。293 のロックパターンの拡張で小さい。Confidence が 80% なのは待ち窓と行内操作の重なりの reach が推定のため

## BDD受け入れシナリオ

```gherkin
Scenario: 待ちの間に行内の操作口が閉じている
  Given 適用の待ち (applying) が進行中である
  When  待ちの間に行内の「直す」ボタンや候補 checkbox を操作しようとする
  Then  操作はできない

Scenario: 待ちのない通常時は今までどおり
  Given 適用の待ちがない計画が表示されている
  When  行内の「直す」から候補を選んで承認する
  Then  今までどおり chooser flow が完走し、承認が記録される

Scenario: 待ちが明けたら操作できるようになる
  Given 待ちの中で行内操作が閉じられていた
  When  適用が完了する
  Then  行内の「直す」と候補 checkbox が再度有効になる
```

## 受け入れ基準
- [ ] applying / busy 中に行内「直す」ボタンと候補 checkbox が無効になる (293 のロックパターンに乗せる)
- [ ] 待ちがなく再分析もない通常操作の挙動は不変
- [ ] 待ち中の行内操作が承認記録に波及しないことを主張する統合テスト (preview-bind の手動解決 promise と同じ手法)
- [ ] chooser flow の表示中に待ちが始まる・終わる場合の扱いを判断し、実装記録に残す
- [ ] `make check` 緑・`make eval` 3 passed

## テスト戦略
- 統合: `tests/entrypoints/preview-bind.test.ts` に手動解決 promise で待ちを作り、待ち中の行内操作が `recordApproval` / `recordCarryover` に波及しないことを主張するケース
- 単体: `tests/ui/preview.test.ts` の lock セット検証に行内コントロールを追加

## 見積もり
0.1人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -n "syncButtons\|redraft\|candidate\|checkbox" src/ui/preview.ts | head -30
```
(語は実装時点の実在語で絞り直すこと)

293 実装記録と全体レビュー 293-d (ローカル進捗台帳から要点転記) による現状:

- select は 293 で busy / applying のロックへ追加済み (`syncButtons` でボタンと同じ式に disabled を乗せる方式)
- 行内「直す」ボタンと候補 checkbox は両窓で有効のまま
- 待ちの中で chooser flow (直す → 候補選択 → 承認) を完走すると、`recordApproval` / `recordCarryover` が現時点の state を読むため、注入した plan と別の時点の行を記録し得る (293 と同じ機序)

### 実装手順
1. Red: 手動解決 promise で待ちを作り、待ち中の行内操作が記録に波及することを示すテストを失敗させる
2. ロック対象セットに行内コントロールを追加 (案の再選は原則不要。293 の案 A を延長する。逸脱するなら理由を記録)
3. 実装し、待ち中・通常時・待ち明けの 3 状態でテストを緑にする
4. `make check` を緑にする

### 落とし穴
- 行編集 (chooser) を開いた状態で待ちが始まる場合、開いている編集を閉じるのか無効化のまま残すのかで利用者体験が変わる (閉じる場合は編集内容の扱いも)。判断を実装記録に残す
- 293 で入った lock セット管理と `preview-bind` の teardown ガードの前提を壊さない
- コードコメントにタスク ID (PBI 番号等) を書かない (リポジトリ規約)

## Definition of Done
- [ ] 全BDDシナリオが自動テストとして実装されパスする
- [ ] コードレビュー完了（GitHub PR での approve を必須とする）
- [ ] chooser flow と待ちの重なりの扱いの判断が実装記録に残っている
- [ ] ドキュメント更新済み（利用者から見える挙動の変化の有無を判断し、CHANGELOG 記載の要否を記録）

## 出どころ
- PR #57 全体レビューのトリアージ 293-d「row 直す / candidate checkboxes enabled during the wait → follow-up PBI (already recorded)」(2026-12-05)
- PBI-293 実装記録の「実装中に発見したスコープ外の課題」(アーカイブ `pbi/archived/2026-12-05-293-fix-apply-select-replan-skew.md`)
