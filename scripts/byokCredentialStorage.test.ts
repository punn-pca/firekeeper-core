import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { ModelProvider, PROVIDER_CONFIGS_KEY, PROVIDER_SECRETS_KEY } from '../src/context/ModelContext';
import { purgeLegacyDeepSeekApiKeys } from '../src/utils/safeStorage';

test('scrubs legacy DeepSeek entries without reading keys or deleting other settings', () => {
  const entries = new Map<string, string>([
    ['fire_keeper_deepseek_api_key_user_guest', 'synthetic-unused'],
    ['fire_keeper_deepseek_api_key_user_test', 'synthetic-unused'],
    ['fire_keeper_selected_model', 'deepseek-chat'],
    ['unrelated', 'keep'],
  ]);
  const session = new Map([['fire_keeper_provider_secrets_session', 'synthetic-session-state']]);
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        get length() { return entries.size; },
        key(index: number) { return [...entries.keys()][index] ?? null; },
        getItem() { throw new Error('Cleanup must not read stored credential values'); },
        removeItem(key: string) { entries.delete(key); },
      },
      sessionStorage: session,
    },
  });
  try {
    purgeLegacyDeepSeekApiKeys();
    purgeLegacyDeepSeekApiKeys();
    assert.deepEqual([...entries], [['fire_keeper_selected_model', 'deepseek-chat'], ['unrelated', 'keep']]);
    assert.deepEqual([...session], [['fire_keeper_provider_secrets_session', 'synthetic-session-state']]);
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('provider migration retains the current session key and scrubs persistent settings', () => {
  function storage(items: Record<string, string>) {
    const data = new Map(Object.entries(items));
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    };
  }
  const localStorage = storage({
    [PROVIDER_CONFIGS_KEY]: JSON.stringify({
      deepseek: { apiKey: 'synthetic-old-deepseek', selectedModel: 'deepseek-chat' },
      openai: { apiKey: 'synthetic-old-openai', selectedModel: 'gpt-4o' },
    }),
  });
  const sessionStorage = storage({
    [PROVIDER_SECRETS_KEY]: JSON.stringify({ deepseek: 'synthetic-new-deepseek' }),
  });
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage, sessionStorage } });
  try {
    renderToString(createElement(ModelProvider, { children: null }));
    assert.deepEqual(JSON.parse(localStorage.getItem(PROVIDER_CONFIGS_KEY)!), {
      deepseek: { selectedModel: 'deepseek-chat' },
      openai: { selectedModel: 'gpt-4o' },
    });
    assert.deepEqual(JSON.parse(sessionStorage.getItem(PROVIDER_SECRETS_KEY)!), {
      deepseek: 'synthetic-new-deepseek',
      openai: 'synthetic-old-openai',
    });
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
