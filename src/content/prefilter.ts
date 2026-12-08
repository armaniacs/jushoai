// Sync prefilter for the content-script scan (extracted from
// src/entrypoints/content.ts without behavior change).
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
// Exported for the MutationObserver attributeFilter in the entrypoint (same set
// the prefilter consults, so the two cannot drift).
export const RECLASSIFY_ATTRS = new Set([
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
