import { Hono } from 'hono';
import { getPlan } from '../../src/config/plans';
import { isoNow, listUserConversations, retentionExpiryIso } from '../lib/db';
import {
  createEmptyOwnedConversation, getActiveOwnedConversation, listOwnedTrash, purgeOwnedConversation,
  restoreOwnedConversation, trashOwnedConversation, updateOwnedConversation,
} from '../lib/conversationLifecycle';
import { requireUserOrGuest } from '../middleware/auth';
import { legacyConversationRoutes } from './conversationsLegacy';
import type { WorkerAppEnv, WorkerEnv } from '../types';

const trashEnabled = (env: WorkerEnv) => env.CONVERSATION_TRASH_ENABLED === 'true';

export const conversationRoutes = new Hono<WorkerAppEnv>();
// Keep production on its existing schema and contract until trash is explicitly enabled.
conversationRoutes.use('/api/conversations/*', async (c, next) => {
  if (trashEnabled(c.env)) return next();
  if (c.req.path === '/api/conversations/trash' || /\/(trash|restore)$/.test(c.req.path)) {
    return c.json({ error: 'TRASH_NOT_ENABLED' }, 404);
  }
  let executionCtx;
  try { executionCtx = c.executionCtx; } catch { /* no execution context in local Hono tests */ }
  return legacyConversationRoutes.fetch(c.req.raw, c.env, executionCtx);
});


conversationRoutes.get('/api/conversations', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const conversations = await listUserConversations(c.env.DB, c.env.BUCKET, user.userId, true);
  return c.json({ success: true, conversations, trashEnabled: !user.isGuest && trashEnabled(c.env) });
});

conversationRoutes.get('/api/conversations/trash', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  if (user.isGuest) return c.json({ error: 'MEMBER_REQUIRED' }, 403);
  if (!trashEnabled(c.env)) return c.json({ error: 'TRASH_NOT_ENABLED' }, 404);
  return c.json({ success: true, items: await listOwnedTrash(c.env.DB, user.userId) });
});

conversationRoutes.get('/api/conversations/:id', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const found = await getActiveOwnedConversation(c.env.DB, c.env.BUCKET, user.userId, c.req.param('id'));
  if (!found) return c.json({ error: 'CONVERSATION_NOT_FOUND' }, 404);
  return c.json({ success: true, conversation: found.conversation });
});

conversationRoutes.post('/api/conversations', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const session = await c.req.json<any>().catch(() => null);
  if (!session || typeof session.id !== 'string' || !/^session-[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(session.id)
      || typeof session.created_at !== 'string' || !Array.isArray(session.turns) || session.turns.length !== 0
      || session.compressedContext != null) {
    return c.json({ error: 'NEW_EMPTY_CONVERSATION_REQUIRED' }, 400);
  }

  const plan = getPlan(user.planId);
  const retentionDays = user.isGuest ? 3 : (Number(c.env.CONVERSATION_RETENTION_DAYS) || plan.retentionDays || 30);
  const title = typeof session.title === 'string' ? session.title.trim().slice(0, 200) : '';
  const created = await createEmptyOwnedConversation(
    c.env.DB, user.userId, session.id, title || 'การวิเคราะห์ PCA ใหม่', session.created_at, retentionExpiryIso(retentionDays),
  );
  if (!created) return c.json({ error: 'CONVERSATION_CREATION_UNAVAILABLE' }, 409);
  return c.json({ success: true, conversation: created });
});

/**
 * Atomic partial update / append turns for an owned conversation.
 * Replaces client-side Firestore updateDoc(arrayUnion(...)).
 */
conversationRoutes.patch('/api/conversations/:id', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const id = c.req.param('id');
  const patch = await c.req.json<{
    title?: string;
    appendTurns?: any[];
    compressedContext?: any;
    updated_at?: string;
  }>().catch(() => null);

  if (!patch) {
    return c.json({ error: 'INVALID_REQUEST_BODY' }, 400);
  }

  let generation: number | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    const found = await getActiveOwnedConversation(c.env.DB, c.env.BUCKET, user.userId, id);
    if (!found || (generation !== undefined && generation !== found.row.trash_generation)) {
      return c.json({ error: 'CONVERSATION_NOT_FOUND' }, 404);
    }
    generation = found.row.trash_generation;
    const current = found.conversation;
    const existing = new Set(current.turns.map((turn: any) => turn?.id).filter(Boolean));
    const turns = [...current.turns];
    for (const turn of Array.isArray(patch.appendTurns) ? patch.appendTurns : []) {
      if (!turn || (turn.id && existing.has(turn.id))) continue;
      turns.push(turn);
      if (turn.id) existing.add(turn.id);
    }

    const plan = getPlan(user.planId);
    const retentionDays = user.isGuest ? 3 : (Number(c.env.CONVERSATION_RETENTION_DAYS) || plan.retentionDays || 30);
    const updated = await updateOwnedConversation(c.env.DB, c.env.BUCKET, found.row, {
      ...current,
      title: typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim().slice(0, 200) : current.title,
      turns,
      compressedContext: patch.compressedContext !== undefined ? patch.compressedContext : current.compressedContext,
    }, turns.length > current.turns.length ? retentionExpiryIso(retentionDays) : found.row.expires_at);
    if (updated) return c.json({ success: true, conversation: updated });
  }
  return c.json({ error: 'CONVERSATION_UPDATE_CONFLICT' }, 409);
});

conversationRoutes.post('/api/conversations/:id/trash', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  if (user.isGuest) return c.json({ error: 'MEMBER_REQUIRED' }, 403);
  if (!trashEnabled(c.env)) return c.json({ error: 'TRASH_NOT_ENABLED' }, 404);
  const item = await trashOwnedConversation(c.env.DB, user.userId, c.req.param('id'));
  if (!item) return c.json({ error: 'CONVERSATION_NOT_FOUND' }, 404);
  return c.json({ success: true, item });
});

conversationRoutes.post('/api/conversations/:id/restore', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  if (user.isGuest) return c.json({ error: 'MEMBER_REQUIRED' }, 403);
  if (!trashEnabled(c.env)) return c.json({ error: 'TRASH_NOT_ENABLED' }, 404);
  const restored = await restoreOwnedConversation(c.env.DB, c.env.BUCKET, user.userId, c.req.param('id'));
  if (!restored) return c.json({ error: 'CONVERSATION_NOT_FOUND_OR_EXPIRED' }, 404);
  return c.json({ success: true, conversation: restored });
});

// DELETE stays permanent for older clients and for privacy requests. It never moves data to trash.
conversationRoutes.delete('/api/conversations/:id', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const status = await purgeOwnedConversation(c.env.DB, c.env.BUCKET, user.userId, c.req.param('id'));
  if (status === 'NOT_FOUND') return c.json({ error: 'CONVERSATION_NOT_FOUND' }, 404);
  if (status === 'CLEANUP_PENDING') {
    return c.json({ success: true, cleanupPending: true }, 202);
  }
  return c.json({ success: true, cleanupPending: false });
});

conversationRoutes.get('/api/conversations/:id/export', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const id = c.req.param('id');
  const format = (c.req.query('format') || 'json').toLowerCase();
  const found = await getActiveOwnedConversation(c.env.DB, c.env.BUCKET, user.userId, id);
  if (!found) return c.json({ error: 'CONVERSATION_NOT_FOUND' }, 404);

  if (format === 'markdown' || format === 'md') {
    const mdLines = [
      `# ${found.conversation.title}`,
      '',
      `Exported at: ${isoNow()}`,
      '',
      ...found.conversation.turns.map(
        (t: any) => `## ${t.role === 'user' ? 'User' : 'FIRE KEEPER'}\n\n${t.content || ''}\n`,
      ),
    ];
    return new Response(mdLines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${id}.md"`,
      },
    });
  }

  return c.json({ success: true, exportedAt: isoNow(), conversation: found.conversation });
});
