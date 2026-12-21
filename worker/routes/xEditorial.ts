import { Hono } from 'hono';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { queueXEditorialDraft, X_EDITORIAL_DRAFTS, xEditorialLive } from '../services/xEditorial';
import { finishXOAuth, startXOAuth, xConnection, X_EDITORIAL_ACCOUNT, xOAuthConfigured } from '../services/xEditorialOAuth';
import type { WorkerAppEnv } from '../types';

export const xEditorialRoutes = new Hono<WorkerAppEnv>();
const prefix = '/api/admin/x/editorial';

xEditorialRoutes.use(prefix + '/*', requireAuth, requireAdmin);
xEditorialRoutes.get(prefix, async c => {
  c.header('Cache-Control', 'no-store');
  if (c.env.X_POST_QUEUE_ENABLED !== 'true') return c.json({ enabled: false, drafts: [], jobs: [] });
  const { results } = await c.env.DB.prepare(
    'SELECT id, state, run_at AS runAt, target_user_id AS targetId, dispatch_authorized AS dispatchAuthorized, remote_id AS remoteId, outcome FROM x_editorial_queue ORDER BY run_at LIMIT 40',
  ).all();
  const linked = await xConnection(c.env);
  return c.json({ enabled: true, live: xEditorialLive(c.env), targetId: linked?.user_id, account: X_EDITORIAL_ACCOUNT, connectReady: xOAuthConfigured(c.env), drafts: X_EDITORIAL_DRAFTS, jobs: results });
});

xEditorialRoutes.post(prefix + '/queue', async c => {
  if (c.env.X_POST_QUEUE_ENABLED !== 'true') return c.json({ error: 'DISABLED' }, 404);
  if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) return c.json({ error: 'JSON_REQUIRED' }, 415);
  const body = await c.req.json<{ id?: unknown; runAt?: unknown; targetId?: unknown }>().catch(() => null);
  const targetId = (await xConnection(c.env))?.user_id;
  if (!targetId || body?.targetId !== targetId) return c.json({ error: 'TARGET_NOT_CONFIRMED' }, 409);
  const draft = X_EDITORIAL_DRAFTS.find(d => d.id === body?.id);
  const runAt = body?.runAt;
  const now = Date.now();
  if (!draft || typeof runAt !== 'number' || !Number.isSafeInteger(runAt) || runAt % 900_000 !== 0 || runAt <= now || runAt - now > 14 * 86_400_000) {
    return c.json({ error: 'INVALID_DRAFT_OR_TIME' }, 400);
  }
  const ok = await queueXEditorialDraft(c.env, draft, runAt, c.get('authUser')!.userId, now);
  return ok ? c.json({ queued: true }, 201) : c.json({ error: 'ALREADY_QUEUED_OR_SLOT_USED' }, 409);
});

xEditorialRoutes.post(prefix + '/cancel', async c => {
  if (c.env.X_POST_QUEUE_ENABLED !== 'true') return c.json({ error: 'DISABLED' }, 404);
  if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) return c.json({ error: 'JSON_REQUIRED' }, 415);
  const body = await c.req.json<{ id?: unknown }>().catch(() => null);
  if (!X_EDITORIAL_DRAFTS.some(d => d.id === body?.id)) return c.json({ error: 'INVALID_DRAFT' }, 400);
  const result = await c.env.DB.prepare("UPDATE x_editorial_queue SET state = 'cancelled', outcome = 'admin_cancelled', updated_at = ? WHERE id = ? AND state = 'queued'")
    .bind(Date.now(), body!.id).run();
  return result.meta.changes === 1 ? c.json({ cancelled: true }) : c.json({ error: 'NOT_QUEUED' }, 409);
});

xEditorialRoutes.post(prefix + '/oauth/start', async c => {
  if (!xOAuthConfigured(c.env)) return c.json({ error: 'DISABLED' }, 404);
  if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) return c.json({ error: 'JSON_REQUIRED' }, 415);
  c.header('Cache-Control', 'no-store');
  try {
    const url = await startXOAuth(c.env, c.get('authUser')!.userId);
    return c.json({ url });
  } catch {
    return c.json({ error: 'CONNECT_UNAVAILABLE' }, 409);
  }
});

xEditorialRoutes.get(prefix + '/oauth/callback', async c => {
  if (!xOAuthConfigured(c.env)) return c.json({ error: 'DISABLED' }, 404);
  c.header('Cache-Control', 'no-store');
  c.header('Referrer-Policy', 'no-referrer');
  let outcome = 'failed';
  try {
    await finishXOAuth(c.env, c.get('authUser')!.userId, c.req.query('state') ?? '', c.req.query('code') ?? '');
    outcome = 'connected';
  } catch (err) {
    if (err instanceof Error && err.message === 'account_mismatch') outcome = 'wrong_account';
  }
  return c.redirect('/admin?x_connect=' + outcome, 303);
});

xEditorialRoutes.post(prefix + '/oauth/disconnect', async c => {
  if (c.env.X_POST_QUEUE_ENABLED !== 'true') return c.json({ error: 'DISABLED' }, 404);
  if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) return c.json({ error: 'JSON_REQUIRED' }, 415);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM x_editorial_oauth_state WHERE singleton = 1'),
    c.env.DB.prepare('DELETE FROM x_editorial_connection WHERE singleton = 1'),
    c.env.DB.prepare("UPDATE x_editorial_queue SET state = 'cancelled', outcome = 'account_disconnected', updated_at = ? WHERE state = 'queued'").bind(Date.now()),
  ]);
  return c.json({ disconnected: true });
});
