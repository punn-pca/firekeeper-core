import type { ConversationTurn } from '../types';
import { recordedModelLabel } from './recordedTurnMetrics';
import { resolveOfflineTurnTrace, renderOfflineTurnTraceText } from './offlineTurnTrace';
import { markdownToPlainText } from './markdownToPlainText';
import { requestAndroidTextReportExport } from './androidReportExport';

export type ChatExportFormat = 'html' | 'md' | 'txt';
export const CHAT_EXPORT_FORMATS = ['html', 'md', 'txt'] as const;
const encoder = new TextEncoder();
const safePart = (value: string) => value.normalize('NFC').replace(/[^\p{L}\p{N}\p{M}_-]+/gu, '-').replace(/-{2,}/g, '-').replace(/^[-_]+|[-_]+$/g, '');
function bounded(value: string, maxUnits: number, maxBytes: number): string {
  let result = '';
  for (const char of value) {
    const next = result + char;
    if (next.length > maxUnits || encoder.encode(next).length > maxBytes) break;
    result = next;
  }
  return result.replace(/[-_]+$/g, '');
}

export function exportTurnModel(turn: ConversationTurn): string {
  const trace = turn.pcaState?.execution_trace;
  const sameTrace = trace?.response_text === turn.content &&
    (!turn.pcaState?.execution_id || turn.pcaState.execution_id === trace.execution_id);
  return recordedModelLabel((sameTrace ? trace?.model_name : undefined) || turn.pcaState?.llm_model || turn.model);
}

/** Keep the distinguishing model and recorded timestamp even for long Thai questions.
 *  The existing Android HTML bridge allows 96 UTF-16 units; also stay below filesystem byte limits.
 */
export function chatExportBaseName(turns: readonly ConversationTurn[], scope: 'turn' | 'chat'): string {
  const question = scope === 'turn' ? [...turns].reverse().find(t => t.role === 'user') : turns.find(t => t.role === 'user');
  const assistants = turns.filter(t => t.role === 'assistant');
  const latest = assistants.at(-1) ?? turns.at(-1);
  const models = [...new Set(assistants.map(exportTurnModel))];
  const model = bounded(safePart(models.length > 1 ? 'Multi-model' : models[0] === 'N/A' ? 'Model-NA' : models[0] || 'Model-NA'), 32, 64) || 'Model-NA';
  const rawDate = latest?.timestamp || latest?.pcaState?.end_time;
  const date = rawDate ? new Date(rawDate) : null;
  // Use UTC explicitly, as the historical export did; exact milliseconds disambiguate turns.
  const time = date && Number.isFinite(date.getTime()) ? date.toISOString().replace(/:/g, '').replace('.', '-') : 'undated';
  const prefix = scope === 'chat' ? 'FIRE-KEEPER-Chat-' : 'FIRE-KEEPER-';
  const suffix = '-' + model + '-' + time;
  const heading = bounded(safePart(question?.content ?? '') || 'คำถาม-N-A',
    96 - prefix.length - suffix.length, 240 - encoder.encode(prefix + suffix).length) || 'NA';
  return prefix + heading + suffix;
}

export async function generateChatTextExport(
  turns: readonly ConversationTurn[],
  format: 'md' | 'txt',
  fetchRecordedTrace?: typeof fetch,
): Promise<string> {
  const markdown = format === 'md';
  const heading = (level: number, title: string) => markdown ? '#'.repeat(level) + ' ' + title : title;
  const sections = [heading(1, 'FIRE KEEPER — บันทึกการสนทนา')];
  // Match HTML's same-turn lookup and concurrency limit. Do not read attachments or other chats.
  for (let offset = 0; offset < turns.length; offset += 4) {
    const batch = turns.slice(offset, offset + 4);
    const traces = await Promise.all(batch.map(turn =>
      turn.role === 'assistant' ? resolveOfflineTurnTrace(turn, fetchRecordedTrace) : null));
    batch.forEach((turn, i) => {
      const body = markdown ? turn.content : markdownToPlainText(turn.content);
      sections.push(heading(2, turn.role === 'user' ? 'คำถามของคุณ' : 'คำตอบของ FIRE KEEPER'));
      sections.push('เวลาที่บันทึก: ' + (turn.timestamp || 'N/A'));
      if (turn.role === 'assistant') sections.push('โมเดล: ' + exportTurnModel(turn));
      if (turn.attachments?.length) sections.push('ไฟล์แนบ (รายชื่อเท่านั้น):\n' + turn.attachments.map(a => '- ' + a.name.replace(/[\r\n]+/g, ' ')).join('\n'));
      sections.push(body);
      const trace = traces[i];
      if (trace) sections.push(renderOfflineTurnTraceText(trace, markdown));
    });
  }
  return sections.join('\n\n') + '\n';
}

export async function downloadChatTextExport(
  turns: readonly ConversationTurn[], scope: 'turn' | 'chat', format: 'md' | 'txt', fetchRecordedTrace?: typeof fetch
): Promise<void> {
  const filename = chatExportBaseName(turns, scope) + '.' + format;
  const content = await generateChatTextExport(turns, format, fetchRecordedTrace);
  if (requestAndroidTextReportExport(filename, content, format)) return;
  const url = URL.createObjectURL(new Blob([content], { type: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try { link.click(); }
  finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30_000); }
}
