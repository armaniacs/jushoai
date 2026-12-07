# PBI: chooser を開いたまま適用を始めた場合の帳簿ずれをトランザクション開始時スナップショットで閉じる

## ユーザーストーリー
フォームへの記入を承認する利用者として、行編集（chooser）を開いたまま適用を始めても、待ちの中で決めた承認が実際に注入された行と一致していてほしい、なぜなら 300 で閉じた記録ずれの最後の残存経路がこの操作順序で再現し、帳簿だけが注入 plan とずれると次回以降の「前回と同じ欄を表示」や学習の基礎が説明できなくなるから

## 優先度
- 順位: 2 / 3
- RICEスコア: 12 (Reach=3 / Impact=1 / Confidence=80% / Effort=0.2人週)
- 根拠: 300 実装記録に機序と影響の分析が済んでいる（帳簿のみずれ・注入値はずれない・busy 窓では起きない）。スナップショット案で 2〜3 行の修正を見込むが、スナップショットか延期かの設計判断が Effort に乗る。Confidence 80% は明示的な操作順序が前提のため

## BDD受け入れシナリオ

```gherkin
Scenario: chooser を開いたまま適用しても帳簿は注入と一致する
  Given 行編集 (chooser) を開いた状態で適用が開始され待ち (applying) に入っている
  When  待ちの中で「決める」を押して再分類が走る
  Then  承認記録は適用開始時に組まれた plan の行と一致する
  And   注入される値はこれまでどおり待ち明けの最新 plan に基づく

Scenario: 待ちのない通常の chooser flow は今までどおり
  Given 適用の待ちがない計画が表示されている
  When  行内「直す」から chooser で候補を決めて承認する
  Then  承認記録は再分類後の行と一致する (300 で pin 済み)

Scenario: 再分析 (busy) 窓で chooser を使った場合も帳簿は一致する
  Given 再分析の完了を待っている間に chooser を開いている
  When  分析の完了後に chooser で承認する
  Then  承認記録は表示・注入された行と一致する
```

## 受け入れ基準
- [ ] 適用（または再分析）のトランザクション開始時に chooser の承認対象（欄と候補）が固定され、待ちの中の recategorize で帳簿（recordApproval / recordCarryover）が新 state を読み直さない（スナップショット案を基準に、承認の延期・chooser の閉鎖を含めた設計判断と理由を実装記録に残す）
- [ ] 注入値の挙動は不変（待ち明けの最新 plan に基づく。再計画そのものは正しいため止めない）
- [ ] chooser を開いたまま待ちが始まる・終わる場合の扱い（300 の「開いた編集は残す」判断の継続・変更）を実装記録に記録
- [ ] 統合テスト: 手動解決 promise で待ちを作り、待ち中の決定が recordApproval / recordCarryover を適用開始時の plan と一致させることを主張（300 の待ち中テストと同じ手法）
- [ ] `make check` 緑・`make eval` 3 passed

## テスト戦略
- 統合: `tests/entrypoints/preview-bind.test.ts` に 300 の待ち中テストの隣に追加。帳簿の読み出し箇所（approvalRows）は `grep -rn "recordApproval\|recordCarryover\|approvalRows" src/` で確定してから設計する
- 単体: 設計判断の結果、フロー側に抽出可能な seam が生まれた場合のみ

## 見積もり
0.2人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -rn "recordApproval\|recordCarryover\|approvalRows" src/ | head -20
grep -n "recategorize" src/ui/preview.ts | head -10
```

300 実装記録（`pbi/archived/2026-12-06-300-fix-row-controls-apply-wait-lock.md`、ローカル報告書から要点転記）による現状:

- 残存経路: chooser を開いたまま適用を始め、待ちの中で「決める」を押すと recategorize が待ちの中で再計画し、帳簿（recordApproval / recordCarryover）のみが注入 plan とずれ得る（注入値はずれない・busy 窓では起きない）
- ビューからは chooser を閉じられないため、300 では「開いた編集は残す」判断を採用
- 完全閉鎖にはフロー側のトランザクション開始時スナップショット（実装者見積もり 2〜3 行）が有効

### 実装手順
1. Red: 手動解決 promise で待ちを作り、待ち中の決定で帳簿が適用開始時の plan とずれることを示すテストを失敗させる
2. 設計判断（スナップショット / 承認の延期 / chooser の閉鎖）を決めて理由を実装記録に残す
3. 実装し、待ち中・通常時・busy 窓の 3 状態でテストを緑にする
4. `make check` を緑にする

### 落とし穴
- 帳簿の読み出しは fill-flow 側の approvalRows を参照する（tests/content/fill-flow.test.ts 参照）。preview.ts だけの修正で済むと決めつけない
- recategorize の再計画自体は注入値として正しいため、止めるのではなく帳簿の読み時点を固定する方向で設計する
- 承認記録は「前回と同じ欄を表示」に波及するため、ずれの影響は次回以降に及ぶ（被害の小ささを根拠に先送りしない）
- 300 で入った行内コントロールのロック（syncButtons・追跡配列）と preview-bind の teardown ガードの前提を壊さない
- コードコメントにタスク ID（PBI 番号等）を書かない（リポジトリ規約）

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] コードレビュー完了（ユーザー approve をチャットで確認のうえ、ユーザーが PR #69 をマージ済み df67d2f。自己 PR のため reviewDecision は空のまま残る。DoD の approve 必須を充足）
- [x] 設計判断（スナップショット等）と理由が実装記録に残っている
- [x] ドキュメント更新済み（利用者から見える挙動変化の有無を判断し、CHANGELOG 記載の要否を記録）

## 実装記録
- 設計判断（2026-12-07・fix/305-chooser-apply-ledger-snapshot）: 案 A（トランザクション開始時スナップショット）を採用。案 B（承認の延期）は chooser の UX を変え侵襲が大きく、案 C（chooser の閉鎖）は 300 の「開いた編集は残す」判断と矛盾するため不採択。機序: `runApplyTransaction` は `injectPlan(state.plan)` の参照を呼出時に固定するが、`recordCarryover` は await 後に `state.plan` を、`recordApproval` は `state.approvalRows` を読むため、待ち中の recategorize が両者だけを新 plan へずらす。入口で `plan`／`approvalRows` を固定し、注入・引き継ぎ・帳簿の3者が同一 plan を指すようにした。適用前の再計画はスナップショット時点（トランザクション開始）に折り込み済みのため影響なし（pin テストで固定）。`state.plan` への略記承認の書き戻しは従来どおり維持し、観測可能な状態差分をスナップショット分だけに閉じた
- テスト: `tests/entrypoints/preview-bind.test.ts` の apply window 棟に2件追加（待ち中最中の recategorize で帳簿・引き継ぎが開始時 plan に留まる＋適用前 recategorize は帳簿に載る）。Red（1件失敗・帳簿が再計画に追従）→ Green（38 passed、既存 fill-flow テスト無変更で緑）
- CHANGELOG 不要の判断を記録: 利用者可視の挙動変化なし（帳簿ずれは将来の承認記憶に波及する内部不整合で、表示・フロー不変）。300 と同じく節追加なし

## 出どころ
- 300 実装記録の残存経路分析（アーカイブ `pbi/archived/2026-12-06-300-fix-row-controls-apply-wait-lock.md`・実装報告書 `.superpowers/sdd/pbi-300-report.md`）
- ラウンド D 全体レビューの Recommendation 2「300 の残存経路の台帳起票」（2026-12-06、進捗台帳）
