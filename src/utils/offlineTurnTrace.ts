import type { ConversationTurn, PCAState } from '../types';
import { sha256 } from './executionTraceEngine';
import { readRecordedSystemKnowledge, type RecordedSystemKnowledge } from './recordedSystemKnowledge';
import { getPublishedTurnSources } from './publicationSources';

const RECORDED_SCOPE = 'CLOUDFLARE_WORKER_EXECUTED_STEPS';
const MISSING = 'N/A · ไม่พบบันทึก Trace ต้นทางของคำตอบนี้ หรือบันทึกหมดอายุแล้ว';
const MISMATCH = 'N/A · คำตอบไม่ตรงกับฉบับที่บันทึก จึงไม่แสดง Trace ว่าเป็นของคำตอบนี้';

type RecordedState = Partial<PCAState> & {
  trace_scope?: string;
  integrity_hash?: string;
  published_response_sha256?: string;
};
type Stage = { name: string; status?: string; duration?: number | null; systemKnowledge?: RecordedSystemKnowledge };
type Source = { id: string; source: string; sourceUrl: string };
type Claim = { key: string; text: string; status: string; refs: string[] };
type OfflineTrace =
  | { unavailable: string }
  | { id?: string; auditHash?: string; model?: string; duration?: number; stages: Stage[]; sources: Source[]; claims: Claim[] };

const finiteDuration = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;

function isRecordedState(state: RecordedState | null | undefined): state is RecordedState & { trace: NonNullable<PCAState['trace']> } {
  return state?.trace_scope === RECORDED_SCOPE && Array.isArray(state.trace)
    && Array.isArray(state.claim_evidence_matrix) && Array.isArray(state.publication_sources);
}

/** Fetch the minimal same-owner audit data for this answer only. */
export async function loadRecordedTurnTrace(
  turn: ConversationTurn,
  fetcher: typeof fetch,
  signal?: AbortSignal,
): Promise<RecordedState | null> {
  const state = turn.pcaState as RecordedState | undefined;
  const executionId = state?.execution_id;
  const auditHash = state?.integrity_hash;
  const responseHash = state?.published_response_sha256;
  if (!executionId || !auditHash || !responseHash || sha256(turn.content) !== responseHash) return null;
  const params = new URLSearchParams({ auditHash, responseHash });
  const response = await fetcher('/api/audit/' + encodeURIComponent(executionId) + '/turn-trace?' + params, { signal });
  if (!response.ok) return null;
  const restored = await response.json();
  if (!isRecordedState(restored)) return null;
  return { ...restored, execution_id: executionId, integrity_hash: auditHash, published_response_sha256: responseHash };
}

export async function resolveOfflineTurnTrace(turn: ConversationTurn, fetcher?: typeof fetch): Promise<OfflineTrace> {
  let state = turn.pcaState as RecordedState | undefined;
  const responseHash = state?.published_response_sha256;
  if (responseHash && sha256(turn.content) !== responseHash) return { unavailable: MISMATCH };

  // Do not generate inferred stages or use the currently selected Trace tab.
  const saved = state?.execution_trace;
  const savedStages = saved?.response_text === turn.content && (!state?.execution_id || saved.execution_id === state.execution_id)
    ? saved.runtime_stages : undefined;
  if (!isRecordedState(state) && !savedStages?.length && fetcher) {
    state = await loadRecordedTurnTrace(turn, fetcher, AbortSignal.timeout(8_000)).catch(() => null) ?? undefined;
  }
  if (!isRecordedState(state) && !savedStages?.length) return { unavailable: MISSING };

  const recorded = isRecordedState(state);
  const stages: Stage[] = recorded
    ? state.trace.flatMap(stage => {
        if (typeof stage?.stage !== 'string' || !stage.stage) return [];
        const start = stage.start_time_ms;
        const end = stage.end_time_ms;
        const duration = typeof start === 'number' && typeof end === 'number' ? finiteDuration(end - start) : undefined;
        const status = 'status' in stage && typeof stage.status === 'string' ? stage.status : undefined;
        return [{ name: stage.stage, status, duration, systemKnowledge: readRecordedSystemKnowledge(stage) }];
      })
    : savedStages!.flatMap(stage => typeof stage?.name === 'string' && stage.name
        ? [{ name: stage.name, status: stage.status, duration: finiteDuration(stage.duration_ms), systemKnowledge: stage.system_knowledge }] : []);
  const sources: Source[] = getPublishedTurnSources(state) ?? [];
  const knownIds = new Set(sources.map(source => source.id));
  const rows = state?.claim_evidence_matrix ?? saved?.claim_evidence_matrix ?? [];
  const claims: Claim[] = Array.isArray(rows) ? rows.flatMap(row => {
    if (typeof row?.claim_text !== 'string' || !row.claim_text.trim()) return [];
    const links = Array.isArray(row.evidence_links) ? row.evidence_links : [];
    return [{ key: String(row.claim_id ?? ''), text: row.claim_text, status: String(row.status ?? 'UNVERIFIED'),
      refs: [...new Set<string>(links.flatMap(link => typeof link?.evidence_id === 'string' && knownIds.has(link.evidence_id)
        ? [link.evidence_id] : []))] }];
  }) : [];
  return {
    id: state?.execution_id ?? saved?.execution_id,
    auditHash: state?.integrity_hash,
    model: state?.llm_model ?? saved?.model_name ?? turn.model,
    duration: finiteDuration(recorded ? state.execution_time_ms : saved?.total_duration_ms),
    stages, sources, claims,
  };
}

export function escapeReportText(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, char => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!
  ));
}

/** Native disclosure controls remain usable with JavaScript disabled/offline. */
export function renderOfflineTurnTrace(trace: OfflineTrace): string {
  const esc = escapeReportText;
  const ms = (value: number | null | undefined) => value == null ? 'N/A' : `${esc(value)} ms`;
  if ('unavailable' in trace) {
    return `<section class="fk-offline-trace" data-offline-trace="unavailable"><h3>Execution Trace</h3><p>${esc(trace.unavailable)}</p></section>`;
  }
  const sourceLabels = new Map(trace.sources.map(source => [source.id, source]));
  const sourceLink = (source: Source) =>
    `<a href="${esc(source.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(source.source)}</a>`;
  const stages = trace.stages.length
    ? `<ol>${trace.stages.map(stage => `<li><strong>${esc(stage.name)}</strong> · ${esc(stage.status || 'N/A')} · ${ms(stage.duration)}${stage.systemKnowledge ? `<br>คลังความรู้ FIRE KEEPER · ${esc(stage.systemKnowledge.count)} ส่วน · ${esc(stage.systemKnowledge.ids.join(', '))} · Revision: ${esc(stage.systemKnowledge.revision)} · เอกสารออกแบบ ไม่ใช่สถานะ Production` : ''}</li>`).join('')}</ol>`
    : '<p>N/A · ไม่มีขั้นตอนที่บันทึกจากการรันจริง</p>';
  const sources = trace.sources.length
    ? `<ul>${trace.sources.map(source => `<li>${sourceLink(source)}</li>`).join('')}</ul>` : '<p>ไม่มีแหล่งข้อมูลที่บันทึกไว้</p>';
  const claims = trace.claims.length ? `<ol>${trace.claims.map(claim =>
    `<li>${esc(claim.text)} <strong>[${esc(claim.status)}]</strong>${claim.refs.length
      ? `<ul>${claim.refs.map(id => `<li>${sourceLink(sourceLabels.get(id)!)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol>` : '';
  return `<details class="fk-offline-trace" data-offline-trace="recorded"><summary>Execution Trace · เปิดดูบันทึกการวิเคราะห์</summary>
    <dl><dt>Execution ID</dt><dd><code>${esc(trace.id || 'N/A')}</code></dd>
    <dt>โมเดล</dt><dd>${esc(trace.model || 'N/A')}</dd>
    <dt>เวลาประมวลผล</dt><dd>${ms(trace.duration)}</dd>${trace.auditHash
      ? `<dt>Audit hash ที่บันทึก</dt><dd><code>${esc(trace.auditHash)}</code></dd>` : ''}</dl>
    <h4>ขั้นตอนที่บันทึก</h4>${stages}<h4>ที่มาและหลักฐาน</h4>${sources}${claims}</details>`;
}

/** Same resolved audit and source inventory as the standalone HTML snapshot. */
export function renderOfflineTurnTraceText(trace: OfflineTrace, markdown: boolean): string {
  const heading = (title: string) => markdown ? '### ' + title : title;
  const ms = (value?: number | null) => value == null ? 'N/A' : value + ' ms';
  if ('unavailable' in trace) return heading('Execution Trace') + '\n' + trace.unavailable;
  const lines = [
    heading('Execution Trace · ขั้นตอนที่บันทึกจริง'),
    'ขอบเขต: แสดงเฉพาะขั้นตอนที่มีบันทึก ไม่ได้ยืนยันว่ารันครบ 12 ขั้น',
    'Execution ID: ' + (trace.id || 'N/A'),
    'โมเดล: ' + (trace.model || 'N/A'),
    'เวลาประมวลผล: ' + ms(trace.duration),
    'Audit hash ที่บันทึก: ' + (trace.auditHash || 'N/A'),
    '',
    heading('ขั้นตอนที่บันทึก'),
    ...(trace.stages.length ? trace.stages.map(s => '- ' + s.name + ' · ' + (s.status || 'N/A') + ' · ' + ms(s.duration)
      + (s.systemKnowledge ? '\n  คลังความรู้ FIRE KEEPER · ' + s.systemKnowledge.count + ' ส่วน · ' + s.systemKnowledge.ids.join(', ') + ' · Revision: ' + s.systemKnowledge.revision + ' · เอกสารออกแบบ ไม่ใช่สถานะ Production' : '')) : ['N/A · ไม่มีขั้นตอนที่บันทึกจากการรันจริง']),
    '',
    heading('ที่มาและหลักฐาน'),
    ...(trace.sources.length ? trace.sources.map(s => '- [' + s.id + '] ' + s.source + ': ' + s.sourceUrl) : ['ไม่มีแหล่งข้อมูลที่บันทึกไว้']),
    ...(trace.claims.map(c => '- [' + c.status + '] ' + c.text + (c.refs.length ? '\n  แหล่งที่เชื่อม: ' + c.refs.join(', ') : ''))),
    '',
    'Human Agency: Advisory · ข้อเสนอไม่ใช่การอนุมัติแทนมนุษย์',
  ];
  return lines.join('\n');
}
