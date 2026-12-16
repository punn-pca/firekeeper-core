import crypto from 'crypto';
import type { Express, Request, Response } from 'express';

type RegisterOptions = {
  adminDb: any;
  firestoreAvailable: () => boolean;
};

const EPISTEMIC_STATUSES = new Set([
  'FACT', 'EVIDENCE', 'USER_CLAIM', 'MODEL_KNOWLEDGE', 'UNVERIFIED',
  'INFERENCE', 'HYPOTHESIS', 'ESTIMATE', 'SCENARIO', 'UNCERTAINTY',
  'UNKNOWN', 'CONTRADICTION', 'ASSUMPTION', 'CONSTRAINT', 'TRADE_OFF',
  'DECISION_GAP'
]);

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function tokenFrom(req: Request): string {
  const value = String(req.headers.authorization || '');
  return value.startsWith('Bearer ') ? value.slice(7).trim() : '';
}

function safeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function isStringArray(value: unknown, maxItems = 30): value is string[] {
  return Array.isArray(value) && value.length <= maxItems &&
    value.every((item) => typeof item === 'string' && item.trim().length > 0 && item.length <= 2000);
}

function validAnalysis(body: any): boolean {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const allowed = ['schemaVersion', 'source', 'workflowId', 'eventId', 'decisionContext', 'analysis'];
  if (Object.keys(body).some((key) => !allowed.includes(key))) return false;
  if (body.schemaVersion !== 'firekeeper.gemini-enterprise.analysis.v1' || body.source !== 'gemini-enterprise') return false;
  if (!clean(body.workflowId, 256) || !clean(body.eventId, 256)) return false;
  const context = body.decisionContext;
  if (!context || typeof context !== 'object' || Array.isArray(context)) return false;
  if (!clean(context.question, 4000) || !clean(context.context, 12000)) return false;
  if (context.constraints !== undefined && !isStringArray(context.constraints)) return false;
  const analysis = body.analysis;
  if (!analysis || typeof analysis !== 'object' || Array.isArray(analysis)) return false;
  const allowedAnalysis = ['claims', 'assumptions', 'hypotheses', 'alternatives', 'contradictions', 'risks', 'evidenceGaps', 'recommendedNextChecks'];
  if (Object.keys(analysis).some((key) => !allowedAnalysis.includes(key))) return false;
  if (!Array.isArray(analysis.claims) || analysis.claims.length > 100) return false;
  for (const claim of analysis.claims) {
    if (!claim || typeof claim !== 'object' || Array.isArray(claim)) return false;
    if (Object.keys(claim).some((key) => !['claimId', 'text', 'epistemicStatus', 'sourceUri', 'sourceExcerpt'].includes(key))) return false;
    if (!clean(claim.claimId, 128) || !clean(claim.text, 4000) || !EPISTEMIC_STATUSES.has(claim.epistemicStatus)) return false;
    if (claim.sourceUri !== undefined && claim.sourceUri !== null) {
      try { const url = new URL(String(claim.sourceUri)); if (!['http:', 'https:'].includes(url.protocol)) return false; }
      catch { return false; }
    }
    if (claim.sourceExcerpt !== undefined && claim.sourceExcerpt !== null && typeof claim.sourceExcerpt !== 'string') return false;
  }
  for (const key of ['assumptions', 'hypotheses', 'alternatives', 'contradictions', 'risks', 'evidenceGaps', 'recommendedNextChecks']) {
    if (analysis[key] !== undefined && !isStringArray(analysis[key])) return false;
  }
  return true;
}

export function registerGeminiEnterpriseGateway(app: Express, options: RegisterOptions): void {
  const { adminDb, firestoreAvailable } = options;
  const storageReady = () => Boolean(adminDb && firestoreAvailable());
  const collection = () => adminDb.collection('gemini_enterprise_analyses');

  app.get('/api/integrations/gemini-enterprise/health', (req, res) => {
    const expected = String(process.env.GEMINI_ENTERPRISE_SERVICE_TOKEN || '').trim();
    if (!expected) return res.status(503).json({ error: 'GEMINI_ENTERPRISE_INTEGRATION_NOT_CONFIGURED' });
    if (!safeEqual(tokenFrom(req), expected)) return res.status(401).json({ error: 'GEMINI_ENTERPRISE_UNAUTHORIZED' });
    return res.json({ ok: true, integration: 'gemini-enterprise', storage: storageReady() ? 'available' : 'unavailable', mode: 'ingestion-only' });
  });

  app.post('/api/integrations/gemini-enterprise/analyses', async (req, res) => {
    const expected = String(process.env.GEMINI_ENTERPRISE_SERVICE_TOKEN || '').trim();
    if (!expected) return res.status(503).json({ error: 'GEMINI_ENTERPRISE_INTEGRATION_NOT_CONFIGURED' });
    if (!safeEqual(tokenFrom(req), expected)) return res.status(401).json({ error: 'GEMINI_ENTERPRISE_UNAUTHORIZED' });
    if (!storageReady()) return res.status(503).json({ error: 'GEMINI_ENTERPRISE_STORAGE_UNAVAILABLE' });
    if (!validAnalysis(req.body)) return res.status(400).json({ error: 'INVALID_GEMINI_ENTERPRISE_ANALYSIS' });

    const ownerUid = clean(process.env.GEMINI_ENTERPRISE_OWNER_UID, 256);
    if (!ownerUid) return res.status(503).json({ error: 'GEMINI_ENTERPRISE_OWNER_NOT_CONFIGURED' });

    const workflowId = clean(req.body.workflowId, 256);
    const eventId = clean(req.body.eventId, 256);
    const id = crypto.createHash('sha256').update(workflowId + ':' + eventId).digest('hex');
    const ref = collection().doc(id);
    const now = new Date().toISOString();

    try {
      const result = await adminDb.runTransaction(async (tx: any) => {
        const existing = await tx.get(ref);
        if (existing.exists) return { duplicate: true, data: existing.data() || {} };
        const record = {
          id,
          traceId: 'GEMINI-' + id.slice(0, 16).toUpperCase(),
          source: 'gemini-enterprise',
          ownerUid,
          workflowId,
          eventId,
          schemaVersion: req.body.schemaVersion,
          decisionContext: req.body.decisionContext,
          analysis: req.body.analysis,
          status: 'RECEIVED_PENDING_GOVERNANCE',
          governanceEvaluated: false,
          verified: false,
          approved: false,
          executionAuthorized: false,
          createdAt: now,
          updatedAt: now
        };
        tx.set(ref, record);
        return { duplicate: false, data: record };
      });
      return res.status(result.duplicate ? 200 : 202).json({
        analysisId: id,
        traceId: result.data.traceId,
        status: result.data.status,
        duplicate: result.duplicate,
        governanceEvaluated: false,
        executionAuthorized: false
      });
    } catch {
      return res.status(503).json({ error: 'GEMINI_ENTERPRISE_STORAGE_WRITE_FAILED' });
    }
  });

  app.get('/api/integrations/gemini-enterprise/analyses/:analysisId', async (req, res) => {
    const expected = String(process.env.GEMINI_ENTERPRISE_SERVICE_TOKEN || '').trim();
    if (!expected) return res.status(503).json({ error: 'GEMINI_ENTERPRISE_INTEGRATION_NOT_CONFIGURED' });
    if (!safeEqual(tokenFrom(req), expected)) return res.status(401).json({ error: 'GEMINI_ENTERPRISE_UNAUTHORIZED' });
    if (!storageReady()) return res.status(503).json({ error: 'GEMINI_ENTERPRISE_STORAGE_UNAVAILABLE' });
    const id = clean(req.params.analysisId, 128);
    if (!/^[a-f0-9]{64}$/.test(id)) return res.status(400).json({ error: 'INVALID_ANALYSIS_ID' });
    const snap = await collection().doc(id).get();
    if (!snap.exists || snap.data()?.ownerUid !== clean(process.env.GEMINI_ENTERPRISE_OWNER_UID, 256)) {
      return res.status(404).json({ error: 'GEMINI_ENTERPRISE_ANALYSIS_NOT_FOUND' });
    }
    const data = snap.data() || {};
    return res.json({
      analysisId: id,
      traceId: data.traceId,
      status: data.status,
      governanceEvaluated: data.governanceEvaluated === true,
      executionAuthorized: false,
      createdAt: data.createdAt
    });
  });
}
