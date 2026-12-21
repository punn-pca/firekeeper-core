import { execFileSync } from 'node:child_process';
import { readWranglerConfig } from './readWranglerConfig.mjs';

const configPath = process.argv[2];
if (!configPath) {
  console.error('Usage: node scripts/guardCloudflareDeploy.mjs <wrangler-config.jsonc>');
  process.exit(2);
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
let branch = '';
try {
  branch = git('branch', '--show-current');
  if (process.env.WORKERS_CI === '1') {
    // Cloudflare Workers Builds can check out a detached commit. Accept its push
    // branch only if the platform's commit matches this checkout.
    const buildBranch = process.env.WORKERS_CI_BRANCH?.trim();
    const buildCommit = process.env.WORKERS_CI_COMMIT_SHA?.trim();
    if (!buildBranch || !buildCommit || buildCommit !== git('rev-parse', 'HEAD') || (branch && branch !== buildBranch)) {
      console.error('Cloudflare build branch or commit does not match the checkout; refusing deploy.');
      process.exit(2);
    }
    branch = buildBranch;
  }
} catch {
  console.error('Cannot determine the current Git branch; refusing Cloudflare deploy.');
  process.exit(2);
}

let config;
try {
  config = readWranglerConfig(configPath);
} catch (error) {
  console.error(`Cannot parse Cloudflare config ${configPath}: ${error.message}`);
  process.exit(2);
}

const stagingBranch = branch.startsWith('staging/');
const stagingConfig = config.name === 'firekeeper-core-staging' && configPath === 'wrangler.staging.jsonc';
const productionConfig = config.name === 'firekeeper-core' && configPath === 'wrangler.jsonc';

if (stagingBranch && !stagingConfig) {
  console.error('Blocked: staging/* branches may deploy only with wrangler.staging.jsonc.');
  process.exit(1);
}
if (stagingConfig && !stagingBranch) {
  console.error('Blocked: staging config requires a verified staging/* branch.');
  process.exit(1);
}
if (!stagingConfig && !productionConfig) {
  console.error('Blocked: unrecognized Worker name/config combination.');
  process.exit(1);
}
if (productionConfig && branch !== 'main') {
  console.error('Blocked: Production requires a verified main branch.');
  process.exit(1);
}
// Guard both Worker identity and the actual database destination. A staging
// Worker name alone cannot protect production from a copied D1 binding.
const expectedDb = stagingConfig
  ? { name: 'firekeeper-core-staging-db', id: 'afb101fe-abe7-4392-9aac-69a4e0724be0' }
  : { name: 'firekeeper-core-db', id: 'd1b393ec-bfa5-4d04-aaea-78527c8ad668' };
const db = config.d1_databases;
if (config.main !== 'worker/index.ts' || !Array.isArray(db) || db.length !== 1 ||
    db[0].binding !== 'DB' || db[0].database_name !== expectedDb.name ||
    db[0].database_id !== expectedDb.id || db[0].remote === true ||
    (db[0].preview_database_id && db[0].preview_database_id !== expectedDb.id) ||
    db[0].migrations_dir !== 'migrations') {
  console.error('Blocked: Worker entry point or DB binding does not match the verified environment.');
  process.exit(1);
}
const configuredCrons = config.triggers?.crons;
const trashEnabled = config.vars?.CONVERSATION_TRASH_ENABLED === 'true';
const expectedTrashCron = ['15 * * * *'];
const trashCronValid = trashEnabled
  ? Array.isArray(configuredCrons) && configuredCrons.length === expectedTrashCron.length &&
      configuredCrons[0] === expectedTrashCron[0] && Object.keys(config.triggers).every(key => key === 'crons')
  : configuredCrons === undefined || (Array.isArray(configuredCrons) && configuredCrons.length === 0);
if ((stagingConfig || trashEnabled) && !trashCronValid) {
  console.error('Blocked: use exactly the hourly trash cleanup cron if trash is enabled; staging otherwise allows no crons.');
  process.exit(1);
}
if (stagingConfig && (
  config.route || (Array.isArray(config.routes) && config.routes.length) ||
  config.preview_urls !== false || config.workers_dev !== true ||
  config.assets?.directory !== './dist/staging-client' ||
  config.vars?.APP_ORIGIN !== 'https://firekeeper-core-staging.kriangkrai-tmlth.workers.dev' ||
  config.vars?.DEPLOYMENT_ENV !== 'staging' ||
  config.vars?.N8N_GATEWAY_ENABLED !== 'false' || config.vars?.FLOOD_LAB_ENABLED !== 'false' ||
  config.env || config.r2_buckets?.length || config.kv_namespaces?.length ||
  config.durable_objects?.bindings?.length || config.services?.length ||
  config.hyperdrive?.length || config.queues?.producers?.length || config.queues?.consumers?.length
)) {
  console.error('Blocked: staging must use its own assets, origin, no production routes or shared storage, and inactive optional gateways.');
  process.exit(1);
}
console.log(`Cloudflare deploy guard passed: branch=${branch || '(detached)'} worker=${config.name}`);
