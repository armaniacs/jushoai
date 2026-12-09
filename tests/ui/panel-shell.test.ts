import { describe, expect, it, vi, afterEach } from 'vitest';
import { mountTimed } from '../../src/ui/panel-shell';
import { attachOpenShadow } from '../helpers';

// Pins the timed shell contract directly: idempotent close, auto-hide with
// holds, poke/rearm, and the open announcement. Dialog-specific meaning
// (close-only vs undo, register flow) stays in dismiss-dialog.test.ts.
describe('mountTimed', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  function open(presence: Parameters<typeof mountTimed>[1] = { accessibleName: 'test', autoHideMs: 1000 }) {
    const sh = attachOpenShadow();
    const close = vi.fn();
    const button = document.createElement('button');
    button.textContent = 'go';
    const handle = mountTimed((_host, root) => { root.append(button); }, presence);
    void close;
    return { handle, root: sh.root };
  }

  it('closes idempotently and focuses the first button', () => {
    vi.useFakeTimers();
    const { handle, root } = open();
    expect(root.activeElement?.textContent).toBe('go');
    handle.close();
    handle.close();
    expect(document.body.contains(handle.host)).toBe(false);
  });

  it('auto-hides, defers while held, and closes on poke', () => {
    vi.useFakeTimers();
    let held = true;
    const { handle } = open({ accessibleName: 'test', autoHideMs: 100, isHeld: () => held });
    vi.advanceTimersByTime(100);
    expect(document.body.contains(handle.host)).toBe(true);
    held = false;
    handle.poke();
    expect(document.body.contains(handle.host)).toBe(false);
  });

  it('rearms a full window after an absorbed expiry', () => {
    vi.useFakeTimers();
    let held = true;
    const { handle } = open({ accessibleName: 'test', autoHideMs: 100, isHeld: () => held });
    vi.advanceTimersByTime(100);
    held = false;
    handle.rearm();
    vi.advanceTimersByTime(99);
    expect(document.body.contains(handle.host)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(document.body.contains(handle.host)).toBe(false);
  });

  it('announces after insertion and closes on Escape from inside', () => {
    vi.useFakeTimers();
    const onEscape = vi.fn();
    const { handle, root } = open({ accessibleName: 'test', autoHideMs: 1000, announce: 'hello', onEscape });
    expect(root.querySelector('[role="status"]')?.textContent).toBe('hello');
    (root.querySelector('button') as HTMLButtonElement).focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.body.contains(handle.host)).toBe(false);
    expect(onEscape).toHaveBeenCalledOnce();
  });

  it('ignores Escape while focus is outside', () => {
    vi.useFakeTimers();
    const onEscape = vi.fn();
    const { handle, root } = open({ accessibleName: 'test', autoHideMs: 1000, onEscape });
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.focus();
    expect(root.activeElement).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.body.contains(handle.host)).toBe(true);
    expect(onEscape).not.toHaveBeenCalled();
  });
});
