import type { BannerNotice, ButtonHandle } from '../ui/button';

// 二重実行抑止と可視応答の単一所有者。content.ts の click ハンドラ・
// action popup・guest パネル・Alt+J の全入口がこのランナーを経由する。
// テストは tests/content/guarded-run.test.ts。
export interface GuardedRunDeps {
  run(container: Element, button: ButtonHandle): Promise<void>;
  toErrorNotice(e: unknown): BannerNotice;
}

// 高速完了時の最低表示時間。busy の DOM 更新は同期的だが描画は
// macrotask を挟まないと起きないため、全 await が microtask で解決する
// 高速完了では busy が一度も描画されずに消える。これを防ぐ。
export const MIN_BUSY_VISIBLE_MS = 500;

const yieldToPaint = (): Promise<void> =>
  new Promise<void>((resolve) => { setTimeout(resolve, 0); });

const sleep = (ms: number): Promise<void> =>
  new Promise<void>((resolve) => { setTimeout(resolve, ms); });

export function createGuardedRunner(deps: GuardedRunDeps) {
  const running = new Set<Element>();
  return async function guardedRun(container: Element, button: ButtonHandle): Promise<boolean> {
    if (running.has(container)) {
      // 実行中の再押下は二重実行せず、可視応答だけ返す。
      button.pulseBusy();
      return true;
    }
    // 同期的 busy: async 関数の本体は最初の await まで同期実行されるため、
    // この呼び出しは click ハンドラの同期区間で表示を切り替える。
    // ガード登録も同期的に行う: 描画譲歩の隙間に二重押下が入っても
    // 二重実行にならない。
    running.add(container);
    button.setBusy('preparing');
    const startedAt = Date.now();
    // 描画の譲歩: 上の文言更新を確実に1フレーム描画させる。microtask
    // （Promise.resolve）では描画が起きないため macrotask を挟む。
    // プレビュー表示への遅延はこの1タスク分だけ。
    await yieldToPaint();
    try {
      await deps.run(container, button);
      return true;
    } catch (e) {
      button.showError(deps.toErrorNotice(e));
      return false;
    } finally {
      running.delete(container);
      // 最低表示時間: 高速完了でも最終段階を知覚できるまで解除を待つ。
      // 待つのは preview 表示後のラベル戻しだけであり、実行自体の完了
      // （と preview の表示）は遅らせない。長時間実行では待たない。
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_BUSY_VISIBLE_MS) await sleep(MIN_BUSY_VISIBLE_MS - elapsed);
      button.clearBusy();
    }
  };
}
