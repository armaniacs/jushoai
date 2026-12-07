# PBI: ボタン押下の即時反応と実行段階の進捗表示

## ユーザーストーリー
フォームを記入する利用者として、青いボタンを押したらすぐに何らかの反応と進捗が見たい、なぜなら初回に開いたページでは数回押さないと動かないように見え（teamdelta.jp 初回・classmethod 初フォームで再現、後のページでは1回で動作）、「壊れているのか」と不安になり連打してしまうから。拡張を修正する開発者として、実行中の再押下が黙って捨てられないようにしたい、なぜなら `guardedRun` の `running` ガードが無表示で弾く現状では、遅延の原因切り分けが利用者の体感任せになるから。

## 優先度
- 順位: 1 / 2（本ラウンド）
- RICEスコア: 12 (Reach=3 / Impact=1 / Confidence=80% / Effort=0.2人週)
- 根拠: コールド状態の初回押下は全利用者が踏む。報告どおり「4度目で変化」は preview が開くまでの数秒を無表示で待たせた結果であり、修正は表示層に閉じる。ユーザー判断で A（即時busy）＋B（段階表示）を1件に束ねる。C（遅延自体の短縮）は PBI-308 として次バージョンで実施する

## BDD受け入れシナリオ

```gherkin
Scenario: 押下直後に処理中が分かる
  Given フォームのあるページを開いた直後（コールド状態でもよい）
  When  青いボタンを1回押す
  Then  同期的にボタン表示が処理中（文言・バッジ等）に変わる
  And   処理が終わるとプレビューが開くか、既存のエラー表示が出る

Scenario: 実行中の再押下は黙って捨てられない
  Given 1回目の実行が進行中である
  When  ボタンをもう一度押す
  Then  二重実行は始まらず、実行中であることが分かる表示（パルス・文言維持等）になる

Scenario: 段階の進捗が見える
  Given ボタンを押して実行が始まった
  When  実行が AI確認→分類→送信確認の段階を進む
  Then  ボタン近くに現在の段階が分かる表示が出る（3〜4段階に絞り、チラつかない）

Scenario: 失敗時は既存のエラー表示が保たれる
  Given 実行が失敗した
  When  処理が終わる
  Then  処理中表示は残らず、既存の showError と同じ扱いで理由が表示される
```

## 受け入れ基準
- [x] 押下ハンドラの最初の await より前（同期的）に処理中表示へ切り替わる
- [x] 実行中の再押下で二重実行が始まらず、何らかの目に見える応答がある
- [x] AI確認／分類／送信確認の段階で表示が更新される（段階名は実装時に確定、3〜4段階）
- [x] 成功・失敗・早期リターン（未設定時の設定誘導を含む）の全経路で処理中表示が残らない
- [x] ページ由来の文字列は `textContent` のみ（`innerHTML` を使わない）
- [x] `make check` 緑（既存の button・content 系テストの更新を含む）

## テスト戦略
- 単体（多数）: `tests/ui/button.test.ts` 系に busy 状態の表示・解除・再押下応答を追加（`grep -n "showError\|setStatus" src/ui/button.ts tests/ui/ tests/content/` で所在確定）
- 統合（中）: `guardedRun` の二重実行抑止と可視応答（`src/entrypoints/content.ts` の guardedRun、テストは `tests/content/` 配下の同名領域）
- E2E（最小）: 既存シナリオの緑を維持、新規シナリオは追加しない（文言の多言語ゆれを避ける）

## 見積もり
0.2人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認（着手前に必ず実行すること）
```bash
grep -rn "running\b" src/entrypoints/content.ts | head
grep -n "setStatus\|showError\|errorTimer\|lastInfo" src/ui/button.ts | head -n 20
grep -n "button.setStatus\|showError\|confirmEgress" src/content/start-run.ts
```
- 実行中再押下の無表示捨て: `src/entrypoints/content.ts:231 guardedRun` の `running` ガード（`return true` で何も表示しない）
- ボタンに処理中状態が無い: `src/ui/button.ts:18 ButtonHandle` は setStatus／showError のみ（busy 系は除外ダイアログ登録処理専用の `setRegisterBusy` であり本流には無い）
- 段階表示の更新点候補: `src/content/start-run.ts:129`（AI状態反映）、`:264`（終了時状態再読込）、分類〜送信ゲート間（`confirmEgress` 呼び出し前後）。文言は `src/ai/failure-text.ts` の作法（表に集約・呼び側で sniff しない）に合わせる

### 実装手順（Outside-In の縦スライス順）
1. ボタンの busy 表示の単体テストを先に書いて失敗させる（表示→解除の往復）
2. `guardedRun` の再押下応答のテストを書いて失敗させる（二重実行なし＋可視応答あり）
3. 最小実装（busy の設定／解除を finally 相当の全経路に配置）
4. 段階表示の更新点を `startRun` に足し、文言を固定するテストを追加して緑にする
5. `make check` を通す

### 落とし穴
- `showError(transient)` は4秒後に `lastInfo` へ戻す。busy 文言を `lastInfo` に混ぜるとエラー復帰後に「解析中…」が残るため、busy は status とは別の表示層に持つか、復帰先を分ける
- 文言変更後は `reposition()` が要る（ボタン幅が変わる）。`setStatus`／`showError` と同じく更新直後に呼ぶ
- `suppressClick`（ドラッグ後の click 抑制）との干渉に注意。busy 中の押下応答は click ハンドラの `onClick` 経路ではなく `guardedRun` 側で扱う
- 読み上げ対応は既存の `aria-live` 運用（エラー時のみ polite）に合わせ、処理中の連呼にならないよう控えめにする
- C（PBI-308）が遅延自体を短縮しても本 PBI の表示は残す。表示と高速化は独立の価値のため削らない

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] `make check` 緑
- [x] コードレビュー完了（2026-12-07・事後レビュー。判定 Approved。指摘 Minor 1 件（start-run.ts:128 の段階順コメント）を本ブランチで修正。詳細は下のレビュー記録）
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み（CHANGELOG の 0.3.0 節へ3段階化の1行。0.2.6 節の4段階表記は公開済み Release の履歴として残す）
- [x] マージ後、マイナーバージョンを上げる（0.3.0 へ。版上げ差分は本ブランチの PR で着陸。タグ push はユーザー判断で除外〔2026-12-07〕のため、リリース実行はユーザー作業として残す）

## 実装者向け注記（履歴）
- 既実装チェック済み（2026-12-07）: `grep -n "setBusy\|busy\|解析中\|処理中" src/ui/button.ts src/entrypoints/content.ts src/content/start-run.ts` — 本流の busy／進捗表示は未実装。busy 系は除外ダイアログの登録処理専用のみ
- ユーザー判断の記録: A＋B を1件に束ねる（分割提案を却下）。C は backlog ではなく次バージョンの実装対象（PBI-308）とする
- 実装記録（2026-12-07・fix/307-press-feedback-progress）: busy はメインボタン文言層、status/error はバッジ層に分離（transient 4秒復帰との混ざり防止）。`guardedRun` を `src/content/guarded-run.ts` に抽出して同期busy＋finally解除＋再押下pulseを単一所有化（`content.ts` は文言対応のみ残す）。段階は preparing（guardedRun）→ai-check→egress→classify（startRun）の4段階、文言は `RUN_STAGE_TEXT` 対応表に集約。除外切替の `stop()` では実行中ガードを消さず旧ハンドルで完走させる（押下は pulse、二重実行なし）。aria-live は付けない（読み上げはエラー時のみ polite を維持）
- 知覚化の修正記録（2026-12-07・fix/307-busy-min-visible）: ウォーム状態では全 await が microtask で解決し、一度も描画されずに busy が消えることが判明（ペイントは macrotask を挟まないと起きない）。`setBusy('preparing')` 直後に1タスク譲歩して初回描画を保証し、`finally` で最低表示時間（`MIN_BUSY_VISIBLE_MS`=500ms）を満たしてから解除する。待つのは preview 表示後のラベル戻しだけであり、実行完了は遅らせない。ガード登録は譲歩より前（同期的）に行い、隙間の二重押下でも二重実行にならない
- 事後レビュー記録（2026-12-07・pbi-delivery-loop Phase 4A の 307 残DoD片付け）: 対象 f9059e3・9796d59・e7b7f62・1313819。判定 Approved。確認点: (1) busy の設定は guardedRun の同期区間＋finally 解除で全経路カバー、showError（バッジ層）との混ざりなし。(2) 再押下は running ガード＋pulse で二重実行なし、除外切替 stop() でも旧ハンドル完走。(3) 文言は RUN_STAGE_TEXT 対応表に集約・textContent のみ・aria-live 不変で不変条件に適合。(4) CI 証拠: PR #65 の check（`make check` 相当）＋両ブラウザ E2E が現行 HEAD で緑。指摘 Minor 1 件: start-run.ts:128 の段階順コメント（準備中→分類→送信確認）が実コード順（preparing→egress→classify）と不一致 → 本ブランチで修正。v0.2.6 公開ノートに4段階表記が残る件は履歴として残し、0.3.0 節で3段階化を正とする
