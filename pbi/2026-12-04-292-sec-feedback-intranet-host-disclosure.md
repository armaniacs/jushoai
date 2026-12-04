# PBI: 公開フィードバック Issue から内部ホスト名の開示をなくす

## ユーザーストーリー
拡張の利用者として、社内サイト（`wiki.local` や `192.168.1.10` など）で「開発に報告する」を使っても所属組織の内部ホスト名が公開 GitHub Issue に残らないことを望む。なぜなら、設計上非公開のはずの内部構造が誰でも読める場所に流出するから（監査 VULN-001 確定・辞書逆引き <0.01ms で実証済み）

## 区分
セキュリティ修正（監査確定項目 / CWE-328・LOW）

## 優先度
- 順位: 未採番（監査確定のため棚卸し時に前倒し推奨）
- RICEスコア: 540 (Reach=20 / Impact=3 / Confidence=90% / Effort=0.1人週。採点は参考値として残す)
- 根拠: 影響者は内部ネットワークから報告する利用者に限られるが、開示は取り消せない（GitHub Issue は公開・検索可能）。修正は 1 ファイルに収まる小さな変更で、エクスプロイトテストが検証の事業点として残っているため Confidence が高い
- 判断根拠: `JushoAI_VULNHUNT_RESULTS_2026-12-04-111108` Phase 2b で CONFIRMED、Phase 3 で PoC + エクスプロイトテスト PASS

## BDD受け入れシナリオ

```gherkin
Scenario: 内部ホスト名が公開 Issue に現れない
  Given 社内の wiki.local のフォームで適用を完了した
  When  「開発に報告する」で Issue を作成する
  Then  タイトルと本文に wiki.local という文字列も、その FNV-1a ハッシュ値も含まれない
  And   タイトルにはホスト非依存の固定ラベル（案: intranet）が載る

Scenario: 公開サイトの報告は今までどおり
  Given example.com のフォームで適用を完了した
  When  開発に報告する
  Then  タイトルと本文は現在と同じく example.com を表示する

Scenario: 部分レポートでも同様に隠される
  Given 適用後に一部の欄だけを報告する
  When  部分レポートの Issue を作成する
  Then  タイトル・本文ともに内部ホスト名とそのハッシュを含まない
```

## 受け入れ基準
- [x] 内部ホストクラス（単一ラベル / `NO_ETLD_SUFFIXES` / IP リテラル）の Issue タイトル・本文に、ホスト名も FNV-1a ハッシュも現れない（full・部分レポート両経路。末尾ドット連続 `wiki.local..`・空ラベル `a..b` も追加封鎖）
- [x] 非公開ホストのタイトル表記はホスト非依存の固定ラベルになり、異なるホストでも同じ文字列になる（同一ホスト連携も不可能）
- [x] 公開サイト（eTLD+1 が取得できる）のタイトル・本文の現行表示は不変
- [x] `tests/feedback/issue-url-title-host.test.ts` の `^hash-[0-9a-f]{8}$` 期待値（`:49,55,61,84`）を新表記に更新し、`make check` が緑
- [x] 監査のエクスプロイト（無塩 FNV-1a 辞書逆引き）を修正後コードに対して再実行し、内部ホストを復元できないことを確認（exit 1・攻撃目標未達成）
- [x] `src/feedback/issue-url.ts` 以外（`src/storage.ts:234-241`、`src/core/site-approval.ts:24-33` のローカル用 FNV）は変更しない

## テスト戦略
- E2E: なし（samples での報告フローは手動確認）
- 統合: `tests/feedback/` で `buildFeedbackInput` → Issue URL 合成の 2 経路（full: `issue-url.ts:132-133`、部分: `:204-207`）のクエリに `hash-` トークンと内部ホスト名が含まれないことを検証
- 単体: `titleHostLabel` / `publicPageLabel` のホストクラス判定を fixture で網羅（単一ラベル、`.local`、RFC1918、IPv6 リンクローカル/ULA、ループバック、公開 eTLD+1、無効 URL）し、先に失敗させる（Red）

## 見積もり
0.1人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -rn "hashedHost\|publicPageLabel" src/ tests/feedback/
```
既実装確認（2026-12-04 時点）: 修正は未実装。`src/feedback/issue-url.ts:87-94` の `hashedHost`（無塩 32bit FNV-1a）が `titleHostLabel` の 3 分岐（`:123` IP リテラル / `:125` 単一ラベル / `:126` `NO_ETLD_SUFFIXES`）から呼ばれ、タイトル（`:134`/`:205`）へ流れる。本文は `publicPageLabel`（`:43-52`）が同一 URL を**平文**で出力（`:138`/`:215`）。両方を直すのが本 PBI のスコープ。

### 実装手順
1. Red: `tests/feedback/issue-url-title-host.test.ts` の非公開クラス期待値を固定ラベルの完全一致に書き換え、失敗を確認する
2. `titleHostLabel`（`issue-url.ts:112-128`）の 3 分岐を固定ラベル返却に変更し、`hashedHost` を削除する。ホストクラス判定は helper に切り出し、本文側と共通化する
3. `publicPageLabel`（`issue-url.ts:43-52`）で非公開ホストクラスのときは URL を出力しない（`- Page:` 行自体を省略するか、固定ラベルのみにする）。判定を 2 と共有する
4. 統合テストで 2 経路の Issue URL クエリを検査する
5. `make check` を緑にし、監査エクスプロイトの逆引きが成立しないことを確認する

### 落とし穴
- **タイトルだけ直すと本文に開示が残る**。監査 PoC §5 が実証済み（`- Page: http://wiki.local/settings`）。必ず `publicPageLabel` を同時に直す
- 新ラベルを `hash-` プレフィックス付き（`hash-intranet` 等）にすると既存 regex `^hash-[0-9a-f]{8}$` が部分一致で通ってしまい、更新漏れが緑のまま残る。期待値は完全一致で書く
- 公開サイトの表示（eTLD+1・ポート除去・無効 URL は `unknown`）は現行テスト `:32-67` が担保している。過剰な隠蔽でこの挙動を壊さないこと。報告の debugging 価値が失われる
- `src/storage.ts:234-241`（移行 id 用）と `src/core/site-approval.ts:24-33`（ローカル整合性ダイジェスト）の FNV は平文が同一ストアにあり秘匿義務なしと監査判定済み。混同して削除しない
- コードコメントにタスク ID（PBI 番号・VULN 番号）を書かない（リポジトリ規約）。理由の記述に留める

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] コードレビュー完了（簡潔性/正確性/規約の 3 視点。must-fix 2 件 — 末尾ドット連続の漏洩・スイープの同値反復 — を修正済み）
- [x] 監査エクスプロイト（辞書逆引き）が修正後コードで成立しないことを確認済み
- [x] ドキュメント更新済み（監査結果 `README.md` の VULN-001 行に修正済みを追記）

## 実装記録 — 2026-12-04
- `src/feedback/issue-url.ts`: `hashedHost` 削除。`NON_PUBLIC_HOST_LABEL`（`intranet`）+ `canonicalHostname`（小文字化・末尾ドット全除去）+ `isNonPublicHostname`（IPv6/IPv4/単一ラベル/予約 suffix/空ラベル）を追加し、`titleHostLabel` と `publicPageLabel` で共有。hostless URL は `unknown`
- テスト: `tests/feedback/` 42 本全緑（負の全数スイープは raw hostname と `hash-` の両不在を全クラスで主張）。`make check` exit 0
- レビューで発見・修正: 末尾ドット連続ホストが公開判定に落ちて本文に平文出力される漏洩（実モジュールで反例検証）
- コミット・push は未実施（利用者の確認待ち）

## 出どころ
- VulnHunter 監査 2026-12-04（`JushoAI_VULNHUNT_RESULTS_2026-12-04-111108`）: VULN-001（LOW、CWE-328）、PoC `poc/VULN-001_fnv1a_intranet_hostname_inversion.md`、エクスプロイトテスト PASS（`exploit_tests/test_vuln_001_fnv1a_intranet_hostname_inversion.py`）

## 深掘りセッション — 2026-12-04（feature-dev Phase 2b）

### 挑戦した仮定
| 仮定 | リスク | 発見 | 決定 |
|------|--------|------|------|
| 本文の Page 行は固定ラベルで足りる | 中 | 行の省略・`unknown` 流用と比較。省略は両ビルダーの行構成を条件分岐させ、`unknown` は parse 失敗と紛れる | **固定ラベルを返す**（行は残す、コード最小・タイトルと一貫） |
| 公開 IP も隠してよい | 中 | 現行は全 IP を hash 化。公開 IP の hash も 32bit 空間の列挙で逆引き可能で、表示すると報告者の接続環境が残る | **公開 IP も定数ラベル**（IP は無条件で非公開扱いの単純ルール） |
| ラベル語は `intranet` で衝突しない | 低 | 公開ラベルは必ず 2 ラベル以上のドメインであり裸の `intranet` と衝突不可能。単一ラベルの `intranet` ホストは他の非公開ホストと同一表記になるが害なし | **`intranet`** |

### 新たに発見したリスク
- なし（`src/ai/settings.ts` の私的ホスト判定族は意味論が異なる（egress ゲート vs eTLD+1 欠如）ため流用しない方針を再確認。判定 helper は issue-url.ts 内に置く）

### 未解決の疑問
- なし（同意文言 `preview.ts:346` は「URL の一部が含まれます」のままでよい — 非公開ホストでは実際より多く開示すると予告する安全側の不正確さ。変更しない）

### 決定事項
1. `titleHostLabel` の非公開 4 クラス（IPv4/IPv6/単一ラベル/NO_ETLD_SUFFIXES）→ 定数ラベル `intranet`
2. `publicPageLabel` は非公開ホストで `'intranet'`（PublicUrl 布石付き）を返す。`- Page:` 行は常に存在
3. 判定 helper `isNonPublicHostname` を issue-url.ts 内に定義し両関数で共有（関数自体は統合しない — PBI-63 コメントの方針を維持）
4. `hashedHost` は削除。`src/storage.ts` / `src/core/site-approval.ts` の FNV は触らない
