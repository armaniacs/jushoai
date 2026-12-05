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
- [ ] renderSelect の change listener 冒頭で disabled 判定し、無効の間は早期 return する
- [ ] 有効時の挙動は不変 (既存テストがそのまま緑)
- [ ] 無効時の programmatic change で onChange が呼ばれないことを主張する単体テスト (`tests/ui/preview.test.ts`)
- [ ] `make check` 緑・`make eval` 3 passed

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
- [ ] 全BDDシナリオが自動テストとして実装されパスする
- [ ] コードレビュー完了（GitHub PR での approve を必須とする）
- [ ] ガード判定の基準 (ロック状態の真実源) を実装記録に残す
- [ ] ドキュメント更新済み（製品挙動に触れない防御のため CHANGELOG 不要の判断を記録）

## 出どころ
- PR #57 全体レビューのトリアージ 293-a「renderSelect's change listener has no disabled guard → follow-up PBI, defense-in-depth only, zero reachable triggers today」(2026-12-05)
