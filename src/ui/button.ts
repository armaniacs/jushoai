import type { AiStatusInfo } from '../ai/types';
import { isMeasurable } from '../dom/geometry';
import { createShadowHost } from './host';
import { computePlacement, MARGIN, type Rect } from './position';
import { badgeLabel } from './status-label';

// Banner kinds: the timer behavior rides the kind, never the
// wording. 'partial' banners persist until the next setStatus
// (部分適用は畳まず残す), 'transient' ones restore the last status after 4s.
// The text is free wording — no caller may sniff it.
export type BannerKind = 'partial' | 'transient';

export interface BannerNotice {
  kind: BannerKind;
  text: string;
}

export interface ButtonHandle {
  setStatus(info: AiStatusInfo): void;
  showError(notice: BannerNotice): void;
  /**
   * 実行段階の busy 表示へ切り替える。バッジ (status/error 層) とは別の
   * 表示層 (メインボタンの文言) を持つため、transient エラーの 4 秒復帰
   * (badge を lastInfo に戻す) と混ざらない。同期関数なので click ハンドラ
   * 切り替わる (最初の await より前に実行されるため)。
   */
  setBusy(stage: RunProgressStage): void;
  /** busy 表示を解除し、待機文言に戻す。全経路で呼ぶ (finally 推奨)。 */
  clearBusy(): void;
  /**
   * 実行中の再押下への可視応答。二重実行は始めず、実行中表示を維持し直す。
   * 文言維持そのものが応答になる (パルス相当)。
   */
  pulseBusy(): void;
  /**
   * Recompute the position. The blocker rects in document coordinates
   * may be passed with the call; they are kept for the follow-up
   * repositions that viewport tracking triggers. Passing them here keeps the
   * avoid update and the recompute on one call, so no caller can update one
   * and forget the other.
   */
  reposition(avoid?: Rect[]): void;
  /**
   * Hides or shows the banner without tearing it down. Dismissal is
   * visibility, not unmounting: the popup-triggered flows (analyze, guest)
   * still run through this handle while the banner is hidden, and the
   * dismissal lasts until reload. State, listeners and timers are kept.
   */
  setHidden(hidden: boolean): void;
  destroy(): void;
}

const INITIAL: AiStatusInfo = { status: 'unavailable', provider: 'none' };

// 実行段階の進捗文言の単一対応表。failure-text.ts の作法に合わせ、
// 呼び側は stage キーだけを渡し、文言を sniff しない。3 段階に絞り、
// チラつきを避ける。
export type RunProgressStage = 'preparing' | 'egress' | 'classify';

export const RUN_STAGE_TEXT: Record<RunProgressStage, string> = {
  preparing: '準備中…',
  egress: '送信確認待ち…',
  classify: '分類中…',
};

const IDLE_BUTTON_LABEL = 'JushoAI で入力';

// a pointer gesture below this distance is a click, not a drag —
// tiny jitter must not swallow the button press.
const DRAG_THRESHOLD = 4;
const KEY_STEP = 16;
const KEY_STEP_LARGE = 64;

// The placement falls back to this size while the banner is not yet laid out
// (moveHostTo's clamp and reposition's candidate sizing share it).
const BANNER_FALLBACK = { width: 220, height: 32 };

const CSS = `
  :host {
    /* banner tokens. The banner has its own shadow root (no
       OVERLAY_CSS), so the tokens and the dark override live here. Light
       defaults keep the original colors; the dark resting background
       rgba(28, 45, 100, 0.9) blends over a white page (the worst case for
       white text) to rgb(51, 66, 116) - 9.7:1 against the white text, WCAG
       AA (4.5:1) - and over black to 13.9:1. The active state #1e3a8a
       measures 10.4:1. The error badge keeps #b3261e: white on it measures
       6.6:1 in both themes. */
    --jushoai-banner-bg: rgba(36, 87, 214, 0.9);
    --jushoai-banner-bg-active: #1c46b3;
    --jushoai-banner-error-bg: #b3261e;
    /* Theme-invariant: white on the banner clears WCAG AA in both themes
       (dark resting background blends to 9.7:1), so no dark entry. */
    --jushoai-banner-fg: #fff;
  }
  @media (prefers-color-scheme: dark) {
    :host {
      --jushoai-banner-bg: rgba(28, 45, 100, 0.9);
      --jushoai-banner-bg-active: #1e3a8a;
    }
  }
  .wrap { all: initial; display: inline-flex; gap: 8px; align-items: center; position: relative;
    font: 600 13px/1 system-ui, sans-serif; color: var(--jushoai-banner-fg);
    /* the banner background stays translucent so a field it still
       covers remains readable (the placement cannot always find a
       collision-free spot). 0.9 keeps the page visible through the banner
       while the blended background over a white form measures 5.0:1 against
       the white text - WCAG AA (4.5:1). Text and badge keep full opacity;
       hover, focus and active restore the opaque banner for reading and
       clicking. The color rides --jushoai-banner-bg. */
    background: var(--jushoai-banner-bg);
    padding: 8px 12px; border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,.25);
    /* the banner is draggable — the grab cursor and touch-action
       keep the gesture from scrolling the page or reading as a dead zone. */
    touch-action: none; cursor: grab; }
  .wrap:hover, .wrap:focus-within, .wrap:active { background: var(--jushoai-banner-bg-active); }
  /* The button reset above (all: initial) also clears the UA focus outline,
     so keyboard focus would be invisible without an explicit indicator.
     White keeps the indicator readable against the banner in both themes. */
  button:focus-visible, .dismiss:focus-visible { outline: 2px solid var(--jushoai-banner-fg); outline-offset: 2px; }
  .wrap:active { cursor: grabbing; }
  button { all: initial; cursor: inherit; font: inherit; color: inherit; }
  .badge { font-weight: 400; font-size: 11px; padding: 2px 6px; border-radius: 4px;
    background: rgba(255,255,255,.22); }
  .badge[data-status="error"], .badge[data-status="not-configured"],
  .badge[data-status="permission-missing"], .badge[data-status="auth-error"] { background: var(--jushoai-banner-error-bg); }
  .badge[data-status="unavailable"], .badge[data-status="unsupported"],
  .badge[data-status="disabled"] { background: rgba(0,0,0,.3); }
  .hint { position: absolute; width: 1px; height: 1px; overflow: hidden;
    clip-path: inset(50%); white-space: nowrap; }
  .wrap.busy::before { content: ''; flex: none; width: 12px; height: 12px; border-radius: 50%;
    border: 2px solid rgba(255,255,255,.35); border-top-color: var(--jushoai-banner-fg);
    animation: jushoai-spin 0.9s linear infinite; }
  @keyframes jushoai-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    .wrap.busy::before { animation: none; border-top-color: rgba(255,255,255,.35); opacity: .7; }
  }
  .wrap.pulse { filter: brightness(1.25); }
  .dismiss { all: initial; position: absolute; top: -10px; right: -10px; width: 22px; height: 22px;
    border-radius: 50%; background: rgba(0,0,0,.45); color: #fff;
    font: 700 13px/22px system-ui, sans-serif; text-align: center; cursor: pointer;
    border: 1px solid rgba(255,255,255,.7); opacity: .55; }
  .wrap:hover .dismiss, .dismiss:hover, .dismiss:focus-visible { opacity: 1; }
`;

export function createDismissButton(onDismiss: () => void): HTMLButtonElement {
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.className = 'dismiss';
  dismiss.textContent = 'X';
  dismiss.setAttribute('aria-label', 'このボタンを隠す');
  dismiss.title = 'このボタンを隠す';
  dismiss.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.isTrusted) return;
    onDismiss();
  });
  return dismiss;
}

export function mountButton(
  anchor: Element,
  onClick: () => void,
  onBadgeClick: (info: AiStatusInfo) => void = () => {},
  onDismiss: () => void = () => {},
): ButtonHandle {
  const { host, root } = createShadowHost({ position: 'fixed' });
  // Viewport-anchored (fixed): the written top/left must always equal the
  // rendered rect, so a stale or mismatched document position can never
  // strand the button. Anchor tracking is preserved by re-resolving on scroll,
  // resize and geometry changes (wired in content.ts).
  const style = document.createElement('style');
  style.textContent = CSS;
  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = IDLE_BUTTON_LABEL;
  const badge = document.createElement('button');
  badge.type = 'button';
  badge.className = 'badge';
  // the drag affordance must reach assistive technology — the title
  // tooltip is hover-only. A visually-hidden hint, referenced through
  // aria-describedby from both buttons, announces the drag and the keyboard
  // path.
  const hint = document.createElement('span');
  hint.className = 'hint';
  hint.id = 'jushoai-drag-hint';
  hint.textContent = 'ドラッグ、または矢印キーで移動できます';
  button.setAttribute('aria-describedby', hint.id);
  badge.setAttribute('aria-describedby', hint.id);
  wrap.append(button, badge, hint);
  wrap.title = 'ドラッグで移動できます';
  // a drag that ends on the banner consumes the click that follows,
  // so moving the banner never starts the fill flow.
  button.addEventListener('click', (e) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (!e.isTrusted) return;
    e.preventDefault();
    e.stopPropagation();
    onClick();
  });
  badge.addEventListener('click', (e) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (!e.isTrusted) return;
    e.preventDefault();
    e.stopPropagation();
    if (statusKnown) onBadgeClick(lastInfo);
  });
  // The dismiss affordance registers last: existing harnesses observe click
  // listeners in registration order ([button, badge]), and `button:not(.badge)`
  // resolves to the main button only while the dismiss stays last in DOM
  // order. The dismiss is absolutely positioned, so DOM order is visual-neutral.
  const dismiss = createDismissButton(() => onDismiss());
  wrap.append(dismiss);
  // The same viewport width the placement uses: a zero clientWidth means no
  // layout yet (detached documents), so fall back to innerWidth instead of
  // clamping everything against a zero-width viewport.
  const viewportWidth = (): number => {
    const clientWidth = document.documentElement.clientWidth;
    return clientWidth > 0 ? Math.min(window.innerWidth, clientWidth) : window.innerWidth;
  };
  // Keep the banner inside the viewport: the fixed host must never be
  // dragged partially off-screen or out of reach.
  const moveHostTo = (top: number, left: number) => {
    const box = host.getBoundingClientRect();
    const width = box.width || BANNER_FALLBACK.width;
    const height = box.height || BANNER_FALLBACK.height;
    const maxLeft = Math.max(MARGIN, viewportWidth() - width - MARGIN);
    const maxTop = Math.max(MARGIN, window.innerHeight - height - MARGIN);
    host.style.setProperty('top', `${Math.min(Math.max(top, MARGIN), maxTop)}px`, 'important');
    host.style.setProperty('left', `${Math.min(Math.max(left, MARGIN), maxLeft)}px`, 'important');
  };
  const onDragMove = (e: PointerEvent) => {
    if (!dragOrigin) return;
    // A missed pointerup (released over an iframe or outside the viewport)
    // must not leave the banner chasing the cursor: the primary button is no
    // longer held, so the gesture is over.
    if (!(e.buttons & 1)) {
      endDrag(e);
      return;
    }
    const dx = e.clientX - dragOrigin.x;
    const dy = e.clientY - dragOrigin.y;
    if (!dragging && Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
    dragging = true;
    manual = true;
    moveHostTo(dragOrigin.top + dy, dragOrigin.left + dx);
  };
  const endDrag = (_e: PointerEvent) => {
    if (!dragOrigin) return;
    if (dragging) suppressClick = true;
    dragging = false;
    dragOrigin = null;
    // The window-level listeners are per-gesture: without this, a stale
    // listener keeps dragging after the release.
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
  };
  wrap.addEventListener('pointerdown', (e) => {
    if ((e.target as Element | null)?.closest?.('.dismiss')) return;
    // A new gesture clears a leftover flag: a drag that ended outside the
    // banner (released over the page) never delivers its click to the
    // banner's listeners, and without the reset the next legitimate press
    // would be silently swallowed.
    suppressClick = false;
    if (e.button !== 0) return;
    const box = host.getBoundingClientRect();
    dragOrigin = { x: e.clientX, y: e.clientY, top: box.top, left: box.left };
    // The move/up listeners live on the window instead of the banner plus
    // pointer capture: the pointer leaves the banner during a drag, and
    // capturing would retarget the release so the click that follows lands
    // on the wrap instead of the button — the fill flow never starts
    // (caught by tests/e2e/chrome.e2e.ts).
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  });
  wrap.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
    // delta = [top, left]; moveHostTo takes them in that order.
    const delta: [number, number] | null =
      e.key === 'ArrowUp' ? [-step, 0] :
      e.key === 'ArrowDown' ? [step, 0] :
      e.key === 'ArrowLeft' ? [0, -step] :
      e.key === 'ArrowRight' ? [0, step] : null;
    if (!delta) return;
    // The keyboard path is part of the feature (マウス等): arrow keys move
    // the banner without touching the page scroll.
    e.preventDefault();
    e.stopPropagation();
    const box = host.getBoundingClientRect();
    manual = true;
    moveHostTo(box.top + delta[0], box.left + delta[1]);
  });
  root.append(style, wrap);
  document.body.append(host);

  let lastInfo: AiStatusInfo = INITIAL;
  let statusKnown = false;
  let errorTimer: number | undefined;
  let pulseTimer: number | undefined;
  let busyStage: RunProgressStage | null = null;
  let busyTimer: number | undefined;
  let busyStartedAt = 0;
  const renderBusy = (): boolean => {
    if (!busyStage) return false;
    const sec = Math.max(0, Math.floor((Date.now() - busyStartedAt) / 1000));
    const next = sec === 0 ? RUN_STAGE_TEXT[busyStage] : `${RUN_STAGE_TEXT[busyStage]} ${sec}秒`;
    // 同文言の再描画は省く: textContent への同一値の書き換えも、
    // 幅が変わらない以上意味を持たない位置の再計算も行わない。
    if (button.textContent === next) return false;
    button.textContent = next;
    handle.reposition();
    return true;
  };
  // Blockers cached in document coordinates at scan time; converted
  // to viewport space at reposition time, so a scroll never needs a fresh
  // sweep. hasPosition tracks whether a position has been written: the first
  // render must place the button somewhere even if nothing is clear.
  let avoidRects: Rect[] = [];
  let hasPosition = false;
  // the manual position wins once the user places the banner. Reset
  // only on destroy — a mounted banner has no re-show path.
  let manual = false;
  let dragging = false;
  let suppressClick = false;
  let dragOrigin: { x: number; y: number; top: number; left: number } | null = null;
  const handle: ButtonHandle = {
    setStatus(info) {
      lastInfo = info;
      statusKnown = true;
      window.clearTimeout(errorTimer);
      // The error announcement is scoped to the error display: ordinary
      // status changes must not trigger unsolicited live-region speech.
      badge.removeAttribute('aria-live');
      badge.removeAttribute('aria-atomic');
      badge.textContent = badgeLabel(info);
      badge.dataset.status = info.status;
      handle.reposition();
    },
    showError(notice) {
      window.clearTimeout(errorTimer);
      // Expose the error reason to assistive technology: the badge keeps its
      // button semantics (no role override) and its text/style untouched, so
      // only the announcement behavior is added, politely (no interruption).
      badge.setAttribute('aria-live', 'polite');
      badge.setAttribute('aria-atomic', 'true');
      badge.textContent = notice.text;
      badge.dataset.status = 'error';
      if (notice.kind === 'transient') {
        errorTimer = window.setTimeout(() => handle.setStatus(lastInfo), 4000);
      }
      // kind='partial' sets no timer: the banner stays as displayed until the
      // next setStatus, with the badge click reapply path
      // (onBadgeClick) untouched. Transient errors restore after 4s. The kind
      // arrives as a type, so the wording is never sniffed here.
      handle.reposition();
    },
    setBusy(stage) {
      const first = busyStage === null;
      busyStage = stage;
      // The progress rides the main button's wording (textContent only —
      // stages come from the RUN_STAGE_TEXT table; page-derived strings
      // never reach here). The badge keeps the status layer untouched, so a
      // transient error restore cannot leak a busy wording into it.
      // No aria-live: progress must not chatter (errors alone are polite).
      // Timer invariant: the 1s ticker starts only on the first setBusy.
      // Stage transitions (preparing → egress → classify) keep busyStartedAt,
      // so the counter shows total elapsed, not per-stage elapsed.
      if (first) {
        busyStartedAt = Date.now();
        window.clearInterval(busyTimer);
        busyTimer = window.setInterval(renderBusy, 1000);
      }
      renderBusy();
      wrap.classList.add('busy');
      handle.reposition();
    },
    clearBusy() {
      busyStage = null;
      window.clearInterval(busyTimer);
      busyTimer = undefined;
      window.clearTimeout(pulseTimer);
      pulseTimer = undefined;
      wrap.classList.remove('busy');
      wrap.classList.remove('pulse');
      if (button.textContent !== IDLE_BUTTON_LABEL) button.textContent = IDLE_BUTTON_LABEL;
      handle.reposition();
    },
    pulseBusy() {
      // Idle guard: no busy state means no pulse emphasis. renderBusy()
      // is already a no-op for text/badge when idle; the pulse class must
      // be a no-op too so an idle re-press never flashes the banner.
      if (!busyStage) return;
      // Re-press while running: no double run. Re-asserting the busy wording
      // is itself the visible answer (the display never goes idle mid-run),
      // plus a brief emphasis and a reposition so a layout shift cannot strand it.
      renderBusy();
      wrap.classList.remove('pulse');
      // アニメーション再発火のためのリフロー強制ではなくクラスの付け直しで十分
      // （transition のない単発強調のため）。
      wrap.classList.add('pulse');
      window.clearTimeout(pulseTimer);
      pulseTimer = window.setTimeout(() => wrap.classList.remove('pulse'), 300);
      handle.reposition();
    },
    reposition(avoid?: Rect[]) {
      if (avoid) avoidRects = avoid;
      // a user-placed position wins — the anchor-based recompute
      // must not overwrite it (scroll, resize and status changes included).
      // A resized or DevTools-docked viewport can still leave the written
      // position outside reach, so the manual position is kept but clamped
      // back into the viewport: a banner stranded off-screen would be
      // unreachable until a reload.
      if (manual) {
        const box = host.getBoundingClientRect();
        if (box.width > 0 || box.height > 0) moveHostTo(box.top, box.left);
        return;
      }
      // A detached or not-yet-laid-out anchor reports a zero rect; writing a
      // position from it would fling the button to a viewport corner, so keep
      // the last good position until the anchor is measurable again.
      if (!anchor.isConnected) return;
      const anchorRect = anchor.getBoundingClientRect();
      if (!isMeasurable(anchorRect)) return;
      const hostRect = host.getBoundingClientRect();
      // The avoid rects are document-relative; the host is fixed, so convert
      // them to viewport space with the current scroll offset. Empty scroll
      // keeps computePlacement's "is there room above" test honest — the
      // anchor rect is already viewport-relative.
      const sx = window.scrollX || 0;
      const sy = window.scrollY || 0;
      const blockers = avoidRects.map((r) => ({
        top: r.top - sy,
        left: r.left - sx,
        right: r.right - sx,
        bottom: r.bottom - sy,
      }));
      const pos = computePlacement({
        anchor: anchorRect,
        size: { width: hostRect.width || BANNER_FALLBACK.width, height: hostRect.height || BANNER_FALLBACK.height },
        viewport: { width: viewportWidth() },
        scroll: { x: 0, y: 0 },
        avoid: blockers,
      });
      // No collision-free candidate: keep the last good position instead of
      // writing an overlapping one. The first render has no last
      // position, so it writes the best-effort placement and the translucent
      // banner mitigates the residual overlap.
      if (!pos.clear && hasPosition) return;
      // The host reset uses `all: initial !important`, which expands to
      // `top: initial !important` / `left: initial !important`. Plain inline
      // writes lose to it, so the coordinates must be written important too
      // (same-priority important declarations resolve by source order).
      // moveHostTo clamps the write into the viewport, so a form whose bottom
      // edge sits at the viewport end cannot fling the banner below the fold
      // (the banner stays on screen).
      moveHostTo(pos.top, pos.left);
      hasPosition = true;
    },
    setHidden(hidden) {
      // The host reset writes `all: initial !important`, which expands to
      // `display: initial !important`: a plain inline display would lose to
      // it. Removing the property on show falls back to that reset (inline).
      if (hidden) host.style.setProperty('display', 'none', 'important');
      else host.style.removeProperty('display');
    },
    destroy() {
      // Drop a pending error-restore timer: without this, a destroyed badge
      // would still flip text and reposition after the timeout, extending the
      // handle's closure past teardown.
      window.clearTimeout(errorTimer);
      window.clearTimeout(pulseTimer);
      window.clearInterval(busyTimer);
      // Drop an in-flight drag's window listeners: without this, a destroyed
      // banner keeps dragging the (removed) host after the release.
      window.removeEventListener('pointermove', onDragMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      busyStage = null;
      manual = false;
      dragging = false;
      suppressClick = false;
      dragOrigin = null;
      host.remove();
    },
  };
  handle.setStatus(INITIAL);
  statusKnown = false;
  handle.reposition();
  return handle;
}
