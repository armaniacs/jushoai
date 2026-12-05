# PBI: undo 履歴をタブメモリへ退避する (案 C)

## ユーザーストーリー
拡張でフォーム記入を取り消したい利用者として、ページを再読み込みしても直前の記入を undo できる状態が残っていてほしい、なぜなら 現在 undo 履歴は content script のメモリにしかなく、履歴の入口がプレビューパネルの表示に依存しているため、再読み込みや content script の再起動で取り消す機会が消えるから

## 優先度
- 順位: 5 / 5
- RICEスコア: 11 (Reach=2 / Impact=1 / Confidence=80% / Effort=0.15人週)
- 根拠: S1 の一次問題 (適用中にパネルを閉じると undo が届かない) は適用中ロック (コミット 1548898) で既に解決済み。本 PBI の残り価値は「リロード後も undo が生きる」「undo の入口がパネル存続に依存しない」という頑健性の追加で、影響は undo を使い込む層に限られる (Reach=2)。undo UI の露出は製品判断を伴うため Confidence も 80% に留める。5 候補中最下位だが、PBI-270 の台帳に「後続作業として残す」と明記された約束の消化である

## ビジネス価値
- undo の可到性がパネルの存続から切り離され、content script 再起動 (ページ再読み込み) を挟んでも直前の記入を取り消せる
- undo 履歴の唯一の入口であるプレビューパネルが、将来的に閉じ方を変えても undo 機能が壊れない (層の分離)

## BDD受け入れシナリオ

```gherkin
Scenario: 再読み込み後も undo が届く
  Given 注入済みの undo 履歴がある
  When  ページを再読み込みする (content script が再起動する)
  Then  直前の記入に対する undo 操作が機能する (タブメモリから履歴を復元)

Scenario: 別タブの履歴は漏れない
  Given タブ A に undo 履歴がある
  When  タブ B で同じサイトを開く
  Then  タブ B からタブ A の履歴は見えない (タブスコープの規約を維持)

Scenario: undo できない行は正直に報告する
  Given 再読み込み後に注入対象の input 要素がページから消えている
  When  undo を実行する
  Then  その行は「取り消せない」として報告され、取り消せる行だけが空状態に戻る
```

## 受け入れ基準
- [x] undo 履歴 (UndoEntry) が content script メモリに加えてタブメモリへ退避され、content script 再起動後に復元される
- [x] undo の入口がパネル表示に依存しない (案 C の趣旨: 可到性をパネル存続から切る)
- [x] 永続化 (storage) には置かない (AGENTS.md の「undo は送信・永続化なし」の前提を維持。タブメモリはタブのセッション範囲)
- [x] tab-scope 規約 (snapshot の扱い・consumeGuest 等の既存約束) を破らない
- [x] undo 履歴の上限は現行メモリ版と同一
- [x] `make check` 緑・`make eval` 3 passed

## テスト戦略
- E2E: なし (samples で再読み込み後の undo を手動確認)
- 統合: tabMemory への退避・復元を content script 起動 (2 度目の mount) で検証。undo 実行の入口 (新設する場合) からの連鎖を 1 本
- 単体: 退避データの直列化 / 復元 (壊れたデータ・上限超過・要素解決失敗) の境界ケース。要素が消えた行の「取り消せない」報告

## 見積もり
0.15人週（要チームでの見積もり）

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
grep -n "undo" src/dom/fill-plan.ts | head -15
grep -n "undo\|undoCount" src/content/fill-flow.ts src/content/preview-bind.ts
```
PBI-270 の台帳注記 (コミット 92455c6) と現行コードによる現状:

- undo 履歴は content script のメモリにだけ置かれる (AGENTS.md アーキテクチャ節「注入後の undo (fill-plan.ts の undoFill) は履歴を content script のメモリにだけ置き (送信・永続化なし)」)
- `src/dom/fill-plan.ts:68` の `undoFill` が空状態への復帰を担い、`:186-235` で `UndoEntry` を組み立てる
- 消費は `src/content/fill-flow.ts` と `src/content/preview-bind.ts`。undo の入口はプレビューパネルの表示 (undo 行) のみ
- S1 の問題 (適用中の閉じで undo が到達不能になる) は適用中ロックで解決済み。本 PBI は退避による頑健性の追加

### 設計論点 (着手前にユーザーへ確認を推奨)
1. **復元後の undo UI をどこに出すか**。パネルなしで undo する入口が必要 (フローティング通知層へのボタン・拡張の popup からの操作・注入時の通知への追加など)。どれにするかは製品判断
2. **履歴の寿命**。タブメモリはタブのセッション範囲で消える (閉じたら消える)。リロード耐性までを保証し、タブ間・セッション越えはしない

### 実装手順
1. Red: content script 再起動 (mount 2 度) を模したテストで、履歴復元後の undo が機能することを期待して失敗させる
2. 履歴のタブメモリ退避を実装する。退避は値のコピーで行い、双方向参照を作らない (tabMemory は参照渡しの規約。PBI-252 スパイク §6.2)
3. undo 入口を設計論点 1 の判断に沿って実装する
4. 要素解決に失敗した行の報告 (取り消せない行の正直な表示) を undoFill 経路に足す
5. `make check` を緑にする

### 落とし穴
- **undo 対象の input 要素は再読み込み後も同じ DOM とは限らない** (SPA・動的ページ)。要素が消えた行は「取り消せない」と正直に報告し、黙って skip しない (undoFill は filled 行だけを空状態に戻す規約を維持)
- **ユーザーが追記した欄は snapshot が一致しないため触らない** 既存規約は復元後も維持する
- **undoCount の二重読み** (fill-flow と preview-bind の両方が undo 件数を扱う) は PBI-252 系の round-2 spine 課題と隣接。本 PBI で履歴所有者を 1 つに寄せて整理してもよい (その場合は理由を実装記録に残す)
- タブメモリへの退避で「送信・永続化なし」の前提を破らない。storage (chrome.storage) には置かない
- コードコメントにタスク ID (PBI 番号等) を書かない (リポジトリ規約)

## Definition of Done
- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] コードレビュー完了（GitHub PR での approve を必須とする）→ タスクレビュー (spec ✅ / 品質 Approved) とブランチ全体レビュー (Ready to merge) は緑。PR #57 でマージ済み (777da9b)
- [x] undo 入口の製品判断 (設計論点 1) がユーザー確認済みで、実装記録に判断と理由が残っている（フローティングチップ。2026-12-05 にユーザー確定。下記実装記録）
- [x] ドキュメント更新済み（AGENTS.md の undo 記載を現行実装に更新。CHANGELOG [Unreleased] には Added として記載）

## 実装記録 (2026-12-05)

- 退避先: ブリーフの「タブメモリ」を content script 内の tabScopeMemory と読むと content script 再起動で一緒に消えるため、**背景の揮発メモリ** (`src/undo-stash-store.ts`) への退避とした。タブ単位 (sender.tab.id)・host フィルタと拡張自身からの要求のみ受付・chrome.storage 不使用・ネットワーク不使用・タブ閉じで破棄。背景の休止で消える best-effort は限界として実装記録に明記。tab-scope.ts が規約の所有者のまま backing を注入する構成。AGENTS.md の undo 文を現行実装へ更新済み (実装コミット f8bceba)
- 退避は値コピー (欄の署名 + 注入値の 2 キーのみ・追加キーを拒否する parser)。署名のない欄は退避から外す。上限は現行メモリ版と同一 (現行は lastUndo の置換 semantics で実質直近 1 履歴。新実装も同じ置換 semantics)
- undo 入口: フローティングチップ (右下・閉じた Shadow DOM・自動消去 60 秒・結果表示 8 秒。ユーザー確定の製品判断)。適用成功後 (undoCount > 0 のとき・既存 undo 行と同一条件) と再起動後の復元後の 2 入口が同じ one-shot 履歴を消費。パネルの undo 行は現行どおり
- 消えた欄は「取り消せない」と件数報告、追記欄は snapshot 不一致で触らない (既存規約どおり)。undoCount の所有整理は行わず、表示条件の共通化に留めた (既存条件と同一のため)
- 最終レビューで host なし peek を既定拒否へ強化 (到達経路のない防御・8ecb527)
- マージ後の E2E ゲートで 2 点の不具合が判明: チップのホストがバナーと同じマウントフック属性 (`data-jushoai`) を持ち、バナーより先にマウントされるため属性ベースの UI 探索と衝突すること。除外 teardown がチップを閉じておらず、除外直後のページにチップが残ること。チップのホストにはバナー側のフック属性を刻印せず (`createShadowHost` に `mountHook` オプションを追加)、`stop()` でチップも閉じるようにした (修正コミット 81aff40・PR #58 でマージ済み 5918797。修正後の E2E は Firefox 25/25・Chrome 28/28)
- 上記修正に合わせ、チップホストの属性ピン (undo-chip 単体・undo-restart 統合) を新不変条件「チップのホストはフック属性を持たない」へ反転
- 詳細な実装記録はローカル `.superpowers/sdd/pbi-297-report.md` (git 管理外)

## 出どころ
- PBI-270 全体再レビュー後修正 (コミット 1548898・台帳注記 92455c6) の記録「undo の履歴はこのパネルからしか届かない。履歴をタブメモリへ退避する案は後続作業として残し、本修正では実装しない」(S1+S2 修正時のコントローラ裁定で案 C として退避されたもの)
- 修正報告 `.superpowers/sdd/s12-fix-report.md` §5 Concerns (2026-12-05、git 管理外)
