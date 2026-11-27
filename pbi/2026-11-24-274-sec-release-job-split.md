# PBI: リリースの build と submit を分け、ストア資格情報をビルド中のコードから隔離する

## ユーザーストーリー
保守者として、テストやビルドで実行される依存コードがストア資格情報に触れられないようにしたい、なぜなら今は同じ job の中で `make check` が依存コードを実行した直後に、同じ作業領域の `npx wxt submit` が資格情報付きで走るから

## 区分
セキュリティ / 1.0 必須

## 優先度
- 順位: 3 / 17
- RICEスコア: 480 (Reach=100 / Impact=3 / Confidence=80% / Effort=0.5人週)
- 根拠: 資格情報は submit step の env にしか無いが、先行 step（vitest・wxt build・依存の実行）は同じファイルシステムに書ける。侵害された dev 依存が `node_modules/.bin/wxt` や `dist/*.zip` を書き換えれば、次の step で資格情報付きのコードが動くか、改ざん zip が提出される。`--ignore-scripts` は install 時のみの防御。アカウント側の保護 (279) は将来構想に回したため、1.0 時点の提出経路の防御は本 PBI が担う

## BDD受け入れシナリオ

```gherkin
Scenario: 資格情報を持つ job はビルドしない
  Given v* タグが push された
  When  Release ワークフローが走る
  Then  build job は資格情報なしで make check と zip を作り、成果物とハッシュを upload する
  And   submit job は依存を実行せず、ハッシュを検証した成果物だけを提出する

Scenario: 成果物が途中で変わると提出しない
  Given build job が出したハッシュと submit job が受け取った zip のハッシュが違う
  When  submit job が検証する
  Then  提出せずに失敗する
```

## 受け入れ基準
- [x] `release.yml` を build（permissions: contents: read、secrets なし）と submit（environment: release）の 2 job に分ける
- [x] submit job は `npm ci` を最小化する（提出に必要なツールだけを固定版で入れる。`wxt submit` が依存を要するなら、その install は build の node_modules を引き継がない）
- [x] build job の zip の SHA-256 を job output と成果物で渡し、submit 前に照合する
- [x] `actions/setup-node` の npm cache を release では使わない（キャッシュ汚染の経路を切る）判断を記録
- [x] GitHub Release 作成は submit 成功後のまま（半端な Release を残さない既存方針を維持）
- [ ] ドライラン（submit を `--dry-run` 相当にしたタグ）で 1 回通す

## テスト戦略
- E2E: なし
- 統合: ドライラン用タグで build → submit の受け渡しと、ハッシュ不一致で止まることを確認
- 単体: なし（ワークフロー）

## 見積もり
0.5人週（要チームでの見積もり）

## Definition of Done
- [ ] 全BDDシナリオが確認手順として実施済み（シナリオ 1 は v0.2.0 の実リリースでほぼ実証: build は secrets なしで走り、submit は environment 承認のうえ SHA256SUMS 照合を通して 3 ストアへ提出した。Release 作成のみ `gh release create` の repo 特定で失敗し、修正は PR #43 でマージ済みだが次回実行まで未実証。シナリオ 2 は改変 zip で `sha256sum -c` が FAILED・終了 1 になることをローカルで確認済み。残る確認は下のドライラン）
- [x] コードレビュー完了（Task 4 レビュー Approved。GitHub PR での approve はユーザー作業）
- [x] ドキュメント更新済み（docs/release.md）

## 出どころ
- 2026-11-24 正式版準備の棚卸し。`.github/workflows/release.yml:41-64`

## 引継ぎ
- 未着手（2026-11-24）。着手前に `docs/superpowers/plans/2026-11-24-ga-readiness-handoff.md` の該当節を読む（調査済みの事実・落とし穴・検証手順）

## 実装記録（2026-11-24、Task 4 で 278 と同時に実施）

### 構成
- build job: permissions は `contents: read` + `id-token: write` + `attestations: write` のみ。secrets と `env:` を持たない。`npm ci --ignore-scripts` → `npx wxt prepare` → タグ一致検査（push 時のみ）→ `make check` → `make zip` / `make zip-firefox` → `SHA256SUMS` 生成 → artifact upload → 来歴証明。
- submit job: `needs: build`、`environment: release`、`permissions: contents: write`。checkout なし（成果物だけで動く）。download → `sha256sum -c` → 提出ツールのみ install → 提出 → Release 作成。
- version は build の outputs で渡す（submit は `needs.build.outputs.version` を参照）。

### 判断の記録（保守的な側に倒した点）
- 提出の呼び出しは `npx wxt submit` ではなく、固定版 `publish-browser-extension@6.2.0` を別ディレクトリに `--ignore-scripts` で入れて直接呼ぶ。根拠: `wxt submit` の実体は同バイナリへの委譲であり（wxt の CLI 実装で確認）、同じ env 変数（`CHROME_ZIP` 等）を読むため等価。等価にできない点は見つからなかった。プロジェクトの依存は submit に入れない。
- npm cache は release では使わない（`cache: "npm"` を外す）。根拠: キャッシュ汚染の経路を切る。`check.yml` 側は残す。
- ドライランはタグ方式ではなく `workflow_dispatch` + `dry_run` 入力（初期値 true）にする。根拠: 現 trigger では任意の `v*` タグ push が実提出になるため、「ドライラン用タグ」は安全に打てない。dispatch は分岐 ref のため、submit の実提出と Release 作成を `github.event_name == 'push'` に限定し、dispatch は必ず `--dry-run`（認証確認のみ）になる。受け入れ基準の「タグで 1 回通す」はこの方式に置き換え、ユーザー側の実行待ちとして残す。
- build は承認なしで即時実行される。根拠: build は secrets を持たないため。資格情報の使用は submit の environment 承認が守る。
- 新規 action は全て SHA 固定 + `# vN` コメント。版は実績に留める保守判断で v4 系を選んだ（upload-artifact v4.6.2、download-artifact v4.3.0、attest-build-provenance v4）。公式リポジトリのタグから SHA を解決して記録した。
- submit に checkout を置かない。成果物の受け取り・照合・提出・Release 作成は checkout なしで動く。将来 `run:` 手順を足す際の事故を防ぐ。

### v0.2.0 リリース時の障害と修正（2026-11-25）
- 事象: run 45472009549 で 3 ストアの提出は成功したが、最後の GitHub Release 作成が `failed to run git: fatal: not a git repository` で失敗した。submit job には checkout が無い（資格情報隔離の設計）ため、`--repo` 無しの `gh release create` が git 経由のリポジトリ特定に失敗した。
- 対処: 再実行すると 3 ストアへ二重提出になるため、再実行はせず Release だけを手で作った（CI 成果物を `gh run download` で取得し、ハッシュ照合後に `gh release create v0.2.0 --repo armaniacs/jushoai ...` で作成。zip 3 種 + SHA256SUMS の 4 ファイル添付を確認）。ワークフロー自体は `--repo "${{ github.repository }}"` を付ける修正を PR #43 で出した（隔離設計は不変）。
- 教訓: checkout の無い job で `gh` を使う場合は `--repo` を必ず付ける。将来 `run:` 手順を足す際も同じ事故に注意する。

### 検証結果
- `tests/build/release-workflow.build.ts` を新構成に先に書き換えて赤を確認し、yml 更新後に緑（22 件）。
- `make check` が緑（unit 194 ファイル 3349 件、build 5 ファイル 50 件、web-ext lint は想定内の警告 2 件のみ）。
- YAML は pyyaml で構文確認済み。actionlint は環境になし。
- 改ざん検出はローカルで代替確認: 別ディレクトリで `sha256sum -c` を行い、1 バイト改変の zip で `FAILED`・終了 1 になることを確認。
- CI のドライラン（`gh workflow run`）は未実施。理由: 当セッションでは push 禁止のため分岐を push できない。手順は「引継ぎ（ユーザー作業）」に残す。
- 2026-11-27: ドライランを実行した（run `45914952243`、ref main）。build が承認なしで即時開始することを確認済み。以降の承認と結果確認は「引継ぎ（dry-run 実行と environment 承認）」に記載。

## 引継ぎ（dry-run 実行と environment 承認）

### 現状（2026-11-27）

- workflow_dispatch は main に導入済み。`dry_run` 入力は初期値 true で、手動実行では submit が強制で `--dry-run` になり、Release 作成は push のみに限定されている
- 2026-11-27 に dispatch を実行した: run `45914952243`（ref main、`https://github.com/armaniacs/jushoai/actions/runs/45914952243`）
- build job は承認なしで即時 `in_progress` になった（build は secrets を持たない設計どおり。受け入れ確認点の 1 つ）
- environment `release` には required reviewer として `armaniacs` が設定されている（2026-11-27 に `gh api` で確認）。submit job はこの承認待ちで止まる

### 残るユーザー作業（承認と結果確認）

1. run ページ（上の URL）で build の完了を待つ（`make check` と zip 3 種 + SHA256SUMS + 来歴証明）
2. run ページの Review deployments で `release` にチェックを付け、Approve and deploy を押す（承認できるのは required reviewer のみ）
3. submit job のログを確認する:
   - `sha256sum -c` が通る（改ざん検査）
   - `publish-extension --dry-run` で 3 ストアの認証確認だけが行われる（実提出は無い）
4. `gh release list --limit 5` で新しい Release が作られていないことを確認する
5. 全部確認できたら、受け入れ基準の最終 checkbox を潰し、DoD の 1 項目目と実装記録に結果を追記する

### 確認コマンド

```bash
gh run list --workflow release.yml --limit 3
gh run watch 45914952243
gh run view 45914952243 --log
gh release list --limit 5
```

- PBI-282（ストア 3 社への提出と審査追跡）はこの dry-run 通過が前提。本番の実提出は同じフローのタグ push 版になる（push では `dry_run` 入力が空になり、実提出と Release 作成が走る）
