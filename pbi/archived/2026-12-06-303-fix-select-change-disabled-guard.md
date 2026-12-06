# PBI: ロック中の select への programmatic change に disabled ガードを入れる

## ユーザーストーリー
プレビュー UI を保守する開発者として、ロック中の select への programmatic な change でも承認記録の経路が発火しない防御を持ってほしい、なぜならロックの効力が disabled 依存のままだと、将来 disabled を迂回する経路 (テスト・他拡張・リファクタ) が入ったときに 293 が防いだ記録ずれが静かに再発するから

## 優先度
- 順位: 6 / 6
- RICEスコア: 8 (Reach=1 / Impact=0.5 / Confidence=80% / Effort=0.05人週)
- 根拠: 現時点で到達経路のない防御 (全体レビュー 293-a「defense-in-depth only」)。preview.ts を次に触るときの ride-along を想定した小さな 1 行系

## BDD受け入れシナリオ

```gherkin
Scenario: ロック中の select への programmatic change は記録経路に届かない
  Given 適用の待ち (applying) で select が無効化されている
  When  スクリプトから change イベントを発火する
  Then  onChange (承認記録の経路) は実行されない

Scenario: 有効な select の挙動は不変
  Given select が有効である
  When  利用者が選択を変える
  Then  今までどおり onChange が実行される
```

## 受け入れ基準
- [x] renderSelect の change listener 冒頭で disabled 判定し、無効の間は早期 return する
- [x] 有効時の挙動は不変 (既存テストがそのまま緑)
- [x] 無効時の programmatic change で onChange が呼ばれないことを主張する単体テスト (`tests/ui/preview.test.ts`)
- [x] `make check` 緑・`make eval` 3 passed

## テスト戦略
- 単体: `tests/ui/preview.test.ts` に programmatic な change dispatch で onChange が呼ばれないケースを追加
- 統合: なし (防御の追加で既存経路は不変)

## 見積もり
0.05人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -n "renderSelect\|addEventListener" src/ui/preview.ts | head -20
```
(行番号は 293・297 マージ後にずれているため再確認すること)

全体レビュー 293-a (ローカル進捗台帳から要点転記) による現状:

- renderSelect の change listener に disabled ガードがなく、programmatic な change dispatch ならロック中でも onChange が呼ばれ得る
- 現在の製品経路で発火する箇所はない (防御の追加)

### 実装手順
1. Red: 無効化した select へ change を dispatch して onChange が呼ばれることを示すテストを失敗させる
2. listener 冒頭に disabled 判定の早期 return を追加
3. Green にして `make check` を緑にする

### 落とし穴
- ガードの判定は disabled 属性の直接参照ではなく、ロック状態の単一真実源 (syncButtons が書く値) に合わせる
- change を dispatch する既存テストケースと競合しないか確認する (ガードで既存テストが赤になるなら、そのテストは無効化されていない select を使うべき)
- コードコメントにタスク ID (PBI 番号等) を書かない (リポジトリ規約)

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [ ] コードレビュー完了（GitHub PR での approve を必須とする）
- [x] ガード判定の基準 (ロック状態の真実源) を実装記録に残す
- [x] ドキュメント更新済み（製品挙動に触れない防御のため CHANGELOG 不要の判断を記録）

## 実装記録 (2026-12-06)

- 実装コミット: 62141da (PR #59 でマージ済み 892a761)
- 方針: `renderSelect` に任意引数 `isLocked?: () => boolean` を追加し、change listener の冒頭で `if (isLocked?.()) return;` する。ロック対象は `showPreview` 内の 3 箇所の呼び出し (役割別・プロファイル・住所) すべて
- ガード判定の基準 (ロック状態の単一真実源): disabled 属性は参照しない。`syncButtons` が選択欄の disabled に書き込むのと同じ式 `busy || applying` を読む reader (`selectLocked`) を `showPreview` 内に 1 つ定義し、`renderSelect` に渡す。listener と disabled 属性が同じ真実源に乗るため、属性だけを迂回する発火でもガードは効く。`renderSelect` はモジュールレベル・`busy` / `applying` は `showPreview` ローカルのため closure で式を共有する形で、後方宣言の `let` を closure から参照する既存パターン (`syncButtons` → `fixButtons`) と同じ。reader は change 発火時 (マウント完了後) にしか呼ばれないため、宣言前の参照が実行時問題になることはない
- テスト (Red → Green 確認済み): `tests/ui/preview.test.ts` の select lock describe に、`setApplying(true)` で無効化した select へ programmatic に change を dispatch すると onChange が呼ばれないこと、`setApplying(false)` 後の dispatch では今までどおり呼ばれること (BDD の 2 シナリオ) を主張するケースを追加。Red 状態ではロック中の dispatch が onChange に届く ('p2' で通知) ことを確認した。jsdom は無効化された select にも dispatch された change を届けるため、このテストは属性ではなくリスナーのガードを検証する
- 既存テストへの影響: なし。change を dispatch する既存 2 ケース (`notifies profile changes` / `notifies role changes`) はロックのかかっていない (有効な) select を使っており、ガード判定がロック状態のため影響しない。既存テストの修正は不要だった
- スコープ: renderSelect の change listener へのガード追加のみ。行内コントロール (300 で対応済み) や他の listener は触れていない。製品経路にロック中の select への programmatic change 発火箇所は現状なく、通常操作の挙動は不変
- CHANGELOG: 不要 ― 利用者から見える挙動変化がない (製品経路で到達しない防御の追加のため)。判断の記録は本節で代える
- 詳細な実装記録はローカル `.superpowers/sdd/pbi-303-report.md` (git 管理外)

## 出どころ
- PR #57 全体レビューのトリアージ 293-a「renderSelect's change listener has no disabled guard → follow-up PBI, defense-in-depth only, zero reachable triggers today」(2026-12-05)
