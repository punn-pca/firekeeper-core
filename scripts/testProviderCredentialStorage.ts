import assert from 'node:assert/strict';
import { getDeepSeekApiKeyStorageKey, safeLocalStorage, safeSessionStorage } from '../src/utils/safeStorage';
import {
  clearProviderKeySession, loadProviderKeySession, loadProviderPreferences,
  PROVIDER_CONFIGS_KEY, PROVIDER_SECRETS_KEY, saveProviderKeySession, saveProviderPreferences,
} from '../src/utils/providerCredentialStorage';

const alice = 'synthetic-account-a';
const bob = 'synthetic-account-b';
const unowned = 'synthetic-unowned-key';
const verifiedLegacy = 'synthetic-legacy-key';
const newKey = 'synthetic-new-key';

safeLocalStorage.setItem(PROVIDER_CONFIGS_KEY, JSON.stringify({
  deepseek: { selectedModel: 'deepseek-chat', apiKey: unowned },
  custom: { baseUrl: 'https://model.example.test/v1', apiKey: unowned, unknownField: unowned },
}));
safeSessionStorage.setItem(PROVIDER_SECRETS_KEY, JSON.stringify({ custom: unowned }));
safeLocalStorage.setItem(getDeepSeekApiKeyStorageKey(alice), verifiedLegacy);

assert.deepEqual(loadProviderPreferences(), {
  deepseek: { selectedModel: 'deepseek-chat' },
  custom: { baseUrl: 'https://model.example.test/v1' },
});
assert.ok(!safeLocalStorage.getItem(PROVIDER_CONFIGS_KEY)?.includes(unowned));
assert.deepEqual(loadProviderKeySession(bob), {}, 'unowned keys do not migrate to the next account');
assert.equal(safeSessionStorage.getItem(PROVIDER_SECRETS_KEY), null);
assert.deepEqual(loadProviderKeySession(alice), { deepseek: verifiedLegacy });
assert.equal(safeLocalStorage.getItem(getDeepSeekApiKeyStorageKey(alice)), null);
assert.deepEqual(loadProviderKeySession(alice), { deepseek: verifiedLegacy }, 'same account can refresh the tab');
saveProviderPreferences({ custom: { selectedModel: 'fixture', apiKey: newKey } });
saveProviderKeySession(alice, { custom: newKey });
assert.ok(!safeLocalStorage.getItem(PROVIDER_CONFIGS_KEY)?.includes(newKey));
assert.deepEqual(loadProviderKeySession(alice), { custom: newKey });
assert.deepEqual(loadProviderKeySession(bob), {});
assert.deepEqual(loadProviderKeySession(alice), {}, 'switching accounts invalidates the previous tab session');
saveProviderKeySession(bob, { custom: newKey });
clearProviderKeySession();
assert.deepEqual(loadProviderKeySession(bob), {}, 'sign out clears the tab secrets');
console.log('Provider credential storage migration and account boundaries passed.');
