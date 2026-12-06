import type { BannerNotice, ButtonHandle } from '../ui/button';

// 二重実行抑止と可視応答の単一所有者。content.ts の click ハンドラ・
// action popup・guest パネル・Alt+J の全入口がこのランナーを経由する。
// テストは tests/content/guarded-run.test.ts。
export interface GuardedRunDeps {
  run(container: Element, button: ButtonHandle): Promise<void>;
  toErrorNotice(e: unknown): BannerNotice;
}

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
    button.setBusy('preparing');
    running.add(container);
    try {
      await deps.run(container, button);
      return true;
    } catch (e) {
      button.showError(deps.toErrorNotice(e));
      return false;
    } finally {
      running.delete(container);
      // 成功・失敗・早期リターン (null) の全経路で busy を残さない。
      button.clearBusy();
    }
  };
}
