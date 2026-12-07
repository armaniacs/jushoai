# PBI: ロック中に残るリスナーへもガードを入れて disabled 依存を揃える

## ユーザーストーリー
プレビュー UI を保守する開発者として、ロック中の全リスナーがロック状態の単一真実源に乗っていてほしい、なぜなら 303 が select の change に入れた防御が他のリスナー（再分析ボタン・行内「直す」・候補 checkbox）にないと、将来 disabled を迂回する経路が入ったときに記録ずれの入口が非対称に残り、防御の覗き穴として静かに育つから

## 優先度
- 順位: 1 / 3
- RICEスコア: 18 (Reach=2 / Impact=0.5 / Confidence=90% / Effort=0.05人週)
- 根拠: 303 の確立したパターン（リスナー冒頭の早期 return + ロック reader 参照）の展開で小さい。現時点でユーザー操作は disabled で閉じられており到達経路ゼロのため Impact は低めだが、規律の統一として preview.ts を次に触るときの ride-along に向く

## BDD受け入れシナリオ

```gherkin
Scenario: 適用待ち中の合成 click で再分析が始まらない
  Given 適用の待ち (applying) で再分析ボタンが無効化されている
  When  スクリプトから click イベントを発火する
  Then  再分析は開始されない

Scenario: 待ち中の行内リスナーは属性でなくリスナーでも閉じている
  Given 適用の待ちで行内「直す」と候補 checkbox が無効化されている
  When  スクリプトから click / change を発火する
  Then  対応するハンドラは実行されない

Scenario: 有効時の挙動は不変
  Given 待ちがなく再分析もない通常の計画が表示されている
  When  再分析ボタン・行内「直す」・候補 checkbox を操作する
  Then  今までどおり対応するハンドラが実行される
```

## 受け入れ基準
- [ ] 再分析ボタンの click listener 冒頭のガードが busy だけでなく busy || applying を見る（src/ui/preview.ts の再分析 listener。全体レビュー時点で busy のみ・行番号は着手時に再確認）
- [ ] 行内「直す」の click listener と候補 checkbox の change listener にもロック reader による早期 return がある（disabled 属性の直接参照ではなく、303 の selectLocked と同じ真実源を参照）
- [ ] 有効時の挙動は不変（既存テストがそのまま緑）
- [ ] 無効時の programmatic 発火で各ハンドラが呼ばれないことを主張する単体テスト（tests/ui/preview.test.ts・必要に応じて tests/entrypoints/preview-bind.test.ts）
- [ ] `make check` 緑・`make eval` 3 passed

## テスト戦略
- 単体: 303 の programmatic change テストと同じ構図（jsdom は無効要素にも click / change を届ける点をコメントで明示し、リスナー側の早期 return を主張する）
- 統合: 行内コントロールは 300 の待ち中テストで click 不発を既に pin 済みのため、追加はリスナー直撃の単体で足りる

## 見積もり
0.05人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -n "addEventListener\|syncButtons\|selectLocked" src/ui/preview.ts | head -30
```

ラウンド D 全体レビュー（2026-12-06、進捗台帳から要点転記）による現状:

- 再分析ボタンの listener は `if (busy)` のみ（全体レビュー時点 preview.ts:501）。busy=false・applying=true の窓で合成 click が当たると待ちの中の setRows で帳簿がずれ得る（293/300/303 が閉じたのと同じクラスの穴）
- 行内「直す」の click（:250 付近）と候補 checkbox の change（:266 付近）は disabled 属性のみの保護でリスナーガードなし（行番号は要再確認）
- 300 で行内コントロールは syncButtons の 2 ループ（fixButtons / candidateBoxes）で disabled 同期済み。行は setRows で作り直される

### 実装手順
1. Red: 無効化した対象への合成発火でハンドラが呼ばれることを示すテストを失敗させる
2. ガードを追加する（再分析は `busy || applying` の reader 参照に寄せる。行内コントロールは 303 パターンどおりリスナー生成時に reader を渡す）
3. Green にして `make check` を緑にする

### 落とし穴
- 再分析 listener のガードを `busy || applying` にしても、解放は syncButtons の単一経路なので競合しない（298/300 の解放経路分離を壊さない）
- checkbox の change は jsdom が disabled でも発火する前提でリスナー側を主張する（300 の待ち中テストは状態変化の不発で pin 済み・本 PBI はリスナー直撃）
- 行内コントロールのリスナーは setRows で作り直されるため、303 の selectLocked のように生成時に reader を渡す形にする（300 の追跡配列の扱いを壊さない）
- コードコメントにタスク ID（PBI 番号等）を書かない（リポジトリ規約）

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] コードレビュー完了（GitHub PR #67 で approve→マージ済み 573da3f。DoD の approve 必須を充足）
- [x] ガード判定の基準（ロック状態の真実源の参照方法）を実装記録に残す
- [x] ドキュメント更新済み（製品挙動に触れない防御のため CHANGELOG 不要の判断を記録）

## 実装記録
- 実装（2026-12-07・fix/304-lock-listener-guards）: ガード判定の真実源は `showPreview` 内の `isLocked` reader（旧 `selectLocked` を改名。`busy || applying` の単一式で、syncButtons が disabled 属性へ書く式と同一）。参照方法はリスナー生成時の reader 受け渡し（303 パターン）: renderSelect は第5引数 `isLocked?` で受け、行内コントロールは `RenderRowCallbacks.isLocked` に必須化して `showPreview` の `rowCallbacks` で渡す。`isLocked` はイベント発火時に読む（render 時に capture しない）ため、待ちの最中に setRows で作り直された行も同じ判定になる。再分析 listener は `if (busy)` → `if (isLocked())` に寄せた（busy のみ見ていた穴を閉じる。解放は syncButtons 単一経路のため 298/300 の解放経路分離に影響なし）
- テスト: `tests/ui/preview.test.ts` の `showPreview row controls lock` に4件追加（適用待ち中の再分析・直す・候補トグル programmatic 発火の不発＋待ち明けの実行、再分析中の再押下不発）。jsdom は無効要素にも合成イベントを届ける前提を各テストにコメント。Red（3件失敗・busy 側 pin は既存ガードで通過）→ Green（43 passed）を確認
- CHANGELOG 不要の判断: 利用者可視の挙動変更なし（既存の disabled 保護と同等の到達不能経路をリスナー側でも閉じる防御のみ）。文言・表示・フロー不変のため節追加なし

## 出どころ
- ラウンド D（PR #59・892a761）ブランチ全体レビュー Minor 1（preview.ts:501 再分析 listener が busy のみ）+ Minor 2（行内リスナーは属性のみ保護・303 との非対称）（2026-12-06、進捗台帳 `.superpowers/sdd/progress.md`）
