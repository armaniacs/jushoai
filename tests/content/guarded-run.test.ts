import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { createGuardedRunner, MIN_BUSY_VISIBLE_MS } from '../../src/content/guarded-run';
import type { BannerNotice, ButtonHandle } from '../../src/ui/button';

function fakeButton(): ButtonHandle {
  return {
    setStatus: vi.fn(),
    showError: vi.fn(),
    setBusy: vi.fn(),
    clearBusy: vi.fn(),
    pulseBusy: vi.fn(),
    reposition: () => {},
    destroy: () => {},
  } as unknown as ButtonHandle;
}

function deferred(): { promise: Promise<void>; resolve: () => void; reject: (e: unknown) => void } {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function setup(run: (c: Element, b: ButtonHandle) => Promise<void>) {
  const button = fakeButton();
  const guardedRun = createGuardedRunner({
    run,
    toErrorNotice: (): BannerNotice => ({ kind: 'transient', text: 'x' }),
  });
  return { button, guardedRun };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('createGuardedRunner', () => {
  it('sets busy synchronously before the first await (no silent wait)', async () => {
    const gate = deferred();
    const run = vi.fn(() => gate.promise);
    const { button, guardedRun } = setup(run);
    const el = document.createElement('div');
    // await なしで呼んだ直後に busy が立つのが「同期的」の証拠。
    const first = guardedRun(el, button);
    expect(button.setBusy).toHaveBeenCalledWith('preparing');
    expect(run).not.toHaveBeenCalled();
    // 描画譲歩の1タスク後に run が始まる。
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    gate.resolve();
    await vi.advanceTimersByTimeAsync(MIN_BUSY_VISIBLE_MS);
    await expect(first).resolves.toBe(true);
    expect(button.clearBusy).toHaveBeenCalledTimes(1);
  });

  it('pulses visibly on re-press instead of doubling the run', async () => {
    const gate = deferred();
    const run = vi.fn(() => gate.promise);
    const { button, guardedRun } = setup(run);
    const el = document.createElement('div');
    const first = guardedRun(el, button);
    await vi.advanceTimersByTimeAsync(0);
    const second = await guardedRun(el, button);
    expect(run).toHaveBeenCalledTimes(1);
    expect(button.pulseBusy).toHaveBeenCalledTimes(1);
    expect(second).toBe(true);
    gate.resolve();
    await vi.advanceTimersByTimeAsync(MIN_BUSY_VISIBLE_MS);
    await expect(first).resolves.toBe(true);
    expect(button.clearBusy).toHaveBeenCalledTimes(1);
  });

  it('holds the busy display for the minimum visible time on a fast run', async () => {
    const run = vi.fn(async () => {});
    const { button, guardedRun } = setup(run);
    const el = document.createElement('div');
    const done = guardedRun(el, button);
    // yield + run 完了まで進める (所要 0ms の高速完了)。
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    // 最低表示時間の前は解除されない。
    expect(button.clearBusy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(MIN_BUSY_VISIBLE_MS);
    await expect(done).resolves.toBe(true);
    expect(button.showError).not.toHaveBeenCalled();
    expect(button.clearBusy).toHaveBeenCalledTimes(1);
  });

  it('does not add extra wait when the run itself took long', async () => {
    const gate = deferred();
    const run = vi.fn(() => gate.promise);
    const { button, guardedRun } = setup(run);
    const el = document.createElement('div');
    const done = guardedRun(el, button);
    await vi.advanceTimersByTimeAsync(0);
    // 実行自体が最低表示時間を超える。
    await vi.advanceTimersByTimeAsync(MIN_BUSY_VISIBLE_MS + 100);
    gate.resolve();
    await done;
    // 追加の待ちなく解除される。
    expect(button.clearBusy).toHaveBeenCalledTimes(1);
  });

  it('shows the mapped error and clears busy on failure', async () => {
    const run = vi.fn(async () => { throw new Error('boom'); });
    const button = fakeButton();
    const guardedRun = createGuardedRunner({
      run,
      toErrorNotice: (e): BannerNotice => ({
        kind: 'transient',
        text: e instanceof Error && e.message.includes('reload') ? 'reload' : 'retry',
      }),
    });
    const el = document.createElement('div');
    const done = guardedRun(el, button);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(button.clearBusy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(MIN_BUSY_VISIBLE_MS);
    await expect(done).resolves.toBe(false);
    expect(button.showError).toHaveBeenCalledWith({ kind: 'transient', text: 'retry' });
    expect(button.clearBusy).toHaveBeenCalledTimes(1);
  });

  it('runs different containers concurrently (guard is per-container)', async () => {
    const run = vi.fn(async () => {});
    const { button, guardedRun } = setup(run);
    const a = document.createElement('div');
    const b = document.createElement('div');
    const da = guardedRun(a, button);
    const db = guardedRun(b, button);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(MIN_BUSY_VISIBLE_MS);
    await expect(da).resolves.toBe(true);
    await expect(db).resolves.toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
    expect(button.pulseBusy).not.toHaveBeenCalled();
  });

  it('releases the guard after completion so the next press runs again', async () => {
    const run = vi.fn(async () => {});
    const { button, guardedRun } = setup(run);
    const el = document.createElement('div');
    const first = guardedRun(el, button);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(MIN_BUSY_VISIBLE_MS);
    await expect(first).resolves.toBe(true);
    const second = guardedRun(el, button);
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
    expect(button.pulseBusy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(MIN_BUSY_VISIBLE_MS);
    await expect(second).resolves.toBe(true);
    expect(button.clearBusy).toHaveBeenCalledTimes(2);
  });
});
