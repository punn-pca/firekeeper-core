import { Hono } from 'hono';
import { constantTimeEquals, sha256Hex } from '../lib/crypto';
import { isoNow } from '../lib/db';
import type { WorkerAppEnv } from '../types';

export const geminiEnterpriseRoutes = new Hono<WorkerAppEnv>();

const EPISTEMIC_STATUSES = new Set([
  'FACT', 'EVIDENCE', 'USER_CLAIM', 'MODEL_KNOWLEDGE', 'UNVERIFIED',
  'INFERENCE', 'HYPOTHESIS', 'ESTIMATE', 'SCENARIO', 'UNCERTAINTY',
  'UNKNOWN', 'CONTRADICTION', 'ASSUMPTION', 'CONSTRAINT', 'TRADE_OFF',
  'DECISION_GAP',
]);

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function stringArray(value: unknown, maxItems = 30): boolean {
  return Array.isArray(value) && value.length <= maxItems &&
    value.every((item) => typeof item === 'string' && item.trim().length > 0 && item.length <= 2000);
}

function validPayload(body: any): boolean {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const allowed = ['schemaVersion', 'source', 'workflowId', 'eventId', 'decisionContext', 'analysis'];
  if (Object.keys(body).some((key) => !allowed.includes(key))) return false;
  if (body.schemaVersion !== 'firekeeper.gemini-enterprise.analysis.v1' || body.source !== 'gemini-enterprise') return false;
  if (!clean(body.workflowId, 256) || !clean(body.eventId, 256)) return false;

  const context = body.decisionContext;
  if (!context || typeof context !== 'object' || Array.isArray(context)) return false;
  if (!clean(context.question, 4000) || !clean(context.context, 12000)) return false;
  if (context.constraints !== undefined && !stringArray(context.constraints)) return false;

  const analysis = body.analysis;
  if (!analysis || typeof analysis !== 'object' || Array.isArray(analysis)) return false;
  const fields = ['claims', 'assumptions', 'hypotheses', 'alternatives', 'contradictions', 'risks', 'evidenceGaps', 'recommendedNextChecks'];
  if (Object.keys(analysis).some((key) => !fields.includes(key))) return false;
  if (!Array.isArray(analysis.claims) || analysis.claims.length > 100) return false;

  for (const claim of analysis.claims) {
    if (!claim || typeof claim !== 'object' || Array.isArray(claim)) return false;
    if (Object.keys(claim).some((key) => !['claimId', 'text', 'epistemicStatus', 'sourceUri', 'sourceExcerpt'].includes(key))) return false;
    if (!clean(claim.claimId, 128) || !clean(claim.text, 4000) || !EPISTEMIC_STATUSES.has(claim.epistemicStatus)) return false;
    if (claim.sourceUri !== undefined && claim.sourceUri !== null) {
      try {
        const url = new URL(String(claim.sourceUri));
        if (!['http:', 'https:'].includes(url.protocol)) return false;
      } catch { return false; }
    }
    if (claim.sourceExcerpt !== undefined && claim.sourceExcerpt !== null && typeof claim.sourceExcerpt !== 'string') return false;
  }

  for (const key of ['assumptions', 'hypotheses', 'alternatives', 'contradictions', 'risks', 'evidenceGaps', 'recommendedNextChecks']) {
    if (analysis[key] !== undefined && !stringArray(analysis[key])) return false;
  }
  return true;
}

async function authenticate(c: any): Promise<boolean> {
  const expected = String(c.env.GEMINI_ENTERPRISE_SERVICE_TOKEN || '').trim();
  const authorization = c.req.header('authorization') || '';
  const actual = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  return expected.length > 0 && await constantTimeEquals(actual, expected);
}

geminiEnterpriseRoutes.get('/api/integrations/gemini-enterprise/health', async (c) => {
  if (!(await authenticate(c))) {
    const configured = Boolean(String(c.env.GEMINI_ENTERPRISE_SERVICE_TOKEN || '').trim());
    return c.json({ error: configured ? 'GEMINI_ENTERPRISE_UNAUTHORIZED' : 'GEMINI_ENTERPRISE_NOT_CONFIGURED' }, configured ? 401 : 503);
  }
  const workspaceId = String(c.env.GEMINI_ENTERPRISE_WORKSPACE_ID || '').trim();
  if (!workspaceId) return c.json({ ok: false, integration: 'gemini-enterprise', storage: 'not-configured' }, 503);
  const workspace = await c.env.DB.prepare('SELECT id FROM workspaces WHERE id = ? LIMIT 1').bind(workspaceId).first<{ id: string }>();
  return c.json({ ok: Boolean(workspace), integration: 'gemini-enterprise', storage: workspace ? 'available' : 'workspace-not-found', mode: 'ingestion-only' }, workspace ? 200 : 503);
});

geminiEnterpriseRoutes.post('/api/integrations/gemini-enterprise/analyses', async (c) => {
  if (!(await authenticate(c))) {
    const configured = Boolean(String(c.env.GEMINI_ENTERPRISE_SERVICE_TOKEN || '').trim());
    return c.json({ error: configured ? 'GEMINI_ENTERPRISE_UNAUTHORIZED' : 'GEMINI_ENTERPRISE_NOT_CONFIGURED' }, configured ? 401 : 503);
  }

  const workspaceId = String(c.env.GEMINI_ENTERPRISE_WORKSPACE_ID || '').trim();
  if (!workspaceId) return c.json({ error: 'GEMINI_ENTERPRISE_WORKSPACE_NOT_CONFIGURED' }, 503);

  const body = await c.req.json().catch(() => null);
  if (!validPayload(body)) return c.json({ error: 'INVALID_GEMINI_ENTERPRISE_ANALYSIS' }, 400);
  const serialized = JSON.stringify(body);
  if (serialized.length > 64_000) return c.json({ error: 'GEMINI_ENTERPRISE_PAYLOAD_TOO_LARGE' }, 413);

  const workspace = await c.env.DB.prepare('SELECT owner_id FROM workspaces WHERE id = ? LIMIT 1')
    .bind(workspaceId).first<{ owner_id: string }>();
  if (!workspace) return c.json({ error: 'GEMINI_ENTERPRISE_WORKSPACE_NOT_FOUND' }, 503);

  const id = await sha256Hex(`${workspaceId}:${body.workflowId}:${body.eventId}`);
  const payloadHash = await sha256Hex(serialized);
  const now = isoNow();
  const traceId = `GEMINI-${id.slice(0, 16).toUpperCase()}`;

  try {
    const inserted = await c.env.DB.prepare(
      `INSERT OR IGNORE INTO gemini_enterprise_analyses
       (id, workspace_id, owner_id, workflow_id, event_id, payload_hash, payload_json, status, governance_evaluated, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'RECEIVED_PENDING_GOVERNANCE', 0, ?, ?)`,
    ).bind(id, workspaceId, workspace.owner_id, body.workflowId, body.eventId, payloadHash, serialized, now, now).run();

    const existing = await c.env.DB.prepare(
      'SELECT id, payload_hash, status, governance_evaluated, created_at FROM gemini_enterprise_analyses WHERE id = ? AND workspace_id = ? LIMIT 1',
    ).bind(id, workspaceId).first<{ id: string; payload_hash: string; status: string; governance_evaluated: number; created_at: string }>();

    if (!existing) return c.json({ error: 'GEMINI_ENTERPRISE_STORAGE_WRITE_FAILED' }, 503);
    if (existing.payload_hash !== payloadHash) return c.json({ error: 'GEMINI_ENTERPRISE_EVENT_CONFLICT' }, 409);
    const duplicate = (inserted.meta?.changes ?? 0) === 0;

    return c.json({
      analysisId: id,
      traceId,
      status: existing.status,
      duplicate,
      governanceEvaluated: existing.governance_evaluated === 1,
      executionAuthorized: false,
    }, duplicate ? 200 : 202);
  } catch {
    return c.json({ error: 'GEMINI_ENTERPRISE_STORAGE_WRITE_FAILED' }, 503);
  }
});

geminiEnterpriseRoutes.get('/api/integrations/gemini-enterprise/analyses/:analysisId', async (c) => {
  if (!(await authenticate(c))) {
    const configured = Boolean(String(c.env.GEMINI_ENTERPRISE_SERVICE_TOKEN || '').trim());
    return c.json({ error: configured ? 'GEMINI_ENTERPRISE_UNAUTHORIZED' : 'GEMINI_ENTERPRISE_NOT_CONFIGURED' }, configured ? 401 : 503);
  }
  const workspaceId = String(c.env.GEMINI_ENTERPRISE_WORKSPACE_ID || '').trim();
  const id = clean(c.req.param('analysisId'), 64);
  if (!workspaceId) return c.json({ error: 'GEMINI_ENTERPRISE_WORKSPACE_NOT_CONFIGURED' }, 503);
  if (!/^[a-f0-9]{64}$/.test(id)) return c.json({ error: 'INVALID_ANALYSIS_ID' }, 400);

  const row = await c.env.DB.prepare(
    'SELECT id, status, governance_evaluated, created_at FROM gemini_enterprise_analyses WHERE id = ? AND workspace_id = ? LIMIT 1',
  ).bind(id, workspaceId).first<{ id: string; status: string; governance_evaluated: number; created_at: string }>();
  if (!row) return c.json({ error: 'GEMINI_ENTERPRISE_ANALYSIS_NOT_FOUND' }, 404);
  return c.json({
    analysisId: row.id,
    traceId: `GEMINI-${row.id.slice(0, 16).toUpperCase()}`,
    status: row.status,
    governanceEvaluated: row.governance_evaluated === 1,
    executionAuthorized: false,
    createdAt: row.created_at,
  });
});
