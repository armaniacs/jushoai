// Page CSS still reaches this host element in the light DOM, so critical
// declarations use important priority. The closed shadow root keeps page
// scripts from reading the UI inside.
//
// Placement is a required caller option: pass `position: 'fixed'` so the host
// never stays static. No default position is declared here on purpose.
// Without a position declaration, writing only coordinates would leave the
// host static and inert at the bottom of the page.
//
// `all: initial !important` also resets top/left to initial with important
// priority, so any later coordinate write must use
// setProperty(name, value, 'important') too; a plain inline write loses and
// the host falls back to its static position (bottom of the page). Overrides
// written after this reset win by source order among equal-priority important
// declarations, which is what mountButton and the overlays rely on. `left`
// stays unset on purpose: the overlay pins from the right edge (`right: 16px`
// with a fixed 360px width), and writing `left` with important would
// over-constrain the box (left + right + width; LTR drops right) and flip
// the pin toward the left edge.
//
// The `data-jushoai` attribute is the extension-UI mount hook: the consent
// gate's host fallback and the e2e harness scan hosts with it, so a host
// carrying it is treated as banner-like UI. UI whose lifetime does not match
// that contract — the floating undo chip, which mounts before the banner and
// outlives the panels on its own timer — opts out with `mountHook: false`:
// a host scan looking for banner-like UI must never find the chip first.
export function createShadowHost(options: {
  position: 'fixed';
  mountHook?: boolean;
}): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement('div');
  if (options.mountHook !== false) host.setAttribute('data-jushoai', '');
  host.style.setProperty('all', 'initial', 'important');
  host.style.setProperty('z-index', '2147483647', 'important');
  host.style.setProperty('position', options.position, 'important');
  const root = host.attachShadow({ mode: 'closed' });
  return { host, root };
}
