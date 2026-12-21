import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { accountRoutes } from './routes/account';
import { adminRoutes, renderPublicArticleSsrIfPresent } from './routes/admin';
import { xEditorialRoutes } from './routes/xEditorial';
import { dispatchXEditorial, X_EDITORIAL_CRON } from './services/xEditorial';
import { authRoutes } from './routes/auth';
import { billingRoutes } from './routes/billing';
import { conversationRoutes } from './routes/conversations';
import { CONVERSATION_TRASH_CRON, sweepConversationTrash } from './lib/conversationLifecycle';
import { documentRoutes } from './routes/documents';
import { geminiEnterpriseRoutes } from './routes/geminiEnterprise';
import { geminiEnterpriseA2aRoutes } from './routes/geminiEnterpriseA2a';
import { floodRoutes } from './routes/flood';
import { humanDecisionRoutes } from './routes/humanDecisions';
import { memoryRoutes } from './routes/memory';
import { n8nRoutes } from './routes/n8n';
import { pcaStreamRoutes } from './routes/pcaStream';
import { workspaceRoutes } from './routes/workspaces';
import type { WorkerAppEnv, WorkerEnv } from './types';

export type Env = WorkerEnv;

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

const app = new Hono<WorkerAppEnv>();

// Request ID + structured JSON request logging + security headers
app.use('*', async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  c.set('authUser', null);
  const start = Date.now();

  await next();

  c.header('X-Request-Id', requestId);
  c.header('X-Content-Type-Options', 'nosniff');
  if (c.env.DEPLOYMENT_ENV === 'staging') c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (c.req.path.startsWith('/api')) {
    c.header('Cache-Control', 'no-store');
  }

  console.log(
    JSON.stringify({
      message: 'request_completed',
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs: Date.now() - start,
    }),
  );
});

// Exact configured or actual same-origin requests. Local Vite development is
// allowed only against a loopback Worker; arbitrary workers.dev origins are
// not trusted (including another application's staging/preview Worker).
const localOrigin = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
function allowedApiOrigin(origin: string, requestUrl: string, configured?: string): boolean {
  if (!origin) return true;
  const target = new URL(requestUrl).origin;
  if (origin === target || origin === configured?.trim().replace(/\/$/, '')) return true;
  return localOrigin.test(target) && localOrigin.test(origin);
}
app.use('/api/*', async (c,next) => {
  const origin=c.req.header('origin') || '';
  if (!allowedApiOrigin(origin,c.req.url,c.env.APP_ORIGIN)) {
    return c.json({ error:'ORIGIN_NOT_ALLOWED',requestId:c.get('requestId') },403);
  }
  await next();
});
app.use(
  '/api/*',
  cors({
    origin: (origin, c) => allowedApiOrigin(origin,c.req.url,c.env.APP_ORIGIN) ? origin : '',
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Refresh-Token'],
  }),
);

// Mount Phase 1 + Phase 2 native Cloudflare Workers + D1 + R2 routes
app.route('/', accountRoutes);
app.route('/', humanDecisionRoutes);
app.route('/', authRoutes);
app.route('/', conversationRoutes);
app.route('/', memoryRoutes);
app.route('/', n8nRoutes);
app.route('/', floodRoutes);
app.route('/', documentRoutes);
app.route('/', geminiEnterpriseRoutes);
app.route('/', geminiEnterpriseA2aRoutes);
app.route('/', pcaStreamRoutes);
app.route('/', workspaceRoutes);
app.route('/', billingRoutes);
app.route('/', adminRoutes);
app.route('/', xEditorialRoutes);

// Crawler SSR for /publication?article=<slug>; normal browser navigation serves SPA
app.get('/publication', async (c) => {
  const ua = (c.req.header('user-agent') || '').toLowerCase();
  const isCrawler = /bot|crawler|spider|facebookexternalhit|twitterbot|slackbot|linkedinbot|discordbot|whatsapp|line/.test(ua);
  if (isCrawler) {
    const ssr = await renderPublicArticleSsrIfPresent(c);
    if (ssr) return ssr;
  }
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw as any) as unknown as Promise<Response>;
  }
  return c.json({ error: 'NOT_FOUND' }, 404);
});

// Explicit JSON 404 for unknown /api/* routes (never fall through to SPA HTML)
app.all('/api/*', (c) => {
  return c.json(
    {
      error: 'NOT_FOUND',
      message: `Endpoint not yet migrated or not found: ${c.req.method} ${c.req.path}`,
      requestId: c.get('requestId'),
    },
    404,
  );
});

// Non-API routes fall back to Cloudflare Static Assets (SPA)
app.all('*', async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw as any) as unknown as Promise<Response>;
  }
  return c.json({ error: 'NOT_FOUND' }, 404);
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      message: 'unhandled_worker_error',
      requestId: c.get('requestId'),
      path: c.req.path,
      error: err instanceof Error ? err.message : String(err),
    }),
  );
  return c.json(
    {
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
      requestId: c.get('requestId'),
    },
    500,
  );
});

export { app };

export default {
  async scheduled(controller: { cron: string }, env: WorkerEnv): Promise<void> {
    if (controller.cron === X_EDITORIAL_CRON) await dispatchXEditorial(env);
    if (env.CONVERSATION_TRASH_ENABLED === 'true' && controller.cron === CONVERSATION_TRASH_CRON) await sweepConversationTrash(env.DB, env.BUCKET);
  },
  fetch(request: Request, env: WorkerEnv, ctx?: WorkerExecutionContext): Promise<Response> | Response {
    return app.fetch(request, env, ctx as any);
  },
};
