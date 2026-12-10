// One seam for tab-targeted sends: query the active tab, guard its id, send,
// and classify the failure — instead of three hand-written copies (popup
// analyze, popup guest, options import-draft). Message shape and per-surface
// wording stay with callers: this returns the outcome, never a user-facing
// string. Callers keep their own distinctions (e.g. options shows three
// different notices for no-tab / send-failed / res-not-ok).

export type ActiveTabSend<T> =
  | { outcome: 'sent'; response: T | undefined }
  // query threw or the tab has no id (chrome:// pages, devtools, …).
  // options maps this to its "tab not found" notice; a query throw used to
  // reach the generic failure notice instead — same guidance either way
  // ("run it on a tab with a form"), so the seam does not split them.
  | { outcome: 'no-tab' }
  // sendMessage threw (no listener, navigating tab, …).
  | { outcome: 'send-failed' };

export async function sendToActiveTab<T>(message: unknown): Promise<ActiveTabSend<T>> {
  let id: number | undefined;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    id = tab?.id;
  } catch {
    return { outcome: 'no-tab' };
  }
  if (id == null) return { outcome: 'no-tab' };
  try {
    const response = (await chrome.tabs.sendMessage(id, message)) as T | undefined;
    return { outcome: 'sent', response };
  } catch {
    return { outcome: 'send-failed' };
  }
}
