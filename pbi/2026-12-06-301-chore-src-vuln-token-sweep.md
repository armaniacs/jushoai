# PBI: src/ のコメントから VULN-XXX トークンを掃除する

## ユーザーストーリー
リポジトリを保守する開発者として、タスク ID トークンがコメントに残っていない状態を src/ でも保ちたい、なぜならコメント規約 (AGENTS.md) はコメント全体に及ぶのに src/ に 9 件の残置があり、規約とのずれが将来の掃除コストと参照切れの原因になるから

## 優先度
- 順位: 4 / 6
- RICEスコア: 18 (Reach=2 / Impact=0.5 / Confidence=90% / Effort=0.05人週)
- 根拠: コメントのみの機械確認可能な掃除で、295 (tests/ の掃除 RICE 25) の src/ 残置分に相当。9 件と小さく手間は最小。製品挙動に触れないため Impact は低め

## BDD受け入れシナリオ

```gherkin
Scenario: src/ にタスク ID トークンが残っていない
  Given リポジトリの src/ 配下
  When  "VULN-[0-9]" で grep する
  Then  1 件も一致しない

Scenario: 理由の記述は失われない
  Given 掃除対象のコメント
  When  トークンと経緯への参照を除いて書き直す
  Then  コメントが説明していた理由 (脅威・制約の根拠) は文章として残る
```

## 受け入れ基準
- [ ] `grep -rn "VULN-[0-9]" src/` が 0 件 (起票時点で 9 件: provider-registry.ts / transfer.ts / ai/settings.ts / ai/first-dial.ts / options/ai-section.ts。行番号は着手時に再確認)
- [ ] テスト名・assert・期待値は変更しない (コメントのみ)
- [ ] あわせて `src/undo-stash-store.ts` の doc comment を現行実装 (peek の host フィルタは既定拒否・host なしの要求は退避を渡さない) と一致させる
- [ ] `make check` 緑 (コメントのみだが oxlint --deny-warnings を通す)

## テスト戦略
- 単体: なし (コメントのみ。機械確認は grep)
- 既存: `make check` 全体が緑であること

## 見積もり
0.05人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -rn "VULN-[0-9]" src/
grep -n "host が分かれば" src/undo-stash-store.ts
```
起票時点の残置場所 (全体レビュー 2026-12-05、行番号は要再確認):

- `src/ai/provider-registry.ts` (2 件) / `src/ai/transfer.ts` (2 件) / `src/ai/settings.ts` (1 件) / `src/ai/first-dial.ts` (1 件) / `src/entrypoints/options/ai-section.ts` (3 件)

### 実装手順
1. 各コメントを 295 (tests/ の掃除) と同じ方針で書き直す: 理由だけが残る形にし、タスク参照だけの行は削除
2. `src/undo-stash-store.ts` の doc comment を既定拒否の実態に合わせる (現行は「host が分かれば…渡さない」というやや過小評価の文言。正確には host なし・非文字列の要求も既定で拒否する)
3. `grep` で 0 件を確認し、`make check` を緑にする

### 落とし穴
- doc comment の修正で意味論を弱めない (既定拒否・タブ単位・拡張自身からの要求のみ、を正確に述べる)
- 書き直しでコメントの行折り返しや桁の規約 (AGENTS.md) を崩さない
- コードコメントにタスク ID (PBI 番号等) を書かない (リポジトリ規約)

## Definition of Done
- [ ] 全BDDシナリオが自動テストとして実装されパスする (機械確認は grep)
- [ ] コードレビュー完了（GitHub PR での approve を必須とする）
- [ ] 実装記録に掃除の方針 (理由の保持・削除行の扱い) を記録
- [ ] ドキュメント更新済み（CHANGELOG 不要の判断を記録）

## 出どころ
- PR #57 全体レビューの指摘「src/ still carries 9 VULN-XXX comment tokens ... a src-side sweep is a natural follow-up」(2026-12-05)
- 修正波レビュー再確認の指摘「undo-stash-store.ts の doc comment が新動向 (既定拒否) をやや過小評価」(2026-12-05)
