import { Hono } from 'hono';
import { sha256Hex } from '../lib/crypto';
import { isoNow } from '../lib/db';
import { executePcaAnalysis, PcaExecutionError, resolveWorkspaceExecutionPrincipal, type PcaExecutionPrincipal } from '../services/pcaExecutionService';
import type { WorkerAppEnv } from '../types';

export const geminiEnterpriseA2aRoutes = new Hono<WorkerAppEnv>();

type GoogleTokenInfo = {
  aud?: string;
  azp?: string;
  sub?: string;
  exp?: string | number;
  scope?: string;
};

async function authenticateGoogleOAuth(c: any): Promise<{ sub: string } | null> {
  const clientId = String(c.env.GEMINI_ENTERPRISE_OAUTH_CLIENT_ID || '').trim();
  const allowedSubject = String(c.env.GEMINI_ENTERPRISE_OAUTH_SUBJECT || '').trim();
  const requiredScopes = String(c.env.GEMINI_ENTERPRISE_OAUTH_REQUIRED_SCOPES || '')
    .split(/\s+/).filter(Boolean);
  const authorization = c.req.header('authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';

  // Fail closed until the OAuth client and least-privilege scopes are configured.
  if (!clientId || !allowedSubject || requiredScopes.length === 0 || !token || token.length > 8192) return null;

  try {
    const tokenInfoUrl = new URL('https://oauth2.googleapis.com/tokeninfo');
    tokenInfoUrl.searchParams.set('access_token', token);
    const response = await fetch(tokenInfoUrl.toString(), { method: 'GET' });
    if (!response.ok) return null;
    const info = await response.json() as GoogleTokenInfo;
    const expiresAt = Number(info.exp || 0);
    const grantedScopes = new Set(String(info.scope || '').split(/\s+/).filter(Boolean));
    if (
      !info.sub ||
      info.sub !== allowedSubject ||
      info.aud !== clientId ||
      (info.azp !== undefined && info.azp !== clientId) ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= Math.floor(Date.now() / 1000) ||
      !requiredScopes.every((scope) => grantedScopes.has(scope))
    ) return null;
    return { sub: info.sub };
  } catch {
    return null;
  }
}

function a2aError(code: string, message: string, status: 400 | 401 | 403 | 409 | 413 | 429 | 501 | 503) {
  return Response.json({ error: { code, message } }, { status });
}

geminiEnterpriseA2aRoutes.get('/api/integrations/gemini-enterprise/a2a/v1/card', (c) => {
  const baseUrl = String(c.env.GEMINI_ENTERPRISE_A2A_BASE_URL || '').trim()
    || new URL('/api/integrations/gemini-enterprise/a2a', c.req.url).toString();
  return c.json({
    protocolVersion: '0.3.0',
    name: 'FIRE KEEPER Governance Agent',
    description: 'Runs advisory-only PUNN PCA analysis with evidence context, taxonomy standardization, and an auditable partial runtime trace. Human decision authority is preserved.',
    url: baseUrl.replace(/\/$/, ''),
    version: '0.1.0',
    capabilities: {},
    defaultInputModes: ['text'],
    defaultOutputModes: ['text'],
    preferredTransport: 'HTTP+JSON',
    skills: [{
      id: 'governance-intake',
      name: 'Governance Intake',
      description: 'Executes a synchronous advisory PUNN PCA analysis and returns its standardized result after audit persistence. Never approves decisions or performs external actions.',
      tags: ['governance', 'evidence', 'decision-support'],
      examples: ['Review the evidence gaps and risks in this decision.'],
    }],
  });
});


geminiEnterpriseA2aRoutes.post('/api/integrations/gemini-enterprise/a2a/v1/message:stream', async () => {
  return a2aError('UNIMPLEMENTED', 'A2A streaming is not available yet. Use message:send for synchronous intake.', 501);
});

geminiEnterpriseA2aRoutes.post('/api/integrations/gemini-enterprise/a2a/v1/message:send', async (c) => {
  const googlePrincipal = await authenticateGoogleOAuth(c);
  if (!googlePrincipal) return a2aError('UNAUTHENTICATED', 'A valid configured Google OAuth access token is required.', 401);

  const workspaceId = String(c.env.GEMINI_ENTERPRISE_WORKSPACE_ID || '').trim();
  if (!workspaceId) return a2aError('SERVICE_UNAVAILABLE', 'Governance workspace is not configured.', 503);

  const raw = await c.req.text();
  if (raw.length > 32_000) return a2aError('PAYLOAD_TOO_LARGE', 'A2A message exceeds the 32 KB limit.', 413);
  let body: any;
  try { body = JSON.parse(raw); } catch { return a2aError('INVALID_ARGUMENT', 'Request body must be valid JSON.', 400); }

  if (body?.configuration?.blocking === false || typeof body?.taskId === 'string') {
    return a2aError('UNIMPLEMENTED', 'Asynchronous A2A task lifecycle is not available yet. Send a synchronous message without taskId.', 501);
  }

  const message = body?.message;
  if (
    !message || typeof message !== 'object' || Array.isArray(message) ||
    message.role !== 'ROLE_USER' ||
    typeof message.messageId !== 'string' || !message.messageId.trim() || message.messageId.length > 256 ||
    !Array.isArray(message.content) || message.content.length < 1 || message.content.length > 10 ||
    message.content.some((part: any) => !part || typeof part.text !== 'string' || !part.text.trim() || part.text.length > 8000)
  ) return a2aError('INVALID_ARGUMENT', 'Expected A2A v0.3 HTTP+JSON message with ROLE_USER, content[].text, and unique messageId.', 400);

  const question = message.content.map((part: any) => part.text.trim()).join('\n').slice(0, 12000);
  const workflowId = typeof message.contextId === 'string' && message.contextId.trim()
    ? message.contextId.trim().slice(0, 256)
    : 'gemini-enterprise-a2a';
  const eventId = message.messageId.trim();
  const workspace = await c.env.DB.prepare('SELECT owner_id FROM workspaces WHERE id = ? LIMIT 1')
    .bind(workspaceId).first<{ owner_id: string }>();
  if (!workspace?.owner_id) return a2aError('SERVICE_UNAVAILABLE', 'Configured governance workspace was not found or has no owner.', 503);

  // The configured Google subject is bound to this one server-configured Workspace.
  // Resolve its owner from D1; never accept a FIRE KEEPER user ID or role from A2A input.
  let executionPrincipal: PcaExecutionPrincipal;
  try {
    executionPrincipal = await resolveWorkspaceExecutionPrincipal(c.env, workspace.owner_id);
  } catch {
    return a2aError('SERVICE_UNAVAILABLE', 'Configured governance workspace owner is not a valid FIRE KEEPER account.', 503);
  }

  const payload = {
    schemaVersion: 'firekeeper.gemini-enterprise.analysis.v1',
    source: 'gemini-enterprise',
    workflowId,
    eventId,
    decisionContext: { question, context: 'Received through Gemini Enterprise A2A v0.3. Classified as externally supplied user input; not independently verified.', constraints: ['Advisory only', 'No autonomous approval or execution'] },
    analysis: { claims: [], assumptions: [], hypotheses: [], alternatives: [], contradictions: [], risks: [], evidenceGaps: ['PCA governance evaluation has not yet run.'], recommendedNextChecks: ['Run the PUNN PCA governance evaluation before presenting an assessment.'] },
  };
  const serialized = JSON.stringify(payload);
  const id = await sha256Hex(`${workspaceId}:${workflowId}:${eventId}`);
  const payloadHash = await sha256Hex(serialized);
  const now = isoNow();

  try {
    const inserted = await c.env.DB.prepare(
      `INSERT OR IGNORE INTO gemini_enterprise_analyses
       (id, workspace_id, owner_id, workflow_id, event_id, payload_hash, payload_json, status, governance_evaluated, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'RECEIVED_PENDING_GOVERNANCE', 0, ?, ?)`,
    ).bind(id, workspaceId, workspace.owner_id, workflowId, eventId, payloadHash, serialized, now, now).run();
    const existing = await c.env.DB.prepare(
      'SELECT id, payload_hash, payload_json, status FROM gemini_enterprise_analyses WHERE id = ? AND workspace_id = ? LIMIT 1',
    ).bind(id, workspaceId).first<{ id: string; payload_hash: string; payload_json: string; status: string }>();
    if (!existing) return a2aError('SERVICE_UNAVAILABLE', 'Could not persist the governance request.', 503);
    if (existing.payload_hash !== payloadHash) return a2aError('INVALID_ARGUMENT', 'A messageId was replayed with a different payload.', 400);

    const contextId = typeof message.contextId === 'string' && message.contextId.trim()
      ? message.contextId.trim()
      : `fk-${id.slice(0, 24)}`;
    const duplicate = (inserted.meta?.changes ?? 0) === 0;

    if (duplicate) {
      let stored: any = {};
      try { stored = JSON.parse(existing.payload_json || '{}'); } catch { stored = {}; }
      const priorResult = stored?.result;
      const reply = priorResult?.response
        ? priorResult.response
        : existing.status === 'FAILED'
          ? 'This A2A request previously failed during PCA execution. Submit a new messageId to create a new governed request.'
          : 'This A2A message was already received and is being processed or awaiting retry review.';
      return c.json({
        message: {
          contextId,
          messageId: crypto.randomUUID(),
          role: 'ROLE_AGENT',
          content: [{ text: reply }],
          metadata: {
            analysisId: id,
            traceId: priorResult?.traceId || `GEMINI-${id.slice(0, 16).toUpperCase()}`,
            governanceStatus: existing.status,
            governanceEvaluated: existing.status === 'GOVERNANCE_COMPLETED',
            executionAuthorized: false,
            duplicate: true,
            ...(priorResult ? {
              executionId: priorResult.executionId,
              provider: priorResult.provider,
              model: priorResult.model,
              auditPersistenceStatus: priorResult.auditPersistenceStatus,
              humanApprovalStatus: priorResult.humanAgency?.approvalStatus,
              decisionAuthority: priorResult.humanAgency?.decisionAuthority,
              pcaState: priorResult.pcaState,
            } : {}),
          },
        },
      });
    }

    const analysisRequestId = `gemini-${id.slice(0, 48)}`;
    try {
      const result = await executePcaAnalysis({
        env: c.env,
        principal: executionPrincipal,
        question,
        analysisRequestId,
        source: 'gemini-enterprise-a2a',
      });
      const storedPayload = JSON.stringify({ ...payload, result });
      const completionUpdate = await c.env.DB.prepare(
        `UPDATE gemini_enterprise_analyses
         SET payload_json = ?, status = 'GOVERNANCE_COMPLETED', governance_evaluated = 1, updated_at = ?
         WHERE id = ? AND workspace_id = ? AND status = 'RECEIVED_PENDING_GOVERNANCE'`,
      ).bind(storedPayload, isoNow(), id, workspaceId).run();
      if ((completionUpdate.meta?.changes ?? 0) !== 1) {
        return a2aError('SERVICE_UNAVAILABLE', 'PCA completed, but the result could not be committed to the A2A analysis record.', 503);
      }

      return c.json({
        message: {
          contextId,
          messageId: crypto.randomUUID(),
          role: 'ROLE_AGENT',
          content: [{ text: result.response }],
          metadata: {
            analysisId: id,
            executionId: result.executionId,
            traceId: result.traceId,
            governanceStatus: 'GOVERNANCE_COMPLETED',
            governanceEvaluated: true,
            executionAuthorized: false,
            provider: result.provider,
            model: result.model,
            modelStandard: result.modelStandard,
            auditPersistenceStatus: result.auditPersistenceStatus,
            humanApprovalStatus: result.humanAgency.approvalStatus,
            decisionAuthority: result.humanAgency.decisionAuthority,
            pcaState: result.pcaState,
          },
        },
      });
    } catch (error) {
      await c.env.DB.prepare(
        `UPDATE gemini_enterprise_analyses
         SET status = 'FAILED', updated_at = ?
         WHERE id = ? AND workspace_id = ? AND status = 'RECEIVED_PENDING_GOVERNANCE'`,
      ).bind(isoNow(), id, workspaceId).run().catch(() => {});
      if (error instanceof PcaExecutionError) {
        return a2aError(error.code, error.message, error.status);
      }
      return a2aError('GOVERNANCE_EXECUTION_FAILED', 'PCA execution failed. No approval or external action was performed.', 503);
    }
  } catch {
    return a2aError('SERVICE_UNAVAILABLE', 'Governance request storage is unavailable.', 503);
  }
});
