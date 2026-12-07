# 設計：ボタン押下の即時反応と実行段階の進捗表示

- 日付: 2026-12-07
- 対象PBI: `pbi/2026-12-07-307-fix-press-feedback-progress.md`（A＋B）
- 範囲外: 初回遅延自体の短縮は PBI-308（次バージョン）

## 背景

初回に開いたページで青ボタンを数回押さないと動かないように見える報告。調査の結果、1回目の裏で重い初回処理が走る間、2回目以降の押下が `guardedRun` の `running` ガードで無表示に捨てられ、1回目の完了と「4度目の押下」が偶然重なって見える。ボタンに処理中状態が存在しない（`ButtonHandle` は `setStatus`／`showError` のみ）。

## 通信タイミング（コード確認済み・設計の前提）

- 青ボタン押下〜プレビュー表示の間に AI プロバイダへの通信は無い。`getAiStatus` はクラウド系では設定検証のみのローカル計算（`src/ai/status.ts`）、分類はローカル（`prepare`）。
- 通信が飛ぶのはプレビューの「AIで分析」押下時のみ（再分析 → `ai-classify` → fetch）。同経路は `AuditedClassifier` で包まれ、送信内容と応答が監査ログ（`purpose='classify'`、7日・1000件・4MB上限）に全件記録される。接続テストは `purpose='connection-test'` で同様に記録される。
- よって段階名に AI への言及を含めない。「AI確認済み」案は廃止。

## 設計

### 1. ボタンの busy 層（`src/ui/button.ts`）

- `ButtonHandle` に `setBusy(active: boolean)` を追加。busy 時はバッジ文言を「解析中…」にし、パルス用 CSS クラスで処理中を示す。ボタンは押下可能なままにする（再押下の応答のため無効化しない）。
- busy は `lastInfo`（AI状態）とは別の表示層に持つ。`showError(transient)` が4秒後に `lastInfo` へ戻す仕組みと混ざると復帰後に「解析中…」が残留するため。
- 処理終了時は busy 解除→ `setStatus(lastInfo)` の順に戻す。文言変更の都度 `reposition()` を呼ぶ（既存作法どおり）。
- ページ由来の文字列は `textContent` のみ。`aria-live` は既存運用（エラーのみ polite）に合わせ、busy の連呼はしない。

### 2. 実行フローの配線（`content.ts`・`start-run.ts`）

- `guardedRun` の冒頭、`running` チェックの前で `button.setBusy(true)` を同期的（最初の await より前）に呼ぶ。`finally` 相当の全経路（成功・失敗・早期リターンの設定誘導を含む）で `setBusy(false)` に戻す。
- 実行中の再押下は `running` ガードで二重実行を始めず、busy 表示の再主張（短いパルス）だけ行う。
- `startRun` に任意ポート `onPhase?(phase)` を追加し、節目で呼ぶ。「準備中」（状態読込後）→「分類中」（分類終了後）→「確認待ち」（送信ゲート表示時のみ）→プレビュー表示またはエラー・早期リターンで閉じる。段階表示も一時表示とし、終了時は状態表示へ復帰する。
- `suppressClick`（ドラッグ後の click 抑制）との干渉に注意。再押下応答は click ハンドラではなく `guardedRun` 側で扱う。

### 3. 「AIで分析」押下時の通信ダイジェスト（プレビュー側）

- 既存の分析中ロック（ボタン・選択欄の無効化）は変えない。これに加えて通信のダイジェスト（プロバイダ名・モデル・送信欄数・送信ゲートの決定内容。値は一切出さない）と「監査ログに記録しました」旨を出す。
- 監査記録の仕組み自体は既存（`AuditedClassifier`）のため新設しない。表示で裏付ける。

### 4. エラー・復帰

- `showError` 経路は変更しない。失敗時は busy 解除→ `showError` の順で、4秒復帰の挙動は現状維持。

## テスト方針

- 単体（多数）: busy の表示・解除・復帰（`lastInfo` 非汚染）、再押下パルス、`onPhase` 呼び順。
- 統合（中）: `guardedRun` の二重実行抑止＋可視応答。
- E2E 新規なし、既存シナリオの緑を維持。`make check` 緑が DoD。
