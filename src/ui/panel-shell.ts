import { createShadowHost } from './host';
import { mountPanel, type PanelHandle, type PanelPresence } from './panel';

// PanelShell: one import surface for overlay lifecycle. Modal panels keep
// the mountPanel seam (focus trap, aria-modal, close veto); transient,
// non-modal panels mount here instead of reimplementing host creation,
// scoped Escape, auto-hide, and focus restore each time.
//
// The rule from panel.ts still holds: a non-modal panel must not reuse the
// modal trap. mountTimed is the documented non-modal intent — Escape only
// applies while focus is inside, and the page behind stays interactive.
export interface TimedPresence {
  // Static, caller-vetted string only: the host attribute is page-readable,
  // so only non-PII copy may land on it (same rule as PanelPresence).
  accessibleName: string;
  // Auto-hide window. Expiry while held defers the close; the caller pokes
  // the shell when a hold may have released (pointer leave, focus out).
  autoHideMs: number;
  // Hover/focus/busy holds consulted at expiry and at poke().
  isHeld?: () => boolean;
  // Page-side agreed focus target, evaluated at close time. Follows
  // mountPanel's policy: the opener first, the agreed target when the opener
  // is gone or body. Restores only when the close strands focus.
  restoreFocus?: () => HTMLElement | null;
  // Live-region text, set after insertion (a region filled before entering
  // the document is skipped by some screen readers).
  announce?: string;
  // Runs after an Escape close (after teardown). Button closes compose
  // their own meaning at the call site; Escape needs its mapping here.
  onEscape?: () => void;
}

export interface TimedPanelHandle extends PanelHandle {
  // Re-evaluates a deferred expiry (a hold may have released).
  poke(): void;
  // Restarts a full auto-hide window (e.g. an outcome display that must stay
  // readable after absorbing an expiry mid-flight).
  rearm(): void;
}

// Modal panels: the mountPanel seam, unchanged, behind the shell surface.
export function mountModal(
  render: (host: HTMLElement, root: ShadowRoot) => void,
  onClose: () => void = () => {},
  presence: PanelPresence = {},
): PanelHandle {
  return mountPanel(render, onClose, presence);
}

export function mountTimed(
  render: (host: HTMLElement, root: ShadowRoot) => void,
  presence: TimedPresence,
): TimedPanelHandle {
  const { host, root } = createShadowHost({ position: 'fixed' });
  let closed = false;
  let autoHideTimer: ReturnType<typeof setTimeout> | undefined;
  let autoHideExpired = false;

  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const restoreFocus = (): void => {
    if (opener && opener !== document.body && opener.isConnected) {
      opener.focus();
      return;
    }
    const agreed = presence.restoreFocus?.() ?? null;
    if (agreed && agreed.isConnected) agreed.focus();
  };

  const teardown = (): void => {
    if (closed) return;
    closed = true;
    if (autoHideTimer !== undefined) {
      clearTimeout(autoHideTimer);
      autoHideTimer = undefined;
    }
    detachEscapeClose();
    // Shadow focus retargets to the host in document.activeElement.
    const focusWasInside = document.activeElement === host;
    host.remove();
    // Restore only when this close actually strands focus on body. If the
    // user already moved focus elsewhere, yanking it would interrupt them.
    if (focusWasInside || document.activeElement === document.body) restoreFocus();
  };

  // Esc applies only while focus is inside: the dialog is non-modal, so Esc
  // must not be stolen from modal panels that may sit on top of it.
  // root.activeElement is set exactly when focus sits in this shadow root —
  // host.contains cannot pierce the shadow boundary, so it stays out.
  const onEscapeKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    const active = root.activeElement;
    if (!(active instanceof Node)) return;
    teardown();
    presence.onEscape?.();
  };
  const detachEscapeClose = (): void => {
    document.removeEventListener('keydown', onEscapeKey, true);
  };
  document.addEventListener('keydown', onEscapeKey, true);

  const maybeAutoHide = (): void => {
    if (closed || !autoHideExpired) return;
    if (!(presence.isHeld?.() ?? false)) teardown();
  };
  const onAutoHideExpired = (): void => {
    autoHideTimer = undefined;
    if (presence.isHeld?.() ?? false) autoHideExpired = true;
    else teardown();
  };
  const armAutoHide = (): void => {
    if (closed || autoHideTimer !== undefined) return;
    autoHideExpired = false;
    autoHideTimer = setTimeout(onAutoHideExpired, presence.autoHideMs);
  };

  // A throwing render must not strand the Escape listener or an unreturned
  // handle: tear down and let the caller see the exception.
  try {
    render(host, root);
  } catch (e) {
    detachEscapeClose();
    if (autoHideTimer !== undefined) clearTimeout(autoHideTimer);
    host.remove();
    throw e;
  }
  host.setAttribute('role', 'dialog');
  const name = (presence.accessibleName ?? '').trim();
  if (name) host.setAttribute('aria-label', name);
  else host.removeAttribute('aria-label');
  document.body.append(host);
  if (presence.announce !== undefined) {
    const live = document.createElement('div');
    live.setAttribute('role', 'status');
    live.setAttribute(
      'style',
      'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;',
    );
    root.append(live);
    live.textContent = presence.announce;
  }
  // The shell convention (same as mountPanel): initial focus goes to the
  // first enabled button.
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button')];
  buttons.find((b) => !b.disabled)?.focus();
  armAutoHide();

  return {
    host,
    root,
    close: teardown,
    poke: maybeAutoHide,
    rearm: armAutoHide,
  };
}
