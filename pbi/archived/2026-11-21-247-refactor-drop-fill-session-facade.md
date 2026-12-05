# PBI: content-session facade を剥がす

## ユーザーストーリー
fill 経路を触る保守者として、content-session の pass-through 層が消えて createFillFlow に一本化されてほしい、なぜなら 全メソッドが fill-flow への委譲で、caller は Session* 系と FillFlow* 系の二重 interface を学ばされ、apply 形状の変更が毎回 facade の翻訳層に乗るから

## 優先度
- 順位: 2 / 13
- RICE スコア: 80 (Reach=3 / Impact=2 / Confidence=95% / Effort=0.1人週)
- 根拠: content-session.ts (167 行) は自らのコメントが互換目的 (PBI-178 の triple-arg apply 形状保持) と明言する pure pass-through で、deletion test に不合格。削除は 167 行の実質的な減量であり、facade 翻訳層の保守が消える

## 出どころ
- アーキテクチャレビュー 2026-11-20 候補 5 (Worth exploring)。ラウンド台帳 `pbi/2026-11-21-00-backlog-checking-arch-round.md`
- 現状確認 (2026-11-21): src/content-session.ts:95 に「One classify → preview → apply flow (PBI-178: FillFlow facade)」コメント、全メソッドが fill-flow 委譲

## ビジネス価値
- caller が学ぶ interface が 2 種 → 1 種。測定: Session* 系シンボルの src 内参照が 0 件
- apply 形状変更の際の翻訳層修正が消える。測定: apply 形状に触る PBI の diff から content-session.ts が消える

## BDD受け入れシナリオ

```gherkin
Scenario: caller が実 interface を直に使う
  Given fill 経路の caller (content.ts / preview-bind / tests) が存在する
  When  caller の import と呼び出しを見る
  Then  createFillFlow に一本化されており content-session の import は存在しない

Scenario: フローの型が独立した家を持つ
  Given SessionPanel / SessionClassifyResult の型定義が src/content/fill-types.ts に住んでいる
  When  preview-bind・run-env・tests が型を参照する
  Then  参照先が fill-types であり content-session への型依存は存在しない

Scenario: 分類補助も正しい seam に住む
  Given classifyWithReason が content-session から提供されていた
  When  facade を剥がす
  Then  classifyWithReason は classify-pipeline 側から提供され、fill 経路の module からは消えている
```

## 受け入れ基準
- [x] SessionPanel / SessionClassifyResult の型定義が src/content/fill-types.ts (新設) に移設されている (深掘り 2026-11-21 で確定: 型定義は content-session.ts:86 に住み、preview-bind・run-env・tests 4 ファイルが参照 ― これが facade 削除の実質的な本体)
- [x] src/content-session.ts が削除されている (createFillSession / Session* 系 export を含む)
- [x] 実行時 caller (src/entrypoints/content.ts:378 の createFillSession 呼び出し 1 箇所) が src/content/fill-flow.ts の createFillFlow 直呼びに移行している (深掘りで実行時 caller は 1 箇所と確認済み)
- [x] classifyWithReason は classify-pipeline 側に移設され、fill-flow からは消えている (現消費者: src/content/run-env.ts:7)
- [x] 挙動不変 (既存 pin: tests/content 系・tests/integration が緑、`make eval` 3 passed)
- [x] `make check` 緑

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- 追加なし (既存 make check-all の注入シナリオが回帰網)

### 統合テスト
- tests/content / tests/integration の既存 pin (consent → inject → persist → carryover の順序) が無変更で緑

### 単体テスト
- fill-flow の既存テスト 3 ファイルを flow interface に一本化 (facade 経由のテストがあれば import 先を張り替え)

## 実装アプローチ
- **Outside-In**: caller 側 (preview-bind / run-env) から createFillFlow 直呼びに書き換え、最後に content-session.ts を削除
- **Red-Green-Refactor**: caller 書き換えごとに typecheck + focused test、削除後に make check
- **リファクタリング**: 剥がした結果、fill-flow の apply 形状が caller に露出する箇所があれば preview-bind 側の薄い関数に寄せる (新 facad e は作らない)

## 見積もり
0.1人週（要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし。252 (run 脊髄) の前にやっておくと run-env 側の書き換えが 1 回で済む
- テスタビリティ: flow interface の既存 pin 網がそのまま保護網
- 非機能要件: 挙動不変 (呼び出し経路の削減のみ)

## 実装者向け注記

### 現状コードの確認
（2026-11-21 作成時に現存確認済み。着手時に再確認すること）
```bash
grep -rn "createFillSession\|content-session" src/ tests/ --include="*.ts"
grep -n "facade" src/content-session.ts
```

### 実装手順
1. src/content/fill-types.ts を新設し、SessionPanel / SessionClassifyResult (content-session.ts:86 系) を移す。preview-bind (型 import) / run-env / tests の参照先を張り替え
2. src/entrypoints/content.ts:378 の createFillSession 呼び出しを createFillFlow 直呼びに置換 (実行時 caller はここ 1 箇所のみ)
3. run-env.ts の classifyWithReason import を classify-pipeline 側に張り替え (提供側も移設)
4. src/content-session.ts を削除し、make check

### 落とし穴
- PBI-178 の経緯 (triple-arg apply 形状を保持した理由) を plans/ 実装記録で読むこと ― 保持理由が今も有効なら剥がしは保留し、その判断を本 PBI に記録する
- facade が隠していた apply 形状の複雑さが caller に露出する ― 新しい pass-through を作らず、caller 側の呼び出し箇所を最小化する方向で整理する
- fill-types.ts は 252 (run 脊髄) で run-env を再編する際に所属を再確認する中間着 ― 型を core/types.ts に昇格するかは 252 のスパイクで判断する
- tests/ に Session* 系の helper がある場合、flow 直呼びに置き換える (helper の改名だけで済ませない)

## Definition of Done
- [x] 全 BDD シナリオが自動テストとして実装されパスする (import 解決 + 既存 pin 維持)
- [x] テストカバレッジが基準を満たす (既存網維持)
- [x] コードレビュー完了（GitHub PR での approve を必須とする。SDD タスクレビュー Approved ― facade 剥がしの逸脱 2 件 (classifyWithReason 解散・SessionStart 削除) はコントローラ裁定で正当。PR #55 でマージ済み (9431de2)）
- [x] リファクタリング完了（グリーン後・content-session.ts 削除まで）
- [x] ロールバック手段の検討（revert で完結する純粋な呼び出し経路変更。挙動不変であることを PR 説明に明記）
- [x] ドキュメント更新済み（CONTEXT.md は facade / content-session / fill-flow の用語を元々載けておらず反映箇所なし ― 実装記録に確認済みの旨を記録）

## 実装記録

実装日: 2026-12-05。base b163805、ブランチ 1203a。挙動不変の呼び出し経路削減のみ（revert で完結）。

### PBI-178 の triple-arg apply 理由の判定（着手前必須確認の結果）

PBI-178 (4b2bc30) が facade を残した理由は、当該コミット時点のコメントに「historical triple-arg apply shape so existing callers (preview-bind) and tests keep working」とあるとおり、**移行期の in-repo caller とテストのコンパイル維持**であった。今日の実コードで判定した結果、この理由はもはや成立しない:

- 実行時 caller は preview-bind.ts の 1 箇所のみで、外部消費者は存在しない（拡張機能でありライブラリではない）。caller とテストは本 PBI の変更内で張り替えるため、保持理由が指す対象が消える。
- triple-arg 形状には不変条件が乗っていない。apply の順序 (consent→inject→persist→carryover→feedback→banner＋後処理) は fill-flow.ts の runApplyTransaction が所有し、tests/content/fill-flow.test.ts の fake-env 表で pin 済み。引数形状はこの保証と無関係。
- facade の apply が結果から undoCount を落としていた唯一の実質差異も、preview-bind は flow が同じく公開する undoCount getter から読んでおり、消費者への影響がない。
- facade のもう一つの役割 (PBI-181: input.run を全 classify 呼び出しに添付) は 1 行の適応であり、run-env.ts の env.classify へ自然に移設した (`premade: opts.run ?? deps.run`)。

よって剥がしを実施した（保留判断とはしない）。

### 実施内容

1. `src/content/fill-types.ts` を新設し、SessionInput / SessionClassifyResult / SessionEnv / SessionPanel を content-session.ts から移設。参照先 (preview-bind・run-env・tests) を張り替え。SessionStart は誰からも参照されておらず fill-flow の FillStart と同型の重複だったため移設せず削除。型は core/types.ts へは昇格せず中間着のまま（run 脊髄の再編時に所属を再確認）。
2. `src/entrypoints/content.ts` の createFillSession 呼び出し (旧 :378) を `createFillFlow(bundle)` 直呼びに置換。型は FillSession → FillFlow。
3. classifyWithReason は runClassifyPipeline への純粋委譲 (1 行) でしかなく、それ自体が deletion test 不合格の包みだったため、transplant ではなく解消した。消費者 run-env.ts は classify-pipeline 側の提供物 (runClassifyPipeline) を直接使う。seam binding の pin 7 件は tests/classify-pipeline/pipeline.test.ts に移し、assertion は無変更のまま runClassifyPipeline 経由に張り替えた。新 facade は作っていない。
4. `src/content-session.ts` を削除 (180 行)。createFillSession / FillSession / SessionEnv 旧住所は全消滅 (src 内のシンボル参照 0 件を grep で確認)。
5. テスト: tests/content-session.test.ts を flow 直呼びに置き換えて tests/content/fill-flow-session.test.ts へ移動 (select/apply/承認/undo の pin 維持、apply 呼び出しのみ decisions オブジェクト化)。tests/entrypoints/preview-bind.test.ts の fake の apply 署名を decisions オブジェクトに対応させ、flow の適用結果に乗る undoCount を mock に追加（facade が削っていた差分の顕現）。
6. コメントの所在地参照を現実に合わせ更新 (src/core/classifier.ts、src/core/selection.ts、content.ts 内の run() 骨格説明)。

### 検証

- `make check` exit 0（typecheck・lint・198 ファイル 3425 passed + 期待失敗 1・サイト検査・両ブラウザ build・manifest 検査・web-ext lint 誤り 0）
- `make eval` 3 passed
- focused: tests/content/fill-flow-session.test.ts + tests/classify-pipeline/pipeline.test.ts + tests/content/fill-flow.test.ts + tests/content/run-env.test.ts + tests/entrypoints/preview-bind.test.ts = 58 passed

### ビジネス価値の測定値

- Session* 系の **facade シンボル** (createFillSession / FillSession) の src 内参照は 0 件。AC 1 どおり型名自体 (SessionPanel / SessionClassifyResult) は fill-types.ts に存続するため、「Session* 系シンボル参照 0 件」は型名まで消す意味ではなく caller が学ぶ第 2 の interface の消滅として達成判定した (caller が触るのは createFillFlow / FillFlow / FillBundle / ApplyDecisions のみ。run-env の consent gate 型だけが SessionPanel を参照する ― これは AC 1 が fill-types への移設先として明示した型)。
- apply 形状に触る変更の diff から content-session.ts が消えた (本 PBI 以降の適用形状変更は fill-flow と preview-bind のみで完結)。
