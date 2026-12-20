import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import ts from 'typescript';

// Traverse the first-party static import graph (including type-only imports).
// This catches reintroduction of legacy server dependencies via helpers.
const root = process.cwd();
const seen = new Set();
const pathOf = file => relative(root, file).split(sep).join('/');
function walk(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const path = pathOf(file);
  assert.ok(path !== 'server.ts' && !path.startsWith('src/server/'),
    'Worker import graph reaches a legacy runtime file: ' + path);
  const source = readFileSync(file, 'utf8');
  const { importedFiles } = ts.preProcessFile(source, true, true);
  for (const { fileName } of importedFiles) {
    assert.ok(!/^(?:express|firebase|firebase-admin)(?:\/|$)/.test(fileName),
      path + ' imports legacy package ' + fileName);
    if (!fileName.startsWith('.')) continue;
    const target = resolve(dirname(file), fileName);
    const next = [target, target + '.ts', target + '.tsx', target + '.js', resolve(target, 'index.ts'), resolve(target, 'index.tsx')]
      .find(candidate => /\.[cm]?[jt]sx?$/.test(candidate) && existsSync(candidate));
    if (next) walk(next);
  }
}
walk(resolve(root, 'worker/index.ts'));
assert.ok(seen.size > 10, 'Worker dependency graph was not traversed');
console.log('Worker first-party import boundary passed (' + seen.size + ' modules).');
