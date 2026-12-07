# PBI: 塾の語彙と入力形に対応する

## ユーザーストーリー
学校の申込み形を使う人として、塾の欄を誤らずに扱いたい、なぜなら 学校名と塾が混ざると誤注入になり、置く方が安全な欄だから

## 優先度
- 順位: 6 / 6
- RICEスコア: 20 (Reach=10 / Impact=1 / Confidence=80% / Effort=0.4人週)
- 根拠: 対象が狭い。学校名との区別が主。依存は 266 のみ

## BDD受け入れシナリオ

```gherkin
Scenario: 塾は学校にならない
  Given 塾の欄がある
  When  分類する
  Then  school に寄らない

Scenario: 隠し欄に直書きしない
  Given 表示の入力と隠しの select がある
  When  計画を作る
  Then  表示側を使うか置くかのどちらかにする
```

## 受け入れ基準
- [x] `塾` の扱いが語彙表に残る
- [x] 隠し欄への直書きをしない
- [x] `make check` が緑

## テスト戦略
- E2E: 実ブラウザでの combo 挙動を手で確認
- 統合: 足立 fixture の期待値に反映
- 単体: 語彙の偽陽性 guard

## 見積もり
0.4人週（要チームでの見積もり）

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] コードレビュー完了（事後レビュー Approved。確認: 塾語彙と隠し欄扱い（textCombo は confident unknown に停泊・送信値は隠し select）が classify-vocab-school.ts と corpus 注記に残り、morijuku／yotsuya-nyujuku の eval pin＋samples 324 passed が緑。実ブラウザでの combo 手確認はテスト戦略どおり別途ユーザー作業として残す）
- [x] ドキュメント更新済み
```

## 出どころ
- `tmp/adachi/` の `#textCombo` と `#combobox` 構成

## 実装記録
- 塾語彙の confident な unknown 化により `kigakuen-briefing.html` の pin が `p(22, 10, 11, 6, 0)` から `p(22, 8, 11, 6, 0)` に動いた。送付集合から外れる意図した改善で、分類の退行ではない。足立の pin は不変
