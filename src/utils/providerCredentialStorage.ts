import { getDeepSeekApiKeyStorageKey, safeLocalStorage, safeSessionStorage } from './safeStorage';

export const PROVIDER_CONFIGS_KEY = 'fire_keeper_provider_configs';
export const PROVIDER_SECRETS_KEY = 'fire_keeper_provider_secrets_session';
export const CLEAR_PROVIDER_SECRETS_EVENT = 'firekeeper:clear-provider-secrets';

const providerIds = new Set(['deepseek', 'ollama', 'openai', 'anthropic', 'gemini', 'groq', 'openrouter', 'mistral', 'perplexity', 'custom']);
export type ProviderKeys = Record<string, string>;

function readObject(value: string | null): Record<string, unknown> {
  try {
    const decoded = JSON.parse(value ?? '{}');
    return decoded && typeof decoded === 'object' && !Array.isArray(decoded) ? decoded : {};
  } catch {
    return {};
  }
}

const preferenceKeys = ['baseUrl', 'model', 'selectedModel', 'customModelName', 'customProviderName'] as const;
type ProviderPreferences = Partial<Record<(typeof preferenceKeys)[number], string>>;

function withoutProviderSecrets(configs: Record<string, unknown>): Record<string, ProviderPreferences> {
  return Object.fromEntries(Object.entries(configs).flatMap(([provider, value]) => {
    if (!providerIds.has(provider) || !value || typeof value !== 'object' || Array.isArray(value)) return [];
    const record = value as Record<string, unknown>;
    return [[provider, Object.fromEntries(preferenceKeys.flatMap(key => typeof record[key] === 'string' ? [[key, record[key]]] : []))]];
  }));
}

export function saveProviderPreferences(configs: Record<string, unknown>): void {
  safeLocalStorage.setItem(PROVIDER_CONFIGS_KEY, JSON.stringify(withoutProviderSecrets(configs)));
}

export function loadProviderPreferences(): Record<string, ProviderPreferences> {
  const saved = safeLocalStorage.getItem(PROVIDER_CONFIGS_KEY);
  const scrubbed = withoutProviderSecrets(readObject(saved));
  // Unscoped legacy settings have no verifiable key owner. Keep their preferences
  // but discard their keys rather than assigning them to the next account.
  if (saved !== null) saveProviderPreferences(scrubbed);
  safeLocalStorage.removeItem(getDeepSeekApiKeyStorageKey(null));
  return scrubbed;
}

export function clearProviderKeySession(): void {
  safeSessionStorage.removeItem(PROVIDER_SECRETS_KEY);
}

export function saveProviderKeySession(owner: string, keys: ProviderKeys): void {
  const valid = Object.fromEntries(Object.entries(keys).filter(([id, key]) => providerIds.has(id) && typeof key === 'string' && key.trim()));
  if (!owner || Object.keys(valid).length === 0) clearProviderKeySession();
  else safeSessionStorage.setItem(PROVIDER_SECRETS_KEY, JSON.stringify({ owner, keys: valid }));
}

export function loadProviderKeySession(owner: string, migrateLegacy = true): ProviderKeys {
  const saved = readObject(safeSessionStorage.getItem(PROVIDER_SECRETS_KEY));
  const keys: ProviderKeys = {};
  if (saved.owner === owner && owner && saved.keys && typeof saved.keys === 'object' && !Array.isArray(saved.keys)) {
    for (const [id, key] of Object.entries(saved.keys)) {
      if (providerIds.has(id) && typeof key === 'string' && key.trim()) keys[id] = key;
    }
  }
  if (migrateLegacy && owner) {
    // Only the legacy slot already names the authenticated owner; never try other
    // accounts' storage or copy credentials from unscoped vendor preferences.
    const legacyKey = getDeepSeekApiKeyStorageKey(owner);
    const legacyValue = safeLocalStorage.getItem(legacyKey);
    safeLocalStorage.removeItem(legacyKey);
    if (!keys.deepseek && legacyValue?.trim()) keys.deepseek = legacyValue;
  }
  // Remove unowned or obsolete entries, including the old unscoped session map.
  saveProviderKeySession(owner, keys);
  return keys;
}
