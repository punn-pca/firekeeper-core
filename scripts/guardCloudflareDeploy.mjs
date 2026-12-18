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
if (!stagingConfig && !productionConfig) {
  console.error('Blocked: unrecognized Worker name/config combination.');
  process.exit(1);
}
if (productionConfig && branch !== 'main') {
  console.error('Blocked: Production requires a verified main branch.');
  process.exit(1);
}
console.log(`Cloudflare deploy guard passed: branch=${branch || '(detached)'} worker=${config.name}`);
