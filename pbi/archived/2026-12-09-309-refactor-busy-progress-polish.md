# PBI: busy表示の仕上げ（幅不変ティックの再計算スキップ＋タイマー不変条件の明文化）

## ユーザーストーリー
保守者として、busy表示まわりの無駄と暗黙知をなくしたい、なぜなら毎秒の再計算は幅が変わらない限り不要であり、タイマー開始条件は読むだけでは分からないから

## ビジネス価値
- 直接のユーザー価値は生まないが、表示のちらつき・無駄なレイアウト計算の余地を潰し、将来の改修時の誤読を防ぐ
- 測定方法: 文言が変わらない秒ティックで `reposition()` が呼ばれないこと（単体テスト）、およびコード上に不変条件が明記されていること

## BDD受け入れシナリオ

```gherkin
Scenario: 幅が変わらない秒ティックでは位置の再計算を省く
  Given 青ボタンが分類中の busy 表示で、現在の文言が「分類中… 8秒」である
  When 1秒が経過しても文言が「分類中… 8秒」のまま変わらない
  Then ボタンの表示は維持され、位置の再計算は行われない

Scenario: 文言が変わるティックでは従来どおり位置を追従する
  Given 青ボタンが分類中の busy 表示である
  When 秒が進んで文言が「分類中… 8秒」から「分類中… 9秒」に変わる
  Then 新しい文言が表示され、位置の再計算が行われる（手動配置時も画面内に留まる）
```

## 受け入れ基準
- [ ] 文言が前回と同じ秒ティックでは `textContent` の書き換えと `reposition()` の両方をスキップする
- [ ] 文言が変わるティックでは従来どおり文言更新＋`reposition()` が行われる
- [ ] `setBusy` のタイマー開始条件（初回のみ開始・段階遷移では継続）がコメントとしてコードに明記されている
- [ ] 外部挙動不変（表示・タイミング・文言形式は現状どおり）
- [ ] 既存テスト全件が緑のまま（`tests/ui/button.test.ts` を含む）

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- 不要（表示・挙動不変のため既存E2Eでカバー。新規シナリオは単体で固定）

### 統合テスト
- 不要（呼び出し側の変更なし。`guarded-run`/`start-run` の既存テストが緑であること）

### 単体テスト
- 文言不変ティックで `reposition` が呼ばれないこと（`reposition` をスパイ化、fake timers で秒を進める）
- 文言変化ティックで `reposition` が呼ばれること
- 高速完了・`clearBusy`・`destroy` の既存振る舞いが変わらないこと（既存テストで保護）

## 実装アプローチ
- **Outside-In**: 単体テストから開始し、失敗を確認してから実装（E2E/統合は変更対象外のため省略し、その判断をここに記録する）
- **Red-Green-Refactor**: TDDサイクル
- **リファクタリング**: グリーンになるたびに品質改善

## 見積もり
1 （要チームでの見積もり。10行前後の変更＋テスト2件程度）

## 技術的考慮事項
- 依存関係: なし（`src/ui/button.ts` 内に閉じる。`ButtonHandle` のシグネチャ不変）
- テスタビリティ: `reposition` は既存テストと同様にスパイ化できる。fake timers で秒を進める
- 非機能要件: レイアウト計算の削減（微小）。フォント読み込み等で同文言でも実幅が変わる場合はスクロール・リサイズ・load 時の追従機構が既に拾うため対象外とする

## 実装者向け注記

### 現状コードの確認
（着手前に必ず実行すること）
```bash
# 進捗表示まわりの実装箇所
grep -n "renderBusy\|busyTimer\|busyStartedAt\|reposition()" src/ui/button.ts
```

確認済み（2026-12-09・PBI起票時）: `renderBusy` は `src/ui/button.ts:306-311` で文言更新＋無条件 `reposition()`、`setBusy` のタイマー開始は同 360-368（初回のみ開始の条件にコメントなし）、`wxt.config.ts:8-11` の `excludeSources` は `docs/**`・`pbi/**`・`plans/**` を除外済みのため本PBIの対象外。

### 実装手順
1. 単体テストを先に書く（幅不変ティックで `reposition` 未呼び出し、幅変化ティックで呼び出し）。失敗を確認する
2. `renderBusy` を変更する：次に表示すべき文言を組み立て、現在の `button.textContent` と同じなら何もしない（書き換えも `reposition()` もスキップ）。違う場合のみ従来どおり更新＋`reposition()`。スケッチ:
```ts
const renderBusy = () => {
  if (!busyStage) return;
  const sec = Math.max(0, Math.floor((Date.now() - busyStartedAt) / 1000));
  const next = sec === 0 ? RUN_STAGE_TEXT[busyStage] : `${RUN_STAGE_TEXT[busyStage]} ${sec}秒`;
  if (button.textContent === next) return;
  button.textContent = next;
  handle.reposition();
};
```
3. `setBusy` のタイマー開始箇所に不変条件のコメントを足す（例: `// タイマーは初回 setBusy のみ開始する。段階遷移（egress/classify）では startedAt を引き継ぎ、カウンタは総経過を示す`）。挙動の変更はしない
4. `npx vitest run tests/ui/button.test.ts`、`npx tsc --noEmit`、`npx oxlint --deny-warnings src/ui/button.ts` で緑を確認する

### 落とし穴
- `pulseBusy` 経由の `renderBusy()` 呼び出しは文言維持が目的のため、新しい早期 return と相性が良い（文言が同じなら何も起きない）。ただし `pulse` クラスの付与・除去は従来どおり行うこと
- `textContent` の比較は `RUN_STAGE_TEXT` 由来の文言同士に限ること。ページ由来の文字列はここに流れない（既存設計）
- `clearBusy`・`destroy` のタイマー解放には触らない

## Definition of Done
- [ ] 全BDDシナリオが自動テストとして実装されパスする
- [ ] テストカバレッジが基準を満たす（単体。E2E/統合は変更対象外のため既存の緑を維持）
- [ ] コードレビュー完了
- [ ] リファクタリング完了（グリーン後）
- [ ] ドキュメント更新済み（コード内コメント。不変条件の明記をもって充てる）
