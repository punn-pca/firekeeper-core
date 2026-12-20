import assert from 'node:assert/strict';
import test from 'node:test';
import { approvedPendingMigrations, parseLedger, pendingMigrations, runMigrations } from './guardRemoteD1Migrations.mjs';

const base = '0001_init.sql';
const deferred = '0002_gemini_enterprise_analyses.sql';
const memory = '0008_memory_review_queue.sql';
const n8n = '0009_n8n_governance_gateway.sql';
const flood = '0010_flood_snapshots.sql';
const billing = '0011_billing_webhook_integrity.sql';
const approved = [memory, n8n, flood, billing];
const files = [base, deferred, ...approved];
const production = [base, memory];
const staging = [base, deferred];

function fixture(ledger, raw, afterApply = ledger) {
  const calls = [];
  let applied = false;
  return { calls, io: {
    guard: (config) => calls.push(['guard', config]),
    files: () => files,
    wrangler: (command, { capture }) => {
      calls.push(command);
      if (!capture) applied = true;
      return capture ? (raw ?? JSON.stringify([{ success: true, results: (applied ? afterApply : ledger).map((name) => ({ name })) }])) : null;
    },
  } };
}

test('listing is read-only and shows deferred migrations', () => {
  const { io, calls } = fixture(production);
  assert.deepEqual(runMigrations(['production', '--list'], io), { environment: 'production', pending: [deferred, n8n, flood, billing] });
  assert.deepEqual(calls, [['guard', 'wrangler.jsonc'], ['d1', 'execute', 'firekeeper-core-db', '--remote',
    '--config', 'wrangler.jsonc', '--json', '--command', 'SELECT name FROM d1_migrations ORDER BY name']]);
});

test('generic apply refuses 0002 regardless of supplied arguments', () => {
  for (const approval of [[n8n, flood, billing], [deferred, n8n, flood, billing]]) {
    const { io, calls } = fixture(production);
    assert.throws(() => runMigrations(['production', '--apply', ...approval], io), /0002 is deferred/);
    assert.equal(calls.length, 2);
  }
});

test('apply requires the full exact pending set and targets staging', () => {
  const { io, calls } = fixture(staging, undefined, files);
  assert.deepEqual(runMigrations(['staging', '--apply', ...[...approved].reverse()], io), { environment: 'staging', pending: approved });
  assert.equal(calls[1][2], 'firekeeper-core-staging-db');
  assert.deepEqual(calls[2], ['d1', 'migrations', 'apply', 'firekeeper-core-staging-db', '--remote', '--config', 'wrangler.staging.jsonc']);
  assert.deepEqual(calls[3], calls[1], 'verify the ledger after applying');
  const cancelled = fixture(staging);
  assert.throws(() => runMigrations(['staging', '--apply', ...approved], cancelled.io), /does not confirm completion/);
  const wrong = fixture(staging);
  assert.throws(() => runMigrations(['staging', '--apply', ...approved.slice(1)], wrong.io), /do not match/);
  assert.equal(wrong.calls.length, 2);
});

test('unexpected flags, missing approvals and target errors stop before query', () => {
  const { io, calls } = fixture(staging);
  for (const args of [['staging', '--apply'], ['wrong', '--list'], ['staging', '--list', '--local'],
    ['staging', '--apply', '--config'], ['staging', '--apply', ...approved, billing]]) {
    assert.throws(() => runMigrations(args, io));
  }
  io.guard = () => { throw Error('wrong branch'); };
  assert.throws(() => runMigrations(['staging', '--apply', ...approved], io), /wrong branch/);
  assert.equal(calls.length, 0);
});

test('duplicate prefixes, unknown ledger names and malformed results fail closed', () => {
  assert.throws(() => pendingMigrations([...files, '0009_duplicate.sql'], staging), /duplicate sequence/);
  assert.throws(() => pendingMigrations(files, [...staging, '0009_old_unmerged_billing.sql']), /missing from this checkout/);
  assert.throws(() => approvedPendingMigrations(files, [...staging, deferred], approved), /duplicate/);
  assert.throws(() => parseLedger(JSON.stringify([{ success: false, results: [] }])), /Unexpected/);
  const wrong = fixture(staging, 'not json');
  assert.throws(() => runMigrations(['staging', '--apply', ...approved], wrong.io));
  assert.equal(wrong.calls.length, 2);
});

test('automatic Worker deploy cannot precede schema, and never requires deferred 0002', () => {
  const blocked = fixture(production);
  assert.throws(() => runMigrations(['production', '--verify-deploy'], blocked.io), /Worker deploy blocked/);
  assert.equal(blocked.calls.length, 2);
  const ready = fixture(files.filter((file) => file !== deferred));
  assert.deepEqual(runMigrations(['production', '--verify-deploy'], ready.io), { environment: 'production', pending: [] });
  assert.equal(ready.calls.length, 2, 'deploy validation can only SELECT');
});


test('trash migration is not required while off, and requires both schema and cron when on', () => {
  const ledger = files.filter(name => name !== deferred);
  const { io } = fixture(ledger);
  io.files = () => [...files, '0013_conversation_trash.sql'];
  io.config = () => ({});
  assert.doesNotThrow(() => runMigrations(['production', '--verify-deploy'], io));
  io.config = () => ({ vars: { CONVERSATION_TRASH_ENABLED: 'true' } });
  assert.throws(() => runMigrations(['staging', '--verify-deploy'], io), /requires its cleanup schedule/);
  io.config = () => ({ vars: { CONVERSATION_TRASH_ENABLED: 'true' }, triggers: { crons: ['15 * * * *'] } });
  assert.throws(() => runMigrations(['staging', '--verify-deploy'], io), /0013_conversation_trash.sql/);
  ledger.push('0013_conversation_trash.sql');
  assert.doesNotThrow(() => runMigrations(['staging', '--verify-deploy'], io));
});
