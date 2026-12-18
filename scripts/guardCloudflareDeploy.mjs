import { execFileSync } from 'node:child_process';
import { readWranglerConfig } from './readWranglerConfig.mjs';

const configPath = process.argv[2];
if (!configPath) {
  console.error('Usage: node scripts/guardCloudflareDeploy.mjs <wrangler-config.jsonc>');
  process.exit(2);
}

let branch = '';
try {
  branch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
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
console.log(`Cloudflare deploy guard passed: branch=${branch || '(detached)'} worker=${config.name}`);
