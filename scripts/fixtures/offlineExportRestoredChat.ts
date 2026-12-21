import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlan } from '../../src/config/plans';
import type { ConversationTurn, PCAState } from '../../src/types';
import { sanitizeConversationForFirestore } from '../../src/utils/auditSanitizer';
import { resolveAuditRetentionDays } from '../../worker/lib/auditRetention';
import { sha256Hex } from '../../worker/lib/crypto';
import { conversationRoutes } from '../../worker/routes/conversations';
import { humanDecisionRoutes } from '../../worker/routes/humanDecisions';

export async function createRestoredExportFixture() {
  const sqlite = new DatabaseSync(':memory:');
  for (const migration of ['0001_init', '0013_conversation_trash']) {
    sqlite.exec(readFileSync(new URL(`../../migrations/${migration}.sql`, import.meta.url), 'utf8'));
  }
  const db = {
    prepare(sql: string) {
      const statement = sqlite.prepare(sql);
      return {
        bind(...args: SQLInputValue[]) {
          return {
            async first() { return statement.get(...args) ?? null; },
            async all() { return { results: statement.all(...args) }; },
            async run() { return { meta: { changes: statement.run(...args).changes } }; },
          };
        },
      };
    },
  } as unknown as D1Database;

  const day = 86_400_000;
  const now = Date.now();
  const iso = (value: number) => new Date(value).toISOString();
  const user = { uid: 'export-fixture-owner', email: 'owner@example.test', displayName: 'Export Fixture', role: 'user', planId: 'free', isGuest: false };
  const token = 'synthetic-export-conversation-session';
  const title = 'แชทตัวอย่างที่กู้คืน';
  const conversationId = 'session-' + crypto.randomUUID();
  const chatPath = '/api/conversations/' + conversationId;
  const plan = getPlan(user.planId);
  const auditRetention = resolveAuditRetentionDays(plan, false);
  assert.equal(auditRetention, 7);
  sqlite.prepare(`INSERT INTO users (id,email,display_name,password_hash,password_salt,role,plan_id,created_at,updated_at)
    VALUES (?, ?, ?, 'synthetic', 'synthetic', 'user', 'free', ?, ?)`)
    .run(user.uid, user.email, user.displayName, iso(now - 9 * day), iso(now));
  sqlite.prepare(`INSERT INTO sessions (token_hash,user_id,email,is_guest,expires_at,created_at)
    VALUES (?, ?, ?, 0, ?, ?)`)
    .run(await sha256Hex(token), user.uid, user.email, now + day, iso(now));

  const makePair = async (id: string, age: number, question: string, answer: string, stage: string) => {
    const timestamp = iso(now - age * day);
    const expiresAt = iso(now - (age - auditRetention) * day);
    const responseHash = await sha256Hex(answer);
    const pca = {
      trace_scope: 'CLOUDFLARE_WORKER_EXECUTED_STEPS',
      llm_model: 'fixture-model', execution_time_ms: 246,
      published_response_sha256: responseHash,
      trace: [{ stage, status: 'COMPLETED', start_time_ms: 100, end_time_ms: 125, duration_ms: 25,
        output: { internal: 'NOT-EXPORTED-AUDIT-PAYLOAD' } }],
      publication_sources: [{ id: 'E-1', source: 'Fixture public source', sourceUrl: 'https://example.org/fixture', content: 'Public fixture excerpt' }],
      claim_evidence_matrix: [{ claim_id: 'C-1', claim_text: `Claim for ${id}`, status: 'UNVERIFIED', evidence_links: [{ evidence_id: 'E-1' }] }],
    };
    const payload = JSON.stringify(pca);
    const auditHash = await sha256Hex(`GENESIS|${id}|${user.uid}|${timestamp}|${payload}`);
    sqlite.prepare(`INSERT INTO pca_audit_logs (id,user_id,execution_id,trace_id,model,governance_status,integrity_hash,prev_hash,payload_json,created_at,expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, user.uid, id, 'fixture-trace', 'fixture-model', 'ADVISORY_COMPLETED', auditHash, 'GENESIS', payload, timestamp, expiresAt);
    const turns: ConversationTurn[] = [
      { id: `${id}-prompt`, role: 'user', content: question, timestamp },
      { id: `${id}-answer`, role: 'assistant', content: answer, timestamp,
        pcaState: { ...pca, execution_id: id, integrity_hash: auditHash } as unknown as PCAState },
    ];
    return { id, turns, timestamp, expiresAt, question, answer, stage, auditHash, responseHash };
  };

  const expired = await makePair('EXPORT-DAY-EIGHT', 8, 'คำถามวันที่แปด', 'คำตอบวันที่แปด', 'DAY-EIGHT-EXPIRED-TRACE');
  const retained = await makePair('EXPORT-UNEXPIRED', 2, 'คำถามที่ยังมีบันทึก', 'คำตอบที่ยังมีบันทึก', 'RETAINED-SIBLING-TRACE');
  const appEnv = { DB: db, CONVERSATION_TRASH_ENABLED: 'true', CONVERSATION_RETENTION_DAYS: '30' };
  const expiresAt = iso(now + 28 * day);
  const persisted = sanitizeConversationForFirestore({ turns: [...expired.turns, ...retained.turns] }).turns as ConversationTurn[];
  assert.equal(persisted[1].pcaState?.trace, undefined, 'real frontend storage saves the historic turn without its runtime stages');
  assert.equal(persisted[3].pcaState?.publication_sources, undefined);
  assert.equal((persisted[1].pcaState as (PCAState & { integrity_hash?: string }) | undefined)?.integrity_hash, expired.auditHash);
  sqlite.prepare(`INSERT INTO conversations (id,user_id,title,turns_json,created_at,updated_at,expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(conversationId, user.uid, title, JSON.stringify(persisted), expired.timestamp, retained.timestamp, expiresAt);

  const traceReads: Array<{ id: string; status: number }> = [];
  const request: typeof fetch = async (input, init) => {
    const pathname = new URL(input instanceof Request ? input.url : String(input), 'https://example.test');
    const headers = new Headers(init?.headers);
    if (!headers.has('authorization')) headers.set('authorization', 'Bearer ' + token);
    const requestInit = { ...init, headers };
    if (pathname.pathname.startsWith('/api/audit/')) {
      const response = await humanDecisionRoutes.request(pathname.pathname + pathname.search, requestInit, appEnv);
      if (pathname.pathname.endsWith('/turn-trace')) traceReads.push({ id: pathname.pathname.split('/')[3], status: response.status });
      return response;
    }
    if (pathname.pathname.startsWith('/api/conversations')) {
      return conversationRoutes.request(pathname.pathname + pathname.search, requestInit, appEnv);
    }
    return Response.json({ error: 'FIXTURE_ROUTE_NOT_IMPLEMENTED' }, { status: 404 });
  };

  assert.equal((await request(chatPath + '/trash', { method: 'POST' })).status, 200);
  assert.equal((await request(chatPath + '/export')).status, 404);
  return { title, user, token, conversationId, chatPath, expiresAt, expired, retained, traceReads, request, close: () => sqlite.close() };
}
