# 引継ぎ: 正式版 (1.0) 準備ラウンド（まずこのファイルだけ読む）

作成: 2026-11-24。このファイルだけで状況・ルール・次の一手が分かるように書いている。詳細は末尾の「参照先」。

## 1. 何をしているか

JushoAI（日本式フォームの住所・氏名・フリガナを補完する Chrome / Firefox 拡張、WXT + TypeScript + Vitest）を、0.1.40 の次に正式版 1.0.0 として出す準備をしている。プロジェクト全体を見直して 17 件の PBI（PBI-274〜290）を起票し、早く終わるものから実装している。

結論: 利用者向けの機能はほぼそろっている。足りないのは正式版としての約束（脆弱性の報告窓口、保存データの互換性、配布経路の保護）。

## 2. 現在地

- リポジトリ: `/Users/yaar/Playground/JushoAI`
- ラウンドの実装はすべて main に取込済み（PR #36 / #42 / #44 / #45 / #47）。`package.json` の version は 0.2.0、Release v0.2.0 は作成済みで、来歴も検証済み
- 1.0 必須（275 / 277 / 274 / 281 / 282 / 276 / 283）と 1.0 推奨（280 / 284 / 278 / 285）のうち、282 と 285 以外はすべて完了・アーカイブ済み（`pbi/archived/`）

### 完了

| PBI | 内容 | コミット | レビュー |
|---|---|---|---|
| 275 | `SECURITY.md`、Issue テンプレートと安全ガイド（日英）への非公開報告の案内 | 01d373a、記録 d5b82ab | Approved、指摘なし |
| 281 | `tests/build/manifest-guard.build.ts`（権限・CSP・動的コード実行の後退検査） | 597fd68 | Approved、Critical/Important なし |
| 277 | Dependabot（Actions 週次 + npm は security のみ）と check job の npm audit 監査 | 5589516 | Approved、Critical/Important なし |
| 274 + 278 | release の build/submit 分離 + SHA256SUMS と来歴証明（同時実施）。CI dry-run 通過（run 45914952243） | 4a62198 | Approved、Critical/Important なし |
| 283 | 保存形式の版番号と互換性の約束 | 0cc6c2e + bee3d1a | Approved、Critical/Important なし |
| 280 | 脅威モデルと端末保存データの明示 | 85de59b | Approved、Critical/Important なし |
| 284 | バックアップの導線 | ffc6706 + b572f2a | Approved（Minor はその場で修正、40/40 緑を確認） |
| 286 | 郵便番号補助の全国化（都道府県別 47 ファイルから 678 範囲の全国表を生成） | 75a1b1e + 2fc6b50、実データ 74e4a6b + 72f63fc + 446b42c | Approved（Important 2 件は修正済み・再レビュー承認） |
| 276 | 統合後の脆弱性再スキャン | 5957a02 | Approved、Critical/Important なし（Minor 2 件はその場で修正） |

- 281 の CSP 判断: `content_security_policy` は未指定のままブラウザ既定に任せ、指定された場合の後退だけを止める（Firefox MV3 の既定 CSP を上書きすると挙動が変わるため）。PBI に記録済み
- 286 の配布元: 日本郵便の配布パスは `https://www.post.japanpost.jp/service/search/zipcode/download/` 配下（旧 `/zipcode/dl/` は恒久 404）。更新手順は `docs/release.md` の「郵便番号辞書の更新」

### 残っているもの（いずれも外部作業か実機確認）

| PBI | 残り | 原本ファイル（`pbi/` 配下） |
|---|---|---|
| 282 | 3 ストアの審査結果の追跡（版付け・Release・来歴検証・`make check-all` の通過は完了） | `2026-11-24-282-chore-ga-release-gate.md` |
| 285 | VoiceOver / NVDA での読み上げ確認（ユーザー作業。PBI-291 の受け入れと合わせる） | `2026-11-24-285-chore-a11y-keyboard-audit.md` |
| 291 | 結果件数の読み上げ（未採点・未着手、1.0 後） | `2026-11-24-291-chore-a11y-result-announcement.md` |

- 1.0 リリース後に `gh attestation verify` で来歴を確認する（ユーザー作業）
- 将来構想（着手しない）: 287 / 288 / 289 / 290、および 279（ストアのアカウント保護。ユーザー判断で相当先）
- 順位表の全体は `pbi/2026-11-24-00-backlog-ga-readiness-round.md`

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
