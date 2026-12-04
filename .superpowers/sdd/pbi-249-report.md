# PBI-249 実装報告: レビュー発見の規約整合 (タスク ID・CONTEXT.md・コメント桁)

- ステータス: DONE_WITH_CONCERNS (本体は完了。findings 3 件を下記に記載)
- ブランチ: `1203a` (base `1117eca`) / コミット: `8fcbcb1` docs(comments): タスク ID 付きコメントを掃き CONTEXT.md と語彙を突合させる
- 変更量: 112 files, +539 / -519 (うち src/ 105 ファイルがコメントのみ、tests/ 1 ファイル 2 行、CONTEXT.md、PBI 台帳)

## 実装内容

### 1. src/ コメントのタスク ID スイープ (受け入れ基準 3)
- 着手時: `grep -rn "PBI-" src/ --include="*.ts"` = **435 行** (105 ファイル。作成時の見積もり 28 件は pbi-sweep 以降に増加していた)
- 完了後: **0 行**。加えて `T3:` 4 件 (types.ts, profile.ts, planner.ts)、`task-218-report.md` 参照 1 件 (planner.ts)、`review #5` 1 件 (classifier-failures.ts) も除去
- 文字列リテラルの実値にタスク ID を持つ箇所は **存在しなかった**。唯一の文字列内トークンは `ui/button.ts` の CSS テンプレート内 `/* ... */` コメントで、CSS 宣言 (背景色・touch-action 等) は 1 バイトも変更していない (CSS コメントは描画に影響しないため挙動同一)
- 書き換え方針: 367 行は機械的な 2 パターン (コメント先頭の `PBI-xxx:` 接頭辞除去・独立した `(PBI-xxx)` 括弧除去)、残り 71 行は手作業で文を再構成。例:
  - `PBI-185: renamed from \`pending\` — …so the shared name hid the gap` → `…so a name shared with the send set would hide the gap` (履歴を現在形の理由に書き換え)
  - `Legacy entries stored before PBI-239 (no trailing slash…)` → `Legacy entries (no trailing slash…)` (理由は保持)
- 文頭の自動大文字化は行わない判断: `run()`, `wire`, `tag` 等の識別子始まりコメントを壊すため (既存にも小文字始まりコメントは存在する)
- `別 PBI の wire 形式変更として扱うこと` (messages.ts) のような ID なしの一般表現は規約違反でないため保持

### 2. CONTEXT.md (受け入れ基準 2)
- dispatch キット項に `Matcher` を追加。列挙 `DispatchCtx / Matcher / MatcherEntry / matchAs / ownLegend` は `src/core/dispatch-kit.ts` の export 5 個と**宣言順も含め 1 対 1** で突合済み (検証スクリプトで確認)
- 横断 import の代表例を「office が birth の BIRTH_CTX で companyKana をゲートする等」に修正。実コード確認済み: `classify-vocab-office.ts:3` が `BIRTH_CTX` を `classify-vocab-birth` から import し、`officeKanaEligible` (:109-110) の会社名フリガナ・ゲートに使用
- 日本語維持・CP932 文字種チェック実施 (旧字体・拡張漢字・絵文字の持ち込みなし。詳細は findings C)

### 3. describe 名 2 件 (受け入れ基準 1)
- `tests/core/classify-rules.test.ts:858` `refineClassifications: tel/zip leftover unknown-ization (PBI-219)` → `(PBI-219)` を除去
- 同 :925 `refineClassifications: addressFull narrowing (PBI-219)` → 同上
- 行動記述は完全に維持され、`vitest -t` の語句選択は従来どおり機能する

### 4. コメント桁 (受け入れ基準 4)
- classify-vocab-* **6 ファイル全体**を走査し、78 桁 (文字数) 超コメント行 **29 本**を意味境界で折り返し → **0 本** (PBI 記載の misc / -name 以外に office / school / address / birth にも散在していた)

## テストスコープ判定 (コントローラ決議の適用)

describe/it 名内のタスク ID トークンを tests/ 全体で数えた結果 **204 件** (> 20 のしきい値) だったため、受け入れ基準が直接縛る 2 行のみ修正し、残り **202 件**は findings として報告 (下記 A)。src/ のみを対象とした機械パスが tests/ に波及していないことは `git show --stat` で確認 (tests/ は 1 ファイル 2 行のみ)。

## 検証結果

| 検証 | 結果 |
|---|---|
| `grep -rn "PBI-" src/ --include="*.ts"` | 導入前 435 行 → **0 行** |
| `grep -rnE "PBI-[0-9]\|T3:\|task-[0-9]\|review #[0-9]" src/` | **0 行** |
| CONTEXT.md 列挙 vs dispatch-kit.ts export | **5 個 1 対 1 一致** (順序含む) |
| classify-vocab-* 78 桁超コメント行 (文字数) | 29 本 → **0 本** |
| `npx vitest run tests/core/classify-rules.test.ts` | **335 passed** |
| `make check` | **exit 0** (typecheck + oxlint 警告 0 + test 199 ファイル 3428 passed / 1 expected fail + 両ブラウザ build + manifest 検査 + web-ext lint errors 0) |
| `make eval` | **3 passed** |
| graphify update | 実行済み (9986 nodes 再構築) |

挙動不変の裏取り: 差分行の全てがコメント行 (先頭マーカー `//` `*` `/*` または CSS コメント継続行) であることを diff 全体に対して機械確認したほか、`ui/button.ts` の diff を目視で全行確認し CSS 宣言が無変更であることを確認した。

## Concerns / Findings

- **A. テスト名の ID は 202 件残存** (コントローラ決議に従い範囲外)。別 PBI での掃除を推奨。describe/it 名の ID は `-t` 選択子の実用語句ではないため、行動記述だけ残して除去可能
- **B. awk 桁チェックの罠**: 作成時に使われた `awk 'length > 78'` は macOS awk が**バイト数**を数えるため、日本語コメント行 (3 バイト/字) を過剰検出する。実態は文字数基準 (リポジトリ全体でコメント行は最大約 80 桁が慣行) であり、今回の折り返しも文字数基準で実施。検証コマンドは文字数対応 (gawk / node) に置き換えることを推奨
- **C. 文字コード**: 追加文中に簡体字 3 字を誤って混入したが、コミット前に検出・修正済み (本報告書にも一度混入したため、字例の掲載は省略)。最終状態は既存文中の U+2014 (EM DASH, リポジトリ慣行) を除き iconv CP932 で全文字エンコード可能なことを確認
- **D. コメント内容を pin するテストは存在しなかった** (PBI の想定どおり)。報告義務を果たすため明記

## 変更ファイル (主要なもの)

- `CONTEXT.md` (Matcher 追加・横断 import 例修正)
- `src/` 105 ファイル (コメントのみ)
- `tests/core/classify-rules.test.ts` (describe 名 2 行)
- `pbi/2026-11-21-249-chore-review-convention-alignment.md` (受け入れ基準・DoD 更新、実装記録追加)

## Fix wave 2 (折り返し残りの仕上げ)

1 波で見落とした孤立フラグメント 5 件を修正した (意味境界での再折り返し・理由の保持・英文の自然化・80 字以内)。対象:

1. `src/core/import-targets.ts:31` — トークン剥がし由来の `//,` (コメント開始直後のカンマ) を文の構造に戻した (`required caller choice,` / `not a default:` で 2 行に自然な折り返し)
2. `src/core/classify-vocab-office.ts:75` — `(single vocabulary / owner), so` を縦に割っていた孤立行 `// owner), so` を解消し、3 行に再配置
3. `src/core/classify-vocab-office.ts:129` — 文末尾と冠詞だけの孤立行 `// 0.65). The` を解消 (`0.65).` を前行に寄せ、`The own-side ...` で新行開始)
4. `src/core/classify-vocab-office.ts:19` — 行末の吊り冠詞 `…decomposing. The` を `The officeField gate ...` の行頭移動で解消
5. `src/core/classify-vocab-misc.ts:23` — 行末の吊り冠詞 `…etc.). The` を `The comparison ...` の行頭移動で解消

### 検証

| コマンド | 結果 |
|---|---|
| `npx oxlint --deny-warnings` | **exit 0** (エラー・警告 0) |
| `npx vitest run tests/core/classify-rules.test.ts tests/core/classify-once.test.ts tests/core/classify-dispatch-parity.test.ts tests/core/import-targets.test.ts` | **4 ファイル 376 passed** (661ms) |

- 対象モジュール (`classify-vocab-office.ts` / `classify-vocab-misc.ts`) を直接 import するテストは存在せず、最近接のカバーは `classify-rules.ts` 経由の上記 3 ファイル + `import-targets.test.ts` とした
- 差分行は全てコメント行であることを diff で確認済み (3 ファイル / +11 −12 行、コード無変更)
