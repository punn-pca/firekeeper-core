import { Hono } from 'hono';
import { resolveAuditRetentionDays } from '../lib/auditRetention';
import { getPlan } from '../../src/config/plans';
import { getDailyAnalysisCount, listRecentAuditLogs } from '../lib/db';
import { requireUserOrGuest } from '../middleware/auth';
import type { WorkerAppEnv } from '../types';

export const accountRoutes = new Hono<WorkerAppEnv>();

accountRoutes.get('/healthz', async (c) => {
  try {
    await c.env.DB.prepare('SELECT 1 AS ok').first();
    return c.text('OK', 200);
  } catch {
    return c.text('DB_UNAVAILABLE', 503);
  }
});

accountRoutes.get('/health', async (c) => {
  return c.text('OK', 200);
});

accountRoutes.get('/api/health', async (c) => {
  let dbOk = false;
  try {
    await c.env.DB.prepare('SELECT 1 AS ok').first();
    dbOk = true;
  } catch {
    dbOk = false;
  }

  return c.json(
    {
      status: dbOk ? 'ok' : 'degraded',
      runtime: 'cloudflare-workers',
      storage: { d1: dbOk, r2: Boolean(c.env.BUCKET) },
      timestamp: new Date().toISOString(),
    },
    dbOk ? 200 : 503,
  );
});

accountRoutes.get('/api/config/status', (c) => {
  const hasDeepSeekKey = Boolean(c.env.DEEPSEEK_API_KEY?.trim());
  const hasGeminiKey = Boolean(c.env.GEMINI_API_KEY?.trim());
  const hasOpenAiKey = Boolean(c.env.OPENAI_API_KEY?.trim());
  const hasAnthropicKey = Boolean(c.env.ANTHROPIC_API_KEY?.trim());

  return c.json({
    success: true,
    runtime: 'cloudflare-workers',
    authProvider: 'cloudflare-d1',
    hasDeepSeekKey,
    hasGeminiKey,
    hasOpenAiKey,
    hasAnthropicKey,
    vision: {
      enabled: hasDeepSeekKey || hasGeminiKey || hasOpenAiKey,
      model: hasGeminiKey ? 'gemini-2.5-flash' : hasOpenAiKey ? 'gpt-4o-mini' : 'deepseek-chat',
      supportedFormats: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
      maxSizeBytes: 10 * 1024 * 1024,
    },
  });
});

accountRoutes.get('/api/vision/status', (c) => {
  const configured = Boolean(c.env.DEEPSEEK_API_KEY || c.env.GEMINI_API_KEY || c.env.OPENAI_API_KEY);
  return c.json({
    success: true,
    configured,
    model: c.env.GEMINI_API_KEY ? 'gemini-2.5-flash' : 'deepseek-chat',
    supportedFormats: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    maxSizeBytes: 10 * 1024 * 1024,
  });
});

const GUEST_DAILY_ANALYSIS_LIMIT = 5;

accountRoutes.get('/api/account/plan', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const effectivePlanId = user.role === 'admin' ? 'enterprise' : user.planId;
  const plan = getPlan(effectivePlanId);
  const dailyUsed = await getDailyAnalysisCount(c.env.DB, user.userId);
  const isGuest = Boolean(user.isGuest);
  const convDays = isGuest ? 3 : (Number(c.env.CONVERSATION_RETENTION_DAYS) || plan.retentionDays || 30);
  const memDays = isGuest ? 3 : (Number(c.env.MEMORY_RETENTION_DAYS) || plan.retentionDays || 90);
  const auditDays = resolveAuditRetentionDays(plan, isGuest, c.env.AUDIT_LOG_RETENTION_DAYS);

  return c.json({
    retention: {
      conversations: convDays,
      memories: memDays,
      auditLogs: auditDays,
    },
    plan: plan.id,
    name: isGuest ? 'FIREKEEPER Guest Trial' : plan.name,
    isGuest,
    isAdmin: !isGuest && user.role === 'admin',
    dailyUsed,
    dailyLimit: isGuest ? GUEST_DAILY_ANALYSIS_LIMIT : plan.dailyAnalysisLimit,
    features: isGuest ? plan.features.filter(feature => feature !== 'web_search') : plan.features,
    maxMembers: isGuest ? 1 : plan.maxMembers,
    retentionDays: isGuest ? 3 : plan.retentionDays,
  });
});

accountRoutes.get('/api/audit/recent', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const limitParam = Number(c.req.query('limit') || '5');
  const logs = await listRecentAuditLogs(c.env.DB, user.userId, Number.isFinite(limitParam) ? limitParam : 5);
  return c.json({ success: true, logs });
});

accountRoutes.get('/api/public/articles', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT slug, title, markdown, content_hash AS contentHash, published_at AS publishedAt,
            created_at AS createdAt, updated_at AS updatedAt, model, lens_summary AS lensSummary
     FROM public_articles
     WHERE deleted_at IS NULL
     ORDER BY published_at DESC
     LIMIT 100`,
  ).all();
  return c.json({ success: true, articles: results || [] });
});

accountRoutes.get('/api/public/articles/:slug', async (c) => {
  const slug = c.req.param('slug');
  const article = await c.env.DB.prepare(
    `SELECT slug, title, markdown, content_hash AS contentHash, published_at AS publishedAt,
            created_at AS createdAt, updated_at AS updatedAt, model, lens_summary AS lensSummary
     FROM public_articles
     WHERE slug = ? AND deleted_at IS NULL
     LIMIT 1`,
  )
    .bind(slug)
    .first();

  if (!article) {
    return c.json({ error: 'NOT_FOUND', message: 'Article not found' }, 404);
  }
  return c.json({ success: true, article });
});
