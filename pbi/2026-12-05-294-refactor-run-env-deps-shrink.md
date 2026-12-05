# PBI: RunEnvDeps を副作用口のみの注入面へ縮小し起動段分岐の単体テストを足す

## ユーザーストーリー
startRun (PBI-252 で移設済みの run 起動段) を触る保守者として、RunEnvDeps の interface が副作用口だけになっていてほしい、なぜなら 純粋データ 19 フィールドが interface を流れていると、起動段の値解決と env の組立が区別できず、AI 無効・プロバイダ切替・guest 有無・SPA 遷移といった起動段の分岐を env レベルでしかテストできないから

## 優先度
- 順位: 2 / 5
- RICEスコア: 34 (Reach=5 / Impact=2 / Confidence=85% / Effort=0.25人週)
- 根拠: PBI-252 スパイクが確定済みの第 2 ラウンド分離作業。spike §5 の判定どおり、gate→send 不変条件の主要価値は第 1 ラウンド (起動段移設) で delivered 済みで、縮小は二次的な配線整理 (Impact=2)。ただし interface 深掘りとテスト集約の恩恵は content.ts を触る保守者・エージェント全体に届く。run-env.test.ts の全面改修が Effort と Confidence を押さえる

## ビジネス価値
- RunEnvDeps のフィールド数が約 10 に減り、注入面が「副作用口」の意味だけで読める。測定: フィールド数 33 (実質) → 約 10
- 起動段の分岐 (AI 無効・プロバイダ切替・guest 有無・SPA 遷移) が startRun レベルの単体テストで守られる。測定: 分岐単体テスト 8-12 件新設
- gate→send 不変条件の parity テスト 4 件の分担が、startRun 統合テスト 1 件へ退手的に集約される

## BDD受け入れシナリオ

```gherkin
Scenario: 注入面に副作用口しか現れない
  Given startRun の deps 型 RunEnvDeps がある
  When  interface のフィールドを列挙する
  Then  すべてのフィールドが副作用口 (storage・fetch・UI・遅延 URL・tabMemory・DOM 注入・gate 読み) である
  And   起動段が自前で解決する値 (profiles・metas・englishPage 等の純粋データ) は interface に現れない

Scenario: 起動段の分岐が deps モックで検証できる
  Given startRun に deps を注入する
  When  AI 無効・プロバイダ切替・guest 有無・SPA 遷移の各分岐を単体で実行する
  Then  各分岐の起動段の挙動 (status 反映・download 起動・guest 解決・遅延 URL 読み) が期待どおりである

Scenario: 挙動は縮小前と同一
  Given 縮小前の既存 pin (呼び順・遅延読み・gate→send) がある
  When  縮小後に全テストを実行する
  Then  `make eval` 3 passed・e2e pin が維持され、挙動差が検出されない
```

## 受け入れ基準
- [x] RunEnvDeps のフィールド数が約 10 に減っている (副作用口のみ注入。port グループ化 storage 3→1・tabMemory 2→1・遅延 URL getter 2→1 を含む。グループ化しない場合の下限 13 を下回らない)
- [x] startRun が buildRunEnv を内部呼び出しし、純粋データ 19 フィールド (profiles / addresses / lastProfileId / lastAddressId / assignedProfileId / carryover / metas / englishPage / run / host / activeMappings / effectiveClassifier / llmSkip / activeGuest / controlsById / pageHref / provider / version 等) が interface を去っている (spike §2 分類表の「縮小後: interface から消える」グループ)
- [x] metasById と canReanalyze の派生フィールドが buildRunEnv 内の導出に置き換わっている (`metas` からの導出実例は旧 content.ts:323、canReanalyze は `effectiveClassifier !== null` と等価)
- [x] getSelection の遅延読みが startRun 内部配線に降格している (session 後発依存の mutable holder 内部化)
- [x] 起動段分岐の単体テスト 8-12 件 (AI 無効・プロバイダ切替・guest 有無・SPA 遷移) が startRun レベルで動く。SPA 遅延読みは run-env.test.ts:216-264 の env レベル pin を startRun レベルで再演する
- [x] 旧 parity テスト (send-set / pending-split / classify-once / egress-plan) の知見を維持した退手的集約を済ませている (spike §3 の集約先方針)
- [x] gate→send 不変条件を再構築しない (EgressPlan は alias のまま、再構築は不変条件の割れの再導入)
- [x] 挙動不変 (`make eval` 3 passed・e2e pin 維持)・`make check` 緑

## テスト戦略
- E2E: 既存 pin の維持のみ (新規なし)
- 統合: startRun 統合テスト 1 件 (scan→prepare→confirmEgress(fakes)→llmSkip→env.classify→attempt の観測。実連鎖) が旧 parity の後継になる
- 単体: 起動段分岐 8-12 件 (AI 無効・プロバイダ切替・guest 有無・SPA 遷移を deps モックで) + 縮小後フィールドの意味 pin。run-env.test.ts の 6 builder を縮小後の型に全面改修 (呼び順 pin 143-190・遅延読み pin 216-264 は port 構成が変わっても意味を保つ)

## 見積もり
0.25人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -n "" src/content/run-env.ts | head -80
grep -rn "RunEnvDeps" tests/ --include="*.ts" -l
```
PBI-252 スパイク (ローカル `.superpowers/sdd/pbi-252-spike.md`、git 管理外なので要点を転記) による現状:

- `src/content/run-env.ts:25-76` の RunEnvDeps は実質 33 フィールド。内訳: 純粋データ 17 + 派生 2 (metasById / canReanalyze) + 副作用口 14
- 第 1 ラウンド (PBI-252・コミット 495ad55) で起動段は `src/content/start-run.ts` へ移設済み。buildRunEnv の呼び出しも startRun 内に移っているため、「startRun が組み立てを所有する」前提は整っている
- 縮小の成立条件は 2 つ: (a) 純粋データ 19 フィールドの interface 除去 (これが無ければ縮小は 1 フィールドも起きない)、(b) port のグループ化 (storage 3→1、tabMemory 2→1、URL getter 2→1)。グループ化なしの下限は 13

### 実装手順
1. Red: 縮小後の RunEnvDeps 型を定義し、現行の組立コードが型エラーになることを確認する (型駆動)
2. 純粋データ 19 フィールドを buildRunEnv の引数から外し、startRun のローカル変数に降格する
3. port を storage / tabMemory / URL getter の 3 グループへ束ね、getSelection を内部化する
4. run-env.test.ts の 6 builder (59, 85, 116, 147, 196, 228) を縮小後の型へ改修する
5. 起動段分岐の単体テスト 8-12 件を新設する
6. 旧 parity テストを退手的集約へ移し、`make check` と `make eval` を緑にする

### 落とし穴
- **run-env.test.ts の全面書き直しは避けられない** (6 か所の RunEnvDeps リテラル直構築)。fill-flow 系テストは FillBundle リテラル直構築のため影響なし
- **遅延 URL 読みの保護**: PBI-252 で 8 か所の location.href 直読みを getHref port に集約済み (start-run.ts)。縮小時にこの port を広げたり即時化したりしないこと。run-env.test.ts:216-264 の pin が守れなくなる
- **closeOpenPanels の呼び出し順序** (egress ダイアログ直前・preview 直前) を port 経由で保持する (spike §6.1)
- **download 起動は fire-and-forget のまま** (await 化すると起動が数秒遅くなる挙動変化。spike §6.5)
- **tabMemory は参照渡し** (fillOne とメッセージハンドラが同一インスタンスを共有)。narrow port 型にしても所有は content.ts のまま、渡すのは参照 (spike §6.2)
- **fill-types.ts の昇格は見送り** (SessionEnv は DOM 隣接契約。startRun 移設で seam の形が変わるため移設完了後に再判定、が spike §5 の結論。本 PBI で再判定する)
- コードコメントにタスク ID (PBI 番号等) を書かない (リポジトリ規約)

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] コードレビュー完了（GitHub PR での approve を必須とする）→ タスクレビュー (spec ✅ / 品質 Approved) とブランチ全体レビュー (Ready to merge) は緑。PR #57 でマージ済み (777da9b)
- [x] fill-types.ts 昇格の再判定の結論が実装記録に残っている（見送り。下記実装記録）
- [x] ドキュメント更新済み（AGENTS.md のアーキテクチャ節に RunEnvDeps 記載がないことを確認・現状と整合）
- [x] リファクタリング完了（旧 parity テストの退手的集約まで）

## 実装記録 (2026-12-05)

- RunEnvDeps 33 → 9 フィールド (すべて副作用口): fillField / cascade / isExcluded / openUrl / persist / storage / tab / url / checkConsent。グループ化は storage 3→1・tabMemory 2→1・遅延 URL getter 2→1・cascade 2→1。グループ化しない換算で 14 となり下限 13 を満たす。純粋データ 19 フィールドは新設の RunEnvInput へ移り、startRun が buildRunEnv を内部呼び出しする (実装コミット 26cb280)
- metasById と canReanalyze は buildRunEnv 内の導出に置き換え、getSelection の遅延読みは startRun 内部配線 (session 後発依存の holder 内部化) に降格した
- テスト: run-env.test.ts の 6 builder を (input, deps) 形へ改修、startRun レベルの起動段分岐 12 件 (AI 無効・プロバイダ切替・guest 有無・SPA 遷移 9 + gate 判断 3) を新設、SPA 遅延読みの pin を startRun レベルで再演 (783b7d1)。旧 parity (send-set / pending-split / classify-once / egress-plan) は startRun 統合テストへ退手的集約し、純粋境界の pin として core 4 件は保持 (3e206b3・spike §3 方針)
- fill-types.ts 昇格の再判定: 見送り。SessionEnv は DOM 隣接契約で、本縮小で seam の形が変わったため再度の移設は行わない (結論は fill-types.ts のコメントに記載。e03cbaf)
- getHref port の遅延読み・closeOpenPanels の呼び順・download の fire-and-forget・tabMemory 参照渡しは pin として維持。make check 緑・make eval 3 passed
- 詳細な実装記録はローカル `.superpowers/sdd/pbi-294-report.md` (git 管理外)

## 出どころ
- PBI-252 の受け入れ基準 2・テスト戦略の単体部分 (第 2 ラウンドへの引き継ぎとして実装記録に明記。台帳 `pbi/archived/2026-11-21-252-refactor-run-spine-startrun.md` の「第 2 ラウンドへの引き継ぎ」節)
- スパイク成果物 `.superpowers/sdd/pbi-252-spike.md` (2026-12-05、git 管理外) §2・§3・§5
