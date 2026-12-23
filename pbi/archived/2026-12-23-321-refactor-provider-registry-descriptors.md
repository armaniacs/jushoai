# PBI: ProviderRegistry のプロバイダ差分を記述子表に集約する

## ユーザーストーリー
JushoAI の保守者として、新しい AI プロバイダを追加するときに 1 つの表だけを編集すればよい状態にしたい、なぜならクラスのコメントは「1 entry in selectRaw plus its factory」と約束しているのに、実際は statusOf・auditTarget・selectRaw の 3 メソッドに分岐が散っており、口径がずれるとステータス表示と監査ログが食い違うから

## ビジネス価値
- プロバイダ追加・変更時の編集点を 3 箇所から 1 箇所へ減らす
- 測定方法: 記述子表の 1 エントリ追加で status / audit / select が揃い、既存の provider-registry テスト群が無変更で緑であること

## 出どころ
- 2026-12-23 の大局的コードレビュー (holistic-code-review) テーマ 3
- 現状確認 (2026-12-23): `src/llm/provider-registry.ts` の statusOf :99-117、auditTarget :136-140、selectRaw :153-195 に provider 分岐。クラスコメント :76-79 の拡張性の主張と乖離

## 優先度
- 順位: 3 / 3 (改善ラウンド 2026-12-23)
- RICE スコア: 3 (Reach=1 / Impact=1 / Confidence=80% / Effort=0.3人週)
- 根拠: 現状プロバイダは 3 種で追加予定は未確定 (YAGNI 寄り)。ただし次にプロバイダを触る PBI では必ずこの 3 箇所を編集するため、差分が実在するうちに畳んでおく価値はある

## BDD受け入れシナリオ

```gherkin
Scenario: プロバイダ固有の差分が1つの表から引かれる
  Given ProviderRegistry のコードを見る
  When  status / 監査ターゲット / 分類器生成の provider 分岐を探す
  Then  分岐は PROVIDERS 記述子表に集約され、各メソッドは表を引くだけになっている

Scenario: 既存プロバイダの挙動が変わらない
  Given 既存の provider-registry / failure-priority / handle-message テスト群
  When  記述子表へ移した後に走らせる
  Then  全件が無変更で緑
```

## 受け入れ基準
- [x] `PROVIDERS: Record<ProviderKind, ProviderDescriptor>` が定義され、status / auditTarget / select の差分を所有している
- [x] `statusOf` / `auditTarget` / `selectRaw` に `s.provider === ...` の分岐が残っていない (共通の事前検査を除く)
- [x] 公開 API (ProviderRegistry のメソッドと型) が不変
- [x] `make check` 緑

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- 既存 E2E が無変更で緑 (分類経路の意味論不変)

### 統合テスト
- `tests/entrypoints/handle-message.test.ts`: レジストリ経由の経路が不変

### 単体テスト
- `tests/llm/provider-registry.test.ts` / failure-priority / content-error-visibility / auth-block が無変更で緑
- 追加ピン: 記述子表が全 ProviderKind を網羅していること (Record 型でコンパイル時保証)

## 実装アプローチ
- **挙動不変の移動**: 既存の分岐本体を関数へ切り出し、表から参照する
- **Red-Green-Refactor**: 既存テストを緑に保ったまま段階的に移す

## 見積もり
1 SP （要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし
- テスタビリティ: 記述子表は module 内に置き、外部 API は変えない
- 非機能要件: first-dial ゲートと egress ゲートの適用条件を変えない

## 実装者向け注記

### 現状コードの確認
（2026-12-23 作成時に現存確認済み。着手時に再確認すること）
```bash
grep -n "s.provider ===\|provider ===" src/llm/provider-registry.ts
```

### 実装手順
1. `ProviderDescriptor` を定義する:
   ```ts
   interface ProviderDescriptor {
     status(s: PublicAiSettings, secrets?: RegistrySecrets): Promise<AiStatusInfo['status']>;
     auditTarget(s: PublicAiSettings): { host: string; model: string };
     select(s: PublicAiSettings, secrets: RegistrySecrets | undefined, ctx: SelectContext): Promise<Selection>;
   }
   ```
2. statusOf の共通部 (computeCloudStatus 呼び出し、hasKey の封筒判定) を openai/gemini の両エントリが使う `cloudStatus` 関数に、built-in は `checkAiStatus` を使うエントリにする
3. auditTarget の 2 分岐をエントリの `auditTarget` に移す
4. selectRaw の provider 分岐をエントリの `select` に移す。共通の事前検査 (disabled / permission / auth-error の扱い) は selectRaw に残す
5. `npx vitest run tests/llm tests/entrypoints/handle-message.test.ts tests/ai/egress-dns.test.ts` で緑を確認し、`make check`

### 落とし穴
- first-dial ゲートは openai だけに適用されている。gemini へ誤って広げない
- egress ゲートも openai の既定のみ (gemini は定数 URL のため配線しない判断がコメントに残っている)
- test() は ignoreAuthFailure で選ぶため、select の引数にその文脈を渡すこと
- `hasKey` の封筒判定は openai/gemini だけ。built-in に適用しない

## Definition of Done
- [x] 全 BDD シナリオが自動テストとして実装されパスする
- [x] テストカバレッジが基準を満たす (既存 registry テスト網)
- [x] コードレビュー完了（2026-12-24 AI レビューで Approve 相当。#118 精査済み。ユーザー承認待ち）
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み (本 PBI の実装記録)

## 実装記録
- 2026-12-23。`ProviderDescriptor` (status / auditTarget / select) と `PROVIDERS: Record<ProviderKind, ProviderDescriptor>` を定義。`none` は旧フォールスルーと同じ挙動 (クラウド status・空の監査ターゲット・not-configured) を明示エントリにした
- `statusOf` は表の status を呼ぶだけ、`auditTarget` は表を引くだけ、`selectRaw` は共通ガード (disabled/permission/auth) の後に表の select へ委譲するだけになった。プロバイダ分岐は `selectBuiltIn` / `selectOpenAi` / `selectGemini` / `cloudStatus` / `settingsValid` に移動
- first-dial は openai のみ、egress は openai の既定のみ、`hasKey` の封筒判定は openai/gemini のみ、という適用条件は不変 (コメントとコードで維持)
- 公開 API (ProviderRegistry のメソッド) は不変。provider-registry / failure-priority / content-error-visibility / handle-message / egress-dns / ai-test-unavailable-contract の 6 files / 177 tests が無変更で緑、`make check` 緑
- コードレビュー: 2026-12-24 に AI レビューで Approve 相当（#118 精査済み）。`none` は `validateAiSettings` を経ず not-configured を返すが旧実装も同じ結論。cloud 2 社の判定は不変、built-in は記述子に渡す `status` で判定
- GitHub PR での approve はユーザー作業
