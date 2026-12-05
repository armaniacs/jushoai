# PBI: 適用中・再分析中の select 変更で承認記録が注入内容とずれるのを防ぐ

## ユーザーストーリー
フォームへの記入を承認する利用者として、適用の待ち時間中や再分析中にプロファイル・住所・本人区分の select を触っても、記録される承認行が実際に注入された行と一致していてほしい、なぜなら 承認記録は「前回と同じ欄を表示」や学習の基礎になる値で、記録が注入内容とずれると次回以降の挙動が説明できなくなり、利用者が選んだものとは別の記録が残るから

## 優先度
- 順位: 1 / 5
- RICEスコア: 54 (Reach=3 / Impact=1 / Confidence=90% / Effort=0.05人週)
- 根拠: 適用の待ち (最悪 10 秒) と再分析の busy という 2 つの窓で再現する整合性の問題。誤値の注入ではなく記録ずれなので被害は限定的だが、機序が PR #55 の修正報告で確定しており、対処は既存の busy ロックパターンの流用で小さい。5 候補中で最もスコアが高い

## BDD受け入れシナリオ

```gherkin
Scenario: 適用の待ち時間中に select を変更しても記録は注入と一致する
  Given 親 select の選択で子 select の連動待ち (最悪 10 秒) が始まっている
  When  待ちの間にプロファイル select を別の値へ変更する
  Then  そのトランザクションの承認記録は適用開始時に決まった行のままである
  And   次回の「前回と同じ欄を表示」は適用開始時の行に基づく

Scenario: select を触らない通常の適用は今までどおり
  Given 適用の待ちがない通常の計画が表示されている
  When  select を変更してから適用する
  Then  変更後の値で再計画され、その計画どおりに注入・記録される

Scenario: 再分析中の select 変更でも記録はずれない
  Given AI による再分析が実行中である
  When  分析の完了前に select を変更する
  Then  完了後の記録は実際に表示・注入された行と一致する
```

## 受け入れ基準
- [x] 適用トランザクションの待ち (applying) と再分析 (busy) の間に select を変更しても、`recordApproval` / `recordCarryover` が記録する行が `injectPlan` に渡した plan と同じ時点の行である
- [x] 方針は「select を無効化する」か「トランザクション開始時に承認行をスナップショットする」のどちらかとし、選んだ理由を実装記録に残す (両方の長所短所は実装者向け注記に記載済み)
- [x] 待ちがなく再分析もない通常操作の挙動は不変
- [x] `make check` 緑・`make eval` 3 passed (分類 pin 不変)

## テスト戦略
- E2E: なし (samples の adachi fixture で連動待ち中の select 操作を手動確認)
- 統合: `tests/entrypoints/preview-bind.test.ts` に手動解決 promise で待ちを作り、待ち中の select 変更が記録に波及しないことを主張するケースを追加 (S1+S2 修正と同じ手法。fake timers 不要)
- 単体: select 無効化なら `tests/ui/preview.test.ts` の lock セット検証に、スナップショットなら `tests/content/fill-flow.test.ts` の記録時点の検証に追加

## 見積もり
0.05人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -n "recordApproval\|recordCarryover\|injectPlan" src/content/fill-flow.ts
```
PR #55 の修正報告 (ローカル `.superpowers/sdd/s12-fix-report.md` §5、git 管理外なので要点を転記) による現状:

- select (profile / address / role) は適用中 (applying) も再分析中 (busy) も有効のまま
- 適用中に select を変更すると再計画が走り、`state.approvalRows` と `state.plan` が作り直される
- 進行中のトランザクションの `injectPlan` は安定した plan 参照を握るため注入自体はずれないが、適用後の帳簿 (`src/content/fill-flow.ts:176` の `env.recordApproval?.(state.approvalRows)`、`:142-146` の `recordCarryover`) は現時点の state を読むため、注入した行と別の行を記録し得る
- この隙間は PBI-270 (適用の非同期化) が作った窓で、S1+S2 修正 (コミット 1548898) のレビューで pre-existing として記録されたフォローアップ

### 実装手順
1. Red: 待ちを手動解決 promise で固定し、待ち中に replan を走らせて `recordApproval` の受ける行が注入行とずれることを示すテストを失敗させる
2. 方針を決める (下記 2 案)。決定と理由を実装記録に残す
3. 実装し、待ち中・busy 中・通常時の 3 状態でテストを緑にする
4. `make check` を緑にする

### 対処 2 案の長所短所
- **案 A: select を busy / applying のロックへ追加** (再分析 busy の既存規律と統一)。ユーザーへは「待ちの間は変更できない」と見える規律が明快。欠点は、適用結果を見てから選び直したい利用者の体験が変わること
- **案 B: トランザクション開始時に承認行をスナップショットし、記録はスナップショットから読む**。select は有効のまま。欠点は、表示上の select 変更が適用に反映されない点を利用者が誤解し得ること (変更は次回の適用に効く)

### 落とし穴
- 案 B を選ぶ場合でも、表示中の承認行テーブルの更新挙動は現行のまま (replan で表が変わる) 。スナップショットは「記録の時点」を固定するだけで、表示を固定しない
- S1+S2 修正で入った適用中ロック (ボタン無効・解除経路の不活性化) と重ねる際、`preview.ts` の lock セット管理と `preview-bind.ts` の `teardown` ガードの前提を壊さないこと (逸脱 3 件の正当化根拠がロックの同期に置いている)
- コードコメントにタスク ID (PBI 番号等) を書かない (リポジトリ規約)

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] コードレビュー完了（GitHub PR での approve を必須とする）→ タスクレビュー (spec ✅ / 品質 Approved) とブランチ全体レビュー (Ready to merge) は緑。PR #57 でマージ済み (777da9b)
- [x] 方針 (案 A / 案 B) の決定と理由が実装記録に残っている（案 A。下記実装記録）
- [x] ドキュメント更新済み（CHANGELOG [Unreleased] の Fixed 節に記載）

## 実装記録 (2026-12-05)

- 方針: 案 A (select を busy / applying のロックへ追加)。`syncButtons` でボタンと同じ式に選択欄の disabled を乗せる最小差分 + CSS。案 B (承認行スナップショット) は「表示と注入の乖離が利用者に見えたまま残る」ため却下。実装コミット be86e18
- テスト: `tests/entrypoints/preview-bind.test.ts` に手動解決 promise で待ちを作り、待ち中の select 変更が `recordApproval` / `recordCarryover` に波及しないことを主張する統合テストと、`tests/ui/preview.test.ts` の lock セット検証を追加 (Red → Green 確認済み)
- S1+S2 修正のロック前提 (teardown ガード・解放タイミング) は未変更。タスクレビューで解放経路 3 つすべての選択欄再有効化を確認
- 実装中に発見したスコープ外の課題 (フォローアップ候補として台帳に記録): 再分析の busy ロックが onReanalyze が promise を返さないためにクリック直後のマイクロタスクで解放される潜在不具合 / 待ちの間に行内「直す」ボタンと候補 checkbox が有効のまま
- 詳細な実装記録はローカル `.superpowers/sdd/pbi-293-report.md` (git 管理外)

## 出どころ
- PR #55 全体再レビューの S1+S2 修正 (コミット 1548898・台帳注記 92455c6) のレビュー逸脱記録「selects-interactive-mid-apply gap is pre-existing (window created by 270 base)」
- 修正報告 `.superpowers/sdd/s12-fix-report.md` §5 Concerns (2026-12-05、git 管理外)
