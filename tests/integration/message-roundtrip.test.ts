import { afterEach, describe, expect, it, vi } from 'vitest';

// The wire decode must run exactly once per dispatched message, inside
// handleMessage. Spying on the shared module keeps every other export real, so
// the roundtrip below rides the production codec and the production dispatcher;
// a second decode anywhere upstream (e.g. a pre-branch in the background
// listener) would show up here as a second call.
vi.mock('../../src/messages', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../src/messages')>();
  return { ...mod, decodeRequest: vi.fn(mod.decodeRequest) };
});

import { AUDIT_KEY, appendEntry, EMPTY_AUDIT_STATE, type AuditDraft } from '../../src/ai/audit-log';
import { auditClearRequest, decodeRequest, openOptionsRequest } from '../../src/messages';

const decodeSpy = vi.mocked(decodeRequest);

type Listener = (
  msg: unknown,
  sender: { id?: string; tab?: { url?: string } },
  sendResponse: (res: unknown) => void,
) => boolean;

const draft = (over: Partial<AuditDraft> = {}): AuditDraft => ({
  provider: 'openai', host: 'h', model: 'm', purpose: 'classify', pageUrl: 'https://e.com/p',
  fieldCount: 1, request: 'P', response: 'R', chunkIndex: null, chunkCount: null,
  result: 'success', httpStatus: 200, retried: false, durationMs: 1, ...over,
});

const listeners: Listener[] = [];
let store: Record<string, unknown>;
let openOptionsPage: ReturnType<typeof vi.fn>;
let loaded = false;

const setup = async () => {
  store = {};
  openOptionsPage = vi.fn();
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'ext-id',
      onMessage: { addListener: (fn: Listener) => { listeners.push(fn); } },
      onInstalled: { addListener: () => {} },
      openOptionsPage,
    },
    // undo-stash の登録は define 時にリスナを足すだけ (fake は発火しない)。
    tabs: { onRemoved: { addListener: () => {} } },
    contextMenus: {
      create: () => {},
      removeAll: (cb: () => void) => cb(),
      onClicked: { addListener: () => {} },
    },
    storage: {
      local: {
        get: async (key: string) => (key in store ? { [key]: store[key] } : {}),
        set: async (obj: Record<string, unknown>) => { Object.assign(store, obj); },
      },
      onChanged: { addListener: () => {} },
    },
  });
  vi.stubGlobal('defineBackground', (fn: () => void) => fn());
  // The background listener is imported once against the first chrome stub, but
  // its deps resolve the chrome global at call time, so later tests' fresh
  // stubs are the ones actually exercised.
  if (!loaded) {
    await import('../../src/entrypoints/background');
    loaded = true;
  }
};

afterEach(() => { vi.unstubAllGlobals(); });

// Sends through the real background listener (sender gate included) and
// resolves with whatever the listener hands back to sendResponse.
const dispatch = (msg: unknown, sender: { id?: string } = { id: 'ext-id' }) => {
  let resolve!: (v: unknown) => void;
  const responded = new Promise<unknown>((r) => { resolve = r; });
  const ret = listeners[0]!(msg, sender, (res) => resolve(res));
  return { ret, responded };
};

describe('message roundtrip: builder → background listener → handleMessage', () => {
  it('opens the options page from an openOptionsRequest wire', async () => {
    await setup();
    const { ret, responded } = dispatch(openOptionsRequest());
    expect(ret).toBe(true);
    expect(await responded).toBeUndefined();
    expect(openOptionsPage).toHaveBeenCalledOnce();
  });

  it('clears the shared audit store from an auditClearRequest wire and answers ok', async () => {
    await setup();
    const seeded = appendEntry(EMPTY_AUDIT_STATE, draft(), 1000);
    store[AUDIT_KEY] = seeded;
    const { ret, responded } = dispatch(auditClearRequest());
    expect(ret).toBe(true);
    expect(await responded).toEqual({ ok: true });
    expect(store[AUDIT_KEY]).toEqual({ nextId: seeded.nextId, entries: [] });
  });

  it('decodes exactly once per message across the whole roundtrip', async () => {
    await setup();
    const before = decodeSpy.mock.calls.length;
    const { responded: first } = dispatch(openOptionsRequest());
    await first;
    // One decode per dispatched message, and the wire the decoder sees carries
    // the builder's version stamp.
    expect(decodeSpy.mock.calls.length - before).toBe(1);
    expect(decodeSpy.mock.calls[before]![0]).toEqual({ type: 'open-options', v: 1 });
    const { responded: second } = dispatch(auditClearRequest());
    await second;
    expect(decodeSpy.mock.calls.length - before).toBe(2);
  });

  it('never reaches a decode when the sender id is foreign', async () => {
    await setup();
    const before = decodeSpy.mock.calls.length;
    const { ret } = dispatch(openOptionsRequest(), { id: 'other-extension' });
    expect(ret).toBe(false);
    expect(decodeSpy.mock.calls.length - before).toBe(0);
  });
});
