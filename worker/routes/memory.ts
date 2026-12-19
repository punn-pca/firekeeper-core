import { Hono } from 'hono';
import { containsLikelyMemorySecret, getRequestedMemory, isUserMemoryLayer } from '../../src/shared/contracts/memoryBank';
import { listMemoryReview, proposeMemory, reviewMemory } from '../lib/memoryReview';
import { getPlan } from '../../src/config/plans';
import {
  deleteUserMemory,
  insertUserMemory,
  isoNow,
  listUserMemories,
  retentionExpiryIso,
  type StoredMemory,
} from '../lib/db';
import { requireUserOrGuest } from '../middleware/auth';
import type { WorkerAppEnv } from '../types';

export const memoryRoutes = new Hono<WorkerAppEnv>();

function memoryDays(isGuest: boolean, configured: string | undefined, planId: string) {
  const config = Number(configured);
  return isGuest ? 3 : (Number.isFinite(config) && config > 0 ? config : getPlan(planId).retentionDays || 90);
}

memoryRoutes.get('/api/memory/candidates', requireUserOrGuest, async c => {
  return c.json(await listMemoryReview(c.env.DB, c.get('authUser')!.userId, isoNow()));
});

memoryRoutes.post('/api/memory/candidates', requireUserOrGuest, async c => {
  const { userId, planId, isGuest } = c.get('authUser')!;
  const body = await c.req.json<{message?: unknown}>().catch(() => null);
  const candidate = getRequestedMemory(body?.message);
  if (!candidate) return c.json({ error: 'MEMORY_REQUEST_NOT_ELIGIBLE' }, 400);
  const days = memoryDays(isGuest, c.env.MEMORY_RETENTION_DAYS, planId);
  const created = await proposeMemory(c.env.DB, { userId, ...candidate, now: isoNow(), expiresAt: retentionExpiryIso(Math.min(days, 7)) ?? isoNow() });
  return c.json({ created, ...await listMemoryReview(c.env.DB, userId, isoNow()) }, created ? 201 : 200);
});

memoryRoutes.post('/api/memory/candidates/:id/review', requireUserOrGuest, async c => {
  const { userId, planId, isGuest } = c.get('authUser')!;
  const body = await c.req.json<{action?: unknown}>().catch(() => null);
  if (body?.action !== 'approve' && body?.action !== 'dismiss') return c.json({ error: 'MEMORY_REVIEW_ACTION_REQUIRED' }, 400);
  const days = memoryDays(isGuest, c.env.MEMORY_RETENTION_DAYS, planId);
  const changed = await reviewMemory(c.env.DB, {userId, days}, c.req.param('id'), body.action, isoNow());
  if (!changed) return c.json({ error: 'MEMORY_CANDIDATE_NOT_PENDING' }, 404);
  return c.json({ success: true });
});

memoryRoutes.get('/api/memory', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const memories = await listUserMemories(c.env.DB, user.userId);
  return c.json({ memories });
});

memoryRoutes.post('/api/memory', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const body: {
    content?: string;
    layer?: string;
    source?: string;
    confidence?: number;
  } = await c.req.json().catch(() => ({}));

  const content = typeof body?.content === 'string' ? body.content.trim() : '';
  if (!content || content.length > 4000 || containsLikelyMemorySecret(content)) {
    return c.json({ error: 'MEMORY_CONTENT_INVALID' }, 400);
  }
  const layer = body.layer ?? 'Context';
  if (!isUserMemoryLayer(layer)) return c.json({ error: 'MEMORY_LAYER_INVALID' }, 400);
  const retentionDays = memoryDays(user.isGuest, c.env.MEMORY_RETENTION_DAYS, user.planId);

  const newMem: StoredMemory = {
    id: `mem-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
    userId: user.userId,
    content,
    layer,
    source: 'User Input',
    confidence: 0,
    created_at: isoNow(),
    expires_at: retentionExpiryIso(retentionDays),
  };

  await insertUserMemory(c.env.DB, newMem);
  const memories = await listUserMemories(c.env.DB, user.userId);
  return c.json({ success: true, memory: newMem, memories });
});

memoryRoutes.delete('/api/memory/:id', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const id = c.req.param('id');
  const deleted = await deleteUserMemory(c.env.DB, user.userId, id);
  if (!deleted) {
    return c.json({ error: 'Not Found', message: 'Memory record not found' }, 404);
  }
  const memories = await listUserMemories(c.env.DB, user.userId);
  return c.json({ success: true, memories });
});

memoryRoutes.get('/api/memory/analytics', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const memories = await listUserMemories(c.env.DB, user.userId);
  const byLayer: Record<string, number> = {};
  for (const m of memories) {
    byLayer[m.layer] = (byLayer[m.layer] || 0) + 1;
  }
  return c.json({
    success: true,
    total: memories.length,
    byLayer,
  });
});
