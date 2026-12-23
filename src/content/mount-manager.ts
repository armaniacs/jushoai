import type { AiStatusInfo } from '../ai/types';
import type { ButtonHandle } from '../ui/button';
import type { Rect } from '../ui/position';
import type { FormCandidate } from '../dom/detect-forms';
import { planMounts } from '../dom/mount-plan';

// The per-form callbacks, owned by the caller (content.ts): the manager never
// sees the gate, the tab memory, or the guide state — it only fires these.
// One spec object (not positional callbacks) so the call site cannot forget
// or reorder an argument.
export interface FormMountCallbacks {
  // the in-page button press (runs the fill flow for the container).
  runForm(container: Element, button: ButtonHandle): void;
  // the badge press (opens the AI guide for the status).
  openGuide(info: AiStatusInfo): void;
  // the dismiss (X) press (dismiss memory and dialog live in the caller).
  // The anchor is the element the dialog restores focus to on close.
  dismissForm(container: Element, anchor: HTMLElement): void;
}

export interface MountManagerDeps {
  mountButton(
    anchor: Element,
    onPress: () => void,
    onBadge: (info: AiStatusInfo) => void,
    onDismiss: () => void,
  ): ButtonHandle;
  detectForms(doc: Document): FormCandidate[];
  collectAvoids(doc: Document): Rect[];
  isDismissed(container: Element): boolean;
  // the exclusion check at the top of every scan: a history-API route can
  // move into an excluded path without a reload. True means excluded — the
  // manager scans nothing (the caller rechecks the gate on the way out).
  checkExclusion(): boolean;
  readStatus(): Promise<AiStatusInfo>;
  callbacks: FormMountCallbacks;
  doc: Document;
}

export interface MountedEntry {
  handle: ButtonHandle;
  anchor: Element;
  container: Element;
}

export interface MountManager {
  // One scan pass: exclusion check, signature dedupe, mount-plan diff, and
  // the avoid-rects refresh. The signature check is the second layer after
  // the scheduler's prefilter; heavy pages never reach the rescan below.
  sync(): void;
  // Re-resolves the cached anchors after viewport moves (never collects).
  repositionAll(): void;
  find(container: Element): MountedEntry | undefined;
  // Tears down every mounted button (exclusion stop path). The running guard
  // (guarded-run) is not touched: an in-flight run finishes on its old handle.
  dispose(): void;
}

export function createMountManager(deps: MountManagerDeps): MountManager {
  const mounted = new Map<Element, MountedEntry>();
  let lastScan = '';

  // the blockers are re-collected on every pass, the short-circuited ones
  // included: a layout shift moves fields without changing the input
  // signature, and a stale blocker set would place the banner against
  // coordinates that no longer exist.
  const refreshAvoids = (): void => {
    const rects = deps.collectAvoids(deps.doc);
    mounted.forEach((m) => {
      m.handle.reposition(rects);
    });
  };

  return {
    sync: (): void => {
      if (deps.checkExclusion()) return;
      // Dismissal is visibility, not unmounting: the dismissed form stays in
      // the plan so popup-triggered runs (analyze/guest) can still resolve it
      // through find(). Applied on every pass, the dedupe return included, so
      // an undo re-shows without a full rescan.
      const applyDismissed = (): void => {
        mounted.forEach((m) => {
          m.handle.setHidden(deps.isDismissed(m.container));
        });
      };
      // childList changes on heavy pages fire at ~2Hz; skip the full rescan
      // when the control set and mounted anchors are unchanged.
      const sig = Array.from(deps.doc.querySelectorAll('input, select'), (el) => {
        const input = el as HTMLInputElement;
        return `${el.tagName}:${input.type}:${input.name}:${el.id}`;
      }).join('|');
      if (sig === lastScan && [...mounted.values()].every((m) => m.anchor.isConnected)) {
        applyDismissed();
        refreshAvoids();
        return;
      }
      lastScan = sig;
      const forms = deps.detectForms(deps.doc);
      const plan = planMounts(new Map([...mounted].map(([c, m]) => [c, m.anchor])), forms);
      for (const container of plan.destroy) {
        mounted.get(container)?.handle.destroy();
        mounted.delete(container);
      }
      for (const form of plan.mount) {
        // `handle` is read lazily by the press closure (never during
        // construction), so the self-reference below is initialization-safe.
        let handle!: ButtonHandle;
        handle = deps.mountButton(
          form.anchor.el,
          () => deps.callbacks.runForm(form.container, handle),
          (info) => deps.callbacks.openGuide(info),
          () => deps.callbacks.dismissForm(form.container, form.anchor.el),
        );
        mounted.set(form.container, { handle, anchor: form.anchor.el, container: form.container });
        void deps.readStatus().then((s) => handle.setStatus(s));
      }
      applyDismissed();
      refreshAvoids();
    },

    repositionAll: (): void => {
      mounted.forEach((m) => {
        m.handle.reposition();
      });
    },

    find: (container: Element): MountedEntry | undefined => mounted.get(container),

    dispose: (): void => {
      for (const m of mounted.values()) m.handle.destroy();
      mounted.clear();
      lastScan = '';
    },
  };
}
