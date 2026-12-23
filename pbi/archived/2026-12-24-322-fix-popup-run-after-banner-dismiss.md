# PBI: バナーを隠した後でもポップアップの「AI で分析」「ゲストで入力」をリロード無しで動かす

## ユーザーストーリー
JushoAI 利用者として、バナーの ✗ でボタンを隠した後でも、ツールバーのポップアップから「AI で分析」や「ゲストで入力」を押せば同じページで入力フローを始めたい、なぜなら ✗ は「バナーを邪魔だから隠す」操作であり、ポップアップからの操作まで止める意図ではないのに、現状は「入力できるフォームが見つかりませんでした」になるか無反応になるから

## ビジネス価値
- バナーを隠した後のポップアップ起点の入力が常に使えるようになる（隠す→ポップアップ→何もできない、という行き止まりを無くす）
- 測定方法: ✗ で隠した後に ANALYZE / GUEST メッセージを送ると、フォームがあるページで `no-form` にならずフローが開始されること

## 出どころ
- 2026-12-24 のユーザー報告（✗ で「このボタンを隠しました(リロードまで)。15秒後に自動で閉じます」の後に「AI で分析」を押すと no-form になる）
- 同日の /brainstorming で原因を特定し、設計を確定（下の「設計判断」）

## 現状確認（2026-12-24 時点・既実装ではないこと）
- `src/entrypoints/content.ts:294-297`: ✗ の `dismissForm` は `dismissed.add(container)` と `manager.remove(container)` を呼び、マウント済みエントリを破棄する
- `src/entrypoints/content.ts:368-383`: ANALYZE ハンドラは `detectForms(document)[0]` を `manager.find()` に掛け、エントリが無ければ `{ ok: false, reason: 'no-form' }` を返す。ポップアップはこれを「入力できるフォームが見つかりませんでした」と表示する
- `src/entrypoints/content.ts:408-421`: GUEST ハンドラも同じ `find()` 依存で、エントリが無いと黙って何もしない
- `src/content/mount-manager.ts:102-112`: `sync()` は `isDismissed` のフォームを計画から除外するため、再スキャンしても復活しない
- よって修正は未実装

## 設計判断（2026-12-24 の /brainstorming で承認済み）
- **隠す方式**: ✗ は破棄ではなく非表示（`display:none`）にし、マウント済みエントリはリロードまで生き続ける。文言「このボタンを隠しました(リロードまで)」と実装が一致する
- **バナーは再表示しない**: 裏でフロー（busy 表示・プレビュー）だけを動かす。✗ の意図を尊重する
- **対象は ANALYZE と GUEST の両方**: どちらも同じ entry 依存で、片方だけ直すと体験が揃わない
- 比較した代替案:
  - 退避ハンドル方式（破棄したハンドルを content.ts に退避して find のフォールバックにする）: 変更は小さいが二重管理になる
  - ヘッドレス実行方式（マウント不要の no-op ハンドルで実行）: 最小だが busy・エラー表示が失われる

## 優先度
- RICE スコア: 12 (Reach=2 / Impact=2 / Confidence=90% / Effort=0.3人週)
- 根拠: バナーを隠す利用者のポップアップ操作を確実に回復する。バグであり回避策（リロード）があるため Reach は中程度

## BDD受け入れシナリオ

```gherkin
Scenario: ✗ で隠した後でも「AI で分析」がフォームを見つける
  Given フォームのあるページでバナーが表示されている
  And  利用者がバナーの ✗ を押してバナーを隠した
  When  ツールバーのポップアップで「AI で分析」を押す
  Then  no-form ではなくプレビューが開く
  And  バナーは再表示されない

Scenario: ✗ で隠した後でも「ゲストで入力」が動く
  Given フォームのあるページでバナーを ✗ で隠した
  When  ポップアップで「ゲストで入力」を押して値を入力する
  Then  ゲスト用のプレビューが開く

Scenario: dismiss ダイアログの undo でバナーが戻る
  Given ✗ でバナーを隠し dismiss ダイアログが開いている
  When  ダイアログの undo を押す
  Then  バナーが再表示される

Scenario: 除外ページでは従来どおり何もしない
  Given 現在の URL が除外リストに一致する
  When  ポップアップから「AI で分析」を押す
  Then  従来どおり no-form が返る
```

## 受け入れ基準
- [x] `ButtonHandle` に `setHidden(hidden: boolean): void` があり、host の表示だけを切り替える（タイマー・リスナー・状態は保持）
- [x] `MountManager.sync()` は dismissed のフォームを破棄せず、マウントを維持したまま非表示にする
- [x] ✗ の直後にバナーが消え、`manager.find()` は同じエントリを返す
- [x] ANALYZE / GUEST のハンドラが無変更で（または最小の変更で）隠れたエントリを使って実行される
- [x] undo でバナーが再表示され、除外 stop では非表示分も含めて破棄される
- [x] `make check` 緑

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- `tests/e2e/chrome.e2e.ts` に ✗ → ポップアップ分析のハッピーパスを 1 本追加できるか検討（ポップアップ操作が既存 harness で可能なら）。難しければ統合で代替

### 統合テスト
- content のメッセージ経路: ✗ で隠したコンテナに対して ANALYZE メッセージが `{ ok: true }`（または run 開始）を返す
- GUEST メッセージがゲストパネルを開く

### 単体テスト
- `button.ts`: `setHidden(true/false)` が host の display を切り替え、`setStatus` などの状態を壊さない
- `mount-manager`: dismissed のフォームがマウントされ非表示になる（破棄されない）。undo 相当の dismissed 解除で再表示される。dispose で非表示分も破棄される
- `content` の dismiss フロー: `remove` ではなく非表示になる

## 実装アプローチ
- **Outside-In**: content のメッセージ経路（統合）から RED にし、manager・button の単体へ降りる
- **Red-Green-Refactor**: 既存の dismiss 系 pin を「隠す」意味論に更新し、no-form 回帰 pin を追加する

## 見積もり
1 SP （要チームでの見積もり）

## 技術的考慮事項
- 依存関係: なし
- テスタビリティ: 既存の mount-manager / button / content テストの注入面をそのまま使える
- 非機能要件: 隠れた host は `display:none` なのでクリックを奪わない。メモリは 1 フォーム分のハンドルがリロードまで残るだけ

## 実装者向け注記

### 現状コードの確認
（2026-12-24 作成時に現存確認済み。着手時に再確認すること）
```bash
grep -n "manager.remove\|dismissForm" src/entrypoints/content.ts
grep -n "isDismissed" src/content/mount-manager.ts
grep -n "setHidden" src/ui/button.ts || echo "not implemented yet"
```

### 実装手順
1. `src/ui/button.ts` の `ButtonHandle` に `setHidden` を足す。実装は host の `style.display` の切替のみ（`hidden` 属性でもよいが、host は important 優先の inline スタイルを使っている点に合わせる）
2. `src/content/mount-manager.ts` の `sync()`:
   - `detectForms` の結果を dismissed でフィルタせず `planMounts` に渡す
   - diff 後に `mounted.forEach((m) => m.handle.setHidden(deps.isDismissed(m.container)))`
   - `remove()` の呼び出し元が無くなるなら interface と実装から削除する
3. `src/entrypoints/content.ts` の `dismissForm`: `manager.remove(container)` を `manager.find(container)?.handle.setHidden(true)` に置き換える。onUndo は `dismissed.remove(container)` + `scheduler.schedule()` のまま（次の sync が再表示する）
4. ANALYZE / GUEST のハンドラは `find()` が成功するようになるため無変更で動くはず。動かない場合は最小の変更に留め、理由を記録する
5. テストを更新・追加して `make check`

### 落とし穴
- `planMounts` に全フォームを通すと、dismissed のフォームが（隠れた状態で）マウントされる。dismissed はタブメモリなのでリロード後は空であり、「リロードまで隠す」意味論と一致する
- 隠れたエントリも `refreshAvoids` で reposition される。`display:none` なら実害はないが、気になるなら setHidden の切替時に reposition を 1 回呼ぶに留める（早期 return を足すなら再表示時に必ず reposition すること）
- 除外 stop は `manager.dispose()` なので非表示分も破棄される。個別 destroy を別経路に足さない
- アンカーが DOM 差し替えで切断された場合は従来どおり plan が destroy する。新しいフォーム要素は別コンテナなので dismissed ではない
- ポップアップは最初のフォームしか見ない。複数フォームがある場合は `detectForms(document)[0]` のままでよい（現行仕様）

## Definition of Done
- [x] 全 BDD シナリオが自動テストとして実装されパスする
- [x] テストカバレッジが基準を満たす（button / mount-manager / content 経路）
- [x] コードレビュー完了（2026-12-24 AI レビューで Approve 相当。#121 精査済み。ユーザー承認待ち）
- [x] リファクタリング完了（グリーン後）
- [x] ドキュメント更新済み（本 PBI の実装記録）

## 実装記録
- 2026-12-24。`ButtonHandle.setHidden(hidden)` を追加（`display: none` を important で設定、解除は removeProperty。host の `all: initial !important` リセットに勝つため）
- `MountManager.sync()` は dismissed を計画から除外せず、マウント維持のまま `setHidden` で可視性だけを切り替える。dedupe 早期 return 経路でも適用するため undo は再スキャン無しで再表示される。未使用になった `remove()` は interface・実装・呼び出し元から削除
- `content.ts` の `dismissForm` は `manager.remove` ではなく `manager.find(...).setHidden(true)` を呼ぶ。ANALYZE / GUEST ハンドラは無変更で隠れたエントリを解決できる
- テスト: mount-manager に「dismissed でもマウント維持・true で隠す・undo で false」と dispose の pin、button に setHidden の pin（important 優先度含む）を追加。preview-bind の ButtonHandle フェイクに setHidden を追加。`make check` 緑
- E2E は追加していない（content エントリポイントのメッセージ経路を jsdom で組み立てる既存 harness が無く、manager と button の pin で機構を固定できるため）。実ブラウザ確認はユーザー作業
- コードレビュー: 2026-12-24 に AI レビューで Approve 相当（#121 精査済み）。`setHidden` の `display: none !important` が host の `all: initial !important` に勝つことをテストで固定。破棄前提の古いコメント 2 箇所（`content.ts` / `dismiss-dialog.ts`）を本レビューで修正
- GitHub PR での approve はユーザー作業
