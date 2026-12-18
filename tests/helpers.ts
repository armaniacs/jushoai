import { vi } from 'vitest';
import type { FieldMeta } from '../src/core/types';
import type { PreviewRow } from '../src/ui/preview-model';
import { createUndoHistory } from '../src/undo-history';
import type { FillFlowUndo } from '../src/content/fill-flow';

// The metadata allow-list the wire carries. Tests pin the encoded key set
// against this literal instead of importing a key-list export from the
// implementation, so the expectation lives on the test side.
export const WIRE_META_KEYS = ['id', 'type', 'name', 'htmlId', 'label', 'placeholder', 'nearby', 'maxLength'] as const;

// Tests synchronize on DOM/state changes with vi.waitFor, whose default polling
// interval is 50ms: a first check that misses costs a full 50ms even when the
// async work settles in microtasks. 1ms keeps the same retry semantics without
// adding artificial latency to async click/apply flows.
export function fastWaitFor<T>(
  callback: () => T | Promise<T>,
  options?: number | { timeout?: number; interval?: number },
): Promise<T> {
  const normalized = typeof options === 'number' ? { timeout: options, interval: 1 } : { interval: 1, ...options };
  return vi.waitFor(callback, normalized);
}

// Captured once at import time: vi.spyOn reuses the same spy object, so a
// re-captured property (a second call reading the spied method) would point at
// the spy itself and recurse forever.
const attach = HTMLElement.prototype.attachShadow;

// Opens the shadow root in open mode so tests can inspect the mounted panel.
// root only exists after the component mounts, so it is read through a getter.
export function attachOpenShadow(): { readonly root: ShadowRoot; restore(): void } {
  let shadow!: ShadowRoot;
  const spy = vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (this: HTMLElement) {
    shadow = attach.call(this, { mode: 'open' });
    return shadow;
  });
  return { get root() { return shadow; }, restore: () => spy.mockRestore() };
}

// Shared PreviewRow factory: same label and source for every preview test.
// The display text defaults to the panel's initial value; preview-bind pins a
// distinct default through the argument.
export function makeRow(status: PreviewRow['status'], display = '山田'): PreviewRow {
  return { label: '姓', display, status, source: 'rule' };
}

export function buttonIn(root: ShadowRoot, text: string) {
  return [...root.querySelectorAll('button')].find((b) => b.textContent === text);
}

export function makeMeta(p: Partial<FieldMeta> = {}): FieldMeta {
  return {
    id: 'f', tag: 'input', type: 'text', name: '', htmlId: '', autocomplete: '',
    label: '', placeholder: '', nearby: '', maxLength: null, pattern: '',
    options: [], readOnly: false, disabled: false, value: '',
    ...p,
  };
}

// The fill path's undo fake: records the history calls in order while keeping
// real memory semantics (liveCount and consume run through the real module),
// so order pins and undo-behavior pins share one fake. The stash host is
// fixed — the late-bound host is run-env's pin, not the flow's.
export function fakeFillUndo(order?: string[]): FillFlowUndo {
  const inner = createUndoHistory();
  return {
    pushLive: (entries) => { order?.push('historyPush'); inner.pushLive(entries); },
    get liveCount(): number { return inner.liveCount; },
    consumeLive: () => { order?.push('historyConsume'); return inner.consumeLive(); },
    stash: (entries) => { order?.push('historyStash'); inner.stash(entries, 'example.jp'); },
  };
}
