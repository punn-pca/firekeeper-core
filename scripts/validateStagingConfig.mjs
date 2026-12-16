import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync('wrangler.staging.jsonc', 'utf8'));
const production = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
const stagingD1 = config.d1_databases?.find((entry) => entry.binding === 'DB');
const productionD1 = production.d1_databases?.find((entry) => entry.binding === 'DB');

const errors = [];
if (config.name !== 'firekeeper-core-staging') errors.push('Staging Worker name must be firekeeper-core-staging.');
if (config.main !== 'worker/index.ts') errors.push('Staging Worker entrypoint must be worker/index.ts.');
if (!stagingD1?.database_id || !stagingD1?.database_name) errors.push('Staging DB binding must include a name and ID.');
if (stagingD1?.database_id && stagingD1.database_id === productionD1?.database_id) errors.push('Staging D1 must not reuse the Production database ID.');
if (stagingD1?.database_name === productionD1?.database_name) errors.push('Staging D1 must not reuse the Production database name.');
if (config.vars?.APP_ORIGIN) {
  try {
    const origin = new URL(config.vars.APP_ORIGIN);
    if (origin.protocol !== 'https:' || origin.origin !== config.vars.APP_ORIGIN) errors.push('Staging APP_ORIGIN must be an exact HTTPS origin without path/query.');
  } catch {
    errors.push('Staging APP_ORIGIN must be a valid absolute HTTPS origin.');
  }
}
if (errors.length) {
  for (const error of errors) console.error(`FAIL: ${error}`);
  process.exit(1);
}
console.log('PASS: Staging Worker and D1 are distinct from Production.');
if (!config.vars?.APP_ORIGIN) console.warn('WARN: Set the exact Staging APP_ORIGIN before deployment.');
