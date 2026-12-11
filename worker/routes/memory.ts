import { Hono } from 'hono';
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

  const content = String(body.content || '').trim();
  if (!content) {
    return c.json({ error: 'content is required' }, 400);
  }

  const plan = getPlan(user.planId);
  const retentionDays = user.isGuest ? 3 : (Number(c.env.MEMORY_RETENTION_DAYS) || plan.retentionDays || 90);

  const newMem: StoredMemory = {
    id: `mem-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
    userId: user.userId,
    content: content.slice(0, 4000),
    layer: String(body.layer || 'Context').slice(0, 64),
    source: String(body.source || 'User Input').slice(0, 128),
    confidence: typeof body.confidence === 'number' && Number.isFinite(body.confidence) ? body.confidence : 0,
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
