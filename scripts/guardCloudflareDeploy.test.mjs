import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('./guardCloudflareDeploy.mjs', import.meta.url));
const prod = 'wrangler.jsonc';
const staging = 'wrangler.staging.jsonc';
const cleanEnv = { ...process.env };
for (const key of Object.keys(cleanEnv)) {
  if (key.startsWith('WORKERS_CI') || key.startsWith('GIT_')) delete cleanEnv[key];
}

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'firekeeper-deploy-guard-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, env: cleanEnv, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'Fixture');
  writeFileSync(join(cwd, prod), '{"name":"firekeeper-core"}');
  writeFileSync(join(cwd, staging), '{"name":"firekeeper-core-staging"}');
  const check = (config, env = {}) => spawnSync(process.execPath, [script, config], { cwd, env: { ...cleanEnv, ...env }, encoding: 'utf8' });
  return { git, check };
}

test('production requires verified main while explicit staging remains available', (t) => {
  const { git, check } = fixture(t);
  assert.equal(check(prod).status, 0);
  git('switch', '-qc', 'staging/isolated');
  assert.notEqual(check(prod).status, 0);
  assert.equal(check(staging).status, 0);
  git('switch', '-qc', 'feature/ui');
  assert.notEqual(check(prod).status, 0);
  git('switch', '-q', '--detach');
  assert.notEqual(check(prod).status, 0);
  assert.equal(check(staging).status, 0);
});

test('Cloudflare build must supply main and a commit matching the checkout', (t) => {
  const { git, check } = fixture(t);
  const sha = git('rev-parse', 'HEAD');
  git('switch', '-q', '--detach');
  const build = { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main', WORKERS_CI_COMMIT_SHA: sha };
  assert.equal(check(prod, build).status, 0);
  assert.notEqual(check(prod, { ...build, WORKERS_CI_BRANCH: 'staging/isolated' }).status, 0);
  assert.notEqual(check(prod, { ...build, WORKERS_CI_COMMIT_SHA: '' }).status, 0);
  assert.notEqual(check(prod, { ...build, WORKERS_CI_COMMIT_SHA: '0'.repeat(40) }).status, 0);
  git('switch', '-qc', 'feature/ui');
  assert.notEqual(check(prod, build).status, 0);
});
