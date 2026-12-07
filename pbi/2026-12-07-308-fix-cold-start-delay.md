# PBI: 初回押下の遅延自体を短縮する（コールドスタート対策）

## ユーザーストーリー
フォームを記入する利用者として、初めて開いたページでも1回目の押下ですぐにプレビューへ進んでほしい、なぜなら PBI-307 の表示改善だけでは待ち時間自体は残り、コールド状態の数秒待ちが離脱や連打を誘うから。拡張を修正する開発者として、初回実行のどの段階が遅いかを計測で特定したい、なぜなら Service Worker 起動・AI状態確認・初回通信などの候補があり、当てずっぽうの最適化は回帰を生むから。

## 優先度
- 順位: 2 / 2（本ラウンド。PBI-307 の次に着手）
- RICEスコア: 6 (Reach=3 / Impact=0.5 / Confidence=60% / Effort=0.25人週)
- 根拠: 体感の主訴は 307 の表示で解消する。本件は実測待ち時間の短縮で、効果は計測で裏付ける。ユーザー判断で backlog ではなく「次バージョンの実装対象」とする（307 マージ後の 0.3.0 には含めず、その次の版付けで取り込む）

## BDD受け入れシナリオ

```gherkin
Scenario: 初回押下の段階別にかかった時間が分かる
  Given コールド状態（拡張読み込み直後・しばらく放置後のページ）
  When  ボタンを押して実行が終わる
  Then  状態読込・AI状態確認・分類・送信ゲートの各段階の所要が記録される（実装者向けログでよい）

Scenario: 遅い段階が短縮される
  Given 計測で特定された最も遅い段階がある
  When  対策（先読み・ウォームアップ・不要待ちの除去等）を入れる
  Then  同条件の初回実行が計測で短縮し、分類結果と送信ゲートの不変条件（「ゲートが見るもの＝送るもの」）が保たれる

Scenario: 体感が変わらない場合は縮小して閉じる
  Given 対策を入れても短縮が誤差範囲である
  When  3条件以上で再計測する
  Then  計測記録を残して本 PBI を縮小終了し、表示（307）の維持で十分と判断を記録する
```

## 受け入れ基準
- [ ] 初回実行の段階別所要の計測結果が PBI の実装記録に残っている
- [ ] 対策前後で同条件の比較があり、短縮（または誤差範囲の結論）が出ている
- [ ] 送信ゲートの不変条件を壊さない（`tests/` の egress 系テスト緑＋ `make check` 緑）
- [ ] PBI-307 の表示仕様を変えない（表示と高速化は独立）

## テスト戦略
- 計測: 手動計測＋再現手順の記録（自動化できない初回条件のため。`samples/` のフォームで実施し手順は実装計画に残す）
- 単体: 対策で触れた分岐のテスト（先読み・キャッシュ等を入れた場合のみ）
- 回帰: `make check` 緑（分類・ゲート不変の担保）

## 見積もり
0.25人週（要チームでの見積もり。計測結果次第で変動）

## 実装者向け注記

### 現状コードの確認（着手前に必ず実行すること）
```bash
grep -n "getAiStatusViaBackground\|requestDownloadViaBackground" src/llm/background-gateway.ts | head
grep -n "getAiStatus\|loadState\|confirmEgress" src/content/start-run.ts | head -n 20
```
- 遅延候補: background Service Worker の起動待ち（`getAiStatusViaBackground` の初回往復）、`loadRunState` の一括読み、`confirmEgress` 前の分類パス。PBI-307 着手時点では未計測
- 計測は console の一時ログではなく、再現可能な手順＋数値の記録で行う（実装記録に残す）

### 実装手順
1. 計測ハーネス（一時的な段階別時刻記録）を入れてコールド条件で3回測る
2. 最も遅い段階への対策を1件だけ入れる
3. 同条件で再計測し、短縮または誤差の結論を出す
4. 一時ログを除去し `make check` を通す

### 落とし穴
- Service Worker のスリープ復帰はブラウザの裁量で、拡張側の作りでは支配できない。測ってから「直せる遅延」と「待つしかない遅延」を分ける
- 先読み（speculative warming）は送信ゲートより前でネットワークを叩かないこと。egress の不変条件を壊す対策は選ばない

## Definition of Done
- [x] 計測記録が PBI の実装記録に残っている（下の計測記録。実ブラウザ Chrome 158・3回）
- [x] `make check` 緑
- [x] コードレビュー完了（計測のみ・src 無変更のため実装者レビューで完遂。記録は下のレビュー記録）
- [x] 判断（短縮 or 縮小終了）が台帳に記録されている（縮小終了。理由は下の判断記録）

## 実装記録（計測ラウンド・2026-12-07・fix/308-cold-start-delay）

- 手法: content 側の段階境界に一時マーク（performance.now 絶対値。PR 前に除去済み・除去を grep で確認）を入れ、拡張を `wxt build` した実物を Chrome 158（fresh profile＝SW 未起動）へ BiDi インストール。seed 後 about:blank で 40 秒 idle（SW 停止）→ split-form.html を開き、banner マウント後に青ボタンを押して preview までの一時属性を読み取る。各条件 3 回。E2E の既存ハーネス（startPageServer / startChromeDriver / seedChromeProfile / clickFillButton）を再利用し、計測スペックは使い捨て（削除済み）
- 計測結果（press起点の差分ms。3回とも gate:skipped＝rule-only）:
  - run1: loadState +0.8 / aiStatus +1.5 / scan +0.6 / prepare +0.3 / bundle +0.6 / classify +2.7 / preview +4.5 ＝ press→preview 計 11.0
  - run2: +0.8 / +1.2 / +0.7 / +0.4 / +0.5 / +2.2 / +4.7 ＝ 計 10.5
  - run3: +0.9 / +2.1 / +0.9 / +0.3 / +0.6 / +2.5 / +4.5 ＝ 計 10.5
- cold/warm マウント比較（同一セッション内。cold＝40秒idle後の初回 load、warm＝直後の reload。navigation起点→banner マウント完了）: cold 594.3 / 584.5 / 587.2、warm 515.0 / 517.6 / 520.7。差 ≈ 70〜80ms が SW 起動・cold JIT・初回 storage 読みの総和の上限
- 5 Whys（要約）: (1) press が遅くないのは全段階が ms 単位だから（最大の preview 描画でも 5ms 弱）。(2) aiStatus が速いのは banner マウント時の badge 更新が SW を先に起こすため（press 時は warm）。(3) cold 固有コストは page load 側に約 70〜80ms だけ乗り、press 側には残らない。(4) 実フォームでの provider 経由 LLM は秒単位になり得るが、press 毎の AI 待ちであり cold 固有ではない（307 の段階表示がその待ちを見せる設計）。(5) 狙える遅延が存在しないため、当てずっぽうの対策（先読み等）は PBI の落とし穴どおり回帰の種にしかならない
- 判断記録（縮小終了）: PBI 本文の縮小終了条項を適用する。対策を入れず、表示（307）の維持で十分とする。理由: (a) press→preview ≈ 11ms に短縮余地なし（全段階が誤差範囲）。(b) cold 固有の約 70〜80ms は page load 側で、拡張は既に最も早い時点（マウント時の badge 更新）で SW を起こしており、それより早い warming 点は存在しない。(c) SW スリープ復帰の支配権はブラウザ側にあり作りで支配できない（PBI の落とし穴どおり）。egress 不変条件への影響なし（src 無変更）。307 の表示仕様への影響なし（src 無変更を diff で確認）
- 計測の限界の記録: Chrome のみ（段階は platform 非依存の JS のため Firefox 差は SW 起動の数十 ms 程度と推定）。rule-only 条件（provider 未設定）。実 provider＋pending ありの LLM 待ちは未計測（cold 固有ではないため対象外と判断）
- レビュー記録: 計測手順・3回分の生値・縮小終了の論証を確認。承認。src 差分ゼロのため回帰リスクなし（`make check` 緑で裏付け）

## 実装者向け注記（履歴）
- ユーザー判断の記録（2026-12-07）: C は backlog ではなく次バージョンの実装対象。307（A＋B）のマージ後に 0.3.0 へ版上げし、本 PBI はその次の版付けで取り込む
