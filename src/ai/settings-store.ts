import {
  decryptSecret, encryptSecret, isEnvelope, type Envelope, type KeyStore,
} from './secret-store';
import { originOf } from './key-reentry';
import { detectBuiltInFallback, normalizeAiSettings } from './settings';
import { IS_FIREFOX } from './browser-target';
import type { AiSettings, PublicAiSettings } from './types';
import { isRecordValue } from '../core/types';

export const AI_SETTINGS_KEY = 'jushoai:ai-settings';

const KEYED = ['openai', 'gemini'] as const;
type Keyed = (typeof KEYED)[number];

// undefined keeps the stored key, an empty string deletes it, anything else replaces it.
export type KeyUpdate = Partial<Record<Keyed, string>>;

// This module stays outside the kv-store discipline (KvSpec + typed save
// error) on purpose: the record is a composite nested structure (settings +
// per-provider encrypted key envelopes) rebuilt by a read-merge-write whose
// key lifecycle (undefined keeps / '' deletes / else replaces) and kept-key
// origin check have no KvSpec hook. Failures surface as raw rejections
// because the sole save caller (settings-save.ts) answers every cause with
// one catch-all message plus permission rollback, so a typed error would
// have no reader.
// Revisit if a caller ever needs cause-specific handling.
async function readStored(isFirefox: boolean = IS_FIREFOX): Promise<{ settings: AiSettings; keys: Partial<Record<Keyed, Envelope>>; builtInDisabled: boolean }> {
  const result = await chrome.storage.local.get(AI_SETTINGS_KEY);
  const raw = result[AI_SETTINGS_KEY] as unknown;
  const rec = isRecordValue(raw) ? raw : {};
  const keys: Partial<Record<Keyed, Envelope>> = {};
  for (const p of KEYED) {
    const section = rec[p];
    if (isRecordValue(section) && isEnvelope(section.apiKey)) keys[p] = section.apiKey;
  }
  return { settings: normalizeAiSettings(raw, isFirefox), keys, builtInDisabled: detectBuiltInFallback(raw, isFirefox) };
}

export async function loadPublicAiSettings(isFirefox: boolean = IS_FIREFOX): Promise<PublicAiSettings> {
  const { settings, keys, builtInDisabled } = await readStored(isFirefox);
  return { ...settings, hasKey: { openai: keys.openai !== undefined, gemini: keys.gemini !== undefined }, builtInDisabled };
}

export async function loadAiSecrets(ks: KeyStore): Promise<Partial<Record<Keyed, string>>> {
  const { keys } = await readStored();
  const out: Partial<Record<Keyed, string>> = {};
  for (const p of KEYED) {
    const env = keys[p];
    if (!env) continue;
    try {
      out[p] = await decryptSecret(env, ks);
    } catch {
      // A key that can no longer be decrypted counts as unset so the user is asked to re-enter it.
    }
  }
  return out;
}

export async function saveAiSettings(settings: AiSettings, update: KeyUpdate, ks: KeyStore, isFirefox: boolean = IS_FIREFOX): Promise<void> {
  const normalized = normalizeAiSettings(settings, isFirefox);
  const { keys, settings: stored } = await readStored(isFirefox);
  const next = { ...keys };
  for (const p of KEYED) {
    const u = update[p];
    if (u === undefined) continue;
    if (u === '') delete next[p];
    else next[p] = await encryptSecret(u, ks);
  }
  // A kept OpenAI key must never follow the endpoint to another origin.
  if (update.openai === undefined && next.openai) {
    const before = originOf(stored.openai.baseUrl);
    const after = originOf(normalized.openai.baseUrl);
    if (before === null || after === null || before !== after) delete next.openai;
  }
  await chrome.storage.local.set({
    [AI_SETTINGS_KEY]: {
      provider: normalized.provider,
      openai: { ...normalized.openai, ...(next.openai ? { apiKey: next.openai } : {}) },
      gemini: { ...normalized.gemini, ...(next.gemini ? { apiKey: next.gemini } : {}) },
    },
  });
}
