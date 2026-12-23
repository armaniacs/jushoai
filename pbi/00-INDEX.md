# PBI 台帳インデックス

## 進行中からアーカイブ済み（2026-12-24・依存更新と推移依存アラートの部分解消 1 件）

- `archived/2026-12-24-323-chore-dependency-overrides-and-update.md`（RICE 5。markdown-it 15.2.1・oxlint 1.99.0 に更新し、css-what 8.1.0 と multimatch 配下 minimatch 11 を overrides で固定。domutils 4 は `isTag` 削除で cheerio が壊れるため見送り、残り 3 アラートは upstream 待ち。PR #123・merge b96e0e3。AI レビューは Approve 相当（2026-12-24）。ユーザー承認待ち）

## 進行中からアーカイブ済み（2026-12-24・バナーを隠した後のポップアップ起点入力の修正 1 件）

- `archived/2026-12-24-322-fix-popup-run-after-banner-dismiss.md`（RICE 12。✗ を「破棄」から「非表示」に変え、`ButtonHandle.setHidden` と manager の可視性適用で「AI で分析」「ゲストで入力」がリロード無しで動くようにした。dedupe 経路でも適用するため undo は再スキャン無しで再表示。未使用の `remove()` は削除。PR #121・merge 8e91765。AI レビューは Approve 相当（2026-12-24）。ユーザー承認待ち）

## 進行中からアーカイブ済み（2026-12-23・大局的コードレビュー改善ラウンド 3 件。options エントリポイント分割・preview ビュー分離・provider 記述子表）

- `2026-12-23-00-backlog-improvement-round.md`（ラウンド台帳。holistic-code-review の結果、RICE 順の 3 テーマ、やらないこと宣言、PR 実績）
- `archived/2026-12-23-319-refactor-options-entrypoint-sections.md`（RICE 14。options/main.ts 498→251 行。cards.ts と trial-sample.ts へ分離し CardPageDeps で依存注入。PR #116・merge c843a70。AI レビューは Approve 相当（2026-12-24）。ユーザー承認待ち）
- `archived/2026-12-23-320-refactor-preview-view-sections.md`（RICE 13。preview.ts 682→505 行。preview-result.ts と preview-replan.ts へ分離し、Lockable 登録制に統一。PR #117・merge 5fdafb3。AI レビューは Approve 相当（2026-12-24）。ユーザー承認待ち）
- `archived/2026-12-23-321-refactor-provider-registry-descriptors.md`（RICE 3。ProviderRegistry の provider 分岐を PROVIDERS 記述子表に集約。公開 API 不変。PR #118・merge a39e792。AI レビューは Approve 相当（2026-12-24）。ユーザー承認待ち）

## 進行中からアーカイブ済み（2026-12-19・/code-review 検出事項 2 件。bench --compare 整形の堅牢化と scripts ヘルパー宣言スタイルの統一）

- `archived/2026-12-19-317-fix-bench-compare-formatter-robustness.md`（RICE 18。bench --compare の比較行を台帳外入力（両中央値あり + deltaMs null）でも壊さず n/a 表示にし、前回中央値 0 の回帰ピン（removed 誤表示の旧実装だと落ちる）を追加。単体テスト 25 件。PR #107・merge 3e51edc。AI レビューは Approve 相当（2026-12-19）。ユーザー承認済み（2026-12-19・PR #110））
- `archived/2026-12-19-318-chore-scripts-helper-declaration-style.md`（RICE 10。verify-change.mjs の非 export ヘルパー gitLines を function 宣言に統一（挙動不変・既存 pin 24 件無変更緑）。PR #108・merge 6eda014。AI レビューは Approve 相当（2026-12-19）。ユーザー承認済み（2026-12-19・PR #110））

## 進行中からアーカイブ済み（2026-12-19・自己採点フォローアップ 3 件。Chrome 起動経路の単体テスト・最終検証ゲート・反復ベンチマークを追加）

- `archived/2026-12-19-314-fix-chrome-browser-path-regression-test.md`（RICE 160。`resolveChromeBrowserPath` を切り出し `CHROME_BIN` → 既知パス → Selenium Manager `browserPath` の優先順位を単体テスト5件で固定。PR #102・merge 0d9b1ce。AI レビューは Approve 相当（2026-12-19）。ユーザー承認済み（2026-12-19・PR #110））
- `archived/2026-12-19-316-feat-final-verification-gate.md`（RICE 60。`scripts/verify-change.mjs` + `make verify` で変更種別から最終ゲートを選択、`--dry-run`/`--all`/`--base` と失敗時停止を単体テスト24件で固定。CI に `make site` 追加。PR #103・merge e3045b5。AI レビューは Approve 相当（2026-12-19）。ユーザー承認済み（2026-12-19・PR #110））
- `archived/2026-12-19-315-feat-perf-benchmark.md`（RICE 40。`scripts/bench.mjs` + `make bench` で tests/build を warmup 1 + runs 3 で反復計測し、median/min/max・環境情報・`--compare` を JSON で記録。単体テスト22件。初回実測 tests median 4079.9ms / build median 727.5ms。AI レビューは Approve 相当（2026-12-19）。ユーザー承認済み（2026-12-19・PR #110））

## 進行中からアーカイブ済み（2026-12-19・性能調査ラウンド 2 件。テスト待ち時間とビルド固定費を削減）

- `archived/2026-12-19-312-perf-test-suite-latency.md`（RICE 80。`vi.waitFor` を 1ms 間隔の `fastWaitFor` に統一、site テストの fixture 共有・軽量化、`setTimeout(0)` settle を `setImmediate` に、vocab import guard を並列化。本番コード変更なし。`make check` 緑）
- `archived/2026-12-19-313-perf-build-check-pipeline.md`（RICE 60。Chrome/Firefox を1プロセスの WXT `build()` で連続ビルドする `scripts/build-both.mjs` と `build-all` を追加、`make typecheck` の不要な `wxt prepare` をスキップ。`make check` 緑）

## 進行中からアーカイブ済み（2026-12-12・バックログ優先度付けラウンド。順位 1 のリリース 0.3.3 は起票同日に外部セッションで完遂（PR #99・merge 988c07e・タグ v0.3.3）。2026-12-13 に実績確認のうえ PBI-311 を完了アーカイブ）

- `2026-12-12-00-backlog.md`（ラウンド台帳。10 候補を RICE で採点し依存・ゲートを適用した実行順の正本。以降の候補は全て実機（285・291）・発火条件（253＋262）・戦略判断（279）・将来着手条件（287→288・289→290）のゲート待ちで、着手可能なエンジニアリング項目なし）
- `archived/2026-12-12-311-chore-release-0-3-3.md`（順位 1。RICE 1600。リリース 0.3.3 準備。起票同日に外部完遂: CHANGELOG `[0.3.3] - 2026-12-12` 確定・版上げ 8b62760・PR #99 マージ 988c07e・タグ v0.3.3・GitHub Release 公開・Release workflow success。ストア提出は PBI-282 追跡）

## 進行中からアーカイブ済み（2026-12-12・pbi-cleanup。記録専用PBIのため実装コミットなし・`make check` 緑を確認のうえアーカイブ）

- `archived/2026-10-16-92-backlog-storage-pick-hardening.md`（順位 11、記録内容8箱を検証済み・チェック済み。着手条件（Profile / Address への非 string 型追加）未到来のため残置していた記録専用PBI。将来対応の2方針（pick への変更 / `coerceStrings` 見直しコメント1行）はファイル内に記載済み。非 string 型が追加されたら本ファイルを材料に新規PBIを起票すること）

## 進行中からアーカイブ済み（2026-12-11・PBI-129 を調査完遂のためクローズ。実装なし）

- `archived/2026-10-22-129-feat-dynamic-form-support.md`（動的フォーム対応。2026-12-11 スパイクで結論：シナリオ1（後描画追従）は既存実装で担保済み、シナリオ2（取れない埋め込みの説明）の対象は PBI-123 で対象外確定済みの領域のみ。Open Shadow DOM・same-origin iframe は技術的に可能見込みだが PBI-123 と同一の再開条件（実測1件 or 報告1件、現状ゼロ）のため着手せず。新規需要が出たら実測を材料に新規 PBI を起票する）

## 進行中からアーカイブ済み（2026-12-11・PBI-202 を PR #98 でマージ済み。ユーザー approve で DoD 完遂のためアーカイブ）

- `archived/2026-10-30-202-backlog-tab-send-seam.md`（順位 13。RICE 5。popup 2経路＋options import-draft の同骨格を `sendToActiveTab` 1関数に束ね、文言区分は呼び出し側に残置。既知の意味変化1件：options の query-throw が汎用失敗文言→「タブが見つかりません」に寄る。テスト5件新設＋既存popup 13件緑、`make check` グリーン、CI 全緑）

## 進行中からアーカイブ済み（2026-12-10・PBI-310 実装完了。DoD 完遂のためアーカイブ。PR #96 で main マージ済み）

- `archived/2026-12-09-310-fix-review-findings-followup.md`（コードレビュー指摘の対応。Critical 1件は先行修正済み（select同期喪失→syncSelectValues＋回帰テスト）。S1 role重複解消・S2 manager遅延束縛コメント・S3 drop-liveテスト・S5 未知IDガードを実装。最終検証で `make check` グリーン。候補1〜7の実装と同一ブランチ）

## 進行中からアーカイブ済み（2026-12-09・PBI-309 を PR #89 でマージ済み。ユーザー approve で DoD 完遂のためアーカイブ）

- `archived/2026-12-09-309-refactor-busy-progress-polish.md`（busy表示の仕上げ。文言不変ティックの描画・再計算スキップ＋タイマー不変条件のコメント。実装 32e0f7a / a35f765 を PR #89 でマージ（4a6bb54）。タスクレビュー2件 Approved・全体最終レビュー Ready to merge（指摘なし）。最終検証で関連テスト緑。台帳登録なしで PBI→plan→SDD まで完遂したため登録とアーカイブを同時に実施（ドリフト解消））

## 進行中からアーカイブ済み（2026-12-09・PBI-292 を PR #88 でマージ済み。ユーザー approve で DoD 完遂のためアーカイブ）

- `archived/2026-12-09-292-feat-busy-progress-feedback.md`（青ボタンの実行中フィードバック強化。スピナー・段階＋経過秒・再押下の強調応答を `src/ui/button.ts` 内に完結（呼び出し側無変更）。実装 7551dbe / 53b2128 / 1d5cc47＋修正波 667af46 を PR #88 でマージ（7392b30）。タスクレビュー4件 Approved・全体最終レビュー Ready to merge・修正波再レビュー Approved。最終検証で全テスト緑（211ファイル・3632 passed＋期待失敗1）。CHANGELOG は Unreleased 節に記載。台帳登録なしで brainstorm→PBI→plan→SDD まで完遂したため登録とアーカイブを同時に実施（ドリフト解消）。なお serial 292 は3件目（2026-12-02 site-redesign・2026-12-04 intranet-host-disclosure に続く。日付 prefix で一意のためファイル名衝突なし））

## 進行中からアーカイブ済み（2026-12-08・PBI-263 を PR #83 でマージ済み。ユーザー approve で DoD 完遂のためアーカイブ。DRY/KISS ラウンドの実装対象は完遂）

- `archived/2026-11-21-263-refactor-show-preview-decompose.md`（順位 5。RICE 14。実装 0400113 を PR #83 でマージ（a450110）。showPreview を4つの関数内 helper に分解（新規 export なし）、既存 pin 無変更で緑・`make check` 緑・CI 全緑、ユーザー approve で DoD 完遂）

## 進行中からアーカイブ済み（2026-12-08・PBI-258 を PR #81 でマージ済み。ユーザー approve で DoD 完遂のためアーカイブ）

- `archived/2026-11-21-258-refactor-refine-dropped-measure.md`（順位 13。RICE 15。実装 7194b0c を PR #81 でマージ（e3ee5ce）。計測源を dropped.length へ、同値 pin＋eval 3 passed・`make check` 緑・CI 全緑、ユーザー approve で DoD 完遂）

## 進行中からアーカイブ済み（2026-12-08・PBI-256 を PR #79 でマージ済み。ユーザー approve で DoD 完遂のためアーカイブ）

- `archived/2026-11-21-256-refactor-address-category-parse.md`（順位 11。RICE 20。実装 766abf5 を PR #79 でマージ（83d6d04）。ADDR_LINE capture→Category 対応表で cast 除去、単体3件＋eval 3 passed・`make check` 緑・CI 全緑、ユーザー approve で DoD 完遂）

## 進行中からアーカイブ済み（2026-12-08・PBI-255 を PR #77 でマージ済み。ユーザー approve で DoD 完遂のためアーカイブ）

- `archived/2026-11-21-255-refactor-matcher-module-level-regex.md`（順位 10。RICE 22。実装 0191eb4 を PR #77 でマージ（6518f81）。語彙6ファイル監査で7箇所を定数化（本体不変）、core 1040 passed・eval 3 passed・`make check` 緑・CI 全緑、ユーザー approve で DoD 完遂）

## 進行中からアーカイブ済み（2026-12-07・pbi-delivery-loop Phase 2 監査で未記録の完了7件を検出。実装済み・レビュー漏れのため事後レビュー＋単一クリーンアップ PR で完遂）

- `archived/2026-11-22-266-chore-adachi-min-fixture.md`（順位 1。RICE 600。実装 7ae98ea＋fixture 追記3件。samples 登録・eval pin・addurl clean・`make eval` 3 passed を再実測し事後レビュー Approved。実ブラウザ手確認はユーザー作業）
- `archived/2026-11-22-267-fix-sei-mei-boundary.md`（順位 2。RICE 320。境界テスト14 passed＋カナ帰属 pin 緑。事後レビュー Approved）
- `archived/2026-11-22-268-feat-birth-tri-select.md`（順位 3。RICE 280。判定根拠がコードに残り corpus pin＋rules pin 緑。事後レビュー Approved）
- `archived/2026-11-22-271-feat-juku-field.md`（順位 6。RICE 20。塾語彙＋隠し欄扱いがコード・corpus に残り eval pin＋samples 緑。事後レビュー Approved。combo 実ブラウザ手確認はユーザー作業）
- `archived/2026-11-21-254-chore-office-boundary-comment-single.md`（順位 9。RICE 25。委譲2行への縮約をコード確認。事後レビュー Approved）
- `archived/2026-11-21-257-chore-ownlegend-gate-explicit.md`（順位 12。RICE 18。契約コメント＋gate pin 3 passed・`make eval` 3 passed。事後レビュー Approved。CONTEXT.md 追記は後の最小化で整理済み）
- `archived/2026-11-21-264-backlog-bad-response-named-constant.md`（順位 6。RICE 9。fold 定義点のみ定数化・挙動不変を 369 passed＋eval で確認。事後レビュー Approved）

## 進行中からアーカイブ済み（2026-12-07・ボタン無反応の報告対応。A＋B を1件に束ね。ユーザー決定。両件とも pbi-delivery-loop で完遂）

- `archived/2026-12-07-307-fix-press-feedback-progress.md`（順位 1。RICE 12。押下直後の即時busy表示＋実行中再押下の可視応答＋段階プログレス。実装は PR #62/#63/#64 でマージ済み。残DoD は pbi-delivery-loop で片付け: 事後レビュー Approved（Minor 1 件修正）＋0.3.0 版上げ PR #66 マージ（タグ push とリリース実行はユーザー作業として残す））
- `archived/2026-12-07-308-fix-cold-start-delay.md`（順位 2。RICE 6。初回遅延自体の計測。2026-12-07 に実ブラウザ計測で縮小終了: press→preview ≒11ms で短縮余地なし、cold 固有約70〜80ms は page load 側で warming 点は既に最速。対策なし・307 表示維持）

## 進行中（2026-11-24・正式版 (1.0) 準備ラウンド。ラウンド台帳に順位とRICEと依存を記録。2026-11-27 に実装済み 8 件を DoD 確認でアーカイブ（下の節））

- `2026-11-24-00-backlog-ga-readiness-round.md`（ラウンド台帳。機能充足の評価表、1.0 までの段取り、確認済みの良い点、やらないことの継続を記録）
- `2026-11-24-282-chore-ga-release-gate.md`（順位 5。RICE 400。1.0 必須。未マージ統合とリリースゲート。版付け（0.2.0）とゲートの check-all 緑は完了（2026-11-27）。残りはストア 3 社の審査追跡（ユーザー作業））
- `2026-11-24-285-chore-a11y-keyboard-audit.md`（順位 11。RICE 17。1.0 推奨。キーボードと読み上げの通し監査。E2E は Chrome・Firefox 実機で通過済み。残りは VoiceOver / NVDA での読み上げ確認（ユーザー作業。PBI-291 の受け入れと合わせる））
- `2026-11-24-279-sec-store-account-hardening.md`（順位 17。将来構想・相当先（2026-11-24 ユーザー判断）。ストア資格情報の保護とインシデント runbook）
- `2026-11-24-287-backlog-profile-at-rest-encryption.md`（順位 13。RICE 4。将来。着手条件付き）
- `2026-11-24-288-backlog-cross-device-sync.md`（順位 14。RICE 3。将来。287 に依存）
- `2026-11-24-289-backlog-firefox-android.md`（順位 15。RICE 3。将来。着手条件付き）
- `2026-11-24-290-backlog-safari.md`（順位 16。RICE 2。将来の調査。289 に依存）
- `2026-11-24-291-chore-a11y-result-announcement.md`（未採点。1.0 後でも可。PBI-285 の監査で分離。結果画面の件数の読み上げ。1.0 後。2026-11-24 ユーザー決定）

## 進行中からアーカイブ済み（2026-12-07・PBI-306 を PR #72 でマージ済み。ユーザー approve で DoD 完遂のためアーカイブ）

- `archived/2026-12-06-306-chore-panel-undo-wording-decision.md`（順位 3。RICE 9。実装 11981e4 を PR #72 でマージ（194b03b）。パネル undo 文言をチップ側に一本化、テスト2件 pin＋表示全文一致、`make check` 緑・CI 全緑（chrome E2E 1件のフレイキーは再実行で緑と判定）、ユーザー approve で DoD 完遂。ラウンドD残置 3 件すべて完遂のため本節を閉じる）

## 進行中からアーカイブ済み（2026-12-07・PBI-308 を実ブラウザ計測で縮小終了。対策なしのため実装 PR なし）

- `archived/2026-12-07-308-fix-cold-start-delay.md`（順位 2。RICE 6。press→preview ≒11ms（3回実測）で短縮余地なし、cold 固有約70〜80ms は page load 側で warming 点は既に最速と結論。対策を入れず 307 の表示維持で縮小終了。src 無変更、`make check` 緑。次バージョンの版付け対象から外す）

## 進行中からアーカイブ済み（2026-12-07・PBI-305 を PR #69 でマージ済み。ユーザー approve で DoD 完遂のためアーカイブ）

- `archived/2026-12-06-305-fix-chooser-open-apply-ledger-snapshot.md`（順位 2。RICE 12。実装 024da3b を PR #69 でマージ（df67d2f）。トランザクション開始時スナップショットで注入・引き継ぎ・帳簿を一致、テスト2件 pin、`make check` 緑・CI 両ブラウザ E2E 緑、ユーザー approve で DoD 完遂）

## 進行中からアーカイブ済み（2026-12-07・PBI-304 を PR #67 でマージ済み。GitHub approve で DoD 完遂のためアーカイブ）

- `archived/2026-12-06-304-fix-lock-listener-guards-remainder.md`（順位 1。RICE 18。実装 e6d74b0 を PR #67 でマージ（573da3f）。再分析ボタン・行内「直す」・候補 checkbox に共有ロック reader のガード、テスト4件 pin、`make check` 緑・CI 両ブラウザ E2E 緑、GitHub approve で DoD 完遂）

## 進行中からアーカイブ済み（2026-12-06・ラウンド D 全体レビューのフォローアップ起票 3 件。すべて pbi-delivery-loop の逐次実装で完遂し、上の各アーカイブ節へ移送。本節は閉鎖）

- 起票しない判断 (候補棚・継続): 全体レビュー Minor 4 (undo-stash.ts の UndoChipOutcome doc comment の読点整理) は次に同 file を触る際に実施。テスト polish の残置 (298 の reject テストの console ノイズ・失敗経路の select 再有効化 1 行、299 の全 host 破棄ケース、302 のコメント主語、303 の経路別直接テスト、304 の busy 側 pin は本ラウンドで実施済み) は影響が限定的なため候補棚に置く (進捗台帳に全記録あり・観測されてから着手)

## 進行中からアーカイブ済み（2026-12-06・PR #57/58 レビュー フォローアップラウンド 6 件。ラウンド D として SDD（実装者 + タスクレビューを各 PBI に、最後にブランチ全体レビュー）で実装し、最終ゲート緑を確認のうえ pbi-cleanup でアーカイブ）

- `archived/2026-12-06-298-fix-reanalyze-busy-lock-release.md`（順位 1。RICE 27。実装完了 (ebc93de): onReanalyze が完了 promise を返し、preview-bind の busy ロックが分析完了まで維持される (void → return の 1 行・ビューの await + finally を単一解放経路として再利用)。旧配線の reject が unhandled rejection になる副次的欠陥も同じ変更で解消。タスクレビュー Approved。出どころ: 293 実装ラウンドのタスクレビュー）
- `archived/2026-12-06-299-chore-e2e-harness-shadowroot-poll-race.md`（順位 2。RICE 27。実装完了 (18f88ca): shadowRootsOf が findElements と getShadowRoot の間の host 破棄 (DetachedShadowRootError / StaleElementReferenceError のみ) をスキップして次 tick で再取得。no such shadow root は失敗を維持、poll の意味論不変、src/ 不変、単体 3 件追加。タスクレビュー Approved。出どころ: PR #58 診断の第 2 問題）
- `archived/2026-12-06-300-fix-row-controls-apply-wait-lock.md`（順位 3。RICE 24。実装完了 (6015f71 + 241085b): 行内「直す」・候補 checkbox を syncButtons の busy / applying ロックへ追加し、待ち中の再描画行も閉じたまま出ることを pin。通常時 chooser flow 完走と帳簿一致の pin を修正波で追加。タスクレビュー Approved。出どころ: PR #57 全体レビュー 293-d）
- `archived/2026-12-06-301-chore-src-vuln-token-sweep.md`（順位 4。RICE 18。実装完了 (efbece8): src/ の VULN-XXX トークン 9 件を理由だけが残る形で除去 (295 前例)、undo-stash-store doc comment を既定拒否の実態に整合。grep 0 件。タスクレビュー Approved。出どころ: PR #57 全体レビュー + 修正波再確認）
- `archived/2026-12-06-302-refactor-undo-type-dedup-chip-wording.md`（順位 5。RICE 9。実装完了 (5190b38 + 4cc293f): UndoStashBacking / UndoChipOutcome を src/undo-stash.ts に単一定義化 (形状不変・非循環)、チップ文言を skipped 分類の理由集合と一致する一般文言へ (edge をロジック pin + 表示 pin の 2 層で固定)。タスクレビュー Approved。出どころ: PR #57 全体レビュー 297-c/d）
- `archived/2026-12-06-303-fix-select-change-disabled-guard.md`（順位 6。RICE 8。実装完了 (62141da): renderSelect の change listener 冒頭に selectLocked (syncButtons と同一の busy || applying 式) ガード、3 呼び出し箇所すべてに適用 (防御・現到達経路なし)。タスクレビュー Approved。出どころ: PR #57 全体レビュー 293-a）
- 上記 6 件は 2026-12-06 に followup/298-303 ブランチで実装 (SDD)。PR #59 でマージ済み (892a761)。最終ゲート: make check 緑 (209 files / 3598 passed + 1 expected fail)、make eval 3 passed、HEAD での両ブラウザ E2E 緑 (Firefox 25/25・Chrome 28/28・CI も含む)、ブランチ全体レビュー Ready to merge (Critical/Important 0)。ラウンド C の教訓どおり、コンテンツ挙動を変えるラウンドでマージ前に両ブラウザの E2E を実施した
- 起票しない判断: マージ前の両ブラウザ E2E 実施は AGENTS.md の `make check-all` 集約に既存の運用のため起票対象外 (ラウンド C での順守漏れは進捗台帳に記録済み。今ラウンドでは順守)

## 進行中からアーカイブ済み（2026-12-05・PR #55 フォローアップラウンド 5 件。マージ後の E2E 後退（undo チップ・PR #58 で解消）を含む最終ゲート緑を確認のうえ pbi-cleanup でアーカイブ）

- `archived/2026-12-05-293-fix-apply-select-replan-skew.md`（順位 1。RICE 54。適用中・再分析中の select 変更で承認記録が注入内容とずれるのを防ぐ。実装完了 (be86e18): 案 A (select を busy / applying ロックへ追加・syncButtons に乗せる最小差分)。タスクレビュー Approved。出どころ: S1+S2 修正 (1548898) のレビュー逸脱記録）
- `archived/2026-12-05-294-refactor-run-env-deps-shrink.md`（順位 2。RICE 34。PBI-252 第 2 ラウンド引き継ぎ。実装完了 (26cb280〜8b225e9): RunEnvDeps 33→9 (副作用口のみ・グループ化換算 14 で下限 13 以上)、純粋データ 19 フィールドは RunEnvInput へ、起動段分岐 12 件新設、parity は退手的集約、fill-types 昇格は見送り判定。タスクレビュー Approved）
- `archived/2026-12-05-295-chore-test-name-task-id-sweep.md`（順位 3。RICE 25。実装完了 (95a2b75〜9cdb31d): PBI-XXX 427 件 + VULN-XXX 12 件を 0 件化、テスト名は行動の記述へ再構成、`-t` 参照の追従箇所なしを確認、114 ファイルで行照合済み (assert・fixture 不変)。タスクレビュー Approved）
- `archived/2026-12-05-296-fix-cascade-wait-fast-path.md`（順位 4。RICE 18。実装完了 (9c3ff68): 値入り不一致の子 select を待たずに即時失敗。新結果 cascade-mismatch「選択肢が一致しませんでした」、判定は core/cascade.ts へ共通化、special codes は有界待ち維持。タスクレビュー Approved）
- `archived/2026-12-05-297-feat-undo-stash-tab-memory.md`（順位 5。RICE 11。実装完了 (f8bceba): undo 履歴 (直近 1・値コピー) を背景の揮発メモリへタブ単位退避、リロード後は右下の「元に戻す」チップ (60 秒 auto-hide) から undo。undo 入口はフローティングチップでユーザー確定済み。タスクレビュー Approved。PBI-270 台帳の「後続作業として残す」の消化）
- 上記 5 件は 2026-12-05 に followup/293-297 ブランチで実装 (SDD: 実装者+タスクレビューを各 PBI に、最後にブランチ全体レビューで Ready to merge・修正波 8ecb527)。PR #57 でマージ済み (777da9b)。マージ後の E2E ゲートで undo チップ起因の後退を発見し PR #58 (81aff40・マージ 5918797) で解消、`make check` 緑 (208 files / 3584 passed + 1 expected fail) と両ブラウザの E2E 緑 (Firefox 25/25・Chrome 28/28) を確認のうえアーカイブ

## 進行中からアーカイブ済み（2026-12-05・pbi-cleanup。監査 VULN-001 の修正 PBI。台帳登録漏れだったためインデックス登録とアーカイブを同時に実施（ドリフト解消））

- `archived/2026-12-04-292-sec-feedback-intranet-host-disclosure.md`（RICE 540（参考値）。公開フィードバック Issue から内部ホスト名の開示を除去（監査 VULN-001 / CWE-328）。無塩 FNV-1a の hashedHost を削除し、非公開ホストクラス（IP リテラル・単一ラベル・予約 suffix・末尾ドット連続・空ラベル）をタイトルと本文の両方で定数ラベル intranet に統一。実装コミット fc147d6（ブランチ 1203a 上・main 取込前）。feature-dev の 3 視点レビューで末尾ドット連続の漏洩を発見・修正、テスト 42 本と make check が緑、監査エクスプロイトの再実行は逆引き不成立（exit 1）。diff 確認のうえユーザーがコミット承認。CHANGELOG は v0.2.4 (2026-12-05) の Security 節に記載済み・リリース済み。serial 292 はアーカイブ済み 292-feat-site-redesign と重複したため、次回の採番は 293 から）

## 進行中からアーカイブ済み（2026-12-05・Bラウンド一括実装。pbi-cleanup の B 分類のうち実装可能 9 件を RICE 順に SDD で実装（PR #55 でマージ済み・merge commit 9431de2）。全タスクのタスクレビュー Approved・全体最終レビューは With fixes（コード欠陥なし・ドキュメント修正のみ）→ 修正済み (ceee113)。独立の全体再レビューも Approved（ブロッキング 0・指摘 S1〜S4 は修正済み 6a2c449 / 1548898）。`make check` 緑・`make eval` 3 passed（分類 pin 不変）・e2e-chrome 28 passed。PR #55 はユーザーがマージ済み）

- `archived/2026-11-21-247-refactor-drop-fill-session-facade.md`（順位 2。RICE 80。content-session facade 剥がし。実装 1b0e58e（14 ファイル。型は新設 src/content/fill-types.ts へ、src/content-session.ts 削除）。逸脱 2 件 (classifyWithReason 解散・SessionStart 削除) は正当と判定）
- `archived/2026-11-21-248-chore-messaging-open-options-hygiene.md`（順位 3。RICE 75。open-options の builder 経由化・decode 1 回化・deprecated alias 撤去。実装 74dbf97 + fix 1117eca（audit-clear も builder 経由に）。message-roundtrip テスト 4 件新設）
- `archived/2026-11-21-249-chore-review-convention-alignment.md`（順位 4。RICE 70。タスク ID・CONTEXT.md・コメント桁の規約整合。実装 1fcc86f + fix af684f4（src/ のタスク ID コメントを全掃除して残存 0・dispatch-kit 列挙との突合・折返し修繕）。テスト名のタスク ID 約 204 件はしきい値超過のためフォローアップ候補として記録）
- `archived/2026-11-21-250-chore-vocab-import-cycle-guard.md`（順位 5。RICE 55。語彙 module から classify-rules への import を .oxlintrc.json (error) で禁止（dispatch-kit を含める・語彙横断 import は許可）。実装 7ca79b9 + fix 3766582（実モジュール違反ケースと理由断言を追加））
- `archived/2026-11-21-251-refactor-bare-name-gate-unify.md`（順位 6。RICE 45。素名ゲート 3 件の空欄解釈を dispatch-kit の bareNameField に統一（tag/type 集合は各ゲートに残す判断）。実装 0450283）
- `archived/2026-11-21-252-refactor-run-spine-startrun.md`（順位 7。RICE 40。run() 起動段を src/content/start-run.ts に移設（遅延 URL 読みの意味論保持・gate→send 不変条件の統合テスト新設）。実装 495ad55 + fix c9e4615。スパイクで split 経路を裁定したため RunEnvDeps 縮小 (33→約10) と起動段分岐の単体テストは第 2 ラウンドへ引き継ぎ（PBI 台帳に記録）。make e2e-firefox は人間作業）
- `archived/2026-11-22-269-feat-person-child-guardian.md`（順位 4。RICE 40。人物分離。「旧 profiles は本人として移る」は Profile が role 鍵を保持しないため移行実装は不要と調査で判定し pin のみで閉鎖。実装 ec9dcd1（直前の fix 波で落ちていた型検査をテストのみで修復）+ 6bede62（storage→plan の pin 2 件））
- `archived/2026-11-22-270-feat-cascade-select-fill.md`（順位 5。RICE 30。親子 select の連動注入（有界待ち 10 秒・特殊コード除外・undo 復元・adachi 統合 pin）。実装 156d716 + fix 16b5d80。CHANGELOG と README は ceee113 で記載済み。実ブラウザ JSF 連動の E2E は人間作業）
- `archived/2026-11-21-261-chore-settings-store-typed-error.md`（順位 3。RICE 14。settings-store の型付きエラーモード。呼び出し側が素 catch（原因分岐なし）で型付きエラーの読み手が存在しないため (b) 判断記録を採用し、KvSpec 非適合理由を WHY コメントで固定。実装 0dbf5d1 + fix 997563e）

## 進行中からアーカイブ済み（2026-12-03・サイトリデザイン。台帳登録漏れのまま設計・実装・リリースまで完遂したため、インデックス登録とアーカイブを同時に実施（ドリフト解消））

- `archived/2026-12-02-292-feat-site-redesign.md`（RICE 32。ドキュメントサイトを「帳票の紙 × 朱印」でリデザイン（eyebrow 廃止・製品ステージ新設・罫線構成化・CSS 全面書き直し）。実装コミット 9bad28b / 39e83ff / 55d081e / 5bba998 / 3995409 / ff4dc7f / 7865e79、PR #53 で main 取込。タスク単位レビュー ×5 と最終ブランチレビュー（Ready to merge）で承認。CHANGELOG は 0.2.3 節。リリースは PR #54（0ca5ce0）+ タグ v0.2.3、GitHub Release 公開とストア 3 社への提出は run 46764795532 で完了（2026-12-02））

## 進行中からアーカイブ済み（2026-11-27・リリースjob分離。v0.2.0 の実リリースに続き CI dry-run と environment 承認が完了し DoD 全項目閉鎖）

- `archived/2026-11-24-274-sec-release-job-split.md`（順位 3。RICE 480。1.0 必須。release の build と submit の分離。実装コミット 4a62198、Release 作成の修正は PR #43。dry-run（2026-11-27 run 45914952243）は build が承認なしで success、submit は environment 承認後に `sha256sum -c` 3 zip OK・`publish-extension --dry-run` のみ・Release 未作成で通過。CHANGELOG は CI 内部変更のため未記載、運用手順は docs/release.md）

## 進行中からアーカイブ済み（2026-11-27・郵便番号補助の全国化。日本郵便のサイト再構築で旧配布パス（`/zipcode/dl/`）が恒久 404 になったため生成経路を新パスの都道府県別 47 ファイルに切り替え、実データ取込まで完了（各タスクレビュー Approved・`make check-all` 緑。実装は PR #45 で main 取込済み）

- `archived/2026-11-24-286-feat-zip-dict-nationwide.md`（順位 12。RICE 16。郵便番号補助の全国化。日本郵便の都道府県別 47 ファイルから全国表を生成（124841 行 → 678 範囲。複数都道府県またがりの 22 prefix は除外し該当欄は警告のまま）し BDD 2 シナリオを自動テストで合格。実装コミット 0494e39 / 8d3eb3e / 8d2ac40 / 74e4a6b / 72f63fc / 446b42c。旧 URL の誤記訂正記録（遮断→配布終了→移動）と 5 Whys は PBI 本文と `.superpowers/sdd/whywhy-ken-all-retirement.md`）

## 進行中からアーカイブ済み（2026-11-27・GAラウンドの実装済み 8 件を DoD 確認で閉鎖。実装は PR #36 / #42 / #44 で main 取込済み。各 PBI のタスクレビュー Approved を最終ゲートとして兼用し、GitHub PR での approve はユーザー作業）

- `archived/2026-11-24-275-sec-security-policy.md`（順位 1。RICE 1000。SECURITY.md と非公開の報告窓口。private vulnerability reporting は有効化済み、ログアウト時のフォーム到達も 2026-11-27 に確認）
- `archived/2026-11-24-277-sec-dependency-monitoring.md`（順位 2。RICE 533。Dependabot と npm audit。Dependabot の Actions 更新 PR #37〜#41 が本番で作成・マージされ、初回実行の確認も完了）
- `archived/2026-11-24-281-sec-manifest-guard.md`（順位 4。RICE 400。権限と CSP の機械検査。残っていた外部 URL の `import(` 検査と空走査 assert を 2026-11-27 に実装（赤確認込み））
- `archived/2026-11-24-276-sec-pre-ga-vuln-rescan.md`（順位 6。RICE 160。統合後の再スキャン。新規指摘 0 件、要約は CHANGELOG 0.2.0 節の Security）
- `archived/2026-11-24-283-feat-storage-compat-contract.md`（順位 7。RICE 320。保存形式の版番号と互換性。版ずれ表示と未知項目保持を含む）
- `archived/2026-11-24-280-sec-threat-model-doc.md`（順位 8。RICE 120。脅威モデル（docs/superpowers/specs/2026-11-24-threat-model.md）と端末保存データの明示）
- `archived/2026-11-24-284-feat-data-loss-guard.md`（順位 9。RICE 100。バックアップの導線。Firefox 実機 E2E は Task 16 の 25/25 で確認済み）
- `archived/2026-11-24-278-sec-release-provenance.md`（順位 10。RICE 80。SHA256SUMS と来歴証明。v0.2.0 の attestation 検証は exit 0）

## 進行中からアーカイブ済み（2026-11-24・272/273 を PR #36 でマージ済み。台帳の「アーカイブはマージ後」条件が満たされた）

- `archived/2026-11-23-272-feat-emergency-contact-tel.md`（実装済み・レビュー済み（最終レビュー Ready to merge: Yes）。PR #36 で main にマージ。実装コミット 3f9225a / ba1bdc8 / c245c18 / 056fecc。PR #36 の CI（check）が緑。`make eval` は PR の CI 対象外のため未確認）
- `archived/2026-11-23-273-feat-combo-search-parking.md`（実装済み。PR #36 で main にマージ。実装コミット e12b661 / 9adc3fe / fbc007d / 19c6093。PR #36 の CI（check）が緑。`make eval` は PR の CI 対象外のため未確認）

## 進行中（2026-11-22・足立と人物分離の6件。ラウンド台帳に順位とRICEと依存を記録。1.0 後。2026-11-24 ユーザー決定）

- `2026-11-22-00-backlog-adachi-person-round.md`（ラウンド台帳。足立対応と児童と保護者の人物分離の6件を個別PBI化。依存は採点より優先し266を先頭にした。266/267/268/271 は2026-12-07の監査で完遂・アーカイブ済み）

## 進行中（2026-11-21・checking-team + アーキテクチャ発見の PBI 化。ラウンド台帳にインベントリ・RICE・受容判断を記録。1.0 後。2026-11-24 ユーザー決定）

- `2026-11-21-00-backlog-checking-arch-round.md`（ラウンド台帳。checking-team 2026-11-21 (95/100・Medium 5 件は同ラウンドで修正済み) とアーキテクチャレビュー 2026-11-20 の発見 13 件を個別 PBI 化 (246-258)。受容判断 2 件は台帳のみに記録）
- `2026-11-21-253-refactor-dismiss-flow-extract.md`（順位 8。RICE 35。除外クイック登録配線の dismiss-flow 抽出。アーキ候補 3。着手条件（次の除外系 PBI 起票）未到来のため残置継続。2026-11-21 以降の除外系起票なしを 2026-12-08 に確認。254/255/256/257/258 は完遂・アーカイブ済み（上の節））
- `2026-11-21-258-refactor-refine-dropped-measure.md`（順位 13。RICE 15。refineDropped 計測源を dropped 数に寄せる）

## 進行中（2026-11-21・DRY/KISS 調査ラウンド。ラウンド台帳にインベントリ・受容判断を記録。1.0 後。2026-11-24 ユーザー決定）

- `2026-11-21-01-backlog-drykiss-round.md`（ラウンド台帳。コード全体の DRY/KISS 調査 (2026-11-21) の発見 6 件を個別 PBI 化。K3 (mountButton) は既存候補棚継続、K4 (classifyField) は受容判断、K5 (buildPlan) は条件未到来として台帳に記録。259/260/263/264 は完遂・アーカイブ済み）
- `2026-11-21-262-refactor-dismiss-dialog-decompose.md`（順位 4。RICE 14・着手条件発火型。showDismissDialog の 4 責務分解 ― 253 発火時（次の除外系 PBI 起票時）に同時着手。2026-11-21 以降の除外系起票なしを 2026-12-08 に確認済み）

## 進行中からアーカイブ済み（2026-11-22・PBI-265 dark確認のe2e自動化を実装・アーカイブ）

- `archived/2026-11-22-265-chore-e2e-dark-colorscheme.md`（PBI-209 の手動 1-3 を OS 切替なしの e2e dark セッションで自動化 ― Firefox pref 0 = dark を実描画確認、Chrome は flag が実ブラウザで無効のため BiDi media override にフォールバック (PBI 認可)。closed-shadow seam 経由の computed color assert + WCAG AA コントラスト計算 (パネル 12.7:1 / バナー 9.7:1)。SDD 2 タスク、両レビュー Approved + Ready to merge: Yes。make check 3202 passed + make eval 3 passed。後続候補: Chrome の light flag も無効な既存潜在穴の BiDi mirror。GitHub PR での approve はユーザー作業）

## 進行中からアーカイブ済み（2026-11-22・DRY/KISS ラウンドの先頭 PBI-259 を実装・アーカイブ）

- `archived/2026-11-21-259-refactor-is-record-shared-guard.md`（順位 1。RICE 95。単一タスクラウンド (5741b97) で実装 ― isRecord 5 重定義を core/types.ts の isRecordValue に統合、ローカル定義 0 件 (明示許容の別名 2 行)。タスクレビューを最終ゲートとして兼用 (Approved + Ready to merge: Yes)。make check 3190 passed + make eval 3 passed。GitHub PR での approve はユーザー作業）
- `archived/2026-11-21-260-refactor-save-side-persist-helper.md`（順位 2。RICE 38。単一タスクラウンド (415e285) で実装 ― save-side.ts の同形保存失敗処理 2 箇所を persistWithUiError に統合、完了判定 grep = 1。タスクレビューを最終ゲートとして兼用 (Approved + Ready to merge: Yes)。make check 3186 passed + make eval 3 passed。受容: save-side.ts:195 の 112 文字行 (次回触る際に折返し)。GitHub PR での approve はユーザー作業）

## 進行中からアーカイブ済み（2026-11-21・pbi-cleanup。209をアーカイブしINDEX未載のラウンド台帳7件を記載（ドリフト修正））

- `archived/2026-11-21-246-refactor-messages-vocab-split.md`（順位 1。RICE 85。SDD 3 タスクで実装 (ed7ddd0 / e3de4de / 2f634d5)・タスクレビュー 3 件 Approved・全ブランチ最終レビュー With fixes → 修正波再レビュー後残余 1 トークンを解消 (d9208ec / f2627dc)。messages.ts を wire codec に戻す (失敗語彙 → core/classifier-failures 新設・META_CLIP_LENGTH → llm/prompt・export 実測 31)。make check 緑 + make eval 3 passed。GitHub PR での approve はユーザー作業）

- `archived/2026-10-31-209-feat-dark-mode.md`（実装済み（7637081・レビュー承認・CHANGELOG に dark モード自動追従を記載）。src 無変更をコード確認済み。手動 1-3（OS ダーク切替の実機確認）は 2026-11-22 に e2e で自動化され（PBI-265）、残 2 チェック閉鎖 ― 実装・レビュー・確認完了のため台帳からアーカイブ）
- 台帳整理（ドリフト修正）: INDEX 未載だったラウンド台帳 7 件を記載（子 PBI は全件アーカイブ済み・ラウンド完結。台帳ファイル自体は pbi/ 直下に保持）:
  - `2026-10-20-00-backlog-holistic-round2.md`（大局レビューラウンド2台帳。子 PBI 111-114 アーカイブ済み・0.1.21 収録）
  - `2026-10-21-00-backlog-todo-not-todo.md`（todo-not-todo TODO 化ラウンド台帳。子 PBI 115-123 アーカイブ済み。NOT-TODO 12 項目の政策として各 PBI・コードコメントに反映済み）
  - `2026-10-22-00-backlog-jushoai-weakness-round.md`（弱み分析ラウンド台帳。子 PBI 124-128・130 アーカイブ済み、129 のみ着手条件付き残置）
  - `2026-10-23-00-backlog-deep-dive-round2.md`（深掘り第2ラウンド台帳。子 PBI 131-143 アーカイブ済み）
  - `2026-10-23-00-backlog-newfeat-round.md`（新機能ラウンド台帳。同上）
  - `2026-10-23-00-backlog-review2-round.md`（レビュー第2ラウンド台帳。同上）
  - `2026-10-29-00-backlog.md`（2026-10-29 ラウンド台帳。子 PBI 161-167 アーカイブ済み）

## 進行中からアーカイブ済み（2026-11-20・台帳棚卸しで131件処理。残りはB3件・C4件＋ラウンド台帳）

全件オールチェック済み（DoD更新なし）。証拠は各PBIの実装記録と下記コミット。`make check` green（189ファイル・3184 passed＋期待失敗1・サイト24・web-ext誤り0）を確認後に移送。

- `archived/2026-10-16-100-fix-settings-save-robustness.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-101-fix-provider-resilience.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-102-sec-egress-toctou.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-103-refactor-outcome-module.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-104-refactor-kana-vocabulary.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-105-fix-pattern-clip.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-106-refactor-panel-args.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-107-refactor-display-decision.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-108-refactor-auth-block.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-109-refactor-splitby-table.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-110-refactor-save-pipeline.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-82-feat-fill-outcome-visibility.md`（実装済み（0e88a0a）・E2E実ブラウザ確認済み）
- `archived/2026-10-16-83-feat-badge-aria-live.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-84-refactor-kana-memoize.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-85-chore-literals-ownership-note.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-88-refactor-fill-last-categories.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-89-feat-test-cooldown.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-90-refactor-session-storage-decouple.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-91-refactor-resolve-kana-return.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-94-fix-fill-banner-false-positive.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-95-fix-panel-dialog-labelling.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-96-fix-kana-nearby-misattribution.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-97-fix-fill-robustness.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-98-fix-panel-focus-lifecycle.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-16-99-fix-apply-persist-skew.md`（実装済み（679de0f）・レビュー完了）
- `archived/2026-10-18-01-fix-preview-select-label.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-02-fix-button-istrusted.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-03-fix-analyze-lowconf-keep.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-04-fix-audit-pageurl-min.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-05-fix-radio-llm-filter.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-06-docs-consent-gate.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-07-refactor-nfkc-once.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-08-fix-banner-persist.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-09-fix-split-dup-inject.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-10-feat-plan-no-value-warn.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-11-refactor-fieldmeta-novalue.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-12-fix-address-block-scope.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-13-fix-offline-early-return.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-14-fix-keystore-transient.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-15-fix-dialog-focus-trap.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-16-fix-popup-heading.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-17-fix-feedback-host-exposure.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-18-fix-permission-origin-rollback.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-19-refactor-failure-text-single.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-20-fix-gender-regex-boundary.md`（実装済み（7eeb481）・レビュー完了）
- `archived/2026-10-18-21-refactor-scan-prefilter.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-22-chore-make-check-once.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-23-fix-storage-save-guard.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-24-fix-addurl-timeout.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-25-feat-truncation-signal.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-26-feat-busy-announce.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-27-chore-rule-audit-trace.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-28-refactor-ownlegend-helper.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-29-chore-coerce-warn.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-30-chore-bind-direct.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-31-refactor-content-split.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-32-feat-firefox-builtin-notice.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-33-feat-chunk-abort.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-34-docs-message-versioning.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-35-fix-migrate-id.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-36-chore-addurl-check.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-37-chore-base64-chunk.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-38-docs-i18n-policy.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-39-refactor-options-dom-unify.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-40-chore-nonnull-assertions.md`（実装済み（855040d）・レビュー完了）
- `archived/2026-10-18-41-refactor-radio-policy-owner.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-18-42-refactor-attempt-seam.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-18-43-refactor-transfer-contract.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-18-44-refactor-pipeline-entry.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-18-45-refactor-session-apply.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-18-46-refactor-wire-codec.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-18-47-backlog-failure-table-keep.md`（対応不要の判断記録（b78a791・レビュー完了・実装なし・維持条件は既存テストで保護））
- `archived/2026-10-19-48-refactor-seam-classify-contract.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-19-49-refactor-capped-arity.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-19-50-refactor-pipeline-single-source.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-19-51-chore-deprecate-wire-aliases.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-19-52-docs-excluded-reason-ac.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-19-53-chore-transfer-contract-note.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-19-54-refactor-ai-classify-builder.md`（実装済み（b78a791）・レビュー完了）
- `archived/2026-10-19-55-feat-partial-report.md`（実装済み（0c1d9c4）・レビュー完了）
- `archived/2026-10-19-56-fix-result-focus.md`（実装済み（0c1d9c4）・レビュー完了）
- `archived/2026-10-19-57-chore-readonly-byresult.md`（実装済み（0c1d9c4）・レビュー完了）
- `archived/2026-10-19-58-refactor-result-labels.md`（実装済み（0c1d9c4）・レビュー完了）
- `archived/2026-10-19-59-chore-setrows-guard.md`（実装済み（0c1d9c4）・レビュー完了）
- `archived/2026-10-19-60-test-report-clickthrough.md`（実装済み（0c1d9c4）・レビュー完了）
- `archived/2026-10-19-61-chore-result-label-helper.md`（実装済み（8ee8c19）・レビュー完了）
- `archived/2026-10-19-62-refactor-status-text-table.md`（実装済み（8ee8c19）・レビュー完了）
- `archived/2026-10-19-63-refactor-public-url-brand.md`（実装済み（8ee8c19）・レビュー完了）
- `archived/2026-10-19-64-refactor-preview-binding.md`（実装済み（8ee8c19）・レビュー完了）
- `archived/2026-10-20-111-chore-drop-compat-aliases.md`（実装済み（0.1.21収録・2581928でDoD反映））
- `archived/2026-10-20-112-refactor-preview-test-helpers.md`（実装済み（0.1.21収録・2581928でDoD反映））
- `archived/2026-10-20-113-refactor-message-contract-split.md`（実装済み（0.1.21収録・2581928でDoD反映））
- `archived/2026-10-20-114-refactor-prompt-module-extract.md`（実装済み（0.1.21収録・2581928でDoD反映））
- `archived/2026-10-23-131-fix-chunk-refine.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-132-feat-fill-undo.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-133-feat-kana-romaji-assist.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-134-feat-pinned-sites.md`（PBI-128実装でカバレッジ済み（コード変更なし・f91d8e5でDoD反映））
- `archived/2026-10-23-135-docs-english-help-minimum.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-136-chore-eval-harness.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-137-feat-single-field-fill.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-138-feat-domain-field-mapping.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-139-feat-date-full-support.md`（先行PBI実装済みの記録（コード変更なし・f91d8e5でDoD反映））
- `archived/2026-10-23-140-docs-out-of-scope.md`（実装済み（de9dc28・README対象外節））
- `archived/2026-10-23-141-feat-profile-autoswitch.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-142-feat-wizard-carryover.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-143-feat-compatibility-checker.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-144-feat-guest-profile.md`（実装済み（f91d8e5でDoD反映））
- `archived/2026-10-23-145-fix-egress-llm-skip-taught.md`（実装済み（cf0a5dcでDoD反映））
- `archived/2026-10-23-146-fix-digest-separator.md`（実装済み（cf0a5dcでDoD反映））
- `archived/2026-10-23-147-fix-import-stray-card.md`（実装済み（cf0a5dcでDoD反映））
- `archived/2026-10-23-148-docs-cross-tab-limit.md`（実装済み（7eba29b・3ストアに既知限界コメント））
- `archived/2026-10-23-149-chore-fill-one-format.md`（実装済み（17fb47a・1行2文整形））
- `archived/2026-10-24-150-refactor-pipeline-kana.md`（実装済み（d0d0c9d・cdf84c2で指摘対応））
- `archived/2026-10-24-151-refactor-options-notice.md`（実装済み（fa248d3・cdf84c2で指摘対応））
- `archived/2026-10-24-152-refactor-banner-kind.md`（実装済み（0cb8969・cdf84c2で指摘対応））
- `archived/2026-10-24-153-refactor-store-module.md`（実装済み（77c6006・cdf84c2で指摘対応））
- `archived/2026-10-24-154-refactor-egress-pending-split.md`（実装済み（6cb8ce0・cdf84c2で指摘対応））
- `archived/2026-10-24-155-refactor-confirm-dialog.md`（実装済み（342e34b・cdf84c2で指摘対応））
- `archived/2026-10-24-156-refactor-tab-dispatch.md`（実装済み（9a451f2・cdf84c2で指摘対応））
- `archived/2026-10-24-157-refactor-preview-row-seam.md`（実装済み（d4bba0d・cdf84c2で指摘対応））
- `archived/2026-10-24-158-backlog-field-catalog.md`（実装済み（3118e68・cdf84c2で指摘対応））
- `archived/2026-10-24-159-backlog-flow-state-batch.md`（実装済み（343f7f4・cdf84c2で指摘対応））
- `archived/2026-10-26-160-feat-company-name-kana.md`（実装済み（e4d9f7d・0.1.27収録））
- `archived/2026-10-30-203-feat-forum-form-fill.md`（実装済み（5d10972・aaf98fdでDoD確定・0.1.30収録））
- `archived/2026-10-31-208-feat-samples-corpus-growth.md`（実装済み（07ccea5・0.1.30収録））
- `archived/2026-10-31-210-feat-pattern-violation-warning.md`（実装済み（a12bbe9・0.1.30収録））
- `archived/2026-10-31-211-feat-corpus-radio-restore.md`（実装済み（a12bbe9・0.1.30収録））
- `archived/2026-10-31-212-feat-english-form-vocabulary.md`（実装済み（a12bbe9・0.1.30収録））
- `archived/2026-11-13-223-feat-forms-dept-jobtitle.md`（実装済み（be9f3bb・0.1.33収録））
- `archived/2026-11-14-227-feat-banner-dismiss.md`（実装済み（2c0e2ce・0.1.34収録））
- `archived/2026-11-14-228-feat-exclusion-quick-register.md`（実装済み（2c0e2ce・0.1.34収録））

## 進行中からアーカイブ済み（2026-11-19・PBI-245をPR #29でマージ済み。台帳の進行中はゼロ）

- `archived/2026-11-19-245-chore-review-followups.md`（実装済み（4439d82）・タスクレビュー Approved（spec ✅、Minor 2 件は PBI に記録）。checking-teamラウンド最終レビューのフォローアップ4項目: officeLegendEligible 集約・等価 fixture 3 面・タスク ID コメント除去と運用明文化・チャンク予算の pin 補強。RICE 48）

## 進行中からアーカイブ済み（2026-11-19・checking-teamラウンド完了で15件処理（ラウンド台帳含む）。全件PR #28でマージ・0.1.38でリリース済み。レビュー報告: plans/2026-11-18-0530-review-main-v0.1.29.md）

- `archived/2026-11-18-00-backlog-checking-team-round.md`（ラウンド台帳。Wave 3不実施・dismiss-dialog統合維持・core/analyze.ts移転見送りの判断と最終レビュー結果を記録。フォローアップはPBI-245へ引き継ぎ）
- `archived/2026-11-18-231-chore-eval-pin-generator.md`（順位 1。RICE 95。実装済み（5b2a191）・タスクレビュー Approved（spec ✅、Minor 4 件は PBI に記録）。pin表更新の機械化。DX Advocate）
- `archived/2026-11-18-232-refactor-company-vocabulary-single.md`（順位 2。RICE 90。実装済み（35efb03）・タスクレビュー Approved（spec ✅、Minor 2 件は PBI に記録・officeLegendEligible の集約は PBI-245 へ）。classify-rulesの会社語彙一本化。Maintainability）
- `archived/2026-11-18-233-fix-mail-word-boundary.md`（順位 3。RICE 68。実装済み（0a21525）・タスクレビュー Approved（spec ✅、Minor 3 件は PBI に記録）。isEmailByNameのmail部分一致締め直し。Domain Logic）
- `archived/2026-11-18-234-fix-register-autoclose-race.md`（順位 4。RICE 54。実装済み（6513446）・タスクレビュー Approved（spec ✅、Minor 2 件は PBI に記録）。登録処理中の自動クローズ競合。Red Team+UI統合）
- `archived/2026-11-18-235-docs-warn-pattern-note.md`（順位 5。RICE 50。実装済み（f3d2d6e）・タスクレビュー Approved（spec ✅、Minor 1 件は PBI に記録）。ガイド注記表にwarn-pattern行。Documentation）
- `archived/2026-11-18-236-chore-lockfile-mirror-doc.md`（順位 6。RICE 45。実装済み（214d803）・タスクレビュー Approved（spec ✅、Important 2 件はコントローラ処置済み 4089308・130cc81）。lockfileミラー前提の文書化。Supply Chain）
- `archived/2026-11-18-237-fix-dialog-a11y.md`（順位 7。RICE 41・レビュー唯一のHigh。実装済み（bf29536〜67106f2）・タスクレビュー Approved（spec ✅・実装者の 2 判断を承認、Minor 3 件は PBI に記録）。非表示・クイック登録ダイアログのa11y。Accessibility）
- `archived/2026-11-18-238-fix-dismiss-dialog-dark-token.md`（順位 8。RICE 38。実装済み（a926a29）・タスクレビュー Approved（spec ✅、Minor 3 件は PBI に記録）。dismiss-dialogをテーマトークンへ。Maintainability）
- `archived/2026-11-18-239-fix-exclusion-path-boundary.md`（順位 9。RICE 36。実装済み（24d704a）・タスクレビュー Approved（spec ✅、Minor 4 件は PBI に記録）。isExcludedUrlのパス境界。Red Team）
- `archived/2026-11-18-240-fix-chunk-total-timeout.md`（順位 10。RICE 36。実装済み（15f4799）・タスクレビュー Approved（spec ✅、Minor 4 件は PBI に記録・pin補強は PBI-245 へ）。チャンク実行のrun合計タイムアウト予算復元。Blue Team+Tuning統合）
- `archived/2026-11-18-241-fix-exclusion-writer-race.md`（順位 11。RICE 34。実装済み（47cb8de）・タスクレビュー Approved（spec ✅、Minor 5 件は PBI に記録・残存競合窓 2 件は CAS 不使用の設計限界として明記）。除外リストの複数ライター競合。Red Team+DataIntegrity統合）
- `archived/2026-11-18-242-docs-banner-register-flow.md`（順位 12。RICE 20。実装済み（fdb93f0 + 修正 87f1ef5）・初回レビュー Approved（Important 1 件）→ 修正後 再レビュー Approved（Minor 2 件は PBI に記録）。バナーX→クイック登録フローの文書化。Docs+Compliance統合）
- `archived/2026-11-18-243-fix-pattern-redos-fallopen.md`（順位 13。RICE 16。実装済み（c814ce2 + 修正 5f515bb）・初回レビュー Needs fixes → 再レビュー Approved（spec ✅、Minor 2 件は PBI に記録・最悪値表記は修正波で解消）。pattern属性ReDoSのfall-open化。Blue Team）
- `archived/2026-11-18-244-feat-exclusion-undo-hint.md`（順位 14。RICE 16。実装済み（572cb7b + 43f5b92 + 修正 a968c97〜d982b3d）・初回レビュー Approved（Important 1 件）→ 修正後 再レビュー Approved（残指摘なし）。永続登録の解除導線。Ethics）

## 進行中からアーカイブ済み（2026-11-17・台帳棚卸しで9件処理。204はCI締めを実測、224-230はPR #25でマージ・0.1.36でリリース済み）

- `archived/2026-10-31-204-fix-e2e-driver-stability.md`（実装済み（PR #20）・レビュー承認・Minor 4件。CHROME_BIN/CHROMEDRIVER_BIN 上書き・版数 preflight の fail-fast・SE_CACHE_PATH リポローカル化・初回ガイドの横取り対策。CI で chrome/firefox/check 全 success を実測）
- `archived/2026-10-31-205-fix-privacy-article-dns-rebinding.md`（実装済み・レビュー承認（2026-10-31、review-5ff42cb..714d108）。記事に DNS rebinding 注意書きの1文。BDD 自動テスト化は1文の docs-only 変更のため断念し検証手順でパス（206 と同じ扱い））
- `archived/2026-10-31-206-fix-privacy-article-audit-retention.md`（実装済み・レビュー承認（同上）。記事に監査ログの7日間保持を1文。docs-charset チェックと privacy.md:60 との文言照合でパス）
- `archived/2026-11-09-217-chore-jsdom-major.md`（実装済み（3fa4673、PR #22 でマージ）・レビュー完了。jsdom 31.0.0 に major 更新。CSS 展開差の2テストを根拠づけて pin 更新、make check green）
- `archived/2026-11-14-224-fix-search-box-exclusion.md`（実装済み（a7547eb）・レビュー承認。PR #25 で main マージ・0.1.36 でリリース。検索窓系 name（q/query/keyword/kw/s）の送付除外）
- `archived/2026-11-14-225-fix-name-company-classification.md`（実装済み（a7547eb）・レビュー承認。PR #25 で main マージ・0.1.36 でリリース。name=company のラベルなし会社名欄の分類）
- `archived/2026-11-14-226-fix-fax-field-handling.md`（実装済み（a7547eb）・レビュー承認。PR #25 で main マージ・0.1.36 でリリース。FAX番号欄の扱い整理）
- `archived/2026-11-14-229-fix-name-email-classification.md`（旧227から改番。実装済み（a7547eb、表記統一 9d59d9f）・レビュー承認。PR #25 で main マージ・0.1.36 でリリース。name属性のemail読み。kasadera救済）
- `archived/2026-11-15-230-feat-samples-311-corpus.md`（実装済み（2af8930）・レビュー承認。PR #25 で main マージ・0.1.36 でリリース。samples 190件追加・14件削除・pin更新）

## 進行中からアーカイブ済み（2026-11-10・autonomous-task-closerで6件処理・`make check` green）

- `archived/2026-10-31-207-feat-pr-template.md`（静的レビュー承認。4節・指針・CP932・無変更を確認。残す `[ ]` は目視のみ（push後ユーザー作業）とBDD自動テスト化の断念記録）
- `archived/2026-11-10-218-refactor-planner-value-table.md`（実装済み・レビュー承認・Minor 5件追跡。planner 値解決の表化。41行表・黄金テスト・旧新対応表）
- `archived/2026-11-10-219-refactor-refine-separation.md`（実装済み・レビュー承認。dropLeftovers/narrowAddress 切出し、split→leftover→narrow 順序固定）
- `archived/2026-11-10-220-refactor-options-footer-blank.md`（実装済み・再レビュー承認。footer 一本化＋blank 分岐の型化。prefecture 仕様統一は別途ユーザー判断）
- `archived/2026-11-10-221-refactor-run-env-extract.md`（実装済み・再レビュー承認。buildRunEnv 抽出＋遅延読み復元。等価テスト6件）
- `archived/2026-11-10-222-docs-limit-vocabulary-map.md`（実装済み・自己レビュー。scan-limits.ts に上限一覧集約。挙動不変）

## 進行中（2026-10-31・普及強化後の残る領域。9候補を調査 → RICE 採点、6件をPBI化 + なぜなぜ分析の合意で210を起票、残った台帳を一括処置して211-213を起票。211-212を実装・レビュー済み。アーキテクチャレビューの発見5件のなぜなぜ分析（30本×3立場）→RICE採点で214-216を起票し、213-216は2026-11-01に実装・レビュー・アーカイブ済み。204-206・217・224-230は2026-11-17に、209は2026-11-21にアーカイブ済み）

- `2026-10-31-00-backlog-next-cycle.md`（ラウンド台帳。やらないこと宣言: ショートカット起動・CSV入出力・キーボード操作。実装済み3件は除外: コンテキストメニュー=PBI-137、プレビュープロファイル切替=2026-10-05 profiles 設計、CI E2E 組み込み=9194c00）

## 進行中からアーカイブ済み（2026-11-01・subagent-drivenで4件実装・レビュー済み・`make check` green。コードレビューはreviewerサブエージェントで完了）

- `archived/2026-10-31-213-feat-novalidate-pattern-handling.md`（実装済み（bbac5f7・レビュー承認・B 採択: 構造ゲートのまま・pin 拡充込み、なぜなぜ分析 30 本・203 段と調査報告の材料でユーザー確定）。novalidate 時の pattern 検査の扱い。PBI-210 review 由来）
- `archived/2026-11-01-214-fix-changelog-unreleased-backfill.md`（実装済み（aac1f99・レビュー承認）。204〜210 の変更を CHANGELOG Unreleased に遡及記録（Added 4・Changed 1・Fixed 2、PBI-203 語彙 5d10972 込み）。0.1.30 のタグ項目（AC 9 の 1 項目）は 0.1.30 リリースラウンドで確定。アーキテクチャ発見 10・開発運用 Top 1）
- `archived/2026-11-01-215-feat-per-fixture-pin-table.md`（実装済み（1c838ad・レビュー承認・red 先行 2 面確認）。corpus.eval.ts の集計 pin を fixture 単位の指標表（27 行）に変え、世代コメント考古学（6 世代）を表の差分に置き換える。アーキテクチャ発見 3a/3b・保守担当者 Top 1）
- `archived/2026-11-01-216-feat-corpus-ledger-module.md`（実装済み（22433af・レビュー承認・追従変更 2 件承認）。sample corpus の台帳を tests/corpus.ts の 1 module に束ね、add-fixture tooling の regex 機械編集を interface 消費に変える。アーキテクチャ発見 2a/2b・開発運用 Top 2）

## 進行中からアーカイブ済み（archラウンド5・2026-10-30に12件実装・検証済み。コードレビューはユーザー作業）

- `archived/2026-10-30-00-backlog-arch-round5.md`は進行中（残置1件の202が紐づくため未アーカイブ）。ラウンド4適用後の新規摩擦13候補のPBI化・RICE順位確定
- `archived/2026-10-30-190-refactor-decode-table.md`（順位 1。decodeをREQUEST_WIRE_KEYS表駆動に。cc4e93e）
- `archived/2026-10-30-191-refactor-timed-call.md`（順位 2。有界非同期呼び出しをtimed-callに抽出。bd7282d）
- `archived/2026-10-30-192-refactor-registry-outcome.md`（順位 3。試行→応答の折り畳みをauthFailureに集約しtest()非対称を対応表化。86b233a）
- `archived/2026-10-30-193-refactor-chunk-run-owner.md`（順位 4。チャンク走をpipeline走に寄せtransportを有界1回の送信に。bd7282d）
- `archived/2026-10-30-194-refactor-trial-apply.md`（順位 5。with*トリオをwithTrialSample 1関数に統一。2fb0e2a）
- `archived/2026-10-30-195-fix-section-boot.md`（順位 6。list sectionのboot骨格をlist-bootに集約し読み込み失敗時に通知。40d98a8）
- `archived/2026-10-30-196-refactor-guide-nav-sync.md`（順位 7。ガイド同期トリガーをnav経由に一方向化。a2a5611）
- `archived/2026-10-30-197-refactor-kanakind-owner.md`（順位 8。kanaKind付与をresolveKanaに単一化。72a6c13）
- `archived/2026-10-30-198-refactor-legacy-wrap.md`（順位 9。withLegacyThrowFallbackをpipeline境界に単一化。217a0a2）
- `archived/2026-10-30-199-refactor-kana-evidence.md`（順位 10。カナ証拠判定をevidence moduleに集約。946ed08）
- `archived/2026-10-30-200-refactor-e2e-read-seam.md`（順位 11。closed-shadow読み取りseamとセレクタ辞書をharnessに集約。38603f8）
- `archived/2026-10-30-201-refactor-tab-scope-memory.md`（順位 12。タブスコープメモリをtab-scope 1所有者に集約。be4bf73）

ラウンド5進行中（残置）:
- `2026-10-30-202-backlog-tab-send-seam.md`（順位 13。Speculative・残置。次のタブ宛てアクション追加時に着手段階を確認。1.0 後。2026-11-24 ユーザー決定）
- `2026-10-30-00-backlog-arch-round5.md`（ラウンド台帳。202の残置判断が確定したらアーカイブ）

ラウンド5実施前の残務（autonomous-task-closerで実装・検証済み）:
- `archived/2026-10-29-168-feat-nav-count-badges.md`（前セッション断片。設定ナビに登録件数を表示。a2a5611）

## 進行中からアーカイブ済み（2026-10-30・autonomous-task-closerで実装・検証済み・`make check` green）

- `archived/2026-10-28-161-fix-options-save-split.md`（設定画面の保存分離。実装 commit 37504cc/0a2fbf0）
- `archived/2026-10-28-162-feat-firstime-sample-data.md`（初回サンプルデータ。実装 commit 5a12dbd/5c02907/bc49133）
- `archived/2026-10-28-163-fix-profile-delete-last.md`（最終プロファイル削除許可。実装 commit d13bf10）
- `archived/2026-10-29-164-feat-e2e-options-save-trial.md`（E2E 3件追加。実装 commit fced0f6。e2e実行はユーザー作業）
- `archived/2026-10-29-165-feat-float-notice-layer.md`（float通知レイヤ。実装 commit 58e9743/9296bd6/9a2a871）
- `archived/2026-10-29-166-feat-float-guide-autosave.md`（ガイド即時保存。実装 commit 2195ce1）
- `archived/2026-10-29-167-feat-per-side-trial-guide.md`（片側trialガイド。実装 commit 614b648/f175bd0）

## 進行中からアーカイブ済み（2026-11-20・PBI-118をPR #31でマージ済み。AC 32 完了で進行中はゼロ）

- `archived/2026-10-21-118-feat-birthday-single-input.md`（PR #31 でマージ。誕生日語 1 欄型判定の拡張・type=date fixture・AC 32 完了）

## 進行中からアーカイブ済み（archラウンド4・2026-10-30に9件実装・検証済み。コードレビューはユーザー作業）

- `archived/2026-10-30-00-backlog-arch-round4.md`（ラウンド3適用後の新規摩擦9候補のPBI化・RICE順位確定。ラウンド完結）
- `archived/2026-10-30-181-refactor-shared-pass.md`（順位 1。b35e058）
- `archived/2026-10-30-182-refactor-trial-both-saveside.md`（順位 2。176c94c）
- `archived/2026-10-30-183-refactor-layers-table.md`（順位 3。60ea9c7）
- `archived/2026-10-30-184-refactor-save-handler-factory.md`（順位 4。3f3fac5）
- `archived/2026-10-30-185-refactor-send-set-unify.md`（順位 5。dd56f11）
- `archived/2026-10-30-186-refactor-entry-points-list.md`（順位 6。60ea9c7）
- `archived/2026-10-30-187-refactor-validator-split.md`（順位 7。dc40b3e）
- `archived/2026-10-30-188-refactor-adapter-seam.md`（順位 8。8163012）
- `archived/2026-10-30-189-refactor-float-shim.md`（順位 9。b067dbf）

## 進行中からアーカイブ済み（archラウンド3・2026-10-30に12件実装・検証済み。コードレビューはユーザー作業）

- `archived/2026-10-29-00-backlog-arch-round3.md`（アーキテクチャレビュー12候補のPBI化・RICE順位確定。ラウンド完結）
- `archived/2026-10-29-169-refactor-e2e-scenario-unification.md`（順位 1。46496a5）
- `archived/2026-10-29-170-refactor-guide-controller.md`（順位 2。dabc591）
- `archived/2026-10-29-171-refactor-save-side-deepen.md`（順位 3。615943f）
- `archived/2026-10-29-172-refactor-guide-validator.md`（順位 4。d7c46c6）
- `archived/2026-10-29-173-refactor-import-target-select.md`（順位 5。5d61040）
- `archived/2026-10-29-174-refactor-classify-pipeline.md`（順位 6。34c8378）
- `archived/2026-10-29-175-refactor-classify-transport.md`（順位 7。deadb5d）
- `archived/2026-10-29-176-refactor-notice-center.md`（順位 8。2c6562b）
- `archived/2026-10-29-177-refactor-shared-fetch-seam.md`（順位 9。bd0b4b8）
- `archived/2026-10-29-178-refactor-fill-flow.md`（順位 10。4b2bc30）
- `archived/2026-10-29-179-refactor-classify-once.md`（順位 11。d53901e）
- `archived/2026-10-29-180-refactor-video-lib-unify.md`（順位 12。12ebbe3）

## 進行中からアーカイブ済み（2026-10-27・autonomous-task-closerで実装・検証済み・`make check` green）

- `archived/2026-10-27-161-fix-float-button-placement.md`（順位 1。重ねない配置。0ed109c）
- `archived/2026-10-27-162-fix-float-button-translucency.md`（順位 2。背景だけ半透明。256d455）
- `archived/2026-10-27-163-feat-float-button-drag.md`（順位 3。手動ドラッグ移動。ef14cdb）

最終検証: `make check` exit 0（155 files / 1979 passed + 1 expected fail）＋実ブラウザ E2E 13/13 green（tests/e2e/chrome.e2e.ts、配置・ドラッグ・タッチ経路・半透明を含む）。コードレビュー完了（checking-team 2026-10-27・9レビュアー、指摘 High 1/Medium 11 はすべて修正済み・Low は記録のみ）。実機タッチの手触り確認のみユーザー作業（タッチ経路自体は E2E で実測）。

## 進行中（1021-1022ラウンド・残1件）

（115〜117・119〜128・130 はレビュー確認を経てアーカイブ済み。129 は着手条件未到来で backlog 残置）

- `2026-10-22-129-feat-dynamic-form-support.md`（実装なし。後描画追従は既存実装で担保、残る差分は残置判断を記録。1.0 後。2026-11-24 ユーザー決定）

## 進行中からアーカイブ済み（2026-11-24・PBI-282 Task 14。レビュー系ラウンド3件を閉鎖。pbi55 のみレビュー実施はユーザー決定どおり）

- `archived/2026-10-19-00-backlog-pbi55-round.md`（PBI-55レビュー指摘5件のPBI化・RICE順位確定・5件実装。Task 14 で実装済み差分をレビューし問題なしと判定。子 PBI 56-60 はアーカイブ済み、統合 0c1d9c4）
- `archived/2026-10-19-00-backlog-holistic-round.md`（大局レビュー4テーマのPBI化・RICE順位確定。レビュー実施なしで閉鎖（ユーザー決定）。内部整理のみで利用者向け挙動変更なし。子 PBI 61-64 は実装・アーカイブ済み、統合 8ee8c19）
- `archived/2026-10-24-00-backlog-arch-round2.md`（アーキテクチャレビュー10候補のPBI化・RICE順位確定。レビュー実施なしで閉鎖（ユーザー決定）。子 PBI 150-159 は実装・アーカイブ済み）

## 進行中（1018cレビューラウンド・実装済み・コードレビュー完了）

- `2026-10-19-00-backlog-review-round.md`（1018cコードレビュー指摘7件のPBI化・RICE順位確定・7件実装、`make check` green、b78a791で統合済み）

## 進行中（archラウンド・実装済み・コードレビュー完了）

- `2026-10-18-00-backlog-arch-round.md`（アーキテクチャレビュー7候補のPBI化・RICE順位確定・6件実装＋1件対応不要の判断記録、`make check` green、b78a791で統合済み）

## 進行中（1018aラウンド・実装済み・コードレビュー完了）

（1018aはPR #7でmainにマージ・v0.1.19リリース済み。本セッションの/code-reviewでApprove、Suggestions対応済み。2026-10-19にPR #7差分の再レビューでApprove、Criticalなし。レビュー箱チェック済み）

- `2026-10-18-00-backlog-1018a-round.md`（checking-team全21観点の指摘をPBI化・RICE順位確定・20件を個別PBI化・20件とも実装済み、`make check` green、7eeb481で統合済み）

## 進行中（実装済み・コードレビュー完了／E2E確認・レビュアー確認・意図的backlogを除く）

（2026-10-19に10-16期差分の再レビューでApprove、Criticalなし。82のE2E箱・85/88のレビュアー確認箱・92の意図的backlog箱は人間の作業のため残す）

- `2026-10-16-01-backlog-adversarial-round.md`（adversarialレビュー第7ラウンド残件9件のPBI化・RICE順位確定・9件とも実装済み、`make check` green）
- `2026-10-16-02-backlog-architecture-round.md`（アーキテクチャレビュー8候補のPBI化・RICE順位確定・8件とも実装済み、`make check` green）

- `2026-10-16-00-backlog-review6-round.md`（レビューレポート第6ラウンド残件12件のPBI化・RICE順位確定）

## 進行中からアーカイブ済み（2026-10-16・autonomous-task-closerで実装・検証済み・`make check` green）

- `archived/2026-10-16-86-refactor-item-type-move.md`（順位 5）
- `archived/2026-10-16-87-fix-prompt-trace-clip.md`（順位 6）
- `archived/2026-10-16-93-refactor-splitby-wrappers.md`（順位 12）

## 台帳

- `archived/2026-10-27-00-backlog-float-button-round.md`（アーカイブ済み）
- `archived/2026-10-11-06-backlog-run2-remediation-round.md`（アーカイブ済み）
- `archived/2026-10-11-03-backlog-egress-gate-round.md`（アーカイブ済み）
- `archived/2026-10-11-00-backlog-pages-update.md`（アーカイブ済み）
- `archived/2026-10-06-00-backlog-action-popup.md`（アーカイブ済み）
- `archived/2026-10-06-00-backlog-ai-analyze.md`（アーカイブ済み）
- `archived/2026-10-06-00-backlog-ai-audit-log.md`（アーカイブ済み）
- `archived/2026-10-06-00-backlog-holistic-improvement.md`（アーカイブ済み）
- `archived/2026-10-06-00-backlog-japanese-polish.md`（アーカイブ済み）
- `archived/2026-10-06-00-backlog-settings-navigation.md`（アーカイブ済み）

## アーカイブ一覧

| PBI | 完了コミット |
|---|---|
| 2026-10-13-56-backlog-review5-suggestions-round.md | ラウンド完結（順位 1〜9 をアーカイブ済み。`make check` 相当 green：typecheck・単体 1168 件・両ブラウザ build・manifest 検査・lint。実ブラウザ E2E は実行コンテキストの制約で未実行、通常ターミナルでの確認はユーザー作業） |
| 2026-10-14-70-backlog-holistic-round.md | ラウンド完結（順位 1〜5 をアーカイブ済み。`make check` green：typecheck・単体 1194 件・両ブラウザ build・manifest 検査・lint。実ブラウザ E2E（Chrome・Firefox）はユーザー実行で緑を確認（2026-10-15）） |
| 2026-10-14-75-backlog-type-round.md | ラウンド完結（順位 1〜4 をアーカイブ済み。`make check` green：typecheck・単体 1199 件・両ブラウザ build・manifest 検査・lint。実ブラウザ E2E（Chrome・Firefox）はユーザー実行で緑を確認（2026-10-15）） |
| 2026-10-15-81-backlog-arch-round2.md | ラウンド完結（順位 1〜5 をアーカイブ済み。`make check` green：typecheck・単体 1227 件・両ブラウザ build・manifest 検査・lint。実ブラウザ E2E（Chrome・Firefox）はユーザー実行で緑を確認（2026-10-15）） |
| 2026-10-13-57-feat-chrome-store-auto-submit.md | 実装コミット 3fdd6c9・64daa20・9a701e0、文書 docs/store-submit.md・docs/release.md。dry-run疎通・コードレビューはユーザー実施済み扱いで完結（2026-10-16確認） |
| 2026-10-13-58-feat-edge-firefox-store-auto-submit.md | 実装コミット 3fdd6c9（57と同梱）。同上条件で完結（2026-10-16確認） |
| 2026-10-15-76-refactor-geometry-visibility.md | 6b58900 refactor: 可視性・計測可能性の判定を geometry に集約（コードレビューはユーザー作業） |
| 2026-10-15-77-refactor-option-matcher.md | 118fa5f refactor: 選択肢解決を matchOption 単一入口に集約（コードレビューはユーザー作業） |
| 2026-10-15-78-refactor-fill-module.md | aa9e5b0 refactor: 注入の順序・guard・振分けを fillPlan に集約（コードレビューはユーザー作業） |
| 2026-10-15-79-refactor-panel-lifecycle.md | 7286da5 refactor: パネル lifecycle を mountPanel に集約（コードレビューはユーザー作業） |
| 2026-10-15-80-refactor-ai-readiness.md | 677d98f refactor: buildGuide に網羅性ガード（スコープ縮小。コードレビューはユーザー作業） |
| 2026-10-14-71-refactor-includes-literal.md | 9e52ede refactor: 定数配列の includes 判定を includesLiteral に集約（コードレビューはユーザー作業） |
| 2026-10-14-72-fix-storage-load-guard.md | 3bf2735 fix: storage 読込境界で誤型欄を既定値に落とす（コードレビューはユーザー作業） |
| 2026-10-14-73-refactor-request-exhaustiveness.md | f501f12 refactor: AiRequest switch に網羅性ガード（コードレビューはユーザー作業） |
| 2026-10-14-74-chore-type-premise-comments.md | 816d52c chore: 型前提の根拠コメント2件（コードレビューはユーザー作業） |
| 2026-10-14-65-refactor-failure-mapping.md | 5864f29 refactor: 失敗対応マッピングを mapFailure に一本化（コードレビューはユーザー作業） |
| 2026-10-14-66-refactor-split-groups.md | c40080a refactor: 分割グルーピングを単一骨格に統合（コードレビューはユーザー作業） |
| 2026-10-14-67-refactor-gateway-attempt.md | 8b61670 refactor: gateway 失敗理由を attempt 返り値に載せ替え（コードレビューはユーザー作業） |
| 2026-10-14-68-refactor-gateway-call.md | 9d49761 refactor: gateway 呼び出し定型を callBackground に一本化（コードレビューはユーザー作業） |
| 2026-10-14-69-refactor-options-render.md | 8d916b9 refactor: 設定画面の描画分割と上限集約（コードレビューはユーザー作業） |
| 2026-10-14-64-backlog-arch-review-round.md | ラウンド完結（順位 1〜5 をアーカイブ済み。`make check` green：typecheck・単体 1191 件・両ブラウザ build・manifest 検査・lint。実ブラウザ E2E（Chrome・Firefox）はユーザー実行で緑を確認（2026-10-15）） |
| 2026-10-14-59-refactor-kana-module.md | bfda8b9 refactor: かな判定を core/kana に集約（コードレビューはユーザー作業） |
| 2026-10-14-60-refactor-fill-session.md | e9ffbf5 refactor: Fill Session 集約＋content mounter 化（コードレビュー・実機 E2E はユーザー作業） |
| 2026-10-14-61-refactor-provider-registry.md | 5601552 refactor: Provider Registry 集約（コードレビューはユーザー作業） |
| 2026-10-14-62-refactor-classifier-trace.md | 28402ba refactor: trace 返り値化（コードレビューはユーザー作業） |
| 2026-10-14-63-refactor-settings-save.md | 8d19475 refactor: settings-save 集約（コードレビューはユーザー作業） |
| 2026-10-13-47-fix-anchor-rect-sharing.md | c124902 fix: アンカー選択の矩形読みを isHidden と共有（rect 注入＋共有。コードレビューはユーザー作業） |
| 2026-10-13-48-fix-chrome-flags-empty-env.md | 0b33737 fix: chrome-flags の空文字判定を厳格化（truthy／厳密比較。コードレビューはユーザー作業） |
| 2026-10-13-49-chore-chrome-flags-env-explicit.md | 0b33737 chore: 既定 process.env を廃止して呼び出し側で明示（同上コミット。コードレビューはユーザー作業） |
| 2026-10-13-50-chore-anchor-real-browser-test.md | c124902 chore: 実ブラウザ相当テスト追加＋under jsdom 改名（同上コミット。コードレビューはユーザー作業） |
| 2026-10-13-51-chore-chrome-flags-order-assertion.md | 0b33737 chore: 複合 env の断言を順序非依存の集合検査に緩和（同上コミット。コードレビューはユーザー作業） |
| 2026-10-13-52-fix-audit-empty-accounting.md | 4e18cd3 fix: 空配列会計の誤差を方向Bで明示（コメントのみ。コードレビューはユーザー作業） |
| 2026-10-13-53-chore-audit-sizecache-premise.md | 4e18cd3 chore: sizeCache 変異前提を 1 行で文書化（同上コミット。コードレビューはユーザー作業） |
| 2026-10-13-54-chore-host-position-guard.md | 02564fb chore: host 配置を必須引数化（型で検出。コードレビューはユーザー作業） |
| 2026-10-13-55-chore-overlay-comment-dedup.md | 02564fb chore: overlay 重複コメントを 1 行参照化（同上コミット。コードレビューはユーザー作業） |
|---|---|
| 2026-10-12-45-backlog-review4-suggestions-round.md | ラウンド完結（順位 1〜5 をアーカイブ済み。`make check` green、Chrome E2E 5/5。Firefox E2E は実行コンテキストの制約で未実行、通常ターミナルでの確認はユーザー作業） |
| 2026-10-12-40-fix-e2e-chrome-sandbox-flag.md | 2a35d9a fix: E2E の Chrome 起動フラグを CI に限定する（chrome-flags 純粋関数化＋単体 6 件。Chrome E2E 5/5 は `E2E_NO_SANDBOX=1`。既定の sandbox 有効起動は実行コンテキストの制約で未実証。コードレビューと通常ターミナルでの既定実行確認はユーザー作業） |
| 2026-10-12-41-chore-host-position-default.md | bc2a1d6 chore: host のデッドな position 既定を削除する（host.test を実態に合わせ更新。コードレビューはユーザー作業） |
| 2026-10-12-42-chore-overlay-left-auto-note.md | 63be9b9 chore: overlay の left auto 依存をコメントに残す（コメントのみ。コードレビューはユーザー作業） |
| 2026-10-12-43-fix-audit-separator-accounting.md | 54af782 fix: 監査ログの予算計上から区切り文字の分を引く（batchBytes 一元化＋境界テスト 3 件。コードレビューはユーザー作業） |
| 2026-10-12-44-chore-anchor-rect-single-read.md | 049968d chore: アンカー選択の矩形読み取りを1回にまとめる（rect メモ化＋カウントテスト。コードレビューはユーザー作業） |
| 2026-10-11-21-backlog-release-assertion-parser.md | 将来候補としての記録で完結（受け入れ基準・DoD 全項目済み。着手条件はアーカイブ済みファイルに記録のまま。実装なし。`make check` green） |
| 2026-10-11-31-backlog-edge-e2e.md | 将来候補としての記録で完結（同上。着手までは Chrome・Firefox の E2E で代用） |
| 2026-10-12-46-feat-exclude-urls-from-startup.md | 6e0c689 feat: 起動しないURLを設定画面から登録できるようにする（PR #5 → ac9485b、`make check` green、Chrome E2E 5/5、Firefox E2E 5/5。0.1.16 としてリリース済み） |
| 2026-10-12-39-fix-reposition-inner-scroll-and-gate-host.md | 7f49af3 fix: ボタンの追従を内部スクロールにも広げ、同意ゲートのhost解決を厳格にする（PR #4 → 1341725、0.1.15 としてリリース済み） |
| 2026-10-11-38-fix-button-anchor-placement.md | 0889bce fix: 入力ボタンの配置をビューポート基準にし、左下に張り付く問題を直す（Chrome / Firefox の E2E と実ブラウザでの座標実測で確認。0.1.14 としてリリース済み。コードレビューはユーザー作業） |
| 2026-10-11-37-backlog-review3-suggestions-round.md | ラウンド完結（順位 1〜4 をアーカイブ済み。db260fdで統合済み、`make check` green） |
| 2026-10-11-33-fix-pageurl-cap-wiring-test.md | db260fdで統合済み fix: 入口制限の統合テスト。`make check` green |
| 2026-10-11-34-chore-pageurl-truncation-note.md | db260fdで統合済み chore: 切詰受容の記録。`make check` green |
| 2026-10-11-35-chore-test-describe-layout.md | db260fdで統合済み chore: describe 分離。`make check` green |
| 2026-10-11-36-chore-import-merge.md | db260fdで統合済み chore: import 結合。`make check` green |
| 2026-10-11-32-fix-audit-pageurl-cap.md | db260fdで統合済み fix: 監査入口で pageUrl を UTF-8 1024 バイトに制限（文字境界・共有 sanitizer 不変）。`make check` green |
| 2026-10-11-30-feat-chrome-e2e.md | 0bb6767で統合済み feat: Chrome 実ブラウザ E2E（BiDi 導入・ID 解決・3 ケース）。Chrome 実機 3/3 green、`make check` green |
| 2026-10-11-29-fix-hit-test-own-shadow-node.md | 0bb6767で統合済み fix: ゲートがパネル host を掴むよう修正＋ヒット判定の内側ノード受容。単体・E2E・`make check` green |
| 2026-10-11-23-backlog-review-suggestions-round.md | ラウンド完結（順位 1〜6・8 をアーカイブ済み、順位 7 は将来候補。3ed2c3bで統合済み、`make check` / `make site` green） |
| 2026-10-11-28-backlog-review2-suggestions-round.md | ラウンド完結（順位 1〜4 をアーカイブ済み。0bb6767で統合済み、`make check` green） |
| 2026-10-11-24-fix-consent-point-throw-guard.md | 3ed2c3bで統合済み（レビュー第2ラウンド順位 1）fix: ボタン点取得の例外安全化。`make check` green |
| 2026-10-11-25-chore-test-spy-restore.md | 3ed2c3bで統合済み（同順位 2）chore: スパイ復元の try/finally 化。`make check` green |
| 2026-10-11-26-chore-apply-point-null-removal.md | 3ed2c3bで統合済み（同順位 3）chore: ApplyPoint の null 除去。`make check` green |
| 2026-10-11-27-fix-consent-real-dom-coverage.md | 3ed2c3bで統合済み（同順位 4）fix: 同意検証の DOM 問合せ注入化。`make check` green |
| 2026-10-11-15-fix-apply-point-reason.md | 3ed2c3bで統合済み（レビュー対応ラウンド順位 1）fix: ゼロ矩形と画面外の理由分離。`make check` green |
| 2026-10-11-16-fix-opacity-compare.md | 3ed2c3bで統合済み（同順位 2）fix: opacity フォールバックの数値化。`make check` green |
| 2026-10-11-17-fix-consent-button-point.md | 3ed2c3bで統合済み（同順位 3）fix: 検証点を承認ボタン矩形に厳密化。`make check` green |
| 2026-10-11-18-fix-audit-budget-overhead.md | 3ed2c3bで統合済み（同順位 4）fix: 配列構造分を予算計上に加算。`make check` green |
| 2026-10-11-19-chore-audit-remeasure-bound.md | 3ed2c3bで統合済み（同順位 5）chore: 再計測上限の記録と回数テスト。`make check` green |
| 2026-10-11-20-chore-doh-budget-accepted.md | 3ed2c3bで統合済み（同順位 6）chore: 解決回数上限の記録。`make check` green |
| 2026-10-11-22-chore-test-reason-assertion.md | 3ed2c3bで統合済み（同順位 8）chore: テスト断言の整理。`make check` green |
| 2026-10-11-03-backlog-egress-gate-round.md | ラウンド完結（子 PBI 04・05 をアーカイブ済み。3ed2c3bで統合済み、`make check` green。再監査での確認はユーザー作業） |
| 2026-10-11-04-fix-egress-resolver-origin-and-fail-closed.md | b709b35 fix: リゾルバ origin を許可要求に含め、解決不能時は fail-closed に倒す（コードレビューはユーザー作業） |
| 2026-10-11-05-feat-declaration-request-use-check.md | e8754c5 feat: 宣言・要求・使用の一致検査を make check に入れ、egress の方針を定数の単一ソースにする（コードレビューはユーザー作業） |
| 2026-10-11-06-backlog-run2-remediation-round.md | ラウンド完結（子 PBI 07〜14 をアーカイブ済み。3ed2c3bで統合済み、`make check` / `make site` green。実機確認・再監査はユーザー作業） |
| 2026-10-11-07-fix-consent-ui-isolation.md | 3ed2c3bで統合済み（タスククローザの並列実装）fix: 同意 UI の important 化と適用直前検証。`make check` green。実機確認・レビューはユーザー作業 |
| 2026-10-11-08-fix-audit-entry-bytes.md | 3ed2c3bで統合済み（同上）fix: 監査ログの計上を記録全体に拡大。(b) 不採。`make check` green。レビュー・(b) の起票判断はユーザー作業 |
| 2026-10-11-09-fix-egress-verdict-cache-ttl.md | 3ed2c3bで統合済み（同上）fix: egress 検証を per-call 化しキャッシュを廃止。`make check` green。レビューはユーザー作業 |
| 2026-10-11-10-backlog-resolve-and-pin.md | 判断 (c) 受容を記録（API リファレンス根拠つき）。実装なし。レビューはユーザー作業 |
| 2026-10-11-11-docs-host-permission-port-granularity.md | 3ed2c3bで統合済み（同上）docs: 許可のホスト単位と送信先限定の記録。`make site` / `make check` green。レビューはユーザー作業 |
| 2026-10-11-12-fix-gemini-egress-consistency.md | 3ed2c3bで統合済み（同上）docs: Gemini の egress 不通過を受容として 1 か所に記録。`make check` green。レビューはユーザー作業 |
| 2026-10-11-13-feat-release-pipeline-hardening.md | 3ed2c3bで統合済み（同上）feat: リリース workflow の最小権限化と承認経路。`v*` ruleset と environment `release` の承認ゲートは作成・実証済み。タグ署名は 2026-10-12 の方針変更で必須を外した。残りはレビュー |
| 2026-10-11-14-chore-stale-source-comments.md | 3ed2c3bで統合済み（同上）chore: コメント 2 か所の是正（host.ts は 07 に吸収、audit-log.ts のみ）。`make check` green。レビューはユーザー作業 |
| 2026-10-11-00-backlog-pages-update.md | ラウンド完結（子 PBI 11-01・11-02 をアーカイブ済み。9038bedで統合済み、`make check` / `make site` green） |
| 2026-10-11-01-feat-store-announcement.md | 9038bedで統合済み（11a）feat: Pages と README に Chrome ウェブストアの導線を足す |
| 2026-10-11-02-feat-landing-video-embed.md | 9038bedで統合済み（11a）feat: ランディングに紹介動画の埋め込みセクションを足す |
| 2026-10-10-00-backlog-vulnhunt-remediation.md | ラウンド完結（子 PBI 10-10-01〜07 全件アーカイブ済み） |
| 2026-10-10-07-backlog-dev-toolchain-cves.md | 394fb25で統合済み（1009a）shell-quote を overrides 1.12.0 で解消、node-forge は修正版リリースなしで追跡継続。make check green |
| 2026-10-10-06-fix-audit-cross-context-race.md | 8d2d414で統合済み（1009a）fix: 監査ログの削除を単一コンテキストに集約する |
| 2026-10-10-05-fix-provider-response-bound.md | 0a5372bで統合済み（1009a）fix: プロバイダ応答の読み取りを有界化する |
| 2026-10-10-04-fix-egress-dns-validation.md | 0a5372bで統合済み（1009a）fix: Base URL の解決済みアドレスを保存時とダイヤル直前に検証する |
| 2026-10-10-03-fix-audit-byte-budget.md | 8d2d414で統合済み（1009a）fix: 監査ログのサイズ予算をバイト長で計上する |
| 2026-10-10-02-fix-autocomplete-proto-lookup.md | 7f8b973で統合済み（1009a）fix: autocomplete のルックアップをプロトタイプ継承の影響を受けない形にする |
| 2026-10-10-01-fix-scan-text-cap.md | 7f8b973で統合済み（1009a）fix: スキャン時の label・placeholder に長さ上限を付ける |
| 2026-10-09-01-feat-audit-trace-viewer.md | 095f51c feat: 監査ログの記録拡充と設定ページの独立化（0.1.12）。コードレビューのみユーザー作業として残存 |
| 2026-10-07-00-backlog-holistic-improvement-b.md | ラウンド完結（子 PBI 07-01〜07-04 全件アーカイブ済み） |
| 2026-10-07-00-backlog-arch-deepening-b.md | ラウンド完結（子 PBI 07-05〜07-07 全件アーカイブ済み） |
| 2026-10-04-00-backlog-architecture-deepening.md | ラウンド完結（子 PBI 04-01〜04-06 全件アーカイブ済み） |
| 2026-10-04-01-fix-overlay-mutual-exclusion.md | fbc767d fix: プレビューと AI ガイドのオーバーレイを相互排他にする |
| 2026-10-04-02-refactor-classify-confidence.md | 42920aa refactor: 分類信頼度判定を isConfident に集約する |
| 2026-10-04-03-refactor-ai-message-types.md | d6e8f3b refactor: AI 状態とメッセージ語彙を const 源に一元化する |
| 2026-10-04-04-refactor-overlay-panel.md | 2c201d6 refactor: オーバーレイパネルの共通部分を ui/overlay に抽出する |
| 2026-10-04-05-refactor-meta-wire-shape.md | 3fffb4b refactor: 欄メタデータの wire 形状を messages.ts に一元化する |
| 2026-10-04-06-refactor-classifier-seam.md | d689854 refactor: FieldClassifier seam を core に移動する |
| 2026-10-05-01-feat-gender-select.md | 1c6f848 feat: 性別select欄にプロファイルの性別を自動入力する |
| 2026-10-05-03-feat-age-decade-select.md | 765f768 feat: 生年月日から導出した年代をselect欄に自動入力する |
| 2026-10-05-05-feat-roman-name.md | 7a9d771 feat: 半角英数Name欄にローマ字氏名を自動入力する |
| 2026-10-05-06-backlog-overseas-address.md | 0b34c26 feat: 海外住所の登録と半角英数欄への自動入力に対応する |
| 2026-10-05-01-feat-split-groups-distinct-labels.md | 4acc05d feat: ラベル別文言の電話・郵便番号分割欄に対応する |
| 2026-10-05-03-feat-url-fixture-workflow.md | 5bc3851 feat: URL付きPBIのfixture雛形生成スクリプトと運用ルールを追加する |
| 2026-10-05-02-backlog-gender-radio.md | 29823f6 feat: 性別・年代のradio群の走査・分類・注入に対応する |
| 2026-10-05-04-backlog-age-decade-radio.md | 29823f6 feat: 性別・年代のradio群の走査・分類・注入に対応する |
| 2026-10-05-form-report.md | f26025b feat: フィードバックに注意文を付け報告PBIと優先度メモを確定する |
| 2026-10-05-00-backlog-priorities.md | f26025b feat: フィードバックに注意文を付け報告PBIと優先度メモを確定する |
| 2026-10-06-01-feat-toolbar-icon.md | a371d5d feat: ツールバーに拡張機能アイコンを導入する |
| 2026-10-06-00-backlog-settings-navigation.md | cb79d12で統合済み（1006a）設定ページの左メニュー化の台帳 |
| 2026-10-06-02-feat-options-sidebar.md | bd37063で統合済み（1006a）feat: 設定ページに左メニューを導入する |
| 2026-10-06-03-feat-options-report-link.md | bd37063で統合済み（1006a）feat: 左メニューの最下部に不具合報告を置く |
| 2026-10-06-00-backlog-action-popup.md | cb79d12で統合済み（1006a）ロゴ・確認ポップアップ・ギアの台帳 |
| 2026-10-06-04-feat-options-logo.md | bd37063で統合済み（1006a）feat: 設定画面の左上にロゴを置き Pages へリンクする |
| 2026-10-06-05-feat-action-popup.md | bd37063で統合済み（1006a）feat: ツールバークリックで確認ポップアップを開く |
| 2026-10-06-06-feat-popup-gear.md | bd37063で統合済み（1006a）feat: 確認ポップアップの右上にギアを置く |
| 2026-10-06-00-backlog-ai-audit-log.md | 844494fで統合済み（1006a）AI 通信の監査ログの台帳 |
| 2026-10-06-01-feat-ai-audit-log.md | 844494fで統合済み（1006a）feat: AI 呼び出しの監査ログを記録する |
| 2026-10-06-02-feat-audit-log-download.md | 844494fで統合済み（1006a）feat: 監査ログを TSV でダウンロードできるようにする |
| 2026-10-06-00-backlog-ai-analyze.md | 48f44b0で統合済み（タスククローザで実装、レビュー・実機確認はユーザー作業）AI で分析ボタン・改名・ドキュメントの台帳 |
| 2026-10-06-07-feat-rename-to-ai-analyze.md | 48f44b0で統合済み（同上）feat: プレビューの再分析ボタンを AI で分析に改名する |
| 2026-10-06-08-feat-popup-ai-analyze.md | 48f44b0で統合済み（同上）feat: 確認ポップアップに AI で分析ボタンを置く |
| 2026-10-06-09-feat-ai-analyze-docs.md | 48f44b0で統合済み（同上）feat: 改名とボタンに合わせてドキュメントを直す |
| 2026-10-06-10-fix-profile-label-example.md | c45417d fix: プロファイル名の例示からテスト用を削る |
| 2026-10-06-11-fix-ai-notice-metadata.md | fca4316 fix: AI設定のメタデータ説明文を内訳分離で読みやすくする |
| 2026-10-06-12-fix-auth-error-split.md | 6d15a2a fix: 認証エラー文を確認手順の順に割る（保存注意文と同梱） |
| 2026-10-06-13-fix-save-notice-split.md | 6d15a2a fix: 保存注意文を成否と次の一手に割る（認証エラー文と同梱） |
| 2026-10-06-14-feat-readme-reading-guide.md | ff3ff28 docs: README冒頭に利用者向けと開発者向けの読み分けを足す |
| 2026-10-06-15-feat-rename-feedback.md | 05a483c feat: 報告欄のFB表記を開発に報告するに改める |
| 2026-10-06-16-feat-glossary.md | 020d902 feat: ガイド群の前提語彙を集めた用語集を新設する |
| 2026-10-06-17-fix-content-error-visibility.md | 8606512 fix: 分類失敗の理由を運び表示を分類する |
| 2026-10-06-18-fix-storage-uuid-fallback.md | 39bd2f8 fix: ID生成にrandomUUID不可時のフォールバックを足す |
| 2026-10-06-19-refactor-options-select-builders.md | 2276546 refactor: select生成3兄弟を単一helperに集約する |
| 2026-10-06-21-refactor-classify-dispatch-table.md | bd3ea50 refactor: classifyFieldを優先順序付きdispatch表にする |
| 2026-10-06-20-refactor-content-run-extraction.md | f418ed0 refactor: run()の純粋部品をcontent-runに抽出する |
| 2026-10-06-22-refactor-options-card-builders.md | 8e0afaf refactor: カード生成の外枠を共通helperに抽出する |
| 2026-10-07-01-fix-http-rejection-mapping.md | 01d051a fix: 拒否ステータス判定をisRejectedStatusに集約する |
| 2026-10-07-02-fix-feedback-fb-wording.md | 13520f5 fix: 報告Issue雛形のFB残存を開発に報告するに揃える |
| 2026-10-07-03-refactor-meta-clip-policy.md | 6882e63 refactor: 切り詰め幅80をMETA_CLIP_LENGTHに集約する |
| 2026-10-07-04-refactor-options-ai-section.md | 78423d7 refactor: mountAiSectionを状態明示の責務関数群に分ける |
| 2026-10-07-05-fix-analyze-reason-union.md | 85e2fdc fix: 分析失敗理由をseam共有のunion語彙にする |
| 2026-10-07-06-docs-classify-caps-contract.md | 871efb2 docs: 送信上限30・20・60の契約をコメントに残す |
| 2026-10-07-07-refactor-nav-hash-helper.md | 0b8d1fc refactor: hash読みをreadPageFromHashに集約する |
| 2026-10-06-00-backlog-holistic-improvement.md | ab3f856 fix: content-runをentrypoints走査外のsrc直下に移す（子PBI 17-22 全件完了でラウンド完結） |
| 2026-10-06-00-backlog-japanese-polish.md | d29c9f9 chore(pbi): 完了PBI 16をアーカイブし台帳を更新する（子PBI 10-16 全件完了でラウンド完結） |
| 2026-10-27-00-backlog-float-button-round.md | 0ed109c feat: 入力ボタンの重なり報告3件（161〜163）をPBI化しRICE順位・深掘り判断を確定する（ラウンド完結） |
| 2026-10-27-161-fix-float-button-placement.md | 0ed109c feat: 入力ボタンの配置を入力欄と重ならない候補に変える（コードレビューはユーザー作業） |
| 2026-10-27-162-fix-float-button-translucency.md | 256d455 fix: 入力ボタンの背景を半透明にして下の入力を見えるようにする（コードレビューはユーザー作業） |
| 2026-10-27-163-feat-float-button-drag.md | ef14cdb feat: 入力ボタンをマウス・タッチ・キーボードで移動できるようにする（コードレビューはユーザー作業） |
| 2026-10-21-115-chore-ci-make-check.md | f54ed09 chore(ci): make checkのCIガードを追加 |
| 2026-10-21-116-refactor-nfkc-norm-clean.md | 3fc1067 refactor: norm/clean分離とダッシュ統一 |
| 2026-10-21-117-feat-profile-export-import.md | b441268 feat(transfer): プロファイルのexport/import |
| 2026-10-21-119-feat-company-department.md | 093eb73 feat(profile): 会社項目 |
| 2026-10-21-120-feat-width-enforcement.md | 208c1ac feat(fill): 幅強制と建物名略記 |
| 2026-10-21-121-feat-dash-unification.md | 3fc1067 refactor: norm/clean分離とダッシュ統一 |
| 2026-10-21-122-feat-building-abbreviate.md | 208c1ac feat(fill): 幅強制と建物名略記 |
| 2026-10-21-123-backlog-iframe-investigation.md | 5db41e0 docs: backlogとiframe調査 |
| 2026-10-22-124-feat-egress-preview-masking.md | 1b7fe95 feat(egress): 送信前メタデータのゲートとPII疑い警告 |
| 2026-10-22-125-feat-zip-address-assist.md | 9b79158 feat(zip): 郵便番号辞書による住所補助 |
| 2026-10-22-126-feat-field-coverage-expand.md | 7340bd1 カバレッジは先行PBIで実装済みの実装記録 |
| 2026-10-22-127-feat-onboarding-import.md | 857cd8f feat(onboarding): フォームからの下書き取り込み |
| 2026-10-22-128-feat-repeat-fill-memory.md | 4cf4a59 feat(fill): サイト別承認記憶による短縮プレビュー |
| 2026-10-22-130-backlog-local-learning-loop.md | 420ebff 学習ループはPBI-138で実装済みの実装記録 |
