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
- [x] applying / busy 中に行内「直す」ボタンと候補 checkbox が無効になる (293 のロックパターンに乗せる)
- [x] 待ちがなく再分析もない通常操作の挙動は不変
- [x] 待ち中の行内操作が承認記録に波及しないことを主張する統合テスト (preview-bind の手動解決 promise と同じ手法)
- [x] chooser flow の表示中に待ちが始まる・終わる場合の扱いを判断し、実装記録に残す
- [x] `make check` 緑・`make eval` 3 passed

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
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [ ] コードレビュー完了（GitHub PR での approve を必須とする）
- [x] chooser flow と待ちの重なりの扱いの判断が実装記録に残っている
- [x] ドキュメント更新済み（利用者から見える挙動の変化の有無を判断し、CHANGELOG 記載の要否を記録）

## 実装記録 (2026-12-06)

- 実装コミット: 6015f71 + 通常時 pin の追加 241085b (PR #59 でマージ済み 892a761)
- 方針: 293 の案 A を延長し、新しい状態を作らず既存の lock 状態管理 (`busy` / `applying`) に乗せた。`syncButtons` で行内コントロールにもボタン・選択欄と同じ式の disabled を乗せる
- ロック対象セットの最終構成: 従来のボタン (入力する / キャンセル / AI で分析 / 前回と同じ欄を表示) と開発報告 checkbox、選択欄 (プロファイル・住所・役割) に、行内の「直す」ボタン (`button.fix`) と候補 checkbox を追加。行は setRows のたびに作り直されるため、追跡配列 (`fixButtons` / `candidateBoxes`) を setRows でリセットし、描画の終わる syncButtons で必ず disabled を同期する。待ちの中の setRows で作り直された行も閉じたまま出ることを単体テストで pin した
- テスト (Red → Green 確認済み): 統合は `tests/entrypoints/preview-bind.test.ts` に手動解決 promise で適用の待ちを固定し、待ち中の行内「直す」の押下が chooser (`onFix`) に届かないこと、待ち明けの承認記録 (`recordApproval`) が注入 plan と同じ行であることを主張するケースを追加。候補の載る行 (略記候補) でなければ「直す」が描画されないため、実フローの fixture に建物名の略記候補の載る行を追加した。Red 状態 (ロック無し) では待ち中の押下が `onFix` に届き、`recategorize` による再計画で記録が注入行 (`千代田1-1 サンプルマンション → …`) から修正後の行 (`サンプルマンション`) へずれることを確認した。単体は `tests/ui/preview.test.ts` の lock セット検証に applying 中 / busy 中 / 待ち中の再描画の 3 状態と、待ち明けの再有効化を追加
- chooser flow を開いた状態で待ちが始まる場合の扱い: 開いている編集は閉じず、そのまま残す (編集内容も chooser 内に保持される)。理由は 2 点。(1) chooser (`chooseMapping` / confirmDialog) は content.ts 側が promise で持つ別パネルで、プレビューのビューはハンドルを持たない。待ちの開始を chooser に伝えて閉じるには view→bind→entrypoint に新たな配線が要り、この PBI の最小差分 (syncButtons への追加) の範囲を超える。(2) 閉じる強制だと選びかけの分類が捨てられ、待ち明けに「直す」からやり直しになる。まれな重なりのために操作性を犠牲にする利がない
- 上の扱いで残る経路と大きさ: 本 PBI で待ち中の新規の行内操作はすべて閉じた。残るのは「chooser を開いたまま適用を始め、待ちの中で決めるを押す」1 経路で、このとき決定の `recategorize` が待ちの中で再計画し、帳簿 (`recordApproval` / `recordCarryover`) が注入 plan と別の時点の行を読み得る。ただし (a) 待ち中は「直す」が押せないため chooser を待ちの中で新しく開けず、重なりは開きっぱなしでの適用開始という明示的な操作順が前提、(b) ずれるのは帳簿のみで注入値はずれない、(c) 再分析の窓では決定の再計画が分析完了の再計画で上書きされ、適用はそのあとにしか走らないため記録ずれは起きない。この 1 経路の完全閉鎖はフロー側 (トランザクション開始時の承認行スナップショット) か配線側 (決定の待ち明け延期) の対応が要るため、フォローアップ候補として台帳への起票を勧める
- 解放経路: 単一。applying は preview-bind の apply トランザクションの then / catch / 同期 throw の全経路で `preview.setApplying(false)`、busy はビュー側の `await onReanalyze()` + `finally setReanalyzing(false)`。どちらも syncButtons を通るため、行内コントロールは他の操作要素と同じ 1 箇所で再有効化される
- 通常時の挙動: 待ちがなく再分析もないときは行内コントロールの disabled にならず、chooser flow・候補の toggle・承認の挙動は不変。リスナーは 1 文字も変えておらず、disabled 同期の追加のみ
- スコープ外として触っていないもの: renderSelect の change listener への disabled ガード (後続 PBI の範囲)、E2E ハーネス、chooser パネル自身のロック
- CHANGELOG: 利用者から見える挙動変化 (待ち中に行内の「直す」と候補 checkbox が押せなくなる) があるため `[Unreleased]` の Fixed に追記した
- 詳細な実装記録はローカル `.superpowers/sdd/pbi-300-report.md` (git 管理外)

## 出どころ
- PR #57 全体レビューのトリアージ 293-d「row 直す / candidate checkboxes enabled during the wait → follow-up PBI (already recorded)」(2026-12-05)
- PBI-293 実装記録の「実装中に発見したスコープ外の課題」(アーカイブ `pbi/archived/2026-12-05-293-fix-apply-select-replan-skew.md`)
