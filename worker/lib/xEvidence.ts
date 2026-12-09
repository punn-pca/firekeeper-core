export interface XWorkerEvidence {
  id: string;
  source: string;
  content: string;
  sourceUrl: string;
  publishedAt?: string;
  evidenceStatus: 'UNVERIFIED';
}
export type XConnectionStatus = 'CONNECTED' | 'DISABLED' | 'NOT_CONFIGURED' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'RATE_LIMITED' | 'ERROR';
export interface XConnectionResult {
  status: XConnectionStatus;
  ok: boolean;
  enabled: boolean;
  httpStatus?: number;
  message: string;
}
type XEnv = { X_BEARER_TOKEN?: string; X_EVIDENCE_ENABLED?: string };
type XTweet = { id?: string; text?: string; author_id?: string; created_at?: string };
type XUser = { id?: string; username?: string };
const API = 'https://api.x.com/2';

function isXRelevant(query: string): boolean {
  return /(^|\\s)x(\\s|$)|twitter|ทวิต(?:เตอร์)?|โซเชียล|social\\s+media|กระแส|คนพูดถึง|พูดถึงอะไร|ล่าสุด|ข่าวล่าสุด|วันนี้|ตอนนี้|current|latest|breaking|trending/i.test(query);
}
function toSearchQuery(query: string): string {
  return query.replace(/https?:\\/\\/\\S+/g, ' ').replace(/\\s+/g, ' ').trim().slice(0, 400);
}
function mapStatus(status: number): XConnectionResult {
  if (status === 401) return { status: 'UNAUTHORIZED', ok: false, enabled: true, httpStatus: status, message: 'X ปฏิเสธ Bearer Token' };
  if (status === 403) return { status: 'FORBIDDEN', ok: false, enabled: true, httpStatus: status, message: 'แอปหรือแพ็กเกจ X ไม่มีสิทธิ์ Recent Search' };
  if (status === 429) return { status: 'RATE_LIMITED', ok: false, enabled: true, httpStatus: status, message: 'โควต้าหรืออัตราการเรียก X API เต็ม' };
  return { status: 'ERROR', ok: false, enabled: true, httpStatus: status, message: `X API ตอบกลับ HTTP ${status}` };
}
function enabled(env: XEnv): boolean { return env.X_EVIDENCE_ENABLED !== 'false'; }

export async function searchXEvidence(env: XEnv, query: string): Promise<{ enabled: boolean; evidence: XWorkerEvidence[]; error?: string }> {
  const token = env.X_BEARER_TOKEN?.trim();
  if (!enabled(env) || !token || !isXRelevant(query)) return { enabled: enabled(env) && Boolean(token), evidence: [] };
  const searchQuery = toSearchQuery(query);
  if (!searchQuery) return { enabled: true, evidence: [] };
  const params = new URLSearchParams({
    query: searchQuery,
    max_results: '10',
    'tweet.fields': 'id,text,author_id,created_at',
    expansions: 'author_id',
    'user.fields': 'id,username',
  });
  try {
    const response = await fetch(`${API}/tweets/search/recent?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { enabled: true, evidence: [], error: mapStatus(response.status).status };
    const payload = await response.json() as { data?: XTweet[]; includes?: { users?: XUser[] } };
    const users = new Map((payload.includes?.users || []).filter(u => u.id).map(u => [String(u.id), u.username || '']));
    const evidence = (payload.data || []).filter(t => t.id && t.text).map(t => {
      const username = users.get(String(t.author_id || ''));
      const sourceUrl = username
        ? `https://x.com/${encodeURIComponent(username)}/status/${encodeURIComponent(String(t.id))}`
        : `https://x.com/i/web/status/${encodeURIComponent(String(t.id))}`;
      return {
        id: `x-${t.id}`,
        source: username ? `X @${username}` : 'X post',
        content: String(t.text).slice(0, 2000),
        sourceUrl,
        publishedAt: t.created_at,
        evidenceStatus: 'UNVERIFIED' as const,
      };
    });
    return { enabled: true, evidence };
  } catch {
    return { enabled: true, evidence: [], error: 'X_API_UNAVAILABLE' };
  }
}

export async function testXConnection(env: XEnv): Promise<XConnectionResult> {
  if (!enabled(env)) return { status: 'DISABLED', ok: false, enabled: false, message: 'ปิดการค้นหา X ไว้ด้วย X_EVIDENCE_ENABLED=false' };
  const token = env.X_BEARER_TOKEN?.trim();
  if (!token) return { status: 'NOT_CONFIGURED', ok: false, enabled: true, message: 'ไม่พบ X_BEARER_TOKEN (ต้องเป็น Bearer Token ไม่ใช่ API Key)' };
  const params = new URLSearchParams({ query: 'OpenAI', max_results: '10', 'tweet.fields': 'id' });
  try {
    const response = await fetch(`${API}/tweets/search/recent?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return { status: 'CONNECTED', ok: true, enabled: true, httpStatus: response.status, message: 'ยืนยันการเชื่อมต่อและสิทธิ์ Recent Search ของ X API แล้ว' };
    return mapStatus(response.status);
  } catch {
    return { status: 'ERROR', ok: false, enabled: true, message: 'เชื่อมต่อ X API ไม่สำเร็จ (network/timeout)' };
  }
}
