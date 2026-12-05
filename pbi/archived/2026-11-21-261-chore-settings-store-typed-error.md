# PBI: settings-store の保存失敗の識別可能性を store 群と揃える

## ユーザーストーリー
AI 設定の保存を触る保守者として、settings-store の保存失敗が学習系 store と同じ識別可能性を持つ (または「なぜ持たないか」が記録されていてほしい、なぜなら kv-store (PBI-153) が「store 書き込み失敗は識別可能な型で上がる」規律を作ったのに settings-store だけ生の chrome.storage rejection が上がり、store 群の失敗処理が不揃いだから

## 優先度
- 順位: 3 / 6
- RICE スコア: 14 (Reach=2 / Impact=1 / Confidence=70% / Effort=0.1人週)
- 根拠: 2026-11-21 DRY/KISS 調査 (D3)。実害は限定的 (呼び出し側 settings-save.ts が独自の失敗処理を持つ) だが、store 群の型付きエラー規律の穴。複合構造 (settings + 暗号化キーの入れ子) のため KvSpec への機械的適合が自明でなく、導入 or 判断記録の 2 択を含む

## 出どころ
- DRY/KISS 調査 2026-11-21 (D3)。ラウンド台帳 `pbi/2026-11-21-01-backlog-drykiss-round.md`
- 現状確認 (2026-11-21): src/ai/settings-store.ts が chrome.storage.local.get/set を生で使用。kv-store.ts は「store 書き込み失敗は識別可能に (PBI-153・PBI-23 先例)」を単一所有

## ビジネス価値
- store 群の失敗処理の不揃いが解消される (または意図として固定される)。測定: settings-store の save が typed error を上げる (または WHY コメントで非適合理由が固定)

## BDD受け入れシナリオ

```gherkin
Scenario: 保存失敗が識別可能な型で上がる
  Given settings-store に型付き保存失敗 (例: AiSettingsSaveError) が導入された
  When  chrome.storage が拒否する
  Then  呼び出し側は原因を識別でき、生 rejection ではなく typed error で受ける

Scenario: 既存の失敗処理と矛盾しない
  Given settings-save.ts が保存失敗を catch して文言化している
  When  typed error が導入される
  Then  settings-save.ts の既存の失敗文言とロールバック (permission rollback) の意味論は不変
```

## 受け入れ基準
- [x] **方式選択を実装記録に残す**: (a) 型付き保存失敗を導入する (kv-store の KvStoreSaveError に準拠した形、または AI 固有の error class) / (b) 「なぜ KvSpec に適合しないか (複合構造・鍵ライフサイクル・origin チェック)」を WHY コメントで settings-store.ts に固定する → **(b) を選択** (実装記録参照)
- [ ] (a) の場合: settings-store の set 経路が typed error を上げ、settings-save.ts の catch が二重変換にならない (既存の文言化は維持) ― **不適用** ((b) を選択したため前提が成立しない。実装記録参照)
- [x] 挙動不変 (鍵ライフサイクル: undefined 保持 / '' 削除 / origin チェックでの key 削除は無変更。src/ への変更はコメント 8 行の追加のみで、既存 settings-store pin 17 件を含む focused 101 件が無変更で緑)
- [x] `make check` 緑 + focused (tests/ai 配下の settings 系) 緑 (make check exit 0・204 ファイル 3496 passed + 1 expected fail・web-ext errors 0。focused: settings-store / settings-save / settings の 3 ファイル 101 passed。make eval 3 passed)

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- 追加なし

### 統合テスト
- 既存の settings 保存系 pin が緑

### 単体テスト
- (a) の場合: typed error の発生 1-2 件 (storage 拒否を fake して assert)
- (b) の場合: 追加なし (判断記録)

## 実装アプローチ
- **Outside-In**: 呼び出し側 (settings-save.ts) の失敗処理から逆算し、必要な識別可能性の粒度を決める
- **Red-Green-Refactor**: (a) の場合は fake storage で RED → 導入 → GREEN
- **リファクタリング**: (b) を選んだ場合は実装ゼロで判断記録のみ

## 見積もり
0.1人週（要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし
- テスタビリティ: chrome.storage の fake は tests/ai 配下に既存
- 非機能要件: 鍵の暗号化ライフサイクル・origin チェック (鍵が endpoint に追従しない規律) は絶対に触らない

## 実装者向け注記

### 現状コードの確認
（2026-11-21 作成時に現存確認済み。着手時に再確認すること）
```bash
grep -n "chrome.storage" src/ai/settings-store.ts
grep -n "KvStoreSaveError\|KvStoreReadError" src/kv-store.ts | sed -n '1,4p'
grep -n "catch" src/ai/settings-save.ts | sed -n '1,6p'
```

### 実装手順
1. settings-store.ts の saveAiSettings の set 経路と settings-save.ts の catch を読み、現状の失敗の流れを書き出す
2. (a)/(b) を判断: 呼び出し側が識別可能性を必要としているか (現状の catch が原因別処理をしているか) で決める
3. (a): error class を新設し set を wrap。catch 側の instanceof 分岐は最小に
4. (b): readStored/saveAiSettings の冒頭に非適合理由の WHY コメント (複合構造・鍵ライフサイクル・origin チェック)
5. focused + make check

### 落とし穴
- 鍵のライフサイクル (undefined 保持・'' 削除・origin チェックでの key 削除) は VULN-001 系の意図 ― エラー導入の際もこの経路を絶対に変えない
- settings-save.ts の permission rollback (settings-save.ts:142 の console.warn) との相互作用を壊さない
- (a) で error class を作るとき、KvStoreSaveError を import して使い回さない (意味が違う: AI 設定 vs 学習状態。同じ形でも別 class)

## Definition of Done
- [x] BDD シナリオが自動テスト (または判断記録) として検証される（シナリオ 1 は判断記録で解決 ― Given の型付きエラー導入が意図的に見送られたため。シナリオ 2 は失敗処理の無変更により成立。実装記録参照）
- [x] テストカバレッジが基準を満たす ((a) は追加 pin / (b) は既存網)
- [x] コードレビュー完了（GitHub PR での approve を必須とする。SDD タスクレビュー Approved ― (b) 判断が呼び出し側 catch の検証済みエビデンスに基づくことを確認。fix 波 (997563e) で行参照を更新。PR #55 でマージ済み (9431de2)）
- [x] リファクタリング完了（(a) は導入まで / (b) は記録まで）
- [x] ロールバック手段の検討（(a) は error 型追加のみで revert で完結 / (b) は該当なし）
- [x] ドキュメント更新済み（本 PBI の実装記録に方式選択の根拠を残す）

## 実装記録（2026-12-05）

- **方式判断: (b)（WHY コメントで固定・実装ゼロ）を採用。** 実装手順 2 の基準（呼び出し側の catch が原因別処理をしているか）で判断した:
  - `saveAiSettings` の製造コード呼び出し元は 1 箇所のみ (`src/ai/settings-save.ts:160`、`completeSave` 内。options 画面は `saveSettings` → `completeSave` 経由で到達。options 系テストは `vi.mock` 経由)。`loadPublicAiSettings` / `loadAiSecrets` の読み取り系呼び出し元 (background / options) も例外の原因を見ていない。
  - その catch (`settings-save.ts:161-163`) は bare `catch {` でエラーを束縛せず・`instanceof` も原因参照もない。全原因を 1 つの文言「保存に失敗しました。もう一度お試しください。」+ permission rollback に畳んでおり、原因が識別できても挙動が変わる読み手が存在しない。型付きエラーは消費者のない YAGNI になる。
  - 付随する事実: `saveAiSettings` の失敗面は set 経路だけではない (`readStored` の get `settings-store.ts:27`、`encryptSecret` `:66`、set `:74`)。set だけ wrap すると get・encrypt が生 rejection のまま残り、失敗の表面はむしろ不揃いになる。全部を wrap するのは消費者のない大きな変更になる。
  - 構造面でも KvSpec に機械的適合しない: 記録が複合入れ子 (settings + プロバイダ別の暗号化 envelope)、書き込みが同一キーの read-merge-write で、鍵ライフサイクル (undefined 保持 / '' 削除 / else 置換) と kept-key origin チェックが read と write の間に挟まる。kv-store の `writeKv` (key + payload + 任意 cap) にはこれらのフックがない。
- **実装**: `src/ai/settings-store.ts` の `readStored` 冒頭 (readStored/saveAiSettings の共通の入口) に非適合理由の WHY コメント (英語・理由のみ・タスク ID なし・8 行) を追加しただけ。コード・テストの無変更、新規テスト追加なし ((b) のテスト戦略どおり)。`git diff` 上 src/ への変更はコメント行の追加分のみで、鍵ライフサイクル (undefined 保持 / '' 削除 / origin チェックでの key 削除) の経路はバイト単位で無変更。
- **BDD シナリオの扱い**: シナリオ 1 (typed error で上がる) は Given が意図的に成立しないため判断記録で解決 (DoD の「または判断記録」)。シナリオ 2 (既存の失敗処理と矛盾しない) は settings-save.ts 無変更により成立。
- **検証**: focused (`tests/ai/settings-store.test.ts` / `settings-save.test.ts` / `settings.test.ts`) 3 ファイル 101 passed。`make check` exit 0 (204 ファイル 3496 passed + 1 expected fail、web-ext errors 0。warnings 2 件は既存の Firefox min-version 通知で本件と無関係)。`make eval` 3 passed。
- **受容**: store 群の型付きエラー規律 (kv-store.ts) から settings-store だけ意図的に外れている状態が続く。将来 `settings-save.ts` が原因別処理 (例: 容量不足と認証失敗で文言を分ける) を持つようになった時点で (a) の導入を再検討する ― そのときは AI 固有の error class として新設し、`KvStoreSaveError` の import 転用はしない (意味が違う: AI 設定 vs 学習状態)。
