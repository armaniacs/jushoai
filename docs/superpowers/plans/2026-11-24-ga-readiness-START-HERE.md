# 引継ぎ: 正式版 (1.0) 準備ラウンド（まずこのファイルだけ読む）

作成: 2026-11-24。このファイルだけで状況・ルール・次の一手が分かるように書いている。詳細は末尾の「参照先」。

## 1. 何をしているか

JushoAI（日本式フォームの住所・氏名・フリガナを補完する Chrome / Firefox 拡張、WXT + TypeScript + Vitest）を、0.1.40 の次に正式版 1.0.0 として出す準備をしている。プロジェクト全体を見直して 17 件の PBI（PBI-274〜290）を起票し、早く終わるものから実装している。

結論: 利用者向けの機能はほぼそろっている。足りないのは正式版としての約束（脆弱性の報告窓口、保存データの互換性、配布経路の保護）。

## 2. 現在地

- リポジトリ: `/Users/yaar/Playground/JushoAI`
- ブランチ: `work/ga-readiness`（HEAD d5b82ab、未 push）。`work/user-docs-reorg`（74e3d89）から分岐。未マージの作業ブランチ 4 本（adachi-label-extraction / role-profile-select / emergency-contact-tel / user-docs-reorg）は一直線に積まれていて、`work/user-docs-reorg` が全部を含む
- ローカルタグ `pre01-0.1.40`（74e3d89、未 push）
- `package.json` の version は 0.1.39

### 完了

| PBI | 内容 | コミット | レビュー |
|---|---|---|---|
| 275 | `SECURITY.md`、Issue テンプレートと安全ガイド（日英）への非公開報告の案内 | 01d373a、記録 d5b82ab | Approved、指摘なし |
| 281 | `tests/build/manifest-guard.build.ts`（権限・CSP・動的コード実行の後退検査） | 597fd68 | Approved、Critical/Important なし |
| 277 | Dependabot（Actions 週次 + npm は security のみ）と check job の npm audit 監査 | 5589516 | Approved、Critical/Important なし |
| 274 + 278 | release の build/submit 分離 + SHA256SUMS と来歴証明（同時実施） | 4a62198 | Approved、Critical/Important なし |
| 282（版付けまで完了） | ゲート一覧・版方針・統合PRの作成とマージ・台帳整理・0.2.0 表記と CHANGELOG 起草・ゲート確認・Release 作成と来歴検証 | ee116b3 + 28850a9、PR #36（7893c9d）、b036287 + a68188b、6f31097、04d212b + fac1221 + db1b6c3、e0477c4、Release v0.2.0 | Approved（Task 11・13・14・15・16 レビュー） |
| 283 | 保存形式の版番号と互換性の約束 | 0cc6c2e + bee3d1a | Approved、Critical/Important なし |
| 280 | 脅威モデルと端末保存データの明示 | 85de59b | Approved、Critical/Important なし |
| 284 | バックアップの導線 | ffc6706 + b572f2a | Approved（Minor はその場で修正、40/40 緑を確認） |
| 285 | キーボードと読み上げの通し監査 | 70616e8 + f68dbb2 | Approved（Critical 1 件は Chrome 実機 E2E で解消・再レビュー承認） |
| 286 | 郵便番号補助の全国化（仕組みまで。実データ生成は残） | 75a1b1e + 2fc6b50 | Approved（Important 2 件は修正済み・再レビュー承認） |
| 276 | 統合後の脆弱性再スキャン | 5957a02 | Approved、Critical/Important なし（Minor 2 件はその場で修正） |

- 275 の GitHub 側設定（private vulnerability reporting の有効化）はユーザーが実施済み。応答目安（受付 7 日、方針連絡 30 日）はユーザーが確定済み
- 275 で未確認だったログアウト時の `/security/advisories/new` 到達は 2026-11-27 に確認済み（login への 302 の後にフォームへ到達。GitHub の標準フロー）。275 は閉じた
- 281 の残り 2 点（小）は 2026-11-27 に実装済み（JS 走査の空走査 assert と外部 URL の `import(` 検査。赤確認込み）。281 は閉じた
- 281 の CSP 判断: `content_security_policy` は未指定のままブラウザ既定に任せ、指定された場合の後退だけを止める（Firefox MV3 の既定 CSP を上書きすると挙動が変わるため）。PBI に記録済み

### 未着手（着手順）

| 順位 | PBI | 内容 | 原本ファイル（`pbi/` 配下） |
|---|---|---|---|
| 2 | 277 | Dependabot と npm audit を導入（完了: 5589516、レビュー Approved） | `2026-11-24-277-sec-dependency-monitoring.md` |
| 3 | 274 + 278 | release の build と submit を別 job に分離 + SHA256SUMS と来歴証明（完了: 4a62198、レビュー Approved） | `2026-11-24-274-sec-release-job-split.md`、`2026-11-24-278-sec-release-provenance.md` |
| 5 | 282（残: ストア審査の追跡） | 版付け完了（0.2.0 節、Release 作成、来歴検証済み、修正 PR #43 マージ済み）。残りは 3 ストアの審査結果の追跡 | `2026-11-24-282-chore-ga-release-gate.md` |
| 6 | 276 | 統合後の main で脆弱性の再スキャン（完了: 5957a02、レビュー Approved。新規 0 件） | `2026-11-24-276-sec-pre-ga-vuln-rescan.md` |
| 7 | 283 | 保存形式の版番号と互換性の約束（完了: 0cc6c2e + bee3d1a、レビュー Approved） | `2026-11-24-283-feat-storage-compat-contract.md` |
| 8 | 280 | 脅威モデルと端末保存データの明示（完了: 85de59b、レビュー Approved） | `2026-11-24-280-sec-threat-model-doc.md` |
| 9 | 284 | バックアップの導線（完了: ffc6706 + b572f2a、レビュー Approved） | `2026-11-24-284-feat-data-loss-guard.md` |
| 11 | 285 | キーボードと読み上げの通し監査（完了: 70616e8 + f68dbb2、レビュー承認） | `2026-11-24-285-chore-a11y-keyboard-audit.md` |
| 12 | 286 | 郵便番号補助の全国化（完了: 75a1b1e + 2fc6b50、レビュー承認。実データ生成は残） | `2026-11-24-286-feat-zip-dict-nationwide.md` |

- 将来構想（着手しない）: 287 / 288 / 289 / 290、および 279（ストアのアカウント保護。ユーザー判断で相当先）
- 1.0 必須は 275 / 277 / 274 / 281 / 282 / 276 / 283。1.0 推奨は 280 / 284 / 278 / 285。順位表の全体は `pbi/2026-11-24-00-backlog-ga-readiness-round.md`

### 次にやること

1. PBI-277 は完了した（5589516、レビュー Approved）。残る確認は Dependabot 初回実行時の PR 動作で、PBI-277 の「引継ぎ」に記録済み
2. PBI-274 + 278 は完了した（4a62198、レビュー Approved）。CI dry-run も完了（2026-11-27、run 45914952243。build は承認なしで success、submit は environment 承認後に success、Release 未作成。274 はアーカイブ済み）。残る確認は初回 1.0 後の `gh attestation verify`（ユーザー作業）
3. PBI-282 は部分完了（ゲート一覧・版方針・試用表現は ee116b3、注記の言い換えは 28850a9、レビュー承認済み）。統合実行と版付けは全 1.0 必須 PBI の完了後に回し、PBI-282 の引継ぎに残す
4. PBI-283 は完了した（0cc6c2e + bee3d1a、レビュー Approved）。`make check` 全体は統括側で緑を確認済み。不正な版の扱いは別 PBI 判断として PBI-283 の引継ぎに残す
5. PBI-280 は完了した（85de59b、レビュー Approved）。手動削除 UI の要否は製品判断として新規 PBI に委ねる（レビュー評価済み）
6. PBI-284 は完了した（ffc6706 + b572f2a、レビュー Approved）。Minor 2 件はその場で修正し、該当テスト 40/40 緑を確認。Firefox 実機の E2E は残作業として PBI 引継ぎに記録
7. PBI-285 は完了した（70616e8 + f68dbb2、レビュー承認）。初回レビューで Critical 1 件（E2E 未実行の誤前提）が出たが、Chrome 実機で `keyboard-only flow` 通過を確認して解消。Firefox 実機と読み上げ実機は残作業として PBI 引継ぎに記録。新規 PBI-291（結果件数の読み上げ）は未採点・未着手
8. PBI-286 は仕組みまで完了した（75a1b1e + 2fc6b50、レビュー承認。Important 2 件は修正済み・再レビュー承認）。実データ生成は環境の WAF 遮断で不可のため、PBI-286 の引継ぎに残す。BDD シナリオ 1 の planner 連携テストは生成時に追加する
9. PBI-282 の統合と台帳整理は完了した（PR #36 をマージ、基準 1 件目 `[x]`。272/273 と 3 ラウンドのアーカイブ、未実施群と 291 の 1.0 後明記で基準 2 件目 `[x]`）。残りは版付けのみ
10. PBI-276 は完了した（5957a02、レビュー Approved。新規指摘 0 件、前回 4 件は修正済み 3・受容 1。残余リスクの再検討条件は PBI 引継ぎに記録）
11. 版付けを実行した（タグ v0.2.0 push → build 成功 → submit 承認 → 3 ストア提出成功 → Release 作成で失敗 → 手で Release 作成・来歴検証済み）。失敗原因は submit job の checkout 無しと `gh release create` の repo 特定（修正 PR #43 を作成済み。マージはこれから）。残りは PR #43 のマージと 3 ストアの審査結果の追跡
12. 残作業: PBI-291（未採点・未着手、1.0 後）、286 実データ生成（環境の WAF 遮断。生成環境で再実行）、各種実機確認の残り（274 dry-run は版付け手順内）
3. ブランチ全体のレビューは `d184fa1..HEAD` の範囲で 1 回実施した（`.superpowers/sdd/ga-readiness-final-review.md`。判定は条件付き Approve で、条件の 1 行修正を反映したらマージ可）。残る各タスクの Minor はレビューで受容可と評価済み

### 2026-11-27 の棚卸し（autonomous-task-closer）

- 閉じた（`pbi/archived/` へ移動・INDEX 反映済み）: 275 / 276 / 277 / 278 / 280 / 281 / 283 / 284 の 8 件。実装は PR #36 / #42 / #44 で main 取込済み。各 PBI のタスクレビュー Approved を最終ゲートとして兼用し、GitHub PR での approve はユーザー作業として INDEX に明記
- 277 の Dependabot 初回実行は本番実績で確認済み（Actions 更新 PR #37〜#41 が作成・マージ）
- 278 の来歴検証は v0.2.0 の `gh attestation verify` が exit 0（2026-11-25 実施済みの記録）
- 284 の Firefox 実機 E2E は Task 16 の e2e-firefox 25/25 が兼ねている（`runBackupNudge` は両ブラウザ共通配線）
- 進行中に残った 4 件のうち 274 は完了（2026-11-27、dry-run run 45914952243 と environment 承認。アーカイブ済み）。残作業:
  - 282: ストア 3 社の審査結果の追跡（外部。前提の 274 dry-run 通過は完了）。`make check-all` 緑の取り直しは完了（2026-11-27。chrome の既知失敗 1 件はライトセッションのカラースキーム pin 修正で解消）
  - 285: VoiceOver / NVDA での読み上げ確認（ユーザー作業。PBI-291 の受け入れと合わせる）
  - 286: 日本郵便のサイト再構築で配布パスが移動し、旧パスは恒久 404（WAF 遮断でも廃止でもなかった。「URL は現行のまま」とした注記は誤りで訂正済み。なぜなぜ分析は `.superpowers/sdd/whywhy-ken-all-retirement.md`）。生成経路を新パスの都道府県別 47 ファイルに切り替え済み（スクリプト対応・planner 連携テストの先行実装とも完了）。残りは実データの取込

## 3. 守るルール（ユーザー指示と AGENTS.md の要点）

- 応答・説明・コミットメッセージは日本語。コード・識別子・コード内コメントは英語。絵文字は使わない
- コードコメントは非自明な WHY だけ。タスク ID（PBI-XXX）、変更履歴、WHAT は書かない。docs も最新仕様のスナップショットだけを書く
- ドキュメント（.md）は SHIFT-JIS（CP932）で表せる文字だけを使う（EM DASH、`≤` `≥` `≈`、`•`、アクセント付きラテン文字などを使わない）
- コミットは Conventional Commits。`git add -A` / `git add .` は使わず、対象ファイルを個別に add する。push、マージ、タグの push はユーザーの指示があるまでしない
- 実装は「サブエージェント駆動」。タスクごとにサブエージェントへ委譲して実装・検証させ、タスクレビュー（spec 適合 + 品質）を通してから次へ進む。メインが自力で一気に書かない。brief・report・review は `.superpowers/sdd/` に置く（既存例: `ga-readiness-task-1-brief.md` / `-report.md` / `-review.md`）。進捗台帳は `.superpowers/sdd/ga-readiness-progress.md`（git 管理外）
- Bash は `cd` と `;` `&&` の連結を避け、絶対パスで単独実行する。git は `git -C <abs>`、make は `make -C <abs>`。`rm -rf` と `~/Secrets` 参照は deny。長い処理はスクリプトを書いてから単独で実行する
- Edit の前に必ず Read する。フォーマッタ hook が走るので、同じファイルを続けて Edit する前は再度 Read する
- `.env` や認証情報ファイルは読まない・出力しない。シークレットはリポジトリに置かない
- 依存解決は非公式ミラー `https://npm.flatt.tech/`（`.npmrc` と `package-lock.json`）に固定する方針。lockfile も `.npmrc` も通常は書き換えない
- ブラウザ拡張の既存方針は変えない: UI は日本語専用、プロファイルの値は外部に送らない、注入は必ずプレビュー経由

## 4. 検証コマンド

- `make -C /Users/yaar/Playground/JushoAI check`: typecheck + lint + test + 両ブラウザの build + manifest 検査 + web-ext lint（1 回で流れる）
- `make -C /Users/yaar/Playground/JushoAI test-build`: manifest・ワークフローの検査（`tests/build/*.build.ts`）。release.yml / check.yml を変えたら `tests/build/release-workflow.build.ts` と `check-workflow.build.ts` も直す
- `make -C /Users/yaar/Playground/JushoAI site`: ドキュメントサイトの生成と検査（日英の H2 数・キー・リンクが一致しないと失敗）
- `make -C /Users/yaar/Playground/JushoAI check-all`: check + site + 両ブラウザの E2E（リリース前）
- 281 の実績: `make test-build`（36 件）、typecheck、lint は通過。275 の実績: `make site` と `tests/site`（133 件）は通過。`make check` 全体は Task 6 と Task 8 で緑を確認済み（Task 6 は統括側で実行、Task 8 は実装者が実行）

## 5. 注意点

- 本番タグ `v*` を push すると `release.yml` がストアへ提出する。ドライラン以外でタグを push しない。バージョンは `package.json` と一致が必須
- 未追跡の `.hex-skills/` はこのラウンドと無関係。2026-11-27 に `.gitignore` へ追加済み（コミット対象にならない）
- 「先に確認が要る判断」はこれまで次のとおり決まっている: 279 は将来構想に移す（ユーザー判断）、281 の CSP は未指定のまま、275 の応答日数は 7 / 30 日で確定。これらを蒸し返さない

## 6. 参照先

- `pbi/2026-11-24-00-backlog-ga-readiness-round.md`: ラウンド台帳（機能充足の評価表、順位と RICE、段取り、確認済みの良い点、やらないこと）
- `docs/superpowers/plans/2026-11-24-ga-readiness-handoff.md`: PBI ごとの事実と落とし穴（調査済みの箇所と検証手順）
- 各 PBI の末尾の「実装記録」「引継ぎ」節
- `AGENTS.md`: プロジェクトの規約と設計の約束事（実装前に必読）
- `docs/release.md`: リリース手順
