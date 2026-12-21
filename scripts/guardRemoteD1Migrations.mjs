import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readWranglerConfig } from './readWranglerConfig.mjs';

const targets = Object.freeze({
  production: { config: 'wrangler.jsonc', database: 'firekeeper-core-db' },
  staging: { config: 'wrangler.staging.jsonc', database: 'firekeeper-core-staging-db' },
});
const migrationName = /^[0-9]{4}_[A-Za-z0-9_-]+\.sql$/;
const deferred = /^0002_/;
const conversationTrashMigration = '0013_conversation_trash.sql';
const conversationTrashCron = '15 * * * *';
const ledgerQuery = 'SELECT name FROM d1_migrations ORDER BY name';

function assertUniqueNames(names, label) {
  if (!Array.isArray(names) || names.some((name) => typeof name !== 'string' || !migrationName.test(name)) ||
      new Set(names).size !== names.length) {
    throw new Error(`Invalid or duplicate migration names in ${label}.`);
  }
}

export function pendingMigrations(files, ledger) {
  assertUniqueNames(files, 'migration directory');
  assertUniqueNames(ledger, 'D1 ledger');
  if (files.length === 0 || new Set(files.map((name) => name.slice(0, 4))).size !== files.length) {
    throw new Error('Migration directory is empty or contains duplicate sequence numbers.');
  }
  const fileSet = new Set(files);
  const unknown = ledger.filter((name) => !fileSet.has(name));
  if (unknown.length) throw new Error(`D1 ledger has migrations missing from this checkout: ${unknown.join(', ')}.`);
  const applied = new Set(ledger);
  return files.filter((name) => !applied.has(name)).sort();
}

export function approvedPendingMigrations(files, ledger, approved) {
  assertUniqueNames(approved, 'explicit approval');
  const pending = pendingMigrations(files, ledger);
  if ([...pending, ...approved].some((name) => deferred.test(name))) {
    throw new Error('Migration 0002 is deferred; bulk apply is blocked. Do not modify the ledger to bypass this check.');
  }
  if (pending.length !== approved.length || pending.some((name) => !approved.includes(name))) {
    throw new Error(`Pending migrations do not match the explicitly approved set. Pending: ${pending.join(', ') || '(none)'}.`);
  }
  return pending;
}

export function parseLedger(stdout) {
  const result = JSON.parse(stdout);
  const batch = Array.isArray(result) && result.length === 1 ? result[0] : null;
  if (!batch || batch.success !== true || !Array.isArray(batch.results) ||
      batch.results.some((row) => !row || typeof row.name !== 'string')) {
    throw new Error('Unexpected response from the read-only D1 migration ledger query.');
  }
  return batch.results.map(({ name }) => name);
}

export function runMigrations(args, io) {
  const [environment, mode, ...approved] = args;
  if (!Object.hasOwn(targets, environment) || !['--list', '--apply', '--verify-deploy'].includes(mode) ||
      (mode !== '--apply' && approved.length !== 0) ||
      (mode === '--apply' && approved.length === 0)) {
    throw new Error('Usage: guardRemoteD1Migrations.mjs <production|staging> --list OR --verify-deploy OR --apply <approved-file.sql> [approved-file.sql ...]');
  }
  assertUniqueNames(approved, 'explicit approval');
  const { config, database } = targets[environment];
  io.guard(config);
  const files = io.files(config);
  // Read the existing ledger directly; migrations commands can initialize metadata.
  const remote = ['--remote', '--config', config];
  const readLedger = () => parseLedger(io.wrangler(
    ['d1', 'execute', database, ...remote, '--json', '--command', ledgerQuery], { capture: true },
  ));
  const ledger = readLedger();
  if (mode === '--verify-deploy') {
    // 0002 is deliberately deferred; never make it a prerequisite for Web.
    // 0013 is only a prerequisite where the new trash routes are switched on.
    const deployConfig = io.config?.(config);
    const trashEnabled = deployConfig?.vars?.CONVERSATION_TRASH_ENABLED === 'true';
    if (trashEnabled && !deployConfig?.triggers?.crons?.includes(conversationTrashCron)) {
      throw new Error('Worker deploy blocked: conversation trash requires its cleanup schedule.');
    }
    const missing = pendingMigrations(files, ledger)
      .filter((name) => !deferred.test(name) && (name !== conversationTrashMigration || trashEnabled));
    if (missing.length) throw new Error(`Worker deploy blocked: schema migrations are missing: ${missing.join(', ')}.`);
    return { environment, pending: [] };
  }
  const pending = mode === '--list' ? pendingMigrations(files, ledger) : approvedPendingMigrations(files, ledger, approved);
  if (mode === '--apply') {
    io.wrangler(['d1', 'migrations', 'apply', database, ...remote], { capture: false });
    const stillPending = pendingMigrations(files, readLedger());
    if (stillPending.length !== 0) {
      throw new Error(`D1 does not confirm completion. Still pending: ${stillPending.join(', ')}.`);
    }
  }
  return { environment, pending };
}

function runtimeIO() {
  const require = createRequire(import.meta.url);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const packageFile = require.resolve('wrangler/package.json');
  const packageData = JSON.parse(readFileSync(packageFile, 'utf8'));
  const wrangler = resolve(dirname(packageFile), packageData.bin.wrangler);
  function runNode(args, capture = false) {
    const child = spawnSync(process.execPath, args, {
      cwd: root,
      encoding: 'utf8',
      stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    });
    if (child.error || child.status !== 0) {
      throw new Error(capture ? 'Read-only D1 ledger query failed; refusing to migrate.' : 'Cloudflare command failed.');
    }
    return child.stdout;
  }
  return {
    guard: (config) => runNode([resolve(root, 'scripts/guardCloudflareDeploy.mjs'), config]),
    config: (configFile) => readWranglerConfig(resolve(root, configFile)),
    files: (configFile) => {
      const config = readWranglerConfig(resolve(root, configFile));
      const binding = config.d1_databases?.[0];
      if (!binding || binding.migrations_dir !== 'migrations' ||
          (binding.migrations_table !== undefined && binding.migrations_table !== 'd1_migrations') ||
          binding.migrations_pattern !== undefined) {
        throw new Error('Unsupported migration directory, ledger or glob override.');
      }
      return readdirSync(resolve(root, 'migrations'), { withFileTypes: true })
        .filter((entry) => {
          if (entry.isDirectory() || entry.isSymbolicLink()) throw new Error('Unexpected directory or symlink in migration directory.');
          return entry.isFile() && entry.name.endsWith('.sql');
        }).map((entry) => entry.name);
    },
    wrangler: (args, { capture }) => runNode([wrangler, ...args], capture),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = runMigrations(process.argv.slice(2), runtimeIO());
    if (process.argv[3] === '--verify-deploy') {
      console.log(`Verified ${result.environment} D1 migration prerequisites for the Worker.`);
    } else console.log(`${result.environment} ${process.argv[3] === '--list' ? 'pending' : 'applied'} migration files: ${result.pending.join(', ') || '(none)'}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
