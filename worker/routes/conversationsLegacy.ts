import { Hono } from 'hono';
import { getPlan } from '../../src/config/plans';
import {
  deleteOwnedConversation,
  getConversationById,
  isoNow,
  listUserConversations,
  logSecurityEvent,
  retentionExpiryIso,
  saveOwnedConversation,
} from '../lib/db';
import { requireUserOrGuest } from '../middleware/auth';
import type { WorkerAppEnv } from '../types';

function safeWaitUntil(c: any, promise: Promise<unknown>): void {
  try {
    c.executionCtx.waitUntil(promise);
  } catch {
    void promise;
  }
}

export const legacyConversationRoutes = new Hono<WorkerAppEnv>();

legacyConversationRoutes.get('/api/conversations', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const conversations = await listUserConversations(c.env.DB, c.env.BUCKET, user.userId);
  return c.json({ success: true, conversations });
});

legacyConversationRoutes.get('/api/conversations/:id', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const id = c.req.param('id');
  const found = await getConversationById(c.env.DB, c.env.BUCKET, id);

  if (!found) {
    return c.json({ error: 'Not Found', message: 'Conversation not found' }, 404);
  }
  if (found.row.user_id !== user.userId) {
    safeWaitUntil(
      c,
      logSecurityEvent(c.env.DB, {
        userId: user.userId,
        eventType: 'conversation.read.denied',
        resourceId: id,
      }).catch(() => {}),
    );
    return c.json({ error: 'Forbidden', message: 'FORBIDDEN: You do not have permission to view this conversation' }, 403);
  }
  return c.json({ success: true, conversation: found.conversation });
});

legacyConversationRoutes.post('/api/conversations', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const session = await c.req.json<any>().catch(() => null);
  if (!session || typeof session.id !== 'string' || !session.id.trim() || session.id.includes('/') || session.id.length > 128) {
    return c.json({ error: 'INVALID_CONVERSATION_ID', message: 'Valid conversation id is required' }, 400);
  }

  const plan = getPlan(user.planId);
  const retentionDays = user.isGuest ? 3 : (Number(c.env.CONVERSATION_RETENTION_DAYS) || plan.retentionDays || 30);
  const result = await saveOwnedConversation(
    c.env.DB,
    c.env.BUCKET,
    user.userId,
    session,
    retentionExpiryIso(retentionDays),
  );

  if (result.forbidden) {
    safeWaitUntil(
      c,
      logSecurityEvent(c.env.DB, {
        userId: user.userId,
        eventType: 'conversation.write.denied',
        resourceId: session.id,
      }).catch(() => {}),
    );
    return c.json({ error: 'CONVERSATION_FORBIDDEN' }, 403);
  }

  return c.json({ success: true, conversation: result.conversation });
});

/**
 * Atomic partial update / append turns for an owned conversation.
 * Replaces client-side Firestore updateDoc(arrayUnion(...)).
 */
legacyConversationRoutes.patch('/api/conversations/:id', requireUserOrGuest, async (c) => {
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

  const found = await getConversationById(c.env.DB, c.env.BUCKET, id);
  if (!found) {
    return c.json({ error: 'Not Found', message: 'Conversation not found' }, 404);
  }
  if (found.row.user_id !== user.userId) {
    return c.json({ error: 'CONVERSATION_FORBIDDEN' }, 403);
  }

  const current = found.conversation;
  const existingTurnIds = new Set(current.turns.map((t: any) => t?.id).filter(Boolean));
  const mergedTurns = [...current.turns];
  if (Array.isArray(patch.appendTurns)) {
    for (const turn of patch.appendTurns) {
      if (turn && (!turn.id || !existingTurnIds.has(turn.id))) {
        mergedTurns.push(turn);
        if (turn.id) existingTurnIds.add(turn.id);
      }
    }
  }

  const plan = getPlan(user.planId);
  const retentionDays = user.isGuest ? 3 : (Number(c.env.CONVERSATION_RETENTION_DAYS) || plan.retentionDays || 30);
  const saved = await saveOwnedConversation(
    c.env.DB,
    c.env.BUCKET,
    user.userId,
    {
      ...current,
      title: typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim() : current.title,
      turns: mergedTurns,
      compressedContext:
        patch.compressedContext !== undefined ? patch.compressedContext : current.compressedContext,
      updated_at: patch.updated_at || isoNow(),
    },
    retentionExpiryIso(retentionDays),
  );

  return c.json({ success: true, conversation: saved.conversation });
});

legacyConversationRoutes.delete('/api/conversations/:id', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const id = c.req.param('id');
  const status = await deleteOwnedConversation(c.env.DB, c.env.BUCKET, user.userId, id);

  if (status === 'FORBIDDEN') {
    safeWaitUntil(
      c,
      logSecurityEvent(c.env.DB, {
        userId: user.userId,
        eventType: 'conversation.delete.denied',
        resourceId: id,
      }).catch(() => {}),
    );
    return c.json({ error: 'CONVERSATION_FORBIDDEN' }, 403);
  }
  if (status === 'NOT_FOUND') {
    return c.json({ error: 'Not Found', message: 'Conversation not found' }, 404);
  }
  return c.json({ success: true, message: 'Conversation deleted' });
});

legacyConversationRoutes.get('/api/conversations/:id/export', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const id = c.req.param('id');
  const format = (c.req.query('format') || 'json').toLowerCase();
  const found = await getConversationById(c.env.DB, c.env.BUCKET, id);

  if (!found) {
    return c.json({ error: 'Not Found' }, 404);
  }
  if (found.row.user_id !== user.userId) {
    return c.json({ error: 'Forbidden' }, 403);
  }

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
