# ドキュメント更新 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 利用者向けと運営向けの文書を現在の実装に合わせる。

**Architecture:** 実装で確かめた事実（下の「事実」）を、日英のガイドへ先に反映し、要約面（トップ、README、user-guide、ストア掲載文）と運営文書へ広げる。

**Tech Stack:** Markdown、JSON、`site/` の静的生成（`make site`）、vitest。

## Global Constraints

- 現在の実装が正。食い違いは文書を直し、`src/` は変えない
- 現在の仕様だけを書く（版履歴の表は除く）。タスク ID と経緯は書かない。絵文字は使わない
- 日本語版と英語版を同じコミットで直す。見出しの数と i18n のキーは日英で一致させる（`make site` が検査する）
- 画面の文言は `src/` の文字列を一字一句使う。英語版は `日本語の文言` (English) の形
- コミットは対象ファイルを個別に add する。push と PR は利用者の確認後

## 事実（実装で確認済み）

| 項目 | 内容 | 根拠 |
|---|---|---|
| 連動セレクト | 都道府県・市区町村・学校・学年・塾の選択欄が連続して並び、後ろの欄がプレースホルダーだけのとき、親を入力して子の選択肢を最大10秒待つ。一致がなければ入力しない。「海外」「その他」は選ばない。間に別の欄があると待たない | `src/core/cascade.ts`、`src/dom/fill-plan.ts` |
| 元に戻すチップ | 適用直後と、同じタブで同じホストのページを読み込んだときに右下に出る。60秒で消える。戻せるのは直近の1回分で1度だけ。name も id もない欄は再読み込み後に戻せない。除外ページには出ない | `src/ui/undo-chip.ts`、`src/content/undo-restore.ts` |
| 履歴の置き場所 | 拡張の背景のタブ別メモリ。`chrome.storage` にもネットワークにも出ない。タブを閉じると消える。ブラウザが背景処理を停止した場合も消える | `src/undo-stash-store.ts` |
| 処理中表示 | ボタンが `準備中…`、`送信確認待ち…`、`分類中…` に変わる。実行中に押しても二重実行しない | `src/ui/button.ts`、`src/content/start-run.ts` |
| 操作ロック | 適用の待ち時間中と AI 再分析中は、プロファイル・住所・役割の選択、`直す`、候補のチェックを操作できない | `src/content/preview-bind.ts` |
| 報告の URL | 公開ホストはオリジンと第1パスセグメント。IP アドレス、ドットのないホスト名、`.local` `.internal` `.lan` `.corp` などは `intranet` に置き換える | `src/feedback/issue-url.ts` |

---

### Task 1: 連動セレクトの説明

**Files:** Modify `site/content/{ja,en}/{supported-fields,troubleshooting,how-it-works}.md`

- [ ] **Step 1:** `supported-fields.md` の「前の選択に応じて後から選択肢が出る連動プルダウン」の項目（英語版の対応項目も）を「入力対象から外す欄」の一覧から削除し、入力できる欄の表の直後に次の段落を足す

ja:
```markdown
都道府県・市区町村・学校・学年・塾の選択欄が続けて並び、前の欄を選ぶと次の選択肢が現れるフォームでは、順に入力します。次の選択肢は最大 10 秒待ちます。一致する選択肢がないときは入力せず警告します。「海外」「その他」は選びません。選択欄の間に別の欄があるフォームでは待ちません。
```
en:
```markdown
When prefecture, city, school, grade or cram-school dropdowns sit next to each other and choosing one loads the options of the next, JushoAI fills them in order. It waits up to 10 seconds for the next options. If nothing matches, it leaves the field empty and warns you. It never picks "海外" (overseas) or "その他" (other). It does not wait when another field sits between the dropdowns.
```

- [ ] **Step 2:** `troubleshooting.md` 40行目付近の「前の選択後に選択肢が現れる連動プルダウンも対象外や未入力になります」を、ja「連動プルダウンは、10 秒以内に一致する選択肢が現れなければ未入力になります。」、en "A dependent dropdown stays empty if no matching option appears within 10 seconds." に置き換える
- [ ] **Step 3:** `how-it-works.md` 66行目付近は出身校の絞り込み欄を指すので、`src/core/classify-vocab-school.ts` で対象外のままであることを確認し、「出身校の絞り込み用プルダウン」と限定した表現にする
- [ ] **Step 4:** Run `make site`。Expected: 成功
- [ ] **Step 5:** 6ファイルを個別に add し、`git commit -m "docs: 連動セレクトの説明を実装に合わせる"`

### Task 2: 元に戻す

**Files:** Modify `site/content/{ja,en}/{safety,privacy,popup-and-fill,shortcuts-and-tools,getting-started,how-it-works,troubleshooting}.md`

- [ ] **Step 1:** `safety.md` の「元に戻す」節の2段落目を置き換える

ja:
```markdown
戻せるのは直近の入力だけで、実行は 1 回です。結果画面のほか、ページ右下の「元に戻す」チップからも実行できます。チップは 60 秒で消えます。同じタブで同じサイトのページを再読み込みしたり移動したりしても、チップが改めて出ます。履歴は拡張機能の背景のタブ別メモリにだけ置き、保存も送信もせず、タブを閉じると消えます。ブラウザが拡張機能の背景処理を停止したときも消えます。`name` も `id` もない欄は、再読み込みのあとは戻せません。
```
en:
```markdown
Only the latest fill can be undone, and only once. Besides the result screen, you can use the `元に戻す` (undo) chip at the bottom right of the page. The chip disappears after 60 seconds. It appears again when you reload, or move to another page of the same site, in the same tab. The history lives only in per-tab memory in the extension's background; it is never saved or sent, and it is discarded when the tab closes. It is also lost if the browser suspends the extension's background process. Fields with neither `name` nor `id` cannot be restored after a reload.
```

- [ ] **Step 2:** `safety.md`「タブの中だけに置く一時データ」の「元に戻す」の項目を、ja「直前に入力した欄と値の対応だけを拡張機能の背景のタブ別メモリに持ち、タブを閉じると消えます。」に置き換え、節の導入文の「開いているタブのメモリの中にだけ」を「タブ単位のメモリにだけ」にする。英語版も同じ内容にする
- [ ] **Step 3:** `privacy.md` の一時メモリの表の行の「タブのメモリ内のみ」を「タブ単位のメモリのみ（「元に戻す」の履歴は拡張機能の背景側）」にする。英語版も同じ
- [ ] **Step 4:** 残り5ガイドの「直後は結果画面の『元に戻す』」の記述に、ja「（ページ右下のチップからも戻せます）」、en "(or from the chip at the bottom right of the page)" を足す。除外登録ダイアログの「元に戻す」は別機能なので変えない
- [ ] **Step 5:** Run `make site`。Expected: 成功。変更したファイルを個別に add し、`git commit -m "docs: 元に戻すの説明を実装に合わせる"`

### Task 3: 処理中表示、操作ロック、報告の URL

**Files:** Modify `site/content/{ja,en}/{popup-and-fill,privacy}.md`

- [ ] **Step 1:** `popup-and-fill.md` のボタンを押してプレビューが出る説明の直後に足す

ja:
```markdown
ボタンを押すと、表示が「準備中…」に変わります。AI を使う場合は、状況に応じて「送信確認待ち…」「分類中…」と進みます。実行中にもう一度押しても、二重には実行しません。
```
en:
```markdown
When you press the button, its label changes to `準備中…` (preparing). With AI on, it then shows `送信確認待ち…` (waiting for your approval to send) and `分類中…` (classifying) as needed. Pressing it again while it runs does not start a second run.
```

- [ ] **Step 2:** 同ファイルの再分析の節に足す。ja「入力の待ち時間中と再分析中は、プロファイル・住所・役割の選択、「直す」、候補のチェックを操作できません。」、en "While a fill is waiting or reanalysis is running, you cannot change the profile, address or role selectors, use `直す`, or toggle suggestion checkboxes."
- [ ] **Step 3:** `privacy.md`「開発への報告」の箇条書きの後に足す。ja「報告に載るページの URL が、IP アドレス、ドットのないホスト名、`.local` や `.internal` などの内部向けの名前の場合は、ホスト名を載せず `intranet` と記載します。」、en "If the page is on an IP address, a host name without a dot, or an internal name such as `.local` or `.internal`, the report says `intranet` instead of the host name."
- [ ] **Step 4:** Run `make site`。Expected: 成功。4ファイルを add し、`git commit -m "docs: 処理中表示と操作ロックと報告URLを記載する"`

### Task 4: 残りのガイドの照合

**Files:** Modify（食い違いがある場合のみ）`site/content/{ja,en}/*.md`

- [ ] **Step 1:** 日本語の全14ガイドを通読し、画面の文言（「」内）を `grep -rn '<文言>' src` で照合する。件数や上限は `src/` の定数で確かめる
- [ ] **Step 2:** 次の挙動は実装を読んで照合する: ゲスト入力（`grep -rn ゲスト src`）、複数ページ引継ぎ（`grep -rln carryover src`）、郵便番号の補助候補（`grep -rln zip src/core`）、除外 URL（`grep -rn 起動しないURL src`）、監査ログの保存期間（`grep -rln audit src`）
- [ ] **Step 3:** 食い違いを日英とも直す。不具合に見える挙動は直さず、最終報告に挙げる
- [ ] **Step 4:** Run `make site`。直したファイルがあれば個別に add し、`git commit -m "docs: ガイドを実装と照合して修正する"`

### Task 5: トップ、README、user-guide

**Files:** Modify `site/i18n/{ja,en}.json`、`README.md`、`README.en.md`、`docs/user-guide.md`、`docs/user-guide.en.md`

- [ ] **Step 1:** `site/i18n` の安全性の項目「入れたあとで元に戻せる」の本文を置き換える（キーは変えない）。ja「入力直後は結果画面やページ右下の「元に戻す」で、JushoAI が入れた欄だけを戻せます。あとから自分で書き足した欄には触れません。この履歴や「ゲストで入力」・複数ページ引継ぎの値はタブ単位のメモリだけに置き、保存も外部送信もしません。」、en "Right after filling, use undo on the result screen or at the bottom right of the page to restore only the fields JushoAI filled; fields you edited afterwards are left alone. This history, like guest entries and multi-page carryover, lives only in per-tab memory and is never saved or sent outside your device."
- [ ] **Step 2:** 両 README の「使い方」4番の末尾に ja「ページ右下の「元に戻す」チップは、同じサイトのページを再読み込みしたあとにも出る。」、en "The undo chip at the bottom right also reappears after reloading a page of the same site." を足す
- [ ] **Step 3:** `docs/user-guide*.md` の「30 秒でわかる」の「タブ内のメモリ」を「タブ単位のメモリ」(en "per-tab memory") にする。README の連動セレクトの記述は実装と一致するので変えない
- [ ] **Step 4:** Run `make site` と `npx vitest run tests/site`。Expected: すべて成功。6ファイルを add し、`git commit -m "docs: トップとREADMEを実装に合わせる"`

### Task 6: ストア掲載文と権限説明

**Files:** Modify `docs/store-listing.md`、`CHROMEWEBSTORE.md`

- [ ] **Step 1:** `docs/store-listing.md` の ja の「特長」に足す

```
- 入力した直後は「元に戻す」で、入れた欄だけを戻せます
- 学校や塾の申込では、児童用と保護者用のプロファイルを使い分けて入力できます
- 都道府県を選ぶと市区町村が読み込まれるような連動する選択欄は、順に入力します
- 保存せず 1 回だけ使う「ゲストで入力」と、1 欄だけの入力ができます
```
en の Features に足す
```
- Right after filling, undo restores only the fields that were filled
- On school and cram-school forms, fill the child and guardian fields from separate profiles
- Dependent dropdowns, such as a city list that loads after you pick a prefecture, are filled in order
- Fill once as a guest without saving, or fill a single field
```
- [ ] **Step 2:** 「使い方」1番は「プロファイルと住所を登録します」(en "Register your profile and address") にする
- [ ] **Step 3:** `wxt.config.ts` の `permissions`、`optional_permissions`、`optional_host_permissions` を読み、両文書の権限表と過不足なく一致させる。`dns.google` への通信がデータ申告と矛盾しないことも確認する
- [ ] **Step 4:** `CHROMEWEBSTORE.md` の版履歴の先頭に 0.2.0 から 0.3.0 の行を足す。日付と変更内容は `CHANGELOG.md` の各節の要約。提出状況は `gh run list --workflow release.yml --limit 15` で確かめ、成功した版は `Submitted (release.yml 自動)`、0.3.0 は `未提出`。確認できない版は `未確認` と書く
- [ ] **Step 5:** `CHROMEWEBSTORE.md` の掲載文が `docs/store-listing.md` と重複する箇所は同じ文面にする。2ファイルを add し、`git commit -m "docs: ストア掲載情報を現在の機能に合わせる"`

### Task 7: リリース手順と最終検証

**Files:** Modify `docs/release.md`（食い違いがある場合のみ）

- [ ] **Step 1:** `docs/release.md`、`.github/workflows/release.yml`、`Makefile` を通読し、job 名、コマンド、添付物、secrets 名の食い違いを直す
- [ ] **Step 2:** Run `make check`。Expected: すべて成功
- [ ] **Step 3:** Run `make site`。Expected: 成功
- [ ] **Step 4:** 直した場合は `git add docs/release.md` と `git commit -m "docs: リリース手順をワークフローに合わせる"`
- [ ] **Step 5:** 利用者に報告する: 変更点、撮り直しが必要そうな画面（`site/lib/mocks.ts`、`site/assets/demo.gif`、ストアのスクリーンショット）、不具合に見えた挙動。push と PR の可否を尋ねる
