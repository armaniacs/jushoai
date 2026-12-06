# PBI: 再分析の busy ロックが即時に解放されるのを防ぐ

## ユーザーストーリー
再分析を実行する利用者として、分析が終わるまでパネルの操作が閉じたままであってほしい、なぜなら busy 表示の間にボタンが押せる状態だと、完了後の再計画と表示・記録の整合が実装の注意だけで維持されることになり、将来の変更で静かに崩れるから

## 優先度
- 順位: 1 / 6
- RICEスコア: 27 (Reach=3 / Impact=1 / Confidence=90% / Effort=0.1人週)
- 根拠: 機序は 293 実装ラウンドのタスクレビューで確定し、現行挙動は preview-bind の統合テストが「移行状態」として pin 済み。対処は promise 配線 1 本で小さい。ハーネス頑健性 (299) と同点だが、製品側の潜在不具合であることをリスク軽減の tie-break で上位に置いた

## BDD受け入れシナリオ

```gherkin
Scenario: 再分析中はパネルの操作が閉じている
  Given AI による再分析が実行中で busy 表示になっている
  When  分析の完了前にパネルの select を操作しようとする
  Then  操作はできない (select は無効のまま)

Scenario: 分析の完了でロックが開く
  Given 再分析が実行中である
  When  分析が完了する
  Then  パネルの操作ができるようになり、完了後の計画が表示される

Scenario: ロックの解放前後で承認記録は注入と一致する
  Given 再分析の完了直前である
  When  分析が完了してロックが開き、完了後の計画が表示される
  Then  承認記録は実際に表示・注入された行と一致する
```

## 受け入れ基準
- [x] onReanalyze が完了を表す promise を返す (または同等の完了通知の契約を持ち)、preview-bind の busy ロックがその完了まで維持される
- [x] busy 中のパネル操作 (select・ボタン) は無効のまま、分析完了で再有効化される
- [x] 現行の移行状態 pin (preview-bind の統合テスト) を新契約の pin へ更新し、理由をコメントに残す
- [x] 再分析の失敗・例外で終わる経路でもロックが開く (解放経路を網羅)
- [x] `make check` 緑・`make eval` 3 passed

## テスト戦略
- 統合: `tests/entrypoints/preview-bind.test.ts` に手動解決 promise で分析中を作り、ロックが完了まで維持されることを主張するケース (293 の手法と同じ)
- 単体: onReanalyze の契約 (promise 返却の形) を pin するテストを所有 module に追加

## 見積もり
0.1人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -rn "onReanalyze" src/ tests/
```
293 実装ラウンドのタスクレビュー (ローカル `.superpowers/sdd/pbi-293-report.md` から要点転記) による現状:

- onReanalyze が promise を返さないため、再分析クリック直後のマイクロタスクで busy ロックが解放される
- mid-analysis の select 変更は完了後の replan が吸収するため記録は一致する (preview-bind の新テストがこの現行挙動を「移行状態」として pin 済み)
- つまり即時の誤動作はないが、busy ロックの効力が実質ない状態

### 実装手順
1. Red: 手動解決 promise で分析中を作り、ロックが完了まで維持されることを主張するテストを失敗させる
2. 契約を決める (promise 返却 / 完了コールバック) し、決定と理由を実装記録に残す
3. 実装し、busy 中・完了後・通常時の 3 状態でテストを緑にする
4. `make check` を緑にする

### 落とし穴
- 再分析が失敗・例外で終わる経路でもロックが開くこと。解放経路を列挙して網羅する
- SPA 遷移でパネルが閉じる経路 (teardown ガード) との干渉を壊さない
- コードコメントにタスク ID (PBI 番号等) を書かない (リポジトリ規約)

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [ ] コードレビュー完了（GitHub PR での approve を必須とする）
- [x] 契約 (promise 返却 / コールバック) の決定と理由が実装記録に残っている
- [x] ドキュメント更新済み（利用者から見える挙動の変化の有無を判断し、CHANGELOG 記載の要否を記録）

## 出どころ
- PBI-293 実装ラウンドのタスクレビューと実装記録 (アーカイブ `pbi/archived/2026-12-05-293-fix-apply-select-replan-skew.md` の実装記録節)
- PR #57 本文のフォローアップ候補 2 (onReanalyze promise-less busy lock)

## 実装記録

- 実装コミット: ebc93de (PR #59 でマージ済み 892a761)

### 契約の決定と理由
- 決定: `bindPreview` の `onReanalyze` ハンドラが `session.reanalyze()` の後処理込みの promise チェーンをそのまま返す形にした。完了コールバック方式は採らない。
- 理由: ビュー (`src/ui/preview.ts`) 側にはすでに `onReanalyze?(): void | Promise<void>` の契約と、`await` して `try/catch/finally` で busy ロックを管理する実装があり、呼び出し元が promise を握り潰していただけだった。promise を返すだけでロック解放の単一経路 (`finally`) で成功・失敗・例外の全終了形を賄え、失敗時に `console.error` へ流れるビュー側の既存経路もそのまま使える。ビュー側の変更は不要だった。

### 変更ファイル
- `src/content/preview-bind.ts`: `onReanalyze` が `void session.reanalyze().then(...)` で promise を捨てていたのを `return` に変え、理由のコメントを追加した (実質 1 行の修正)。
- `tests/entrypoints/preview-bind.test.ts`: busy ロックの統合テスト 3 件を追加し、移行状態 pin 1 件を新契約の pin に置き換えた。置き換えの理由はテスト内コメントに記した。

### 解放経路の一覧
- 成功 (`reanalyze` が行と failureReason を解決): 後処理 (ボタンヒント・onFailure・setRows) のあとで promise が解決し、ビューの `finally` でロックが開く。
- 失敗結果 (`failureReason` 付きの解決): ヒント表示はあるが promise は解決するため、同じ経路で開く。
- null 返却 (`canReanalyze` 不成立など): setRows せずに解決して開く。ボタンが生えない通常経路では到達しない。
- reject (`session.reanalyze()` の例外): 返却した promise が reject し、ビューの catch で `console.error`、`finally` で開く。旧実装ではこの経路が未処理の rejection になっていた (Red の実行で検出)。
- 後処理コールバック内の同期例外 (setRows 等が投げた場合): 返却 promise が reject し、上と同じ経路で開く。
- 押下の二重化はビュー側の `if (busy) return` と無効化ボタンで阻止する (変更なし)。
- teardown (SPA 遷移などでのパネル閉鎖) との干渉はなし。今回触ったのは onReanalyze の返却値だけで、close 経路は変えていない。

### テスト
- Red: 追加した 2 件 (手動解決 promise でのロック維持・実フローでの select ロック) が旧実装で失敗することを確認した。旧実装では reject 経路が unhandled rejection になることも同じ実行で検出した。
- Green: 対象ファイル 21 件、ビュー側 (`tests/ui/preview.test.ts` と `preview-feedback.test.ts`) 39 件が通る。`make check` は 208 files / 3587 passed + 1 expected fail、`make eval` は 3 passed。

### CHANGELOG
- 利用者から見える挙動変化がある (分析中にパネル操作が直後に可能な状態へ戻っていたのが、完了まで閉じるようになる) ため、`[Unreleased]` の Fixed に追記した。
