import { describe, it, expect, vi } from 'vitest';
import { mountPanel } from '../../src/ui/panel';

describe('mountPanel', () => {
  it('appends the host and renders into the shadow root', () => {
    const render = vi.fn();
    const panel = mountPanel(render);
    expect(document.body.contains(panel.host)).toBe(true);
    // Closed roots stay hidden behind host.shadowRoot by design; the handle
    // carries the root the renderer was given.
    expect(panel.root).toBeDefined();
    expect(render).toHaveBeenCalledOnce();
    expect(render.mock.calls[0]![0]).toBe(panel.host);
    expect(render.mock.calls[0]![1]).toBe(panel.root);
    panel.close();
  });

  it('closes idempotently and notifies once', () => {
    const onClose = vi.fn();
    const panel = mountPanel(() => {}, onClose);
    panel.close();
    panel.close();
    expect(document.body.contains(panel.host)).toBe(false);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    const panel = mountPanel(() => {}, onClose);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.body.contains(panel.host)).toBe(false);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('ignores other keys', () => {
    const onClose = vi.fn();
    const panel = mountPanel(() => {}, onClose);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(document.body.contains(panel.host)).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    panel.close();
  });

  it('keeps the panel open while canClose vetoes and closes once it lifts', () => {
    const onClose = vi.fn();
    let closable = false;
    const panel = mountPanel(() => {}, onClose, { canClose: () => closable });
    // Programmatic close rides the veto: the panel stays mounted and the
    // close bookkeeping does not run.
    panel.close();
    expect(document.body.contains(panel.host)).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    // Escape rides the same veto (attachEscapeClose calls handle.close()).
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.body.contains(panel.host)).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    // Once the veto lifts, both close attempts would work; the panel closes
    // exactly once.
    closable = true;
    panel.close();
    expect(document.body.contains(panel.host)).toBe(false);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
