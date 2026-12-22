import assert from 'node:assert/strict';
import worker, { type Env } from '../worker/index';

/**
 * Lightweight in-memory D1 + R2 mock for testing Phase 1 + Phase 2 native Cloudflare Workers routes
 * (Auth, Conversations isolation, Memory, Admin Policy, Workspaces + Separation of Duties, Articles, Billing).
 */
function createMockEnv(): Env {
  const users = new Map<string, any>();
  const sessions = new Map<string, any>();
  const conversations = new Map<string, any>();
  const memories = new Map<string, any>();
  const policies = new Map<string, any>();
  const workspaces = new Map<string, any>();
  const workspaceMembers = new Map<string, Array<{ userId: string; role: string; addedAt: string }>>();
  const approvals = new Map<string, any>();
  const articles = new Map<string, any>();
  const r2Store = new Map<string, string>();

  const makeStatement = (sql: string, args: any[] = []) => ({
    bind(...bound: any[]) {
      return makeStatement(sql, bound);
    },
    async first<T = any>(): Promise<T | null> {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.startsWith('SELECT 1')) return { ok: 1 } as any;
      if (normalized.includes('FROM users WHERE email = ?')) {
        const email = String(args[0]).toLowerCase();
        for (const u of users.values()) if (u.email === email) return u;
        return null;
      }
      if (normalized.includes('FROM users WHERE id = ?')) {
        return users.get(args[0]) || null;
      }
      if (normalized.includes('FROM sessions s LEFT JOIN users u')) {
        const sess = sessions.get(args[0]);
        if (!sess) return null;
        const u = users.get(sess.user_id);
        return { ...sess, user_role: u?.role || 'user', user_plan_id: u?.plan_id || 'free' } as any;
      }
      if (normalized.includes('FROM conversations WHERE id = ?')) {
        return conversations.get(args[0]) || null;
      }
      if (normalized.includes('FROM daily_usage')) {
        return { analysis_count: 0 } as any;
      }
      if (normalized.includes('FROM account_policies WHERE user_id = ?')) {
        return policies.get(args[0]) || null;
      }
      if (normalized.includes('FROM workspaces WHERE id = ?')) {
        const workspace = workspaces.get(args[0]);
        if (!workspace) return null;
        return (normalized.startsWith('SELECT owner_id AS ownerId') ? { ownerId: workspace.owner_id } : workspace) as T;
      }
      if (normalized.includes('FROM workspace_approvals WHERE id = ? AND workspace_id = ?')) {
        const a = approvals.get(args[0]);
        return a && a.workspace_id === args[1] ? a : null;
      }
      if (normalized.includes('FROM public_articles WHERE slug = ?')) {
        const art = articles.get(args[0]);
        return art && !art.deleted_at ? art : null;
      }
      return null;
    },
    async all<T = any>(): Promise<{ results: T[] }> {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.includes('FROM conversations WHERE user_id = ?')) {
        const uid = args[0];
        return { results: [...conversations.values()].filter((c) => c.user_id === uid) as T[] };
      }
      if (normalized.includes('FROM memories WHERE user_id = ?')) {
        const uid = args[0];
        return {
          results: [...memories.values()]
            .filter((m) => m.user_id === uid)
            .map((m) => ({ ...m, userId: m.user_id })) as T[],
        };
      }
      if (normalized.includes('FROM workspace_members WHERE workspace_id = ?')) {
        return { results: (workspaceMembers.get(args[0]) || []) as T[] };
      }
      if (normalized.includes('SELECT DISTINCT w.id FROM workspaces w')) {
        const uid = args[0];
        const ids = [...workspaces.values()]
          .filter((w) => w.owner_id === uid || (workspaceMembers.get(w.id) || []).some((m) => m.userId === uid))
          .map((w) => ({ id: w.id }));
        return { results: ids as T[] };
      }
      if (normalized.includes('FROM workspace_approvals WHERE workspace_id = ?')) {
        const rows = [...approvals.values()]
          .filter((a) => a.workspace_id === args[0])
          .map((a) => ({
            id: a.id,
            decisionId: a.decision_id,
            requestedBy: a.requested_by,
            reviewedBy: a.reviewed_by,
            status: a.status,
            payloadJson: a.payload_json,
            createdAt: a.created_at,
            updatedAt: a.updated_at,
          }));
        return { results: rows as T[] };
      }
      return { results: [] };
    },
    async run() {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      // Model the statement result shapes used by the new atomic member write.
      // Concurrency itself is verified against real local D1 in the route suite.
      if (normalized.startsWith('INSERT INTO workspace_members') && normalized.includes('ON CONFLICT')) {
        const [uid, role, addedAt, wsId, owner, , limit] = args;
        const workspace = workspaces.get(wsId);
        const members = workspaceMembers.get(wsId) || [];
        const available = workspace?.owner_id === owner && uid !== owner &&
          1 + members.filter(member => member.userId !== owner).length < limit;
        if (!available || members.some(member => member.userId === uid)) return { success: true, meta: { changes: 0 } };
        workspaceMembers.set(wsId, [...members, { userId: uid, role, addedAt }]);
        return { success: true, meta: { changes: 1 } };
      }
      if (normalized.startsWith('SELECT w.owner_id AS ownerId')) {
        const [uid, , wsId] = args;
        const workspace = workspaces.get(wsId);
        return { results: workspace ? [{
          ownerId: workspace.owner_id,
          memberExists: Number(workspace.owner_id === uid || (workspaceMembers.get(wsId) ?? []).some(member => member.userId === uid)),
        }] : [] };
      }
      if (normalized.startsWith('INSERT INTO users')) {
        const [id, email, display_name, password_hash, password_salt, role, plan_id, created_at, updated_at, last_login_at, last_active_at] = args;
        users.set(id, { id, email, display_name, password_hash, password_salt, role, plan_id, created_at, updated_at, last_login_at, last_active_at });
      } else if (normalized.startsWith('INSERT INTO sessions')) {
        const [token_hash, user_id, email, display_name, is_guest, expires_at, created_at] = args;
        sessions.set(token_hash, { token_hash, user_id, email, display_name, is_guest, expires_at, created_at });
      } else if (normalized.startsWith('DELETE FROM sessions')) {
        sessions.delete(args[0]);
      } else if (normalized.startsWith('INSERT INTO conversations')) {
        const [id, user_id, title, turns_json, compressed_context_json, r2_key, created_at, updated_at, expires_at] = args;
        conversations.set(id, { id, user_id, title, turns_json, compressed_context_json, r2_key, created_at, updated_at, expires_at });
      } else if (normalized.startsWith('DELETE FROM conversations')) {
        conversations.delete(args[0]);
      } else if (normalized.startsWith('INSERT INTO memories')) {
        const [id, user_id, content, layer, source, confidence, created_at, expires_at] = args;
        memories.set(id, { id, user_id, content, layer, source, confidence, created_at, expires_at });
      } else if (normalized.startsWith('DELETE FROM memories')) {
        const existed = memories.has(args[0]) && memories.get(args[0]).user_id === args[1];
        if (existed) memories.delete(args[0]);
        return { success: true, meta: { changes: existed ? 1 : 0 } };
      } else if (normalized.startsWith('INSERT INTO account_policies')) {
        const [user_id, policy_json, updated_at] = args;
        policies.set(user_id, { user_id, policy_json, updated_at });
      } else if (normalized.startsWith('INSERT INTO workspaces')) {
        const [id, owner_id, name, created_at, updated_at] = args;
        workspaces.set(id, { id, owner_id, name, created_at, updated_at });
      } else if (normalized.startsWith('INSERT INTO workspace_members')) {
        const [wsId, uid, roleMaybe, addedMaybe] = args;
        const role = normalized.includes("'owner'") ? 'owner' : roleMaybe;
        const addedAt = normalized.includes("'owner'") ? roleMaybe : addedMaybe;
        const list = workspaceMembers.get(wsId) || [];
        list.push({ userId: uid, role, addedAt });
        workspaceMembers.set(wsId, list);
      } else if (normalized.startsWith('INSERT INTO workspace_approvals')) {
        const [id, workspace_id, decision_id, requested_by, payload_json, created_at, updated_at] = args;
        approvals.set(id, { id, workspace_id, decision_id, requested_by, reviewed_by: null, status: 'PENDING', payload_json, created_at, updated_at });
      } else if (normalized.startsWith('UPDATE workspace_approvals SET status = ?')) {
        const [status, reviewed_by, updated_at, id, workspace_id] = args;
        const a = approvals.get(id);
        if (!a || a.workspace_id !== workspace_id || a.status !== 'PENDING') {
          return { success: true, meta: { changes: 0 } };
        }
        a.status = status;
        a.reviewed_by = reviewed_by;
        a.updated_at = updated_at;
        return { success: true, meta: { changes: 1 } };
      } else if (normalized.startsWith('INSERT INTO public_articles')) {
        const [slug, title, markdown, content_hash, created_by, model, lens_summary, published_at, created_at, updated_at] = args;
        articles.set(slug, {
          slug,
          title,
          markdown,
          contentHash: content_hash,
          createdBy: created_by,
          model,
          lensSummary: lens_summary,
          publishedAt: published_at,
          createdAt: created_at,
          updatedAt: updated_at,
          deleted_at: null,
        });
      }
      return { success: true, meta: { changes: 1 } };
    },
  });

  const db = {
    prepare: (sql: string) => makeStatement(sql),
    batch: async (stmts: any[]) => Promise.all(stmts.map((s) => s.run())),
  } as any;

  const bucket = {
    async put(key: string, value: any) {
      r2Store.set(key, typeof value === 'string' ? value : new TextDecoder().decode(value));
    },
    async get(key: string) {
      const val = r2Store.get(key);
      return val === undefined ? null : { text: async () => val };
    },
    async delete(key: string) {
      r2Store.delete(key);
    },
  } as any;

  return {
    DB: db,
    BUCKET: bucket,
    ASSETS: { fetch: async () => new Response('<html>SPA</html>', { status: 200 }) } as any,
    APP_ORIGIN: 'https://firekeeper.site',
    ADMIN_EMAILS: 'alice@firekeeper.site',
    STRIPE_SECRET_KEY: 'sk_test_dummy',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_dummy',
  };
}

const env = createMockEnv();
const req = (path: string, init?: RequestInit) => new Request(`https://firekeeper.site${path}`, init);

// 1. Health check
{
  const res = await worker.fetch(req('/api/health'), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.runtime, 'cloudflare-workers');
}

// 2. Register Alice (Admin via ADMIN_EMAILS) & Bob (Regular user)
const register = async (email: string, password: string) => {
  const res = await worker.fetch(
    req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
    env,
  );
  assert.equal(res.status, 201);
  return res.json();
};

const alice = await register('alice@firekeeper.site', 'secret-alice-123');
const bob = await register('bob@firekeeper.site', 'secret-bob-456');
assert.equal(alice.user.role, 'admin');
assert.equal(bob.user.role, 'user');

// Free membership really advertises web search; BYOK remains separate.
{
  const freeRes = await worker.fetch(req('/api/account/plan', { headers: { Authorization: `Bearer ${bob.token}` } }), env);
  const free = await freeRes.json();
  assert.equal(free.plan, 'free');
  assert.equal(free.features.includes('web_search'), true);
  assert.equal(free.features.includes('byok'), false);
  assert.equal(free.dailyLimit, 20);
}

// Exercise the complete Worker web-analysis path with an authenticated Free account.
{
  const requestedHosts: string[] = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    requestedHosts.push(url.hostname);
    if (url.hostname.endsWith('.wikipedia.org')) {
      return new Response(JSON.stringify({ query: { search: [{ pageid: 42, title: 'Wikipedia fixture', snippet: 'Test-only evidence excerpt' }] } }));
    }
    if (url.hostname === 'news.google.com') return new Response('<rss version="2.0"><channel></channel></rss>');
    if (url.hostname === 'api.deepseek.com') {
      return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: '[INFERENCE] Test-only answer.' } }] }) + '\n\ndata: [DONE]\n\n',
        { headers: { 'Content-Type': 'text/event-stream' } });
    }
    throw new Error('Free routing attempted an unexpected host: ' + url.hostname);
  };
  try {
    const response = await worker.fetch(req('/api/pca/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
      body: JSON.stringify({ question: 'Energy policy review', webSearch: true, planId: 'enterprise', webSearchMode: 'configured' }),
    }), { ...env, DEEPSEEK_API_KEY: 'test-only', TAVILY_API_KEY: 'test-only', X_BEARER_TOKEN: 'test-only' });
    assert.equal(response.status, 200);
    const sse = await response.text();
    assert.match(sse, /event: complete/);
    assert.match(sse, /"web_search_scope":"public-only"/);
    assert.match(sse, /"web_search_status":"RETRIEVED"/);
    assert.match(sse, /Wikipedia fixture/);
    assert.deepEqual(requestedHosts.sort(), ['api.deepseek.com', 'en.wikipedia.org', 'news.google.com']);
  } finally {
    globalThis.fetch = previousFetch;
  }
}

// 3. Login with PBKDF2-SHA256 verification
{
  const badLogin = await worker.fetch(
    req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@firekeeper.site', password: 'wrong-password' }),
    }),
    env,
  );
  assert.equal(badLogin.status, 401);
}

// 4. Conversations & strict cross-user ownership isolation
{
  const createRes = await worker.fetch(
    req('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ id: 'session-alice-1', title: 'Alice Strategy', turns: [] }),
    }),
    env,
  );
  assert.equal(createRes.status, 200);

  const bobRead = await worker.fetch(
    req('/api/conversations/session-alice-1', {
      headers: { Authorization: `Bearer ${bob.token}` },
    }),
    env,
  );
  assert.equal(bobRead.status, 403, 'Bob must be forbidden from reading Alice conversation');
}

// 5. Phase 2: Admin Policy & Workspaces + Separation of Duties Approvals
{
  const savePolicy = await worker.fetch(
    req('/api/admin/policy', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({
        allowedProviders: ['deepseek', 'gemini'],
        approvalRequired: true,
        restrictedTopics: ['project-classified-x'],
      }),
    }),
    env,
  );
  assert.equal(savePolicy.status, 200);

  const wsCreate = await worker.fetch(
    req('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ name: 'Executive Risk Board' }),
    }),
    env,
  );
  assert.equal(wsCreate.status, 201);
  const { workspace } = await wsCreate.json();

  // Add Bob as a second reviewer
  const addMember = await worker.fetch(
    req(`/api/workspaces/${workspace.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ userId: bob.user.uid, role: 'reviewer' }),
    }),
    env,
  );
  assert.equal(addMember.status, 201);

  // Alice submits an approval request
  const apprCreate = await worker.fetch(
    req(`/api/workspaces/${workspace.id}/approvals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ decisionId: 'DEC-001', decision: { summary: 'Proceed with Phase 2' } }),
    }),
    env,
  );
  assert.equal(apprCreate.status, 201);
  const { approval } = await apprCreate.json();

  // Separation of Duties: Alice cannot self-approve when another reviewer exists!
  const selfApprove = await worker.fetch(
    req(`/api/workspaces/${workspace.id}/approvals/${approval.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    }),
    env,
  );
  assert.equal(selfApprove.status, 403);
  assert.equal((await selfApprove.json()).error, 'SEPARATION_OF_DUTIES_REQUIRED');
}

// 6. Phase 2: Admin Article Publishing & Public Read
{
  const pub = await worker.fetch(
    req('/api/admin/articles/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({
        title: 'AI Governance on Cloudflare',
        slug: 'ai-governance-cloudflare',
        markdown: '# AI Governance on Cloudflare\n\nVerified decision architecture.',
      }),
    }),
    env,
  );
  assert.equal(pub.status, 200);

  const readPub = await worker.fetch(req('/api/public/articles/ai-governance-cloudflare'), env);
  assert.equal(readPub.status, 200);
}

// 7. Phase 2: Stripe Webhook rejects forged signature
{
  const forged = await worker.fetch(
    req('/api/billing/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': `t=${Math.floor(Date.now() / 1000)},v1=deadbeef` },
      body: JSON.stringify({ type: 'checkout.session.completed' }),
    }),
    env,
  );
  assert.equal(forged.status, 400);
}

// 8. Guest Mode: isolated 3-day session, 5/day trial quota, blocked from member-only workspaces/admin
{
  const memberHeaders: HeadersInit[] = [
    { Authorization: `Bearer ${bob.token}` },
    { Cookie: `fk_session=${bob.token}` },
    { Cookie: `fk_session=${bob.token}`, Authorization: 'Bearer expired-local-token' },
  ];
  for (const headers of memberHeaders) {
    const blocked = await worker.fetch(req('/api/auth/guest', { method: 'POST', headers }), env);
    assert.equal(blocked.status, 409);
    assert.equal((await blocked.json() as { error?: string }).error, 'MEMBER_SESSION_ACTIVE');
    assert.equal(blocked.headers.get('set-cookie'), null, 'Guest cannot overwrite a member cookie');
  }
  const member = await worker.fetch(req('/api/auth/me', { headers: { Cookie: `fk_session=${bob.token}` } }), env);
  assert.equal((await member.json() as { user: { uid: string; isGuest: boolean } }).user.uid, bob.user.uid);

  const guestRes = await worker.fetch(req('/api/auth/guest', { method: 'POST' }), env);
  assert.equal(guestRes.status, 200);
  const guest = await guestRes.json();
  assert.equal(guest.user.isGuest, true);
  assert.ok(guest.token);

  const planRes = await worker.fetch(
    req('/api/account/plan', { headers: { Authorization: `Bearer ${guest.token}` } }),
    env,
  );
  assert.equal(planRes.status, 200);
  const guestPlan = await planRes.json();
  assert.equal(guestPlan.isGuest, true);
  assert.equal(guestPlan.dailyLimit, 5);
  assert.equal(guestPlan.isAdmin, false);
  assert.equal(guestPlan.features.includes('web_search'), false);

  const guestWebSearch = await worker.fetch(
    req('/api/pca/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.token}` },
      body: JSON.stringify({ question: 'ค้นหาข่าวล่าสุด', webSearch: true }),
    }),
    env,
  );
  assert.equal(guestWebSearch.status, 403);
  const guestWebSearchError = await guestWebSearch.json();
  assert.equal(guestWebSearchError.error, 'FEATURE_NOT_AVAILABLE');

  // Guest can save isolated trial conversation, cannot read Alice's conversation, and cannot create Workspaces
  const guestConv = await worker.fetch(
    req('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.token}` },
      body: JSON.stringify({ id: 'session-guest-trial-1', title: 'Guest Trial', turns: [] }),
    }),
    env,
  );
  assert.equal(guestConv.status, 200);

  const guestReadAlice = await worker.fetch(
    req('/api/conversations/session-alice-1', { headers: { Authorization: `Bearer ${guest.token}` } }),
    env,
  );
  assert.equal(guestReadAlice.status, 403);

  const guestWorkspace = await worker.fetch(
    req('/api/workspaces', { headers: { Authorization: `Bearer ${guest.token}` } }),
    env,
  );
  assert.equal(guestWorkspace.status, 401);
}

console.log('Cloudflare Workers Phase 1 + Phase 2 (Auth, Conversations, Policy, Workspaces SoD, Articles, Billing) checks passed.');
