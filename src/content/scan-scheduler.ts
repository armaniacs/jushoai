import { attachRepositionTracking } from '../ui/panel';
import { RECLASSIFY_ATTRS, shouldSyncForMutations, type PrefilterMutation } from './prefilter';

// The scan scheduler: debounce, MutationObserver prefilter, and viewport
// tracking behind one owner. The manager only exposes sync(); this module
// decides when it runs. Irrelevant batches (ad churn, text ticks) never reach
// the scan or reset the debounce; the signature check in sync() stays the
// second layer for ambiguous-but-ineffective batches.
export interface ScanSchedulerDeps {
  onScan(): void;
  onReposition(): void;
  doc: Document;
  win: Window;
  debounceMs?: number;
}

export interface ScanScheduler {
  schedule(records?: readonly PrefilterMutation[]): void;
  start(): void;
  stop(): void;
}

export function createScanScheduler(deps: ScanSchedulerDeps): ScanScheduler {
  const waitMs = deps.debounceMs ?? 500;
  let timer: number | undefined;
  let observer: MutationObserver | null = null;
  let detachTracking: (() => void) | null = null;

  const schedule = (records?: readonly PrefilterMutation[]): void => {
    if (records && !shouldSyncForMutations(records)) return;
    deps.win.clearTimeout(timer);
    timer = deps.win.setTimeout(() => deps.onScan(), waitMs);
  };

  // Everything the page can observe is created in start() and torn down in
  // stop(), so an exclusion can turn the whole thing off (and back on)
  // without a reload.
  return {
    schedule,

    start: (): void => {
      if (observer) return;
      schedule();
      // attributes + characterData used to bypass sync entirely (childList
      // only): a renamed input or relabeled field never re-detected. Now the
      // prefilter admits those while attributeFilter keeps class/style churn
      // from ever producing a record.
      observer = new MutationObserver((records) => schedule(records));
      observer.observe(deps.doc.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [...RECLASSIFY_ATTRS],
        characterData: true,
      });
      detachTracking = attachRepositionTracking({
        doc: deps.doc,
        win: deps.win,
        reposition: () => deps.onReposition(),
      });
    },

    stop: (): void => {
      deps.win.clearTimeout(timer);
      timer = undefined;
      observer?.disconnect();
      observer = null;
      detachTracking?.();
      detachTracking = null;
    },
  };
}
