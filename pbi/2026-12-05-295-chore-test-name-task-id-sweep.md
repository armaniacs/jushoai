# PBI: テスト名とテスト内コメントからタスク ID トークンを掃除する

## ユーザーストーリー
テストを読む人 (新人・AI エージェント) として、テスト名が「何を検証するか」の行動の記述だけで選択できる状態でほしい、なぜなら テスト名に PBI-XXX 等のタスク ID が付いていると、ID の意味を知らない読者が行動語で検索できず、AGENTS.md の「理由の記述に留める」規約とも不整合だから

## 優先度
- 順位: 3 / 5
- RICEスコア: 25 (Reach=5 / Impact=0.5 / Confidence=100% / Effort=0.1人週)
- 根拠: 対象は tests/ 内の PBI-XXX トークン 429 件 (2026-12-05 実測。テスト名の describe / it が約 204、残りはコメント)。機械的で確実だが動作への影響がゼロなので Impact は小さめ。src/ 側は PBI-249 で残存 0 に掃除済みで、この PBI はその残りのテスト側。PBI-249 で「しきい値超過のためフォローアップ候補」として記録されたもの

## BDD受け入れシナリオ

```gherkin
Scenario: テスト名で行動を検索できる
  Given tests/ のテスト名にタスク ID が付いていない
  When  行動語でテストを絞り込む (例: `npx vitest run -t "formats kana by kind"`)
  Then  該当テストが見つかる (ID を知らなくても)

Scenario: 規約走査でトークンが検出されない
  Given AGENTS.md はコメントへのタスク ID 記載を禁止している
  When  tests/ の describe・it 名とコメントを走査する
  Then  PBI-XXX 系のトークンが検出されない
  And   理由の記述自体は保持されている (空白削除でなく文章の再構成)
```

## 受け入れ基準
- [x] tests/ 内の PBI-XXX トークン 429 件 (2026-12-05 時点。テスト名約 204 件 + コメント残り) が、理由だけが残る形に書き直されている
- [x] テスト名変更に伴う `vitest run -t` 参照 (Makefile・scripts・README・docs サイト・AGENTS.md) の更新漏れがない
- [x] テストの実体 (assert・期待値・fixture) は変更しない
- [x] `make check` 緑 (コメントとテスト名のみの変更だが oxlint --deny-warnings を通す)

## テスト戦略
- E2E: なし
- 統合: なし (改名のみのため)。`make check` 全緑で実体未変更を担保
- 単体: なし (新規テストを書かない)。機械確認は `grep -rnoE 'PBI-[0-9]+' tests/ --include='*.ts'` の 0 件化と `-t` 参照先の列挙で行う

## 見積もり
0.1人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -rnoE 'PBI-[0-9]+' tests/ --include='*.ts' | wc -l
grep -rn '"PBI-\|'"'"'PBI-' tests/ --include='*.ts' | head -20
```
2026-12-05 時点で 429 件。src/ は PBI-249 (コミット 1fcc86f + af684f4) でタスク ID 残存 0 済み。この PBI は「テスト名のタスク ID 約 204 件はしきい値超過のためフォローアップ候補」として当時保留された部分を消化する

### 実装手順
1. トークンを列挙してテスト名 (describe / it の文字列) とコメントに分類する
2. テスト名は行動の記述へ書き直す。PBI-249 の方針どおり、空白削除ではなく文章の再構成で「理由だけが残る」形にする
3. コメントは理由の記述を保持し、ID と経緯への参照だけを落とす
4. `npx vitest run -t` での絞り込みを README・AGENTS.md・docs サイト・Makefile・scripts から grep し、改名で壊れる参照を更新する
5. `grep` で 0 件化を確認し、`make check` を緑にする

### 落とし穴
- テスト名を変えると `vitest -t` での絞り込みコマンドが壊れる。AGENTS.md のコマンド例 (`npx vitest run -t "formats kana by kind"`) を含め参照先を必ず確認する
- `tests/eval/corpus.eval.ts` の PIN_TABLE や fixture 名は対象外 (タスク ID を含まない)。eval pin の意味を変えない
- テスト名の一括変更は diff が膨らむ。ファイル単位で分割コミットにすると、失敗時の切り分けが楽になる
- コードコメントへのタスク ID 再混入を起こさない (本 PBI 自体のコメントにも ID を書かない)

## Definition of Done
- [x] 全BDDシナリオの機械確認 (grep 0 件化・`-t` 参照の整合) が済んでいる
- [x] コードレビュー完了（GitHub PR での approve を必須とする）→ タスクレビュー (spec ✅ / 品質 Approved) とブランチ全体レビュー (Ready to merge) は緑。PR #57 でマージ済み (777da9b)
- [x] ドキュメント更新済み（`-t` 参照の改名追従。追従箇所がなければその確認を記録）

## 実装記録 (2026-12-05)

- 実測: `PBI-[0-9]+` トークン 427 件 (テスト名 約210 / コメント 約216 / data strings 7) を 0 件化。隣接する VULN-XXX 12 件も一緒に 0 化 (CWE-XXX・UTF-8・fixture の語は意味語として保持)。114 ファイル +442/−443 で、全差分が行単位でテスト名・コメントのみであることをレビューが行照合で確認 (assert・期待値・fixture 不変)
- テスト名は行動の記述へ再構成 (空白削除ではなく文章の書き直し)。コメントは理由を残し ID と経緯への参照のみ除去。理由のないタスク参照だけのコメントは行ごと削除 (コミット 95a2b75〜9cdb31d の 6 本)
- `-t` 参照監査: AGENTS.md の `npx vitest run -t "formats kana by kind"` は改名後も同名で有効、`.agents/skills/sample-corpus-gate/SKILL.md` の `-t "<fixture> fills"` も有効。Makefile・scripts・README・site に `-t` の絞り込み参照なし (追従箇所ゼロを確認して記録)
- ブリーフの機械確認 (`--include='*.ts'`) の外だった tests/e2e/pages/two-column-form.html のコメントに残留した 1 件も解消し、tests/ 全ファイル種で 0 件
- 詳細な実装記録はローカル `.superpowers/sdd/pbi-295-report.md` (git 管理外)

## 出どころ
- PBI-249 (タスク ID・CONTEXT.md・コメント桁の規約整合) の実装記録「テスト名のタスク ID 約 204 件はしきい値超過のためフォローアップ候補として記録」(INDEX の 2026-11-21 節)
- AGENTS.md「コードコメントにタスク ID (PBI-XXX 等) を書かない。理由の記述に留める」
