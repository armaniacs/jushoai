# PBI: cascade 待ちで値入り不一致の子 select を即時に失敗させる

## ユーザーストーリー
連動 select のあるフォームで住所入力をする利用者として、子 select に期待する選択肢がそもそも現れない (値入りのまま不一致の) ときに 10 秒も待たずにすぐ結果を知りたい、なぜなら 待ち時間は bounded とはいえ操作を占有するうえ、「選択肢が現れませんでした」の表示がそのケースの実態 (値はあるが planner の期待と不一致) を正しく説明しないから

## 優先度
- 順位: 4 / 5
- RICEスコア: 18 (Reach=2 / Impact=0.5 / Confidence=90% / Effort=0.05人週)
- 根拠: 影響するのは cascade 対象ページで子 select が待ち開始時点で値入りかつ期待不一致のときだけ ( Reach=2)。誤値は出ず待ちも有界 (10 秒) なので被害は小さい (Impact=0.5)。ただし機序は全体再レビュー S3 として指摘済みで、修正は read() の開始時判定 1 箇所の追加に収まる。5 候補中 4 位 (上位 3 件と同点差をつける根拠は影響層の狭さ)

## BDD受け入れシナリオ

```gherkin
Scenario: 値入りの不一致 select は待たずに失敗する
  Given 子 select が待ち開始時点で値入りだが、planner の期待する選択肢と不一致
  When  cascade 注入の待ちが始まる
  Then  待ち polling を回さず、即時に不一致として失敗する
  And   失敗理由は実態に合う説明になる (「選択肢が現れませんでした」のままにしない)

Scenario: 空の select は今までどおり待つ
  Given 子 select が待ち開始時点で空
  When  cascade 注入の待ちが始まる
  Then  既定どおり 10 秒 / 200ms 間隔の有界待ちで選択肢の出現を待つ

Scenario: 待ちの中で期待どおりの選択肢が現れた場合は今までどおり成功する
  Given 子 select が空で、選択後まもなく連動先が描画される
  When  cascade 注入の待ちが始まる
  Then  期待する選択肢の出現を検出して注入する
```

## 受け入れ基準
- [x] `DEFAULT_CASCADE_WAIT` (src/dom/fill-plan.ts:358) が、開始時 read の結果が populated かつ期待不一致のときに待ちを挟まず失敗を返す (planner と同じ基準で不一致を判定)
- [x] 空 select の既存有界待ち (10 秒 / 200ms) と、待ち中に選択肢が現れた場合の成功経路は不変
- [x] 失敗ラベルが不一致ケースで実態に合う文言になる (文言は実装時に確定し、実装記録に残す)
- [x] special codes 48 / 99 の除外 (planner の isSpecialCascadeOption) との整合を崩さない
- [x] `make check` 緑・`make eval` 3 passed (分類 pin 不変)

## テスト戦略
- E2E: なし (samples の adachi fixture で JSF 連動の手動確認に含める)
- 統合: run-env 経由の cascade 注入で、開始時不一致が 1 度の read で終わること (待ち seam が呼ばれないこと) を検証
- 単体: `fillPlanCascade` の DEFAULT_CASCADE_WAIT に対し、(開始時不一致・空から出現・タイムアウト) の 3 経路を fake read で pin する

## 見積もり
0.05人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
sed -n '340,400p' src/dom/fill-plan.ts
grep -n "cascadeWait" src/content/run-env.ts
```
全体再レビュー S3 の指摘 (2026-12-05) による現状:

- `src/dom/fill-plan.ts:347` の `CascadeWait` interface、`:358` の `DEFAULT_CASCADE_WAIT` (read, before, timeoutMs) が有界待ち (10 秒 / 200ms) の本体
- `src/content/run-env.ts:69-71` が `cascadeWait` / `cascadeTimeoutMs` を deps として受け、`:158` で注入に渡す (テスト seam)
- 現状の待ちは「選択肢が出るまで polling」で、開始時点ですでに値入りかつ planner の期待と不一致の select に対しても最後まで待ってからタイムアウトする。planner 側はその場合即時失敗できる基準を持っており、待ち側だけが同じ判定をしていない

### 実装手順
1. Red: 開始時 populated + 期待不一致の fixture で、待ち seam が呼ばれず即時失敗することを期待するテストを失敗させる
2. `DEFAULT_CASCADE_WAIT` に開始時 read の fast-path を追加する。populated 判定と不一致判定は planner の基準と共通化する
3. 不一致ケースの失敗ラベルを実態に合う文言へ替える (現行「選択肢が現れませんでした」は「現れるのを待ったが現れない」の説明。不一致は「値はあるが期待と違う」)
4. `make check` を緑にし、eval pin と adachi fixture の手動確認を済ませる

### 落とし穴
- **populated の判定基準を planner と揃える**: read() の返す形状 (value・選択肢一覧) を先に確認し、値が入っているだけか、期待する選択肢が存在しないのかを混同しない
- **JSF の mojarra.ab 連動** (tmp/adachi fixture) では子 select の描画が遅延する。fast-path は「開始時点で確定して不一致」のときだけ発火するため、遅延描画のページで誤発火させない (1 度目の read で空なら既存どおり待つ)
- 失敗ラベルの文言変更は既存テストの期待値・e2e の文言 pin に触れる可能性がある。変更時はテスト側の期待値も一緒に更新する
- コードコメントにタスク ID (PBI 番号等) を書かない (リポジトリ規約)

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] コードレビュー完了（GitHub PR での approve を必須とする）→ タスクレビュー (spec ✅ / 品質 Approved) とブランチ全体レビュー (Ready to merge) は緑。PR #57 でマージ済み (777da9b)
- [x] 失敗ラベルの文言確定が実装記録に残っている（下記実装記録）
- [x] ドキュメント更新済み（CHANGELOG [Unreleased] の Fixed 節に記載。利用者から見える挙動の変化のため）

## 実装記録 (2026-12-05)

- 失敗ラベル: 新結果 `cascade-mismatch` で「選択肢が一致しませんでした」。旧 `cascade-timeout` の「選択肢が現れませんでした」は「待ったが現れない」の説明で、値入りの不一致 (描画済みだが一致なし) とは逆方向の説明だったため分離。パネル内訳と issue 報告文は FILL_RESULT_LABELS を機械的に読むため追加コード不要 (実装コミット 9c3ff68)
- 不一致判定の共通化: `isPlaceholderOnlyOptions` を `src/core/cascade.ts` に抽出し planner 側の `isPlaceholderOnlySelect` が委譲 (意味論は同値・レビュー確認済み)。不一致判定は既存共有の `matchOption` を再利用。special codes 48/99 のみの描画は不一致と読まず有界待ちを維持
- fast-path の位置: ブリーフの実装手順は DEFAULT_CASCADE_WAIT 内を想定していたが、待ち seam は category / value を知らないため、1 度目の read を消費する `resolveCascadeStep` 側に実装 (port 再展開を避ける正しい位置。レビュー確認済み)。空 select の 1 度目の read では発火しない (遅延描画ページの従来経路は不変)
- トレードオフ: 親変更時に既定選択肢を同期的に描画し後続 ajax で差し替えるページでは、旧実装の「待って差し替え後を拾う」成功経路が失われる。planner 基準との一致と誤値注入なしを優先して受入れた (コードコメントにも記載)
- テスト: fast-path 3 経路 (開始不一致で待ち seam 不呼び / 空から出現で成功 / 有界タイムアウト) を待ち seam spy で pin
- 詳細な実装記録はローカル `.superpowers/sdd/pbi-296-report.md` (git 管理外)

## 出どころ
- PR #55 全体再レビューの指摘 S3 (2026-12-05、`.superpowers/sdd/progress.md` に記録。git 管理外): 「populated-but-mismatched child select still waits the full 10s before cascade-timeout; a read()-first populated+mismatch fast-path would fail fast like the planner does; label 選択肢が現れませんでした slightly inaccurate for that case. Bounded, no wrong value.」
