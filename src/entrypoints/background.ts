import { AuditStore } from '../ai/audit-log';
import { autoEgress } from '../ai/http-classifiers';
import { createFirstDialGate } from '../ai/first-dial';
import { hasHostPermission } from '../ai/permissions';
import { IdbKeyStore, type KeyStore } from '../ai/secret-store';
import { AI_SETTINGS_KEY, loadAiSecrets, loadPublicAiSettings } from '../ai/settings-store';
import type { ProviderKind } from '../ai/types';
import { registerFillOneMenu } from '../context-menu';
import { getLanguageModel } from '../llm/availability';
import { handleMessage } from '../llm/handle-message';
import { ProviderRegistry } from '../llm/provider-registry';
import { createUndoStashStore, handleUndoStashMessage } from '../undo-stash-store';

export default defineBackground(() => {
  const keyStore = new IdbKeyStore();
  // The KEK never changes after creation, so the IndexedDB round-trip is cached per SW lifetime.
  const cachedKeyStore: KeyStore = {
    getKey: (() => {
      let key: Promise<CryptoKey> | null = null;
      return () => (key ??= keyStore.getKey());
    })(),
  };
  const audit = new AuditStore();
  // Volatile by design: a service-worker restart drops authFailed/compat, and
  // the next run re-learns them (one compat retry, one auth retry at most).
  // Settings changes clear them eagerly via invalidate() below.
  const authFailed = new Set<ProviderKind>();
  const compat = new Set<ProviderKind>();
  // One gate per SW lifetime for wiring; it holds no cache, so every dial resolves
  // the host again (per-call). autoEgress stays off under vitest so tests
  // keep injecting their own egress fake.
  const egress = autoEgress();
  // First-dial confirmation gate: reads chrome.storage.local per classify, so a
  // settings-page confirmation takes effect on the next call without a restart.
  const firstDial = createFirstDialGate();
  const registry = new ProviderRegistry(
    {
      getLanguageModel,
      hasPermission: (origins) => hasHostPermission(origins),
      fetch: globalThis.fetch.bind(globalThis),
      egress,
      firstDial,
      audit,
    },
    { authFailed, compat },
  );
  let secretsPromise: Promise<{ openai?: string; gemini?: string }> | null = null;
  const loadSecrets = () => (secretsPromise ??= loadAiSecrets(cachedKeyStore));

  // undo 履歴のタブ別退避 (content script が直列化した値コピーのみ)。
  // 永続化しない揮発メモリで、SW の休止/再起動で消える (best-effort: その
  // 場合は復元側がチップを出さないだけ)。タブが閉じたら即座に落とす —
  // これがタブスコープの寿命の実装。
  const undoStash = createUndoStashStore({
    onRemoved: (cb) => chrome.tabs.onRemoved.addListener(cb),
  });

  // Changing the settings (a new key, another provider) gives a failed or compat-mode provider a fresh start.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && AI_SETTINGS_KEY in changes) {
      registry.invalidate();
      secretsPromise = null;
    }
  });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    // Only this extension's own content scripts and pages may reach the providers.
    // The sender gate stays here — every decoded request downstream is trusted
    // to have passed it. Message shape parsing happens once, inside
    // handleMessage; open-options and audit-clear ride its injected deps, with
    // clearAudit bound to the same AuditStore the registry records through so
    // record and clear keep one write queue across contexts.
    if (sender.id !== chrome.runtime.id) return false;
    // undo 退避の要求は AI 経路の前で処理して同期的に応答する (値コピーの
    // 往復だけ)。stash 以外の形は handleUndoStashMessage が null を返すので
    // 従来どおり handleMessage へ流れる。
    const stashReply = handleUndoStashMessage(msg, sender.tab?.id, undoStash);
    if (stashReply) {
      sendResponse(stashReply);
      return false;
    }
    void handleMessage(msg, {
      registry,
      loadSettings: loadPublicAiSettings,
      loadSecrets,
      openOptionsPage: () => chrome.runtime.openOptionsPage(),
      clearAudit: () => audit.clear(),
    }, { pageUrl: sender.tab?.url }).then(sendResponse, () => sendResponse(undefined));
    return true;
  });

  // the one-click この欄に入力 entry. The menu is created in
  // onInstalled only (contextMenus are per-profile persistent, so a SW wake
  // must not recreate it); the click routes to the content script, which
  // resolves the remembered right-click target itself. A tab without a
  // content script (chrome:// pages) fails silently through lastError.
  registerFillOneMenu(chrome.runtime.onInstalled, chrome.contextMenus, (tabId, msg) => {
    chrome.tabs.sendMessage(tabId, msg, () => void chrome.runtime.lastError);
  });
});
