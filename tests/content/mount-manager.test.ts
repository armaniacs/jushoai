import { describe, expect, it, vi } from 'vitest';
import { fastWaitFor } from '../helpers';
import { createMountManager, type FormMountCallbacks } from '../../src/content/mount-manager';
import type { AiStatusInfo } from '../../src/ai/types';
import type { ButtonHandle } from '../../src/ui/button';
import type { FormCandidate } from '../../src/dom/detect-forms';

// Pins the mount ownership: signature dedupe, mount-plan diff, the dismissed
// filter, the exclusion short-circuit, and the single-spec callbacks. The
// gate, the tab memory, and the guide stay in content.ts — fakes here.
function fakeHandle(): ButtonHandle {
  return {
    setStatus: vi.fn(), showError: vi.fn(), setBusy: vi.fn(), clearBusy: vi.fn(),
    pulseBusy: vi.fn(), reposition: vi.fn(), setHidden: vi.fn(), destroy: vi.fn(),
  };
}

function setup(opts: {
  forms?: FormCandidate[];
  dismissed?: (c: Element) => boolean;
  excluded?: boolean;
  doc?: Document;
} = {}) {
  const handles: ButtonHandle[] = [];
  const calls: Array<[string, Element]> = [];
  const callbacks: FormMountCallbacks = {
    runForm: (container) => { calls.push(['run', container]); },
    openGuide: () => { calls.push(['guide', document.body]); },
    dismissForm: (container) => { calls.push(['dismiss', container]); },
  };
  // A non-empty control set: an empty signature matches the initial lastScan
  // and would skip the first pass-the same way a control-free page does.
  const inputEl = { tagName: 'INPUT', type: 'text', name: 'n', id: 'i' };
  const doc = opts.doc ?? ({ querySelectorAll: () => [inputEl] } as unknown as Document);
  const manager = createMountManager({
    mountButton: (anchor, onPress, onBadge, onDismiss) => {
      const handle = fakeHandle();
      handles.push(handle);
      (handle as unknown as Record<string, unknown>).press = onPress;
      (handle as unknown as Record<string, unknown>).badge = onBadge;
      (handle as unknown as Record<string, unknown>).dismiss = onDismiss;
      void anchor;
      return handle;
    },
    detectForms: vi.fn(() => opts.forms ?? []),
    collectAvoids: () => [],
    isDismissed: opts.dismissed ?? (() => false),
    checkExclusion: () => opts.excluded === true,
    readStatus: async (): Promise<AiStatusInfo> => ({ status: 'unavailable', provider: 'none' }),
    callbacks,
    doc,
  });
  return { manager, handles, calls };
}

const container = (id: string): Element => ({ id, isConnected: true }) as unknown as Element;
const anchorOf = (id: string): { el: Element } => ({ el: container(id) });

describe('createMountManager', () => {
  it('mounts new forms, applies the status, and fires the spec callbacks', async () => {
    const c = container('c1');
    const { manager, handles, calls } = setup({
      forms: [{ container: c, fields: [], anchor: anchorOf('a1') } as unknown as FormCandidate],
    });
    manager.sync();
    expect(handles).toHaveLength(1);
    await fastWaitFor(() => expect(handles[0]!.setStatus).toHaveBeenCalled());
    const stored = manager.find(c);
    expect(stored?.anchor).toBeDefined();
    // the press closure runs the flow for the container through the spec.
    (handles[0] as unknown as { press: () => void }).press();
    (handles[0] as unknown as { badge: (i: AiStatusInfo) => void }).badge({ status: 'unavailable', provider: 'none' });
    (handles[0] as unknown as { dismiss: () => void }).dismiss();
    expect(calls.map(([k]) => k)).toEqual(['run', 'guide', 'dismiss']);
    expect(calls[0]![1]).toBe(c);
  });

  it('keeps a dismissed container mounted but hidden, and re-shows on undo', () => {
    const c = container('c1');
    const dismissed = new Set<Element>([c]);
    const { manager, handles } = setup({
      forms: [{ container: c, fields: [], anchor: anchorOf('a1') } as unknown as FormCandidate],
      dismissed: (el) => dismissed.has(el),
    });
    manager.sync();
    expect(handles).toHaveLength(1);
    expect(handles[0]!.setHidden).toHaveBeenCalledWith(true);
    // The popup entries (analyze/guest) resolve the hidden entry until reload.
    expect(manager.find(c)).toBeDefined();
    // Undo clears the memory; the next sync re-shows through the dedupe path.
    dismissed.delete(c);
    manager.sync();
    expect(handles[0]!.setHidden).toHaveBeenLastCalledWith(false);
  });

  it('short-circuits the scan on excluded pages', () => {
    const detectForms = vi.fn(() => []);
    const manager = createMountManager({
      mountButton: () => fakeHandle(),
      detectForms,
      collectAvoids: () => [],
      isDismissed: () => false,
      checkExclusion: () => true,
      readStatus: async () => ({ status: 'unavailable', provider: 'none' }),
      callbacks: { runForm: () => {}, openGuide: () => {}, dismissForm: () => {} },
      doc: { querySelectorAll: () => [] } as unknown as Document,
    });
    manager.sync();
    expect(detectForms).not.toHaveBeenCalled();
  });

  it('skips the rescan when the signature and anchors are unchanged', () => {
    const detectForms = vi.fn(() => []);
    const inputEl = { tagName: 'INPUT', type: 'text', name: 'n', id: 'i' };
    const manager = createMountManager({
      mountButton: () => fakeHandle(),
      detectForms,
      collectAvoids: () => [],
      isDismissed: () => false,
      checkExclusion: () => false,
      readStatus: async () => ({ status: 'unavailable', provider: 'none' }),
      callbacks: { runForm: () => {}, openGuide: () => {}, dismissForm: () => {} },
      doc: { querySelectorAll: () => [inputEl] } as unknown as Document,
    });
    manager.sync();
    manager.sync();
    // heavy pages fire MutationObservers at ~2Hz; an unchanged control set
    // never reaches detectForms again.
    expect(detectForms).toHaveBeenCalledOnce();
  });

  it('tears everything down on dispose, hidden entries included', () => {
    const c1 = container('c1');
    const c2 = container('c2');
    const dismissed = new Set<Element>([c1]);
    const { manager, handles } = setup({
      forms: [
        { container: c1, fields: [], anchor: anchorOf('a1') } as unknown as FormCandidate,
        { container: c2, fields: [], anchor: anchorOf('a2') } as unknown as FormCandidate,
      ],
      dismissed: (el) => dismissed.has(el),
    });
    manager.sync();
    expect(handles).toHaveLength(2);
    expect(handles[0]!.setHidden).toHaveBeenCalledWith(true);
    expect(handles[1]!.setHidden).toHaveBeenCalledWith(false);
    manager.dispose();
    expect(manager.find(c1)).toBeUndefined();
    expect(manager.find(c2)).toBeUndefined();
    expect(handles[0]!.destroy).toHaveBeenCalledOnce();
    expect(handles[1]!.destroy).toHaveBeenCalledOnce();
  });
});
