# PBI: コードレビュー指摘の対応（対話レビュー round の follow-up）

## ユーザーストーリー
保守担当者として、コードレビューで出た指摘を潰したい、なぜなら未対応のまま残すと次の変更で同じ罠を踏むから

## ビジネス価値
- レビュー指摘の残存ゼロ（4件中コード3件＋テスト1件。1件は対応済み・1件は文書化済み）
- 測定方法：`make check` グリーン＋本PBIの受け入れ基準テストが緑

## BDD受け入れシナリオ

```gherkin
Scenario: ダイアログのrole重複を解消する
  Given 非表示ダイアログを開いている
  When ダイアログのrole属性を数える
  Then role="dialog" はホストに1つだけ存在する

Scenario: 未知の選択値ではセレクトを動かさない
  Given 住所セレクトが a1 を示している
  When 存在しない住所IDで setRows する
  Then セレクト表示は a1 のまま変わらない

Scenario: dropはliveも一緒に消す
  Given live履歴とstash履歴が両方ある
  When drop() する
  Then 両方が空になり、consumeLive も restoreStashed も null を返す

Scenario: マネージャの遅延束縛が安全である
  Given content.ts の配線コメントを読む
  When scheduler と manager の生成順序を追う
  Then どちらも使用前に代入されることがコメントで保証されている
```

## 受け入れ基準
- [x] `role="dialog"` がホストに1つだけ（箱側の重複を削除、テスト更新）
- [x] 未知IDの `setRows` でセレクト表示が変わらない（テストあり）
- [x] `drop()` が live と stash の両方を消す（テストあり）
- [x] `let manager!` に安全性コメントがある
- [x] `make check` がグリーン（2026-12-09 確認：216ファイル/3671テスト＋build 62）

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- なし（既存E2Eが回帰網になる）

### 統合テスト
- なし（対象は単一モジュール内の振る舞い）

### 単体テスト
- `tests/ui/dismiss-dialog.test.ts`：ホスト側の role/aria-label 断言に更新
- `tests/ui/preview.test.ts`：未知IDでセレクト不変のテスト追加
- `tests/content/undo-history.test.ts`：drop が live も消すテスト追加

## 見積もり
1sp 未満（4件とも小規模・同一検証ゲートのため1PBIに束ねる。分割サインなし）

## 技術的考慮事項
- 依存関係: なし（既存モジュール内のみ）
- テスタビリティ: すべて jsdom 単体テストで pin 可能
- 非機能要件: なし

## 実装者向け注記

### 現状コードの確認
Phase 0 済み（2026-12-09 にレビュー時確認）：
- Critical（setRows の住所同期喪失）は対応済み：`src/ui/preview.ts` の `syncSelectValues`＋`tests/ui/preview.test.ts` の `showPreview select sync`
- S4（Clock/Chrome ポート）は対応不要：`src/content/ports.ts` 冒頭に不採用理由を記録済み
- S1/S2/S3/S5 は未実装であることを grep で確認済み（下記手順の対象）

```bash
grep -rn 'role", "dialog"' src/ui/ | head
grep -n "let manager" src/entrypoints/content.ts
grep -n "drop()" tests/content/undo-history.test.ts
```

### 実装手順
1. S1: `src/ui/dismiss-dialog.ts` の箱側 `role`/`aria-label` 付与を削除（ホスト側の shell 付与に一本化）→ dialog テストのセレクタをホスト側に更新
2. S2: `src/entrypoints/content.ts` の `let manager!` に安全性コメント追加（scheduler は debounce 経由でしか manager を呼ばない）
3. S3: `tests/content/undo-history.test.ts` に drop-live テスト追加
4. S5: `src/ui/preview.ts` の `syncSelectValues` に options 存在チェック＋テスト追加
5. `make check` で全体検証

### 落とし穴
- S1: `root.querySelector('[role="dialog"]')` を使うテストはホスト（shadow の外）を見ない。`dialog.host` 側の断言に書き換えること
- S5: `.value` 代入はイベントを発火しないので再計画ループの心配は不要

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] `make check` グリーン
- [x] コードレビュー完了（本PBI自体がレビュー指摘の対応）
- [x] ドキュメント更新済み（ports.ts の判断記録は現状維持）
