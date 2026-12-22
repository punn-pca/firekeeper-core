// Runs the actual route modules and authentication on a disposable local workerd
// with in-memory D1. Fixtures are generated and no outbound requests are allowed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import JSZip from 'jszip';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const bundle = await build({
  stdin: {
    contents: `
      import { Hono } from 'hono';
      import { workspaceRoutes } from './worker/routes/workspaces';
      import { documentRoutes } from './worker/routes/documents';
      import { adminRoutes } from './worker/routes/admin';
      const app = new Hono();
      app.route('/', workspaceRoutes);
      app.route('/', documentRoutes);
      app.route('/', adminRoutes);
      export default app;
    `,
    loader: 'ts',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'browser',
  external: ['node:*', 'cloudflare:*'],
});

const mf = new Miniflare(convertV4MiniflareOptions({
  compatibilityDate: '2026-12-09',
  compatibilityFlags: ['nodejs_compat'],
  modules: [{ type: 'ESModule', path: 'worker.mjs', contents: bundle.outputFiles[0].text }],
  d1Databases: ['DB'],
  outboundService: () => new Response(null, { status: 400 }),
}));

try {
  const db = await mf.getD1Database('DB');
  const statements = (await readFile('migrations/0001_init.sql', 'utf8'))
    .split('\n').filter(line => !line.trimStart().startsWith('--')).join('\n')
    .split(';').map(sql => sql.trim()).filter(Boolean);
  await db.batch(statements.map(sql => db.prepare(sql)));

  const now = new Date();
  const past = new Date(now.valueOf() - 20 * 86_400_000).toISOString();
  const date = now.toISOString().slice(0, 10);
  const current = `${date}T00:00:00.000Z`;
  const sessionExpiry = now.valueOf() + 60 * 60 * 1000;
  const addUser = db.prepare(`
    INSERT INTO users(id,email,password_hash,password_salt,role,plan_id,created_at,updated_at,last_active_at)
    VALUES(?,?,'fixture-hash','fixture-salt',?,?,?,?,?)
  `);
  function user(id, created = past, active = past, role = 'user', plan = 'team') {
    return addUser.bind(id, `${id}@example.test`, role, plan, created, created, active);
  }
  const owner = 'audit-owner';
  const analyst = 'audit-analyst';
  const admin = 'audit-admin';
  const quietMember = 'audit-older-ranked-member';
  const oldIds = Array.from({ length: 205 }, (_, i) => 'audit-member-' + i);
  const memberStatements = oldIds.map(id => user(id, past, current));
  for (let i = 0; i < memberStatements.length; i += 60) {
    await db.batch(memberStatements.slice(i, i + 60));
  }
  await db.batch([user(owner, current, current), user(analyst, current, current), user(admin, current, current, 'admin'), user(quietMember, current)]);
  for (const id of [owner, analyst, admin]) {
    const hash = createHash('sha256').update(id).digest('hex');
    await db.prepare('INSERT INTO sessions(token_hash,user_id,email,is_guest,expires_at,created_at) VALUES(?,?,?,0,?,?)')
      .bind(hash, id, `${id}@example.test`, sessionExpiry, current).run();
  }
  const addUsage = db.prepare('INSERT INTO daily_usage(user_id,usage_date,analysis_count,pdf_count,updated_at) VALUES(?,?,?,?,?)');
  await db.batch([
    addUsage.bind(quietMember, date, 3, 1, current),
    addUsage.bind(owner, date, 1, 0, current),
    addUsage.bind(analyst, date, 0, 0, current),
    addUsage.bind('audit-guest-usage', date, 4, 0, current),
  ]);

  const issue = (path, token, body) => mf.dispatchFetch('http://audit.test' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
  const add = (workspaceId, userId, actor = owner) =>
    issue('/api/workspaces/' + workspaceId + '/members', actor, { userId, role: 'viewer' });
  const createWorkspace = async () => {
    const made = await issue('/api/workspaces', owner, { name: 'Local audit fixture' });
    assert.equal(made.status, 201);
    return (await made.json()).workspace.id;
  };

  const nearLimit = await createWorkspace();
  assert.equal((await add(nearLimit, analyst)).status, 201);
  assert.equal((await add(nearLimit, oldIds[0])).status, 201);
  assert.equal((await add(nearLimit, oldIds[1])).status, 201);
  const concurrent = await Promise.all([add(nearLimit, oldIds[2]), add(nearLimit, oldIds[3])]);
  assert.deepEqual(concurrent.map(r => r.status).sort(), [201, 409]);
  assert.equal((await concurrent.find(r => r.status === 409).json()).error, 'WORKSPACE_MEMBER_LIMIT_REACHED');
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM workspace_members WHERE workspace_id = ?').bind(nearLimit).first()).n, 5);
  assert.equal((await add(nearLimit, oldIds[4], analyst)).status, 403);
  const duplicate = await createWorkspace();
  await db.prepare('UPDATE workspaces SET updated_at = ? WHERE id = ?').bind(past, duplicate).run();
  const attempts = await Promise.all([add(duplicate, oldIds[0]), add(duplicate, oldIds[0])]);
  assert.deepEqual(attempts.map(r => r.status).sort(), [201, 409]);
  assert.equal((await attempts.find(r => r.status === 409).json()).error, 'WORKSPACE_MEMBER_EXISTS');
  const saved = await db.prepare(
    'SELECT w.updated_at, m.added_at FROM workspaces w JOIN workspace_members m ON w.id = m.workspace_id WHERE w.id = ? AND m.user_id = ?',
  ).bind(duplicate, oldIds[0]).first();
  assert.equal(saved.updated_at, saved.added_at, 'seat insert and workspace timestamp are committed together');
  const legacy = await createWorkspace();
  await db.prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?').bind(legacy, owner).run();
  for (const id of oldIds.slice(4, 8)) assert.equal((await add(legacy, id)).status, 201);
  assert.equal((await add(legacy, oldIds[8])).status, 409, 'implicit legacy owner still occupies a seat');

  const path = '/api/document-resources';
  const invalid = await issue(path, owner, { filename: 'fixture.txt', dataBase64: 'incorrect base64' });
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error, 'INVALID_DOCUMENT_ENCODING');
  assert.equal((await issue(path, owner, { attachment: [] })).status, 400);
  const largeText = await issue(path, owner, { filename: 'fixture.txt', textContent: 'ก'.repeat(349_526) });
  assert.equal(largeText.status, 413, 'text limit is based on bytes');
  const base64File = Buffer.alloc(10 * 1024 * 1024 + 1, 'a').toString('base64');
  assert.equal((await issue(path, owner, { filename: 'fixture.txt', dataBase64: base64File })).status, 413,
    'a valid encoded file is capped before decoding');
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM document_resources').first()).n, 0);
  const original = 'Unicode file fixture: สวัสดี';
  const text = await issue(path, owner, { filename: 'fixture.txt', dataBase64: Buffer.from(original).toString('base64') });
  assert.equal(text.status, 201);
  assert.equal((await text.json()).resource.sizeBytes, Buffer.byteLength(original));
  const zip = new JSZip();
  zip.file('word/document.xml', '<w:document><w:p><w:r><w:t>ไฟล์ทดสอบ</w:t></w:r></w:p></w:document>');
  const docx = await issue(path, owner, { filename: 'fixture.docx', dataBase64: await zip.generateAsync({ type: 'base64' }) });
  assert.equal(docx.status, 201);
  const stored = await db.prepare("SELECT content FROM document_chunks WHERE content LIKE '%ไฟล์ทดสอบ%'").first();
  assert.equal(stored?.content, 'ไฟล์ทดสอบ');

  assert.equal((await issue('/api/admin/usage', owner)).status, 403);
  const overview = await issue('/api/admin/usage', admin);
  assert.equal(overview.status, 200);
  const { summary } = await overview.json();
  assert.equal(summary.recentUsers.length, 50);
  assert(!summary.recentUsers.some(u => u.uid === quietMember));
  assert.equal(summary.totalMembers, oldIds.length + 4);
  assert.equal(summary.totalAnalyses, 4, 'older-ranked members count in summary, guests excluded');
  assert.equal(summary.activeUsers, 3);
  assert.equal(summary.returningUsers, 1);
  assert.equal(summary.newMembersToday, 4);
  assert.equal(summary.newMembersThisWeek, 4);
  assert.equal(summary.analysesToday, 8, 'daily activity retains existing guest-inclusive scope');
  assert.equal(summary.dailyTrends.at(-1).newUsers, 4);
  console.log('Local workerd/D1 audit tests passed: workspace atomic seat and duplicate conflicts, document encoding and limits, whole-cohort usage metrics.');
} finally {
  await mf.dispose();
}
