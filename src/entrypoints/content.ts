import { isExcludedUrl } from '../core/exclusions';
import { buildExclusionCandidates } from '../core/exclusion-prefix';
import { fillOneReasonLabel } from '../core/fill-one';
import { fillOneEntry } from '../content/fill-one-entry';
import { loadFillOneState } from '../content/flow-state';
import { startRun } from '../content/start-run';
import { bindPreview } from '../content/preview-bind';
import { KvStoreReadError } from '../kv-store';
import { EXCLUDED_URLS_KEY, loadExcludedUrls, saveExcludedUrls } from '../exclusions-store';
import { collectAvoidRects } from '../dom/avoid-rects';
import { planMounts } from '../dom/mount-plan';
import { detectForms, scanContainer } from '../dom/detect-forms';
import { scanFields } from '../dom/scan-fields';
import { fillField } from '../dom/fill';
import { draftFromMetas } from '../core/import-draft';
import { fieldKeyFor, hostOf } from '../core/domain-mapping';
import { upsertMapping } from '../mapping-store';
import { chooseMapping } from '../ui/mapping-panel';
import { matches } from '../core/site-approval';
import { IMPORT_DRAFT_MESSAGE_TYPE } from '../import-message';
import { GUEST_MESSAGE_TYPE } from '../guest-message';
import { confirmGuest } from '../ui/guest-panel';
import { confirmFillOne, showFillOneBlocked } from '../ui/fill-one-panel';
import { FILL_ONE_MESSAGE } from '../context-menu';
import { openOptionsRequest } from '../messages';
import { getAiStatusViaBackground } from '../llm/background-gateway';
import { isReady } from '../storage';
import { detectBrowser } from '../llm/browser-support';
import { buildGuide, showAiGuide, type GuideHandle } from '../ui/ai-guide';
import { mountButton, type ButtonHandle } from '../ui/button';
import { createDismissMemory } from '../content/dismiss-memory';
import { registerExclusionChoice, undoRegisteredExclusion } from '../content/exclusion-register';
import { showDismissDialog, type DismissDialogHandle } from '../ui/dismiss-dialog';
import { attachRepositionTracking } from '../ui/panel';
import { type PreviewHandle } from '../ui/preview';
import { ANALYZE_MESSAGE_TYPE } from '../analyze-contract';
import { createExclusionGate } from '../content/exclusion-gate';
import { createTabDispatcher } from '../content/tab-dispatch';
import { persistWrite } from '../content/persist-write';
import { createTabScopeMemory } from '../content/tab-scope';
import {
  createBackgroundUndoStash, restoreStashedUndoChip, type UndoChipActions,
} from '../content/undo-restore';
import { showUndoChip, type UndoChipHandle } from '../ui/undo-chip';

// --- sync prefilter ---------------------------------------------------------
// sync() is debounced off the MutationObserver, but even a skipped sync pays a
// full-document querySelectorAll to build its signature. This prefilter drops
// clearly irrelevant batches before they even reset the debounce timer, using
// only the mutation records (no DOM scan). Anything ambiguous is treated as
// relevant so detection behavior never changes; the signature check inside
// sync() stays as the second layer.

// Nodes whose presence can change the scan or the rule verdict: controls
// themselves plus every label source scan-fields reads (label text,
// aria-label/ledby targets, fieldset legends, option text).
const INTERESTING_SELECTOR = 'input, select, label, fieldset, legend, option, textarea';

// Attributes mirrored into the FieldMeta snapshot. Class/style/data churn on
// unrelated elements (the bulk of heavy-page mutations) matches none of these.
const RECLASSIFY_ATTRS = new Set([
  'type', 'name', 'id', 'autocomplete', 'placeholder', 'pattern',
  'maxlength', 'disabled', 'readonly', 'checked', 'selected',
  'aria-label', 'aria-labelledby', 'for', 'data-fieldset-label',
]);

// Minimal structural view of a MutationRecord: real records satisfy it, and
// unit tests can build fakes without a full DOM.
export interface PrefilterNode {
  nodeType: number;
  matches?: (selector: string) => boolean;
  querySelector?: (selector: string) => Element | null;
}

export interface PrefilterMutation {
  type: string;
  attributeName?: string | null;
  target: PrefilterNode;
  addedNodes?: ArrayLike<PrefilterNode>;
  removedNodes?: ArrayLike<PrefilterNode>;
}

function nodeTouchesControls(node: PrefilterNode): boolean {
  // A non-element node (e.g. a text node spliced into a label) can still move
  // the label text the rules read, so only element nodes can be cleared.
  if (node.nodeType !== 1) return true;
  if (node.matches?.(INTERESTING_SELECTOR)) return true;
  return node.querySelector?.(INTERESTING_SELECTOR) != null;
}

export function isRelevantMutation(m: PrefilterMutation): boolean {
  if (m.type === 'childList') {
    const added = m.addedNodes ? Array.from(m.addedNodes) : [];
    const removed = m.removedNodes ? Array.from(m.removedNodes) : [];
    // An empty childList record carries no change; anything else must contain
    // at least one interesting node to matter.
    if (added.length === 0 && removed.length === 0) return false;
    return [...added, ...removed].some(nodeTouchesControls);
  }
  if (m.type === 'attributes') {
    const t = m.target;
    if (t.nodeType !== 1 || !t.matches) return true;
    if (t.matches('input, select, textarea')) {
      return m.attributeName == null || RECLASSIFY_ATTRS.has(m.attributeName);
    }
    // Label-source edits (a label's `for`, a legend move) feed classification.
    if (t.matches('label, fieldset, legend, option')) return true;
    return false;
  }
  // characterData (label text edits) and unknown record kinds stay relevant:
  // the signature check inside sync() still dedupes them when nothing changed.
  return true;
}

// An empty batch (the initial start() call) always syncs; otherwise at least
// one record must be relevant. Accepts real MutationRecord[] structurally.
export function shouldSyncForMutations(records: readonly PrefilterMutation[]): boolean {
  if (records.length === 0) return true;
  return records.some(isRelevantMutation);
}

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  async main() {
    const mounted = new Map<Element, { handle: ButtonHandle; anchor: Element; container: Element }>();
    const dismissed = createDismissMemory();
    const running = new Set<Element>();
    let openPreview: PreviewHandle | null = null;
    let openGuide: GuideHandle | null = null;
    // Xダイアログは同じ隅に積むと古い方が触れなくなるので単一ハンドルで
    // 追う。新しい dismiss で直前のがあれば先に閉じる。
    let openDismissDialog: { close: () => void } | null = null;
    const browser = detectBrowser(navigator.userAgent);

    // Single place that tears down open panels: closing one panel must never
    // leave the other behind (they occupy the same fixed corner). Idempotent
    // closes make repeated calls safe.
    const closeOpenPanels = (): void => {
      openPreview?.close();
      openPreview = null;
      openGuide?.close();
      openGuide = null;
    };

    // Only a dead extension context calls for a reload. Every other failure
    // (classification, network, bad response) is retryable on the classify side.
    // the flow's state bundle reads through kv-store's typed read
    // error now, so the dead-context marker can ride the KvStoreReadError
    // cause — the same unwrap isQuotaExceededError applies to StorageSaveError.
    const isContextInvalidated = (e: unknown): boolean => {
      if (e instanceof KvStoreReadError) return isContextInvalidated(e.cause);
      const msg = e instanceof Error ? e.message : String(e);
      return msg.includes('Extension context invalidated');
    };

    // --- single-field entry -----------------------------------------------------
    // The remembered right-click target (capture-phase contextmenu) resolves
    // the context-menu entry; keyboard entries resolve the focused control.
    let lastContextTarget: Element | null = null;
    document.addEventListener('contextmenu', (e) => {
      lastContextTarget = e.target instanceof Element ? e.target : null;
    }, true);

    // --- tab-scoped memory ------------------------------------------------------
    // The one-shot guest, the wizard carryover, the last AI failure and the
    // undo stash live behind one owner (../content/tab-scope). Tab memory
    // only: a tab close destroys them, and they never reach chrome.storage,
    // the audit log or the export/import — the lifetime rules (one-shot
    // consumption, snapshot-at-run-start, one-history stash) live in that
    // module's doc comment. The undo stash rides an injected backing (the
    // background's per-tab memory), which is what lets 元に戻す survive a
    // content-script restart (page reload); the backing only ever carries
    // the value copies (field signature + value), never a closure.
    const tabMemory = createTabScopeMemory(createBackgroundUndoStash());

    // Single owner of the floating undo chip (bottom-right corner, bounded
    // lifetime). Both entry points — a successful apply and the startup
    // restore of a stashed history — replace it; the panel's undo row keeps
    // consuming the same one-shot history as before.
    let openUndoChip: UndoChipHandle | null = null;
    const showChip = (actions: UndoChipActions): void => {
      openUndoChip?.close();
      openUndoChip = showUndoChip(actions);
    };

    // Rule-only for one field: no LLM, no egress gate. The same planner
    // guards as the full preview (入力済み・readonly/disabled・maxlength超過は
    // 警告して注入しない) and the value is always confirmed in a panel first.
    // The entry is extracted (src/content/fill-one-entry.ts) so the exclusion
    // gate is checked in one place for every entry: right-click, Alt+J.
    async function fillOne(target: Element | null): Promise<void> {
      await fillOneEntry(target, {
        isExcluded: () => gate.isExcluded(),
        scan: (el) => scanFields(document.body).find(
          (f) => f.el === el || (f.radioInputs?.some((r) => r === el) ?? false),
        ) ?? null,
        load: () => loadFillOneState(),
        ready: isReady,
        carryover: () => tabMemory.carryover(),
        domain: () => hostOf(location.href),
        onNoData: () => { void chrome.runtime.sendMessage(openOptionsRequest()); },
        showBlocked: (label, reason) => showFillOneBlocked(label, fillOneReasonLabel(reason)),
        confirm: (label, display) => confirmFillOne(label, display),
        fill: (el, value) => fillField(el, value),
      });
    }

    // The fill is fire-and-forget, but a failure must never become an
    // unhandled rejection: the batched state read (loadFillOneState) rejects
    // with KvStoreReadError, as the writes already do.
    // The report matches the persist writes (../content/persist-write); an
    // invalidated context keeps the same reload guidance the in-page button
    // shows, every other error passes through for the console.
    const reportFillOneFailure = (e: unknown): void => {
      console.warn(
        `[JushoAI] フィールド補完に失敗しました${
          isContextInvalidated(e) ? '（ページを再読み込みしてください）' : ''
        }`,
        e,
      );
    };

    document.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'j' || e.key === 'J')) {
        e.preventDefault();
        void fillOne(document.activeElement).catch(reportFillOneFailure);
      }
    }, true);

    async function guardedRun(container: Element, button: ButtonHandle): Promise<boolean> {
      if (running.has(container)) return true;
      running.add(container);
      try {
        await run(container, button);
        return true;
      } catch (e) {
        button.showError(
          isContextInvalidated(e)
            ? { kind: 'transient', text: 'エラー: ページを再読み込み' }
            : { kind: 'transient', text: 'エラー: 分類に失敗、再試行してください' },
        );
        return false;
      } finally {
        running.delete(container);
      }
    }

    async function run(container: Element, button: ButtonHandle) {
      // The startup phase (state read → AI status / download → classifier
      // selection → egress gate → guest resolution → bundle → session) is
      // owned by startRun; a null return is the readiness early-return. This
      // body keeps the one call plus the preview wiring below.
      const startedRun = await startRun(container, button, {
        guest: () => tabMemory.guest(),
        carryover: () => tabMemory.carryover(),
        mergeCarryover: (entries) => { tabMemory.mergeCarryover(entries); },
        consumeGuest: (snapshot) => { tabMemory.consumeGuest(snapshot); },
        setLastFailure: (failure) => { tabMemory.setLastFailure(failure); },
        stashUndo: (entries, host) => { tabMemory.stashUndo(entries, host); },
        dropStashedUndo: () => { tabMemory.dropUndo(); },
        closePanels: closeOpenPanels,
        isExcluded: () => gate.isExcluded(),
      });
      if (!startedRun) return;

      // Preview and guide occupy the same fixed corner; opening one must close the other.
      closeOpenPanels();
      // Classification takes long enough for the settings to change under it; an
      // exclusion that landed meanwhile must not open a panel on this page.
      if (startedRun.started.excluded) return;
      // the preview wiring (reanalyze/switch/apply/cancel) lives in
      // bindPreview; this body keeps the panel-open decision and the
      // exclusion guard above.
      const preview = bindPreview({
        session: startedRun.session,
        button,
        rows: startedRun.started.rows,
        addresses: startedRun.sessionAddresses,
        profiles: startedRun.sessionProfiles,
        reanalyzable: startedRun.effectiveClassifier !== null,
        // preview 表示用の context/URL 開口も bundle 由来で使い回す
        // (run() 側に同一値の二重定義を残さない)。
        feedbackContext: startedRun.bundle.env.feedbackContext,
        openFeedbackUrl: startedRun.bundle.env.openUrl,
        // The handle drop is guarded: while an apply transaction is pending
        // this panel refuses external closes and closes later (its own
        // teardown), by which time a newer preview may own openPreview.
        onClosed: () => { if (openPreview === preview) openPreview = null; },
        onFailure: (reason) => { tabMemory.setLastFailure(reason); },
        // the 分類を直す flow. The correction runs through the session
        // (rule-only re-plan) and the learned pair persists only when the user
        // approved remembering it. The stored pair is a field signature →
        // category, never a profile or correction value.
        onFix: (fieldId, label, panel) => {
          void chooseMapping(label, startedRun.session.categoryFor(fieldId)).then((decision) => {
            if (!decision) return;
            panel.setRows(startedRun.session.recategorize(fieldId, decision.category));
            if (!decision.remember) return;
            // the IIFE's `void` used to let a failed write surface as
            // an unhandled rejection; persistWrite reports it instead.
            persistWrite('覚えた対応付け', async () => {
              const meta = startedRun.metas.find((m) => m.id === fieldId);
              const fieldKey = meta ? fieldKeyFor(meta) : null;
              if (!fieldKey) return;
              await upsertMapping({ domain: hostOf(location.href), fieldKey, category: decision.category });
            });
          });
        },
        // the per-site approval memory shortens the preview to the
        // changed rows (view only). The record save rides the FillFlow
        // transaction (bundle.env.recordApproval).
        approval: matches(
          startedRun.priorApproval,
          location.href,
          startedRun.metas,
          startedRun.session.selectedProfileId,
          startedRun.session.selectedAddressId,
        )
          ? startedRun.priorApproval
          : null,
        // 適用成功後のフローティングチップ。パネルの undo 行と同じ one-shot
        // の履歴を session.undoLast で消費する追加の入口。
        showUndoChip: () => {
          const session = startedRun.session;
          showChip({
            onUndo: () => {
              const r = session.undoLast();
              if (!r) return null;
              // ライブの履歴は要素再解決を伴わない (closure が生きている):
              // 取り消せない行は発生しないため 0 を報告する。
              return { restored: r.restored.length, skipped: r.skipped.length, unresolved: 0 };
            },
          });
        },
      });
      openPreview = preview;
    }

    let lastScan = '';
    function sync() {
      // A history-API route can move into an excluded path without a reload, so
      // the URL is re-evaluated on every scan. Leaving an excluded path is
      // handled by the settings message or by a reload: the script is stopped by
      // design while the exclusion holds.
      if (isExcludedUrl(window.location.href, gate.entries())) {
        gate.recheck();
        return;
      }
      // childList changes on heavy pages fire this at ~2Hz; skip the full rescan when the
      // control set and mounted anchors are unchanged.
      const sig = Array.from(document.querySelectorAll('input, select'), (el) => {
        const input = el as HTMLInputElement;
        return `${el.tagName}:${input.type}:${input.name}:${el.id}`;
      }).join('|');
      // the blockers are re-collected on every pass, the
      // short-circuited ones included: a layout shift (validation text,
      // accordion, image load) moves fields without changing the input
      // signature, and a stale blocker set would place the banner against
      // coordinates that no longer exist. sync() is debounced and
      // prefiltered, so the sweep is bounded; the scroll path still never
      // collects (reposition converts the cached rects). The rects ride the
      // reposition call, so the avoid update and the recompute stay on one
      // invocation (no caller can update one and forget the other).
      const refreshAvoids = (): void => {
        const rects = collectAvoidRects(document);
        mounted.forEach((m) => {
          m.handle.reposition(rects);
        });
      };
      if (sig === lastScan && [...mounted.values()].every((m) => m.anchor.isConnected)) {
        refreshAvoids();
        return;
      }
      lastScan = sig;
      const forms = detectForms(document).filter((f) => !dismissed.has(f.container));
      const plan = planMounts(new Map([...mounted].map(([c, m]) => [c, m.anchor])), forms);
      for (const container of plan.destroy) {
        mounted.get(container)?.handle.destroy();
        mounted.delete(container);
      }
      for (const form of plan.mount) {
        let handle: ButtonHandle;
        handle = mountButton(
          form.anchor.el,
          () => void guardedRun(form.container, handle),
          (info) => {
            closeOpenPanels();
            openGuide = showAiGuide(
              buildGuide(info, browser, tabMemory.lastFailure()),
              () => {
                openGuide = null;
              },
              () => void chrome.runtime.sendMessage(openOptionsRequest()),
            );
          },
          () => {
            dismissed.add(form.container);
            mounted.get(form.container)?.handle.destroy();
            mounted.delete(form.container);
            // 直前のダイアログが残っていれば先に閉じる(単一ハンドル)。
            openDismissDialog?.close();
            openDismissDialog = null;
            let dialog: DismissDialogHandle | null = null;
            const candidates = buildExclusionCandidates(window.location.href);
            dialog = showDismissDialog({
              onClose: () => { if (openDismissDialog === dialog) openDismissDialog = null; },
              onUndo: () => {
                if (openDismissDialog === dialog) openDismissDialog = null;
                dismissed.remove(form.container);
                schedule();
              },
              // The banner was destroyed before this dialog opened, so the
              // opener position is already body; agree on the form's first
              // field as the close-time restore target.
              restoreFocus: () => form.anchor.el,
              register: candidates.ok
                ? {
                    exactLabel: candidates.exact,
                    prefixLabel: candidates.prefix,
                    onRegister: (choice) => {
                      void registerExclusionChoice(choice, {
                        loadExcluded: loadExcludedUrls,
                        saveExcluded: saveExcludedUrls,
                        candidates,
                        showError: (reason) => { dialog?.showRegisterError(reason); },
                        // success stays open with a removal hint and
                        // an immediate undo that deletes exactly the
                        // registered entry and restores the banner. The busy
                        // bracket keeps the outcome display alive the same way
                        // the register chain does.
                        showSuccess: (registered) => {
                          dialog?.showRegisterSuccess(() => {
                            void undoRegisteredExclusion(registered, {
                              loadExcluded: loadExcludedUrls,
                              saveExcluded: saveExcludedUrls,
                              onRemoved: () => {
                                if (openDismissDialog === dialog) openDismissDialog = null;
                                dismissed.remove(form.container);
                                schedule();
                                dialog?.close();
                              },
                              showError: (reason) => { dialog?.showRegisterError(reason); },
                              setBusy: (busy) => { dialog?.setRegisterBusy(busy); },
                            });
                          });
                        },
                        setBusy: (busy) => { dialog?.setRegisterBusy(busy); },
                      });
                    },
                  }
                : undefined,
            });
            openDismissDialog = dialog;
          },
        );
        mounted.set(form.container, { handle, anchor: form.anchor.el, container: form.container });
        void getAiStatusViaBackground().then((s) => handle.setStatus(s));
      }
      refreshAvoids();
    }

    // one guarded dispatcher registers every tab-bound message. The
    // type guard, the exclusion gate (after the type guard, before the body),
    // and the response plumbing live in ../content/tab-dispatch, so a new
    // listener cannot re-copy them.
    const registerTabMessage = createTabDispatcher({
      isExcluded: () => gate.isExcluded(),
      addListener: (fn) => chrome.runtime.onMessage.addListener(fn),
    });

    // Triggered by the action popup's "AI で分析" button: runs the same flow as
    // the in-page button on the first detected form, reusing its handle so
    // errors surface the same way. No form mounted means nothing to fill.
    registerTabMessage(ANALYZE_MESSAGE_TYPE, {
      excludedResponse: { ok: false, reason: 'no-form' },
      handler: (_msg, sendResponse) => {
        const first = detectForms(document)[0];
        const entry = first ? mounted.get(first.container) : undefined;
        if (!first || !entry) {
          sendResponse({ ok: false, reason: 'no-form' });
          return false;
        }
        void guardedRun(first.container, entry.handle).then(
          (started) => sendResponse(started ? { ok: true } : { ok: false, reason: 'error' }),
          () => sendResponse({ ok: false, reason: 'error' }),
        );
        return true;
      },
    });

    // the settings page's フォームから取り込む button asks the active
    // tab for a draft of the page's own filled values. Rule-only
    // (draftFromMetas: the classifyRulePipeline entrance — resolveKana
    // rides so a filled furigana pair reaches the kana profile keys), no LLM
    // and no gate: the values stay on-device and never cross the network. An
    // excluded page keeps its opt-out — no draft from there.
    registerTabMessage(IMPORT_DRAFT_MESSAGE_TYPE, {
      handler: (_msg, sendResponse) => {
        const form = detectForms(document)[0];
        if (!form) {
          sendResponse({ ok: false });
          return false;
        }
        const scanned = scanContainer(form.container, document);
        sendResponse({ ok: true, draft: draftFromMetas(scanned.map((f) => f.meta)) });
        return false;
      },
    });

    // the popup's ゲストで入力 button asks the tab to open the one-shot
    // entry panel. The typed values stay in the tab memory (../content/tab-scope):
    // never chrome.storage, never the audit log, never the export/import.
    // An excluded page keeps its opt-out.
    registerTabMessage(GUEST_MESSAGE_TYPE, {
      handler: (_msg, sendResponse) => {
        sendResponse({ ok: true });
        void confirmGuest().then((decision) => {
          if (!decision) return;
          tabMemory.setGuest(decision);
          closeOpenPanels();
          const first = detectForms(document)[0];
          const entry = first ? mounted.get(first.container) : undefined;
          if (first && entry) void guardedRun(first.container, entry.handle);
        });
        return false;
      },
    });

    // the context-menu entry fills the remembered (or focused) field.
    // The handler is fire-and-forget and returns false, so the response
    // channel closes immediately — an excluded page now receives the default
    // { ok: false } instead of the old no-response. The exclusion check inside
    // fillOneEntry stays: the Alt+J path never reaches this dispatcher.
    registerTabMessage(FILL_ONE_MESSAGE.type, {
      handler: () => {
        void fillOne(lastContextTarget ?? document.activeElement).catch(reportFillOneFailure);
        return false;
      },
    });

    let observer: MutationObserver | null = null;
    let timer: number | undefined;
    let detachTracking: (() => void) | null = null;
    const schedule = (records?: readonly PrefilterMutation[]) => {
      // irrelevant batches (ad churn, text ticks) never reach the scan
      // or reset the debounce; the signature check in sync() stays the second
      // layer for ambiguous-but-ineffective batches.
      if (records && !shouldSyncForMutations(records)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 500);
    };

    // Everything the page can observe about JushoAI is created in start() and
    // torn down in stop(), so an exclusion can turn the whole thing off (and
    // back on) without a reload: observers, pending syncs, mounted buttons,
    // any open panel and the floating undo chip (which keeps its own lifetime
    // otherwise and would outlive the exclusion here).
    const stop = () => {
      window.clearTimeout(timer);
      timer = undefined;
      observer?.disconnect();
      observer = null;
      detachTracking?.();
      detachTracking = null;
      for (const m of mounted.values()) m.handle.destroy();
      mounted.clear();
      running.clear();
      lastScan = '';
      closeOpenPanels();
      openUndoChip?.close();
      openUndoChip = null;
    };

    const start = () => {
      if (observer) return;
      schedule();
      // attributes + characterData used to bypass sync entirely (childList
      // only): a renamed input or relabeled field never re-detected. Now the
      // prefilter admits those while attributeFilter keeps class/style churn
      // from ever producing a record.
      observer = new MutationObserver((records) => schedule(records));
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [...RECLASSIFY_ATTRS],
        characterData: true,
      });
      detachTracking = attachRepositionTracking({
        doc: document,
        win: window,
        reposition: () => mounted.forEach((m) => m.handle.reposition()),
      });
    };

    const gate = createExclusionGate({
      loadExcluded: loadExcludedUrls,
      href: () => window.location.href,
      start,
      stop,
    });

    // The settings page writes the list and every content script learns about it
    // through storage.onChanged: runtime.sendMessage does not reach content
    // scripts, and this needs no message type or per-tab send. Registered before
    // the first evaluation, so a change still arrives while this script is
    // stopped for an excluded page.
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && EXCLUDED_URLS_KEY in changes) void gate.refresh();
    });

    await gate.init();

    // 起動時の復元: 直前の適用の undo 履歴が退避されていれば、フローティング
    // チップを通して 元に戻す を届かせる (ページ再読み込みで content script
    // が作り直されても)。要素の再解決はクリック時点のスキャンに対して行われ、
    // 除外ページでは出ない。失敗 (読めない・空) はチップを出さないだけ。
    void restoreStashedUndoChip({
      peek: (host) => tabMemory.restoreUndo(host),
      host: () => hostOf(location.href),
      isExcluded: () => gate.isExcluded(),
      consume: () => { tabMemory.dropUndo(); },
      showChip,
      scan: () => scanFields(document.body),
      fill: fillField,
    });
  },
});
