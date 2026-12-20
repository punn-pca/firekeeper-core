import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { readWranglerConfig } from './readWranglerConfig.mjs';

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
  const production = {
    name:'firekeeper-core',main:'worker/index.ts',
    d1_databases:[{binding:'DB',database_name:'firekeeper-core-db',database_id:'d1b393ec-bfa5-4d04-aaea-78527c8ad668',migrations_dir:'migrations'}]
  };
  const stage = {
    name:'firekeeper-core-staging',main:'worker/index.ts',workers_dev:true,preview_urls:false,
    assets:{directory:'./dist/staging-client'},
    vars:{APP_ORIGIN:'https://firekeeper-core-staging.kriangkrai-tmlth.workers.dev',DEPLOYMENT_ENV:'staging',N8N_GATEWAY_ENABLED:'false',FLOOD_LAB_ENABLED:'false'},
    d1_databases:[{binding:'DB',database_name:'firekeeper-core-staging-db',database_id:'afb101fe-abe7-4392-9aac-69a4e0724be0',migrations_dir:'migrations',remote:false}]
  };
  const write=(path,value)=>writeFileSync(join(cwd,path),JSON.stringify(value));
  write(prod,production);write(staging,stage);
  const check = (config, env = {}) => spawnSync(process.execPath, [script, config], { cwd, env: { ...cleanEnv, ...env }, encoding: 'utf8' });
  return { cwd, git, check, write, production, stage };
}

test('production requires verified main while explicit staging remains available', (t) => {
  const { git, check } = fixture(t);
  assert.equal(check(prod).status, 0);
  git('switch', '-qc', 'staging/isolated');
  assert.notEqual(check(prod).status, 0);
  assert.equal(check(staging).status, 0);
  git('switch', '-qc', 'feature/ui');
  assert.notEqual(check(prod).status, 0);
  assert.notEqual(check(staging).status, 0);
  git('switch', '-q', '--detach');
  assert.notEqual(check(prod).status, 0);
  assert.notEqual(check(staging).status, 0);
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

test('guard refuses a staging Worker with production D1, routes, or assets',t=>{
  const {git,check,write,stage,production}=fixture(t);
  git('switch','-qc','staging/rehearsal');
  assert.equal(check(staging).status,0);
  for (const variant of [
    {...stage,d1_databases:production.d1_databases},
    {...stage,d1_databases:[{...stage.d1_databases[0],remote:true}]},
    {...stage,d1_databases:[{...stage.d1_databases[0],preview_database_id:production.d1_databases[0].database_id}]},
    {...stage,routes:[{pattern:'firekeeper.site',custom_domain:true}]},
    {...stage,assets:{directory:'./dist/client'}},
    {...stage,vars:{...stage.vars,FLOOD_LAB_ENABLED:'true'}},
    {...stage,r2_buckets:[{binding:'BUCKET',bucket_name:'shared-production'}]},
  ]) {
    write(staging,variant);assert.notEqual(check(staging).status,0);
  }
  write(staging,stage);
  const sha=git('rev-parse','HEAD');git('switch','-q','--detach');
  assert.equal(check(staging,{WORKERS_CI:'1',WORKERS_CI_BRANCH:'staging/rehearsal',WORKERS_CI_COMMIT_SHA:sha}).status,0);
  git('switch','-q','main');
  write(prod,{...production,d1_databases:stage.d1_databases});
  assert.notEqual(check(prod).status,0);
});


test('actual staging config admits only the exact opt-in trash schedule; production remains unchanged', (t) => {
  const { cwd, git, check, write, stage } = fixture(t);
  for (const config of [prod, staging]) {
    writeFileSync(join(cwd, config), readFileSync(new URL('../' + config, import.meta.url), 'utf8'));
  }
  assert.equal(check(prod).status, 0);
  assert.notEqual(check(staging).status, 0);
  git('switch', '-qc', 'staging/trash-acceptance');
  const accepted = check(staging);
  assert.equal(accepted.status, 0, accepted.stderr);
  const actual = readWranglerConfig(join(cwd, staging));
  for (const triggers of [
    undefined,
    { crons: [] },
    { crons: ['* * * * *'] },
    { crons: ['15 * * * *', '45 * * * *'] },
    { crons: ['15 * * * *', '15 * * * *'] },
    { crons: '15 * * * *' },
    { crons: ['15 * * * *'], extra: true },
  ]) {
    write(staging, { ...actual, triggers });
    assert.match(check(staging).stderr, /exactly the hourly trash cleanup cron/);
  }
  for (const flag of [undefined, 'false', 'TRUE', true]) {
    write(staging, { ...actual, vars: { ...actual.vars, CONVERSATION_TRASH_ENABLED: flag } });
    assert.match(check(staging).stderr, /otherwise allows no crons/);
  }
  write(staging, { ...stage, triggers: { crons: [] } });
  assert.equal(check(staging).status, 0);
  assert.notEqual(check(prod).status, 0);
  git('switch', '-q', 'main');
  assert.equal(check(prod).status, 0);
});

test('actual production config enables trash only with its exact scheduled cleanup', (t) => {
  const { cwd, git, check, write } = fixture(t);
  writeFileSync(join(cwd, prod), readFileSync(new URL('../' + prod, import.meta.url), 'utf8'));
  assert.equal(check(prod).status, 0);
  const actual = readWranglerConfig(join(cwd, prod));
  assert.equal(actual.vars.CONVERSATION_TRASH_ENABLED, 'true');
  for (const triggers of [undefined, { crons: ['* * * * *'] }, { crons: ['15 * * * *', '* * * * *'] }]) {
    write(prod, { ...actual, triggers });
    assert.match(check(prod).stderr, /exactly the hourly trash cleanup cron/);
  }
  write(prod, actual);
  git('switch', '-qc', 'staging/trash');
  assert.notEqual(check(prod).status, 0);
});
