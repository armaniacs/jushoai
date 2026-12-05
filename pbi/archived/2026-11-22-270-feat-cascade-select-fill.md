# PBI: 親子 select を順に注入する

## ユーザーストーリー
学校の申込み形を使う人として、小学校の 3 段 select に値が入ってほしい、なぜなら 親を選ばないと子が空のままで手が止まるから

## 優先度
- 順位: 5 / 6
- RICEスコア: 30 (Reach=30 / Impact=2 / Confidence=50% / Effort=1.0人週)
- 根拠: 人物分離の後。JSF の ajax 待ちがあり工数が重い。依存は 266 と 269

## BDD受け入れシナリオ

```gherkin
Scenario: 親から子へ順に入る
  Given 都道府県と市区と学校の 3 段がある
  When  親を入れて子の生成を待つ
  Then  子の option が出て値が選ばれる

Scenario: 子が無い時は止まる
  Given 子の option が出ない
  When  計画を作る
  Then  誤った値を入れず警告に置く
```

## 受け入れ基準
- [x] 親の change 後に子の生成を待つ流れがある
- [x] 入力済みの select は上書きしない
- [x] 一致 option が無い時は警告に置く
- [x] `make check` が緑

## テスト戦略
- E2E: 実ブラウザでの JSF 連動を手で確認（残作業: 人間が手で確認する。エージェント環境では実 ajax 待ちを再現できないため自動化しない）
- 統合: fixture では子の option あり形で plan まで
- 単体: option 照合の表記ゆれ

## 見積もり
1.0人週（要チームでの見積もり）

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする（E2E の JSF 連動は上記のとおり残作業）
- [x] コードレビュー完了（GitHub PR での approve を必須とする。SDD タスクレビュー Approved ― fill 規律 (プレビュー経由・上書きなし・native setter・undo 復元) と有界待ちを確認。fix 波 (16b5d80) でコメント英訳。実ブラウザ JSF 連動の E2E は人間作業として残置。PR #55 でマージ済み (9431de2)）
- [x] ドキュメント更新済み（CHANGELOG [Unreleased] に Added を追記・README の主な便利機能に親子連動セレクトの項を追記。最終レビュー指摘の CHANGELOG 空節解消）

## 実装記録 (2026-12-05)

### 製品判断

1. **値源は既存の計画行のまま。** 親子 select の値は、親 = プロファイル住所の都道府県・市区町村、先頭 select のみ学校等は計画済みの値。出身欄 (shussinTodofukenCd 系) は cascade-filter-own の confident unknown 停泊を解除しない (pin fbc007d 維持)。停泊のままのため実 fixture では鎖は成立せず、カスケード機構は「欄が prefecture/city/school 等に分類されたときだけ」動く汎用経路。出身地=現住所 の仮定は採らない (転居家族で一覧が変わるため)。
2. **特殊コード (海外=48 / その他=99) は機械注入しない。** 鎖の先頭 (head) が prefecture のとき、候補から 海外（…）/その他（…） を除く (`core/cascade.ts` の `isSpecialCascadeOption`、テキストと値の両方を折り畳み照合)。該当しかないときは warn-no-option で止まり、select には触らない。
3. **待ち機構は有界ポーリング + 注入可能な seam。** `dom/fill-plan.ts` の `DEFAULT_CASCADE_WAIT` が 200ms 間隔で子の option 一覧の変化を見て、上限 10 秒 (`DEFAULT_CASCADE_TIMEOUT_MS`) で打ち切る。`RunEnvDeps.cascadeWait / cascadeTimeoutMs` で差し替え可能 (jsdom テストは option を書き換えて即解決する fake を注入)。タイムアウト時は cascade-timeout 行で警告、誤った値は決して入れず、他の行・他の鎖も止めない。
4. **塾コンボ案内は範囲外。** 塾コンボ (jukuShikuchosonCd / jukuCd) は hidden select + 検索補助窓で、cascade-filter-own の停泊は PBI-273 で実装済み。本 PBI では「手選択してください」案内の追加はしない (必要になったら別 PBI)。

### 待ちの設計

- **計画側**: `core/cascade.ts` の `findCascadeChains` が走査順の「連続する select」を見る。先頭は option が 2 つ以上 (placeholder 抜け) の cascade 語彙 select、2 段目以降は placeholder だけ (option 1 つ以下) の cascade 語彙 select。select でも cascade 語彙でもない欄が挟まると鎖は切れる。子・孫の行は `cascade-wait` 状態になり、`cascadeGroup` (鎖ごとの id) と `cascadeOf` (直前の親欄の fieldId) を載せる。値は注入値ではなく照合用の生値。空のプロファイル値は従来どおり warn-no-value (待ち行にはならない)。option が既に揃っている子は従来どおり照合して ok / warn-no-option。
- **注入側**: `dom/fill-plan.ts` の `fillPlanCascade` が同期ループ (`fillPlan`) の後に続く。同期ループで親の `change` が発火し、ajax が子の option を描画する。継続部は `cascade-wait` 行を鎖の順に処理し、(1) 親の注入結果が filled / already-filled のときだけ待ち、(2) 待つ前に一度照合して既に option が揃っている場合は待たずに注入、(3) 待ち後は計画値を live の option 一覧へ再照合して `FillTarget` 経由で注入 (ネイティブ setter + input/change/blur、undo 履歴も同期ループと同じ枠に載る)。親が死んでいる鎖の子孫は待たずに no-option 警告 (1 段あたりのタイムアウト消費を避ける)。`FillTarget` に `liveOptions` を追加 (select のみ、apply 時点の option 一覧を返す)。
- **非同期化**: 鎖を待つ間トランザクションを開いたままにするため、`SessionEnv.injectPlan` は `FillReport | Promise<FillReport>` を返し、`runApplyTransaction` / `session.apply` / preview の onApply は await する。プレビュー側は適用中の再クリックを無視し、適用後の cancel は表示を飛ばす (二重注入・閉じたパネルへの描画を防ぐ)。同期経路の fake-env テストは await に置き換え、振る舞いは不変。
- **上書き防止**: 待ち後の注入も `target.empty` を見て、ユーザーが選んでいたら already-filled で触らない (同期ループと同じ規約)。undo は filled 行だけを空状態に戻す。

### 検証

- `make check` exit 0 (typecheck + lint + 全テスト 204 ファイル / 3496 件 + 両ブラウザ build + manifest + web-ext lint)
- `make eval` 3 passed ― pin は不動 (停泊維持により adachi の計画行は従来と同形)
- 単体: `tests/core/cascade.test.ts` (鎖検出・特殊コード)、`tests/core/match-option.test.ts` (city + 表記ゆれ折り畳み)、`tests/core/planner.test.ts` (cascade-wait 行・鎖の of-link・特殊コード除外)
- 注入: `tests/dom/cascade-fill.test.ts` (待ち seam 差し替え・タイムアウト・死んだ親・already-filled・2 鎖の独立・undo 復元・有界ポーリング本体)
- 統合: `tests/integration/samples.test.ts` (adachi fixture で鎖が plan に載る形 / 子の option 描画後は全段 ok)
- 残作業: 実ブラウザでの JSF 連動の手動確認 (E2E 自動化はしない)

### 全体再レビュー後の修正 (2026-12-05)

全体再レビューで、適用の非同期化に伴う適用中の UX の隙間が 2 点指摘された。待ちは有界 (通常即時、最悪 10 秒) なため、待ちの間はパネルを開いたまま結果を可視に解決させる方針にした ― undo の履歴はこのパネルからしか届かない。履歴をタブメモリへ退避する案は後続作業として残し、本修正では実装しない。

- **適用中の解除はすべて不活性化**: 待ちの間、閉じる経路 (キャンセルボタン、Escape、外部からのパネル一括 close ― AI ガイドを開く・ゲスト入口・次の run・除外 stop) はどれも閉じず、トランザクションは開いたパネルに結果 (結果表示またはクリーン close) として解決する。仕組みは 2 層で、`ui/panel.ts` の `mountPanel` に `canClose` 否決を追加した (Escape は `onCancel` より先にパネルを撤去するため、バインド層のガードだけでは防げない)。`preview-bind.ts` の `teardown` も適用中の呼び出しを無視する。外部 close を否決して後から自分の teardown が走るとき、新しいプレビューが `openPreview` を引き取っているかもしれないので、content 側の `onClosed` は自分のハンドルと一致するときだけ null を代入する。なおプレビューパネルには外側クリックで閉じる経路は無い (モーダル)。
- **適用ボタンは待ちの間無効**: 再分析の busy と同じ規律で、「入力中…」表示に替え、`role="status"` の不可視 live region へ 1 回だけ告知する。キャンセル・AI で分析・前回と同じ欄を表示・開発に報告するの各ボタンも同じく無効化する ― 待ちの間に再分析を走らせると、トランザクションが記録する承認行が再計画後の行へすり替わるため。select は busy と同じ扱いのまま無効化しない。再クリックの 2 重トランザクション防止は従来のガードのまま、無効表示がその表面化になる。
- **検証**: `make check` exit 0、`make eval` 3 passed。追加テストは `tests/ui/panel.test.ts` (canClose 否決)、`tests/ui/preview.test.ts` (適用中のロックと告知、解除後の復帰)、`tests/entrypoints/preview-bind.test.ts` (待ち中の全解除経路が不活性、解決後に undo 表示へ続き即座に閉じる、reject でロック解除)。修正コミット: 1548898
```
## 出どころ

- `tmp/adachi/` の `shussinTodofukenCd` 系と `mojarra.ab` 連動

## 設計メモ (PBI-273 のなぜなぜ分析 2026-11-23 から引継ぎ)

- 絞り込み2欄 (shussinTodofukenCd / shussinShikuchosonCd) は cascade-filter-own で confident unknown に停泊済み (pin 固定は PBI-273 の fbc007d)。値を入れるなら 出身地=現住所 の仮定を含むため、値源 (プロファイル住所 / 手選択のまま) を本 PBI で明示判断する。転居家族では学校一覧が根幹から違うものになる
- 親の change で mojarra.ab が子の option を生成する。親fill単独でも子の一覧が出る価値はあるが、待ち機構なしでは子と孫は warn-no-option に落ちる
- 都道府県 option には 海外（日本人学校・在外教育施設） と その他（２段目も選択してください） の特殊code (value 48/99) がある。機械照合の対象から手選択に残す判断も含める
- 塾コンボ (hidden select + 検索補助窓) と出身3連動は手選択という案内の要否も本 PBI で判断する (検索補助窓の停泊自体は PBI-273 で実装済み)
