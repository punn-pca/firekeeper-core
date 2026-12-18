import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readWranglerConfig } from './readWranglerConfig.mjs';

function fixture(t, content) {
  const dir = mkdtempSync(join(tmpdir(), 'wrangler-jsonc-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'wrangler.jsonc');
  writeFileSync(path, content);
  return path;
}

test('reads JSONC without changing comment-like text in string values', (t) => {
  const path = fixture(t, `{
    // Line comment
    "origin": "https://example.test",
    /* Block comment */
    "values": ["/*text*/", "//text",],
  }`);
  assert.deepEqual(readWranglerConfig(path), {
    origin: 'https://example.test',
    values: ['/*text*/', '//text'],
  });
});

test('rejects malformed JSONC instead of using a partial object', (t) => {
  const path = fixture(t, '{"name": "firekeeper-core", /* unfinished');
  assert.throws(() => readWranglerConfig(path), SyntaxError);
});

test('rejects a non-object config', (t) => {
  assert.throws(() => readWranglerConfig(fixture(t, '[]')), TypeError);
});
