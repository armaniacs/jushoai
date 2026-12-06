import { describe, expect, it, vi } from 'vitest';
import { createGuardedRunner } from '../../src/content/guarded-run';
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

describe('createGuardedRunner', () => {
  it('sets busy synchronously before the first await (no silent wait)', () => {
    const gate = deferred();
    const run = vi.fn(() => gate.promise);
    const button = fakeButton();
    const guardedRun = createGuardedRunner({
      run,
      toErrorNotice: (): BannerNotice => ({ kind: 'transient', text: 'x' }),
    });
    const el = document.createElement('div');
    // await なしで呼んだ直後に busy が立つのが「同期的」の証拠。
    void guardedRun(el, button);
    expect(button.setBusy).toHaveBeenCalledWith('preparing');
    expect(run).toHaveBeenCalledTimes(1);
    gate.resolve();
  });

  it('pulses visibly on re-press instead of doubling the run', async () => {
    const gate = deferred();
    const run = vi.fn(() => gate.promise);
    const button = fakeButton();
    const guardedRun = createGuardedRunner({
      run,
      toErrorNotice: (): BannerNotice => ({ kind: 'transient', text: 'x' }),
    });
    const el = document.createElement('div');
    const first = guardedRun(el, button);
    const second = await guardedRun(el, button);
    expect(run).toHaveBeenCalledTimes(1);
    expect(button.pulseBusy).toHaveBeenCalledTimes(1);
    expect(second).toBe(true);
    gate.resolve();
    await expect(first).resolves.toBe(true);
    expect(button.clearBusy).toHaveBeenCalledTimes(1);
  });

  it('clears busy on success with no error display', async () => {
    const run = vi.fn(async () => {});
    const button = fakeButton();
    const guardedRun = createGuardedRunner({
      run,
      toErrorNotice: (): BannerNotice => ({ kind: 'transient', text: 'x' }),
    });
    const el = document.createElement('div');
    await expect(guardedRun(el, button)).resolves.toBe(true);
    expect(button.showError).not.toHaveBeenCalled();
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
    await expect(guardedRun(el, button)).resolves.toBe(false);
    expect(button.showError).toHaveBeenCalledWith({ kind: 'transient', text: 'retry' });
    expect(button.clearBusy).toHaveBeenCalledTimes(1);
  });

  it('runs different containers concurrently (guard is per-container)', async () => {
    const run = vi.fn(async () => {});
    const button = fakeButton();
    const guardedRun = createGuardedRunner({
      run,
      toErrorNotice: (): BannerNotice => ({ kind: 'transient', text: 'x' }),
    });
    const a = document.createElement('div');
    const b = document.createElement('div');
    await expect(guardedRun(a, button)).resolves.toBe(true);
    await expect(guardedRun(b, button)).resolves.toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
    expect(button.pulseBusy).not.toHaveBeenCalled();
  });
});
