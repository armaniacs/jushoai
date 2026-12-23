# PBI: 正式版 1.0.0 のリリースゲートを定義して通す

## ユーザーストーリー
利用者として、「正式版」と書かれた版は未レビューの変更を含まず、約束された品質の確認を経ていてほしい、なぜなら 0.x の試用版と違い、正式版は安心して実データを預ける判断材料になるから

## 区分
改善 / 1.0 必須

## 優先度
- 順位: 5 / 17（統合部分は最初に着手してよい。版付けは全 1.0 必須 PBI の完了後）
- RICEスコア: 400 (Reach=100 / Impact=2 / Confidence=100% / Effort=0.5人週)
- 根拠: 台帳には「実装済み・コードレビューのみ残」や「アーカイブはマージ後」の PBI が多数あり、未マージのブランチが PR 順序（adachi → role → emergency-contact-tel → 本ブランチ）待ちになっている。276（再スキャン）はこの統合が終わった main に対して行う必要がある

## BDD受け入れシナリオ

```gherkin
Scenario: ゲートを満たした main だけが 1.0.0 になる
  Given 1.0 必須の PBI がすべて完了し、未マージの作業ブランチが無い
  When  保守者が package.json を 1.0.0 にしてタグを打つ
  Then  Release ワークフローが make check-all 相当の確認を通ったコミットから成果物を作る

Scenario: 未完了の必須項目があると版付けしない
  Given ゲート一覧に未チェックの必須項目が残っている
  When  保守者がゲート一覧を確認する
  Then  どの項目が残っているかが一覧で分かり、版付けを見送る
```

## 受け入れ基準
- [x] 未マージブランチを PR 順序どおり main に統合（`work/user-docs-reorg` を含む）
- [x] 台帳の「コードレビューのみ残」系 PBI を、レビュー実施かアーカイブ判断で閉じる（残置するものは 1.0 後と明記）
- [x] `docs/release.md` に 1.0 ゲート一覧（make check-all 緑、eval pin 緑、276 の結果、274/275/277/281/283 完了、ストア掲載文とプライバシー文書の整合、CHANGELOG の 1.0.0 節）を置く
- [x] バージョン方針（semver。保存形式の非互換は major でのみ行う、等）を `docs/release.md` に書く
- [x] ストア掲載文・README・サイトから「試用」相当の表現を見直す
- [x] 0.2.0 の CHANGELOG 節と GitHub Release を作成（2026-11-25。Release 作成済み、zip 3 種 + SHA256SUMS 添付、来歴検証済み。CI の Release 作成失敗は手で作成し、ワークフロー修正を PR #43 でマージ済み。ストアの審査結果は追跡中）

## テスト戦略
- E2E: `make check-all`（両ブラウザ E2E）
- 統合: `make check` と `make eval`
- 単体: なし

## 見積もり
0.5人週（統合の衝突解消は別途。要チームでの見積もり）

## Definition of Done
- [ ] ゲート一覧の全項目にチェック（2026-12-01 時点で未達なのはストア 3 社の審査結果の追跡（外部・ユーザー作業）のみ。274 の CI dry-run は完了してアーカイブ済み、`make check-all` 緑も 0.2.0 版付け時に取り直し済みで「1.0 必須の PBI が完了している」は確定。1.0.0 の版付け時にゲート一覧の最終確認と check-all の取り直しをする）
- [x] コードレビュー完了（Task 16 レビュー Approved、全体レビューは条件付き Approve で条件の1行修正を反映済み。GitHub PR での approve はユーザー作業）
- [x] ドキュメント更新済み（ゲート一覧と版方針を docs/release.md に置いたのが本 PBI の成果物）

## 出どころ
- 2026-11-24 正式版準備の棚卸し。`pbi/00-INDEX.md` の進行中節、タグ `pre01-0.1.40`

## 引継ぎ

### Task 5 の実装記録（2026-11-24。統合の実行・版付けはしない。調査と文書だけ）

統合の事前調査（読み取りのみ。マージ・push・ブランチ作成なし）:

- 4 本の未マージブランチは一直線に積まれている（`git merge-base --is-ancestor` で確認。すべて Yes）。
  `work/adachi-label-extraction` → `work/role-profile-select` → `work/emergency-contact-tel` → `work/user-docs-reorg` → `work/ga-readiness`。
- 各先端と `main` の差分規模（`git log --oneline main..<branch> | wc -l`）: adachi 3、role 8、emergency-contact-tel 26、user-docs-reorg 34、ga-readiness 44。
- `main` への衝突見込みは `git merge-tree` で試算した（merge-base `d184fa17`、worktree 非破壊）。衝突記号は 0 件で、自動合流できる見込み。衝突解消の実施はしていない。
- 推奨 PR 順序は台帳 `pbi/00-INDEX.md` の 272 の記述（adachi → role → 本ブランチ）と引継ぎメモの 282 節（最上位 1 本にまとめるかはユーザー判断）どおりでよい。`work/user-docs-reorg` が adachi 以降の全部を含み、当ブランチがその先端に積まれているため、最上位ブランチの PR 1 本で全体を運べる。
- 版情報: `package.json` の `version` は `0.1.39`。ローカルタグ `pre01-0.1.40` は `74e3d89` にあり、当ブランチの履歴に含まれる（push していない）。

台帳の「コードレビューのみ残」系の現状整理（レビュー実施・アーカイブ判断はしない。判断はユーザーと統括の範囲）:

- 実装済み・コードレビューのみ残: `2026-10-19-00-backlog-holistic-round.md`（大局レビュー 61-64、実装済み）、`2026-10-19-00-backlog-pbi55-round.md`（PBI-55 レビュー指摘 56-60）、`2026-10-24-00-backlog-arch-round2.md`（アーキレビュー 150-159）。
- アーカイブはマージ後: `2026-11-23-272`（レビュー済み Ready to merge、ブランチ `work/emergency-contact-tel`）、`2026-11-23-273`（実装済み、同ブランチ）。
- 未実施のまま残るもの: 足立ラウンド 266-271（未マージブランチ上の実装）、checking-arch ラウンド 247-258、drykiss ラウンド 261-264、残置の 129 / 202。1.0 に含めるか 1.0 後に回すかの線引きが要る。

ゲート一覧と版方針: `docs/release.md` の末尾に「1.0 リリースゲート」と「版方針」を置いた（受け入れ基準 3 / 4 件目）。保存形式の詳細は PBI-283 の範囲とし、境界を文面で明示した。

「試用」相当の表現の見直し結果（受け入れ基準 5 件目。変更なし）:

- `docs/store-listing.md`: 該当なし。
- README: 該当なし（「実データを入れる前に試したいときは」等の 1 行は、版の位置づけではなく架空データでの操作案内のため残す）。
- サイト日英: 版の位置づけを示す表現はなし。`v1beta` は Gemini の API 版名で無関係。`お試し`（getting-started の節名等）は架空データでの操作案内のため残す。

### Task 11 の実装記録（2026-11-24。統合の実行。マージはしない）

- `work/ga-readiness` を `origin` に push した（新規ブランチ。force push なし。注: local main は origin/main より 7 commits 先行していた。結果への影響なし）。
- `main` への PR を 1 本作成した。PR #36（通常 PR。draft ではない）。base `main`、head `work/ga-readiness`。URL は https://github.com/armaniacs/jushoai/pull/36。
- PR 本文に 4 層の概要、Task 5 への参照、1.0 ゲートの状態、残作業を記載した。作成者本人のため review request は付けられず、本文末尾で @armaniacs を指名した。
- CI は PR 上で全緑を確認した（check、e2e chrome、e2e firefox）。
- PR #36 は 2026-11-24 にマージされた（merge commit 7893c9d）。`work/ga-readiness` は `origin/main` に fast-forward で追随済み。受け入れ基準 1 件目を `[x]` にする。

### Task 13 の実装記録（2026-11-24。272/273 のアーカイブ実行 + 残りの判断材料の作成。判断はしない）

アーカイブの実行（台帳の事前決定「アーカイブはマージ後」の実行）:

- `pbi/2026-11-23-272-feat-emergency-contact-tel.md` と `pbi/2026-11-23-273-feat-combo-search-parking.md` を `pbi/archived/` に移した（git mv）。
- `pbi/00-INDEX.md` の 2026-11-23 の進行中 2 節を、1 節の「進行中からアーカイブ済み（2026-11-24・272/273 を PR #36 でマージ済み）」に置き換えた。記載の実装コミットは 272 が 3f9225a / ba1bdc8 / c245c18 / 056fecc、273 が e12b661 / 9adc3fe / fbc007d / 19c6093。
- 検証: 8 件すべて `git merge-base --is-ancestor <commit> origin/main` が Yes（fetch 済み）。INDEX の新節が指す 2 ファイルは `pbi/archived/` に実在する。計画書（`docs/superpowers/plans/2026-11-23-*.md`）は起票時の記録のため変更なし。`make typecheck` と `make lint` は統括側で再実行し exit 0 を確認（2026-11-24）。272 の「レビュー済み」は台帳記載の転記のまま、273 は「実装済み」のみ（台帳の元の書き分けどおり）。`make eval` は PR の CI 対象外のため両件とも未確認と明記した。

「コードレビューのみ残」系 3 件の提案資料（レビュー実施かアーカイブかの判断はユーザーと統括の範囲）:

- holistic-round（`2026-10-19-00-backlog-holistic-round.md`）: 子 PBI 61-64 は実装・アーカイブ済み（統合 8ee8c19。src 8 件・tests 4 件ほどの差分）。レビュー対象は実装済み差分の確認のみで、新規実装は無い。見積もは軽い（差分の読み直し程度）。1.0 への意義は薄い（内部の見通し改善であり、利用者向けの挙動変更を含まない）。
- pbi55-round（`2026-10-19-00-backlog-pbi55-round.md`）: 子 PBI 56-60 は実装・アーカイブ済み（統合 0c1d9c4。17 ファイル・640 行追加）。56（結果ビューのフォーカス移動）は a11y に関わるため、1.0 の品質看板との整合だけ確認する価値がある。見積もは中程度（preview 系の差分中心）。意義は 56 の a11y 保証の再確認に留まる。
- arch-round2（`2026-10-24-00-backlog-arch-round2.md`）: 子 PBI 150-159 の 10 件は実装・アーカイブ済み（d0d0c9d 等の 10 件前後の実装コミット + cdf84c2 の指摘対応。fill-one / options / UI / store の各層に分散）。レビュー実施の見積もは重い（層をまたぐ 10 件分の差分）。1.0 への意義は薄い（内部構造の整理であり、150 の kana 帰属の分岐解消を除き挙動変更は無い）。

未実施のまま残る群の 1.0 後回しの提案（判断はユーザーと統括の範囲）:

- 266-271（足立・人物分離 6 件）は未マージブランチ上の実装であり、PR #36 には含まれていない。1.0 の対象に含めるなら別 PR の順序決めが要るため、1.0 後が自然である。
- 247-258（checking-arch 12 件）と 261-264（drykiss 4 件）は内部整理のリファクタ中心であり、利用者向けの不足を塞ぐものではない。1.0 後に回しても版の約束には影響しない。
- 129（動的フォーム対応）と 202（tab-send-seam）は着手条件が未到来の残置であり、条件が来るまで待つ扱いを継続するのが自然である。
- 新規 PBI-291（a11y 結果読み上げ。未採点・未着手）は PBI-285 の監査から分離した項目であり、1.0 後でも可の扱いである。RICE 採点はこのタスクでは行わない。

### Task 14 の実装記録（2026-11-24。基準 2 件目の完結。版番号に触れない）

ユーザー決定（Ask。4 件）を転記する:

- レビュー系 3 件は pbi55-round のみレビュー実施し、holistic-round と arch-round2 はレビュー実施なしで閉じる（アーカイブ）。
- 未実施群（266-271 / 247-258 / 261-264 / 129 / 202）はすべて 1.0 後に回す。
- PBI-291 は 1.0 後に回す（RICE 採点も後回し）。
- 版付けは version 0.2.0 として進む（1.0.0 ではない）。タグ push 前に最終確認を挟む。版番号の前提変更は Task 15 が反映し、このタスクでは版番号に触れない。

pbi55-round のレビュー実施（対象は子 PBI 56-60 の実装済み差分。統合 0c1d9c4。17 ファイル・640 行追加）:

- 56（結果ビューのフォーカス移動）の a11y 保証を確認した。`src/ui/preview.ts` の `showResult` は報告ボタンへ `report.focus()` し（当時の差分で追加）、`tests/ui/preview.test.ts` の「moves focus to the report button (PBI-56)」が shadow root の activeElement で固定している。現行コードの `showResult`（538 行付近）に残存する。
- Task 9（PBI-285 監査）の F2（`showUndoResult` の `done.focus()`）は 56 と対称の対応であり矛盾しない。発話の不足は PBI-291 に分離済みで、このラウンドの範囲外である。
- 57（byResult の Readonly 化）、58（FILL_RESULT_LABELS の一本化）、59（resultMode の setRows ガード）、60（E2E の reportButton と resultPanelText）はいずれも現行コードに残存し、利用者向け挙動の変更は無い。
- 判定は問題なし。round 台帳にレビュー記録を付けて `pbi/archived/` に移動した。

holistic-round と arch-round2 の閉鎖（レビュー実施なし。ユーザー決定どおり）:

- 両台帳に閉鎖記録を 1 節ずつ残し、`pbi/archived/` に移動した。理由は内部整理のみで利用者向け挙動変更が無いこと、子 PBI は実装・アーカイブ済みであること（holistic は 61-64・統合 8ee8c19、arch-round2 は 150-159）。

1.0 後の明記（`pbi/00-INDEX.md`。行の書き換えではなく注記を足した）:

- 266-271（足立・人物分離の節）、247-258（checking-team + アーキテクチャ発見の節）、261-264（DRY/KISS 調査ラウンドの節）の各節見出しに「1.0 後。2026-11-24 ユーザー決定」を追記した。
- 129、202、291 の各行に同じ注記を追記した。

受け入れ基準 2 件目を `[x]` にする。版番号（1.0.0 / 0.2.0）・CHANGELOG・package.json・タグ・Release は触っていない。

### 残作業

- 未マージブランチの統合: PR #36 をマージ済み。受け入れ基準 1 件目は `[x]` にした。
- 台帳の「コードレビューのみ残」系のレビュー実施かアーカイブ判断（残置するものは 1.0 後と明記）。Task 14 で完結（pbi55 はレビュー実施、holistic と arch-round2 はレビューなしで閉鎖、未実施群と 291 は 1.0 後を明記）。受け入れ基準 2 件目は `[x]` にした。
- 版付け: 1.0 必須 PBI（274 / 275 / 277 / 281 / 283）と 276 の完了後に `docs/release.md` のゲート一覧をすべて確認し、`package.json` を `0.2.0` にしてタグを打ち、GitHub Release を作る。
- 元の引継ぎ: 未着手（2026-11-24）。着手前に `docs/superpowers/plans/2026-11-24-ga-readiness-handoff.md` の該当節を読む（調査済みの事実・落とし穴・検証手順）

### 完了確認（2026-11-27）

- 版付けは完了（v0.2.0。Release に zip 3 種 + SHA256SUMS を添付、`gh attestation verify` は exit 0。上の「版付け」項目はここで閉じた）。
- ゲートで未確定のまま残るもの: 274 の CI dry-run（ユーザー作業。submit job の environment 承認が必要）と 3 ストアの審査結果の追跡（外部）。`make check-all` 緑の取り直しは完了（2026-11-27 実行で緑。版付け時に既知の失敗だった chrome の translucent banner 1 件は、ライトセッションが dark モードの OS 外観に従うことが原因で、ライト側にも BiDi メディアオーバーライドでカラースキームを pin する修正（tests/e2e/harness.ts）で解消）。
- 上の 3 点が揃い 274 が閉じた時点で、ゲート一覧にチェックして本 PBI を閉じられる。

### Task 15 の実装記録（2026-11-24。版付け準備。タグ打ち・push なし）

ユーザー決定（2026-11-24）を転記する:

- 版付けは version 0.2.0 として進む（1.0.0 ではない）。タグ push 前に最終確認を挟む。タグ push はストア提出を起動するため、このタスクでは行わない。

版表記の付け替え（2026-11-24 ユーザー決定の反映）:

- `docs/release.md`: 節名「1.0 リリースゲート」を「0.2.0 リリースゲート」に、ゲート一覧の「`1.0.0` を版付けする前に」を「`0.2.0` を」に、「CHANGELOG に `1.0.0` 節がある」を「`0.2.0` 節」に、版方針の「正式版 `1.0.0` の後は」を「正式版 `0.2.0` の後は」に変えた。
- 受け入れ基準 6 件目を「0.2.0 の CHANGELOG 節と GitHub Release を作成」に変えた。
- PBI-276 の受け入れ基準 5 件目と CHANGELOG 判断を「0.2.0 節」に変えた。
- 残さなかった理由は `.superpowers/sdd/ga-readiness-task-15-report.md` にある。

CHANGELOG と版番号:

- `## [Unreleased]` 節を `## [0.2.0] - 2026-11-24` に改題し、末尾のリンク一覧に `[0.2.0]`（v0.1.39 との compare）を足した。日付は版付け日であり、タグが後日になる場合は節の日付を直す。
- PBI-276 の要約を 0.2.0 節の `### Security` に 1 段落で載せた。
- `package.json` と `package-lock.json` の `version` 欄を `0.2.0` にした（lockfile は version 欄だけを手で合わせ、`.npmrc` と resolved は触っていない）。

版付け手順の最終確認リスト（タグは打たない、push しない）:

1. `docs/release.md` のゲート一覧をすべて確認する（未チェックが残っていれば版付けを見送る）。
2. 注釈付きタグを作る（タグ名は `v0.2.0`。署名は必須ではない）: `git tag -a v0.2.0 -m "v0.2.0"`。
3. main とタグを push する: `git push origin main v0.2.0`。注意: タグ push はストア提出を起動する（release ワークフローの build job が走り、submit job が environment `release` の承認待ちで止まる）。
4. Actions の画面で build job の内容を確認し、environment `release` を承認する（承認前に資格情報が使われることはない。却下した場合は Release を作らずに終了する）。
5. 承認後、成果物の照合と 3 ストアへの審査提出が成功したら CHANGELOG の 0.2.0 節を本文にした Release が作られる。`gh attestation verify` でこのリポジトリの Release ワークフローで作られたことを確かめられる。

### Task 16 の実装記録（2026-11-24。ゲート 7 項目の確認。合否の記録まで。直しなし）

- 実行: `make check`（exit 0。web-ext lint 警告 2 件は想定内）、`make site`（exit 0。32 ページ）、`make eval`（exit 0。3 件）と `npm run eval-pin`（exit 0。pin 緑）。`make e2e-chrome` は 27/28 で、1 件の失敗は Task 8/9 と同じ translucent banner の色トークン（本ラウンドの差分外）。`make e2e-firefox` は Developer Edition（HEADLESS）で 25/25 緑。`make check-all` の一括実行はしていない。
- ゲート合否: pin 緑・276 完了・ストアと privacy 日英と権限の一致・CHANGELOG の 0.2.0 節は合格。check-all 緑は未達（chrome の既知失敗 1 件と一括未実行）。1.0 必須 5 件は受け入れ基準を満たすも DoD の確認欄は未記入（274 は CI dry-run が残作業）。未マージブランチは旧 4 本が origin/main の祖先で統合済み、ga-readiness のみ未マージ（版付け PR の対象）。ゲートの `[ ]` は付けていない。
- `docs/release.md` の状態注記を今回の確認結果に更新した。詳細は `.superpowers/sdd/ga-readiness-task-16-report.md` を見る。

### 引継ぎ（Task 16 から版付けへ）

- 版付け時は check-all の一括緑を取り直し、chrome の既知失敗が再発かを確認する。
- 274 の CI dry-run（`gh workflow run release.yml --ref <ブランチ名> -f dry_run=true`）は push 後に行う。
- 5 件の PBI の DoD 確認欄の扱いを決める（タスクレビュー Approved は各 review にある）。
- CHANGELOG の 0.2.0 節の日付とタグ日の一致を確かめる（タグが後日の場合は節の日付を直す）。
- 版付け PR のマージ後、ブランチの整理（削除は版付け後に判断する）。

### 完了確認（2026-12-01）

- 274 の CI dry-run は完了し、PBI はアーカイブ済み（2026-11-27。run 45914952243。build は承認なしで success、submit は environment 承認後に `sha256sum -c` 3 zip OK・`publish-extension --dry-run` のみ・Release 未作成で通過）。1.0 必須 5 件（274 / 275 / 277 / 281 / 283）と 276 の完了が確定した。
- v0.2.1 をリリース済み（Release 2026-11-30、CHANGELOG 0.2.1 節は 2026-12-01。郵便番号辞書の全国化を収録）。ゲートの機械検査部分（check-all 緑）は 0.2.0 版付け時に 2026-11-27 実行で確認済み。
- 作業ブランチの整理を完了（マージ済みのローカル 9 本・リモート 9 本を削除。未マージブランチは 0 本。`release/v0.2.1` を含む）。BDD シナリオ 1 件目の「未マージの作業ブランチが無い」状態が保たれている。
- DoD の未達はストア 3 社の審査結果の追跡（外部）のみ。揃い次第、`docs/release.md` のゲート一覧を確認して版付け（1.0.0）に進む。

### 完了確認（2026-12-02）

- v0.2.2 をリリース済み（タグ `v0.2.2`。Release は 2026-12-01T20:38Z に公開し、zip 3 種 + SHA256SUMS を添付。`shasum -c` は 3 点 OK、`gh attestation verify` は 3 点 exit 0）。内容は開発依存の更新のみ（cross-spawn 7.1.2 のセキュリティ修正と semver 範囲内の 5 パッケージ更新。利用者向けの挙動変更はない）で、PR #51 と PR #52 が本体。
- 3 ストアへの審査提出を完了（2026-12-01T20:38Z に Chrome・Firefox・Edge が受理）。審査結果の追跡対象に 0.2.2 が加わった。
- 初回の submit job は Edge 成功、Firefox 403（AMO の Distribution Agreement の再同意が必要）、Chrome 502（Google 側の一時エラー）で失敗した。AMO で再同意して API キーを再発行し（environment `release` の `FIREFOX_JWT_ISSUER` と `FIREFOX_JWT_SECRET` を差し替え）、`gh run rerun --failed` で submit job のみ再実行して 3 ストアとも受理された。Edge は同一版 0.2.2 の再提出でも受理された。失敗パターン 2 件は `docs/store-submit.md` の表に追加済み（3228cbb）。
- DoD の未達は変わらずストア 3 社の審査結果の追跡（外部）のみ。揃い次第、`docs/release.md` のゲート一覧を確認して版付け（1.0.0）に進む。

### 完了確認（2026-12-24）

- ゲート一覧を現在の main（0.3.5）で再点検した。機械検査はすべて緑:
  - `HEADLESS=1 make check-all`: check は 3741 passed + 期待失敗 1、site は 32 ページ、e2e-firefox 25/25、e2e-chrome 28/28（2026-12-24 実行）
  - `make eval` / `make eval-pin`: 緑。ただし再点検で `samples/sonylife-lifeplanning.html` が corpus にあるのに pin 表に行が無いことを発見し、`make eval-pin` の生成行（`p(16, 0, 12, 3, 0)`）を同じコミットで追記した（ソニー生命対応ラウンドの積み残しで、分類の変化ではない）
- ストア掲載文とプライバシー文書の整合: `docs/store-listing.md` の権限利用理由が manifest の `storage` / `contextMenus` / Content Script のホスト権限 / `optional_host_permissions` の 4 区分すべてを説明し、サイトの privacy 日英が保存先と保持期間を記載していることを確認した（内容の全文突合は人間の最終確認として残る）
- CHANGELOG の `1.0.0` 節は版付け時に作る（現在は 0.3.5 節まで）
- 未マージの作業ブランチは 0 本（ローカルは main のみ。外部ツール管理の detached worktree は対象外）
- 残る未達はストア 3 社の審査結果の追跡（外部・ユーザー作業）のみ。0.3.5 は 3 ストアへ提出済みで審査中
