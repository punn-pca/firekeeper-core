import type { WorkerEnv } from '../types';
import { refreshXEditorial, xConnection, xIdentity, xOAuthConfigured } from './xEditorialOAuth';

// The first pilot deliberately allows only the three reviewed, text-only posts.
export const X_EDITORIAL_CRON = '*/15 * * * *';
export const X_EDITORIAL_DRAFTS = [
  { id: 'sacred-flame-preface', chapter: 'คำนำ', text: 'ผมไม่ได้เขียนเรื่องพระเจ้าเพราะมีคำตอบสำเร็จรูป ผมเขียนเพราะยิ่งอยู่กับคำถามนานเท่าไร สิ่งที่เคยคิดว่าต้องเลือกข้าง อย่างความเชื่อกับวิทยาศาสตร์ กลับเริ่มคุยกันได้' },
  { id: 'sacred-flame-02', chapter: 'บทที่ 2: พระเจ้าและ Free Will', text: 'ถ้าพระเจ้ารู้ล่วงหน้าว่าเราจะเลือกอะไร การเลือกนั้นยังเป็นของเราไหม? ผมชวนแยกสองเรื่องนี้ออกจากกันก่อน: การรู้ว่าอีกคนจะเลือกอะไร กับการเป็นคนเลือกแทนเขา' },
  { id: 'sacred-flame-03', chapter: 'บทที่ 3: Covenant และ Flame Equation', text: 'บางขอบเขตไม่ได้มีไว้ดับไฟ แต่มีไว้ให้ไฟส่งความอบอุ่นได้โดยไม่เผาทั้งบ้าน ผมมองพันธสัญญาแบบนั้น: ไม่ใช่แค่ข้อห้าม แต่เป็นพื้นที่ที่เราฝึกใช้เสรีภาพโดยรับผิดชอบต่อคนข้าง ๆ' },
] as const;
const X_ID = /^[0-9]{1,20}$/;

type Draft = typeof X_EDITORIAL_DRAFTS[number];
type Job = { id: string; body: string; target_user_id: string };
export function xEditorialLive(env: WorkerEnv) {
  return env.DEPLOYMENT_ENV === 'production' && env.X_POST_LIVE_ENABLED === 'true' && xOAuthConfigured(env);
}

export async function queueXEditorialDraft(env: WorkerEnv, draft: Draft, runAt: number, actor: string, now = Date.now()) {
  const target = (await xConnection(env))?.user_id;
  if (!target || !Number.isSafeInteger(runAt) || runAt <= now || runAt - now > 14 * 86_400_000) return false;
  const result = await env.DB.prepare(
    "INSERT INTO x_editorial_queue (id, body, source_chapter, run_at, updated_at, approved_by, target_user_id, dispatch_authorized, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued') ON CONFLICT(id) DO UPDATE SET run_at = excluded.run_at, updated_at = excluded.updated_at, approved_by = excluded.approved_by, target_user_id = excluded.target_user_id, dispatch_authorized = excluded.dispatch_authorized, state = 'queued', outcome = NULL WHERE x_editorial_queue.state = 'cancelled' AND NOT EXISTS (SELECT 1 FROM x_editorial_queue slot WHERE slot.run_at = excluded.run_at AND slot.id <> excluded.id) ON CONFLICT DO NOTHING",
  ).bind(draft.id, draft.text, draft.chapter, runAt, now, actor, target, xEditorialLive(env) ? 1 : 0).run();
  return result.meta.changes === 1;
}

export async function dispatchXEditorial(env: WorkerEnv, http = fetch, now = Date.now()) {
  // No outbound request when in dry run, Staging, disabled, or missing credentials.
  if (!xEditorialLive(env)) return;
  const connection = await xConnection(env);
  if (!connection) return;
  const target = connection.user_id;
  const job = await env.DB.prepare(
    "UPDATE x_editorial_queue SET state = 'sending', updated_at = ? WHERE id = (SELECT id FROM x_editorial_queue WHERE state = 'queued' AND dispatch_authorized = 1 AND target_user_id = ? AND run_at BETWEEN ? AND ? ORDER BY run_at, id LIMIT 1) AND state = 'queued' RETURNING id, body, target_user_id",
  ).bind(now, target, now - 15 * 60_000 + 1, now).first<Job>();
  if (!job) return;
  const finish = (state: 'posted' | 'attention', outcome: string, remoteId: string | null = null) =>
    env.DB.prepare("UPDATE x_editorial_queue SET state = ?, outcome = ?, remote_id = ?, updated_at = ? WHERE id = ? AND state = 'sending'")
      .bind(state, outcome, remoteId, Date.now(), job.id).run();

  let outcome = 'delivery_unconfirmed';
  let remoteId: string | null = null;
  try {
    const token = await refreshXEditorial(env, connection, http);
    const identity = await xIdentity(http, token);
    if (identity.id !== job.target_user_id || (await xConnection(env))?.generation !== connection.generation) outcome = 'account_mismatch';
    else {
      const headers = { Authorization: 'Bearer ' + token };
      const result = await http('https://api.x.com/2/tweets', {
        redirect: 'error', signal: AbortSignal.timeout(8000), method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': job.id },
        body: JSON.stringify({ text: job.body }),
      });
      if (!result.ok) outcome = 'post_http_' + result.status;
      else {
        const id = (await result.json() as { data?: { id?: string } })?.data?.id;
        if (typeof id === 'string' && X_ID.test(id)) { remoteId = id; outcome = 'posted'; }
      }
    }
  } catch (err) {
    if (err instanceof Error && /^(account_mismatch|(?:oauth|identity)_http_\d{3}|x_connection_changed)$/.test(err.message)) outcome = err.message;
    // An ambiguous response is never retried automatically. A crash likewise
    // leaves the sending row locked for manual reconciliation, not resent.
  }
  await finish(remoteId ? 'posted' : 'attention', outcome, remoteId);
}
