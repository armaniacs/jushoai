import { describe, expect, it, vi, afterEach } from 'vitest';
import { createScanScheduler } from '../../src/content/scan-scheduler';

// Pins the scan scheduling: debounce, prefilter short-circuit, idempotent
// start, and full teardown in stop. The scan itself belongs to the manager;
// the observer records here are the prefilter's fakes.
describe('createScanScheduler', () => {
  afterEach(() => { vi.useRealTimers(); });

  const irrelevant = [{ type: 'childList', target: { nodeType: 1 }, addedNodes: [], removedNodes: [] }];

  it('debounces scans and drops irrelevant batches without resetting', () => {
    vi.useFakeTimers();
    const onScan = vi.fn();
    const scheduler = createScanScheduler({
      onScan, onReposition: () => {}, doc: document, win: window, debounceMs: 500,
    });
    scheduler.schedule();
    scheduler.schedule(irrelevant);
    expect(onScan).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(onScan).toHaveBeenCalledOnce();
  });

  it('starts with one scan, observes once, and stops everything', () => {
    vi.useFakeTimers();
    const onScan = vi.fn();
    const onReposition = vi.fn();
    const scheduler = createScanScheduler({
      onScan, onReposition, doc: document, win: window, debounceMs: 10,
    });
    scheduler.start();
    scheduler.start();
    vi.advanceTimersByTime(10);
    // the initial schedule plus idempotent start (one observer, one timer).
    expect(onScan).toHaveBeenCalledOnce();
    scheduler.stop();
    vi.advanceTimersByTime(1000);
    expect(onScan).toHaveBeenCalledOnce();
  });
});
