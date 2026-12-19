# PBI: scripts のモジュールレベルヘルパーを function 宣言に揃える

## ユーザーストーリー
JushoAI の保守者として scripts/ 配下のモジュールレベルヘルパーの宣言スタイルが揃っていてほしい、なぜなら宣言スタイルの揺れは読むときのノイズになり、新しいヘルパーを足すときにどちらに合わせるか都度迷うから

## ビジネス価値
- scripts/ 配下の可読性を上げ、ヘルパー追記時の判断コストを下げる
- 測定方法: 対象モジュールの非 export のモジュールレベル関数が function 宣言に統一されていること

## 出どころ
- 2026-12-19 の /code-review 提案 3
- 現状確認 (2026-12-19): scripts/verify-change.mjs の gitLines のみ arrow const で、同モジュールの defaultRunGit / runMakeTarget は function 宣言。scripts/bench.mjs は function 宣言で統一済み

## 優先度
- RICE スコア: 10 (Reach=1 / Impact=1 / Confidence=100% / Effort=0.1人週)
- 根拠: 挙動に影響しない純粋なスタイル統一。単体で PR を立てるほどの価値は低いが、レビューで指摘済みの項目を台帳から消すために小さく出す

## BDD受け入れシナリオ

```gherkin
Scenario: モジュールレベルのヘルパー宣言が統一されている
  Given scripts/verify-change.mjs のモジュールレベルの関数定義を見る
  When  非 export のヘルパー (gitLines) の宣言形式を確認する
  Then  同モジュールの他のヘルパーと同じ function 宣言になっており挙動は変わらない
```

## 受け入れ基準
- [x] gitLines が function 宣言になり、既存 pin が無変更で緑
- [x] make check 緑

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- なし

### 統合テスト
- なし

### 単体テスト
- 既存の tests/scripts/verify-change.test.ts が無変更で緑であること (挙動不変の pin)

## 実装アプローチ
- **挙動不変の移動**: テスト追加なし。既存 pin 網が安全網
- **リファクタリング**: グリーンを維持したまま宣言形式だけを変える

## 見積もり
1 SP 未満 （要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし
- テスタビリティ: 既存 pin 網
- 非機能要件: なし

## 実装者向け注記

### 現状コードの確認
（2026-12-19 作成時に現存確認済み。着手時に再確認すること）
```bash
grep -n "const gitLines" scripts/verify-change.mjs
```

### 実装手順
1. scripts/verify-change.mjs の gitLines を arrow const から function 宣言へ置き換える (export はしない)
2. npx vitest run tests/scripts/verify-change.test.ts で無変更緑を確認し、その後 make check

### 落とし穴
- gitLines は collectChangedPaths から参照されるが、function 宣言は巻き上げられるので呼び出し順は変わらない。念のため最初に既存 pin を通す
- export されている純関数 (selectGates など) は対象外。本 PBI は非 export のモジュールレベルヘルパーだけを見る

## Definition of Done
- [x] 全 BDD シナリオが自動テストとして実装されパスする (既存 pin 網で担保)
- [x] テストカバレッジが基準を満たす (既存 pin 網)
- [x] コードレビュー完了（2026-12-19 AI レビューで Approve 相当。PR #108 精査済み。ユーザー承認 2026-12-19（PR #110 の 'ok' コメント））
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み (本 PBI の実装記録)

## 実装記録
- 2026-12-19。scripts/verify-change.mjs の gitLines を arrow const から function 宣言へ置き換え(非 export のまま・挙動不変)。既存 pin 24 tests が無変更で緑。make check 緑
- コードレビュー: 2026-12-19 に AI レビューで Approve 相当（PR #108 精査済み）。ユーザー承認 2026-12-19（PR #110 の 'ok' コメント）
