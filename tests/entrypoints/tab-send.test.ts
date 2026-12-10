import { describe, it, expect, afterEach, vi } from 'vitest';
import { sendToActiveTab } from '../../src/tab-send';

// Pins the shared skeleton of the three tab-targeted sends (popup analyze,
// popup guest, options import-draft): query → id guard → sendMessage → catch.
// Wording stays with callers (analyzed in popup.test.ts); here only the
// outcome distinctions are fixed: id-guard/query failure vs sendMessage
// refusal vs falsy response must not collapse into one value.
function stubTabs(query: unknown, sendMessage: unknown) {
  vi.stubGlobal('chrome', {
    tabs: {
      query: vi.fn(async () => {
        if (query instanceof Error) throw query;
        return query;
      }),
      sendMessage: vi.fn(sendMessage as never),
    },
  });
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('sendToActiveTab', () => {
  it('passes the response through when the tab answers', async () => {
    stubTabs([{ id: 7 }], async () => ({ ok: true }));
    await expect(sendToActiveTab({ type: 'x' })).resolves.toEqual({
      outcome: 'sent',
      response: { ok: true },
    });
  });

  it('returns no-tab when the query finds no tab', async () => {
    stubTabs([], async () => ({ ok: true }));
    await expect(sendToActiveTab({ type: 'x' })).resolves.toEqual({ outcome: 'no-tab' });
  });

  it('returns no-tab when the query itself throws', async () => {
    stubTabs(new Error('no permission'), async () => ({ ok: true }));
    await expect(sendToActiveTab({ type: 'x' })).resolves.toEqual({ outcome: 'no-tab' });
  });

  it('returns send-failed when the tab cannot be messaged', async () => {
    stubTabs([{ id: 7 }], async () => { throw new Error('no listener'); });
    await expect(sendToActiveTab({ type: 'x' })).resolves.toEqual({ outcome: 'send-failed' });
  });

  it('returns sent with an undefined response instead of collapsing it', async () => {
    stubTabs([{ id: 7 }], async () => undefined);
    await expect(sendToActiveTab({ type: 'x' })).resolves.toEqual({
      outcome: 'sent',
      response: undefined,
    });
  });
});
