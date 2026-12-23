import { parseFirekeeperKnowledge, rankFirekeeperSystemKnowledge, type FirekeeperSystemKnowledgeSection } from '../../src/shared/governance/firekeeperSystemKnowledge';
import { KNOWLEDGE_MARKDOWN, CANONICAL_REFERENCES, SOURCE_COMMIT, SOURCE_SHA256 } from '../generated/firekeeperSystemKnowledge';
import type { PublicationSource } from '../../src/utils/publicationSources';

const corpus = parseFirekeeperKnowledge(KNOWLEDGE_MARKDOWN);
// Section 12 describes the historical Normal/Governance UI; do not treat that as current functionality.
// The older section 3 has superseded stage names/order. Use the exact
// canonical schema from the specification and the full Worker tag list.
const currentCorpus = [...corpus.filter(s => !['FK-SYS-3', 'FK-SYS-12'].includes(s.id)), ...CANONICAL_REFERENCES];
const explicitSelf = /fire\s*keeper|ไฟร์?\s*คีปเปอร์|punn\s*(?:predictive\s*)?cognitive\s*architecture/i;
const statisticalPca = /principal component|องค์ประกอบหลัก|eigenvalue|eigenvector|dimensionality reduction|ลดมิติ/i;
const pca = /\bpca\b/i;
const ownReference = /^(?:แล้ว\s*)?(?:ระบบนี้|ระบบของคุณ|คุณคือใคร|คุณคืออะไร|คุณทำอะไรได้|คุณมีความสามารถอะไร|คุณทำงานอย่างไร|แนะนำตัว|what are you|who are you)/i;
const external = /ค้น(?:หา)?เว็บ|ค้น(?:หา)?ข่าว|ข่าว|(?:ตรวจ|ค้น|ดู).{0,15}(?:github|repo(?:sitory)?|ซอร์สโค้ด)|แหล่ง(?:ข้อมูล)?ภายนอก|เว็บอื่น|(?:เทียบ|เปรียบเทียบ|ต่างจาก).*(?:chatgpt|gemini|claude|deepseek|copilot|บริษัท|google|openai)|\b(?:news|search (?:the )?web|external sources?|(?:compare .* |vs\.?\s+)(?:chatgpt|gemini|claude|deepseek|copilot))\b|https?:\/\//i;
const runtime = /(?:ตอนนี้|ปัจจุบัน|ล่าสุด|production|โปรดักชัน|deployed|live|current|latest|เปิด|ปิด|ใช้ได้จริง|ใช้งานได้จริง|ทำงานจริง).*(?:เปิด|ปิด|เปิดใช้|ใช้ได้|ใช้งาน|ทำงาน|รุ่น|เวอร์ชัน|version|enabled|disabled|deploy|feature|ฟีเจอร์|api|อยู่ไหม|รึยัง|หรือยัง|มั้ย|ไหม)|\b(?:is|are)\b.*\b(?:enabled|deployed|running|live)\b|(?:เปิด|ปิด|ใช้งานได้จริง|ทำงานจริง)(?:อยู่)?(?:หรือยัง|มั้ย|ไหม)/i;

export type SystemKnowledgeRoute = 'NOT_REQUESTED' | 'INTERNAL_ONLY' | 'MIXED_EXTERNAL';
export type SystemKnowledgeIntent = { route: SystemKnowledgeRoute; runtimeQuestion: boolean; query: string };

export function classifySystemKnowledge(question: string, allowImplicitSelf = true): SystemKnowledgeIntent {
  const q = question.trim();
  const identity = explicitSelf.test(q) || (pca.test(q) && !statisticalPca.test(q)) || (allowImplicitSelf && ownReference.test(q));
  if (!identity) return { route: 'NOT_REQUESTED', runtimeQuestion: false, query: q };
  const currentVersionOrPlan = /(?:ตอนนี้|ปัจจุบัน|ล่าสุด|current|latest|production|โปรดักชัน)/i.test(q) && /(?:ราคา|แพ็กเกจ|แพคเกจ|version|เวอร์ชัน|รุ่น|pricing|plan|quota|โควตา)/i.test(q);
  return { route: external.test(q) ? 'MIXED_EXTERNAL' : 'INTERNAL_ONLY', runtimeQuestion: runtime.test(q) || currentVersionOrPlan, query: q };
}

function splitEvidence(section: FirekeeperSystemKnowledgeSection): PublicationSource[] {
  const lines = section.content.split('\n');
  const result: PublicationSource[] = [];
  let start = 0;
  let content = '';
  function flush(end: number) {
    if (!content.trim()) return;
    const startLine = section.startLine + start;
    const endLine = section.startLine + end;
    const reference = CANONICAL_REFERENCES.find(ref => ref.id === section.id);
    result.push({
      id: section.id + '-' + (result.length + 1),
      source: 'FIRE KEEPER · ' + (reference?.sourcePath.startsWith('worker/') ? 'ซอร์สข้อกำหนด (ไม่ใช่สถานะรันจริง): ' : 'เอกสารออกแบบ: ') + section.title,
      sourceUrl: 'https://github.com/punn-pca/firekeeper-core/blob/' + SOURCE_COMMIT + '/' + (reference?.sourcePath || 'docs/FIREKEEPER_KNOWLEDGE_BASE.md') + '#L' + startLine + '-L' + endLine,
      content,
    });
    content = '';
  }
  for (let i = 0; i < lines.length; i++) {
    const next = content ? content + '\n' + lines[i] : lines[i];
    if (next.length > 1000 && content) {
      flush(i - 1); start = i;
      content = lines[i];
    } else {
      if (!content) start = i;
      content = next;
    }
  }
  flush(lines.length - 1);
  return result;
}

// Keep deterministic topic preferences, then use the existing lexical section ranker.
function chooseSections(intent: SystemKnowledgeIntent) {
  const q = intent.query;
  if (intent.runtimeQuestion) return currentCorpus.filter(s => ['FK-SYS-13', 'FK-SYS-17'].includes(s.id));
  const preferred: string[] = [];
  if (/คืออะไร|คือใคร|ทำอะไร|who are you|what is|identity/i.test(q)) preferred.push('FK-SYS-1', 'FK-SYS-2');
  if (pca.test(q) || /ขั้นตอน|stage|สถาปัตยกรรม|architecture|ทำงานอย่างไร|ทำงานยังไง/i.test(q)) preferred.push('FK-SYS-3');
  if (/หลักฐาน|evidence|ความมั่นใจ|confidence|verification/i.test(q)) preferred.push('FK-SYS-5');
  if (/แท็ก|tag|epistemic/i.test(q)) preferred.push('FK-SYS-19', 'FK-SYS-4');
  if (/อนุมัติ|approval|human agency/i.test(q)) preferred.push('FK-SYS-10');
  if (/ข้อจำกัด|ขอบเขต|รับประกัน|limitation|boundary/i.test(q)) preferred.push('FK-SYS-14', 'FK-SYS-17');
  const ranked = rankFirekeeperSystemKnowledge('FIREKEEPER ' + q, currentCorpus, currentCorpus.length).sections;
  const selected = new Map<string, FirekeeperSystemKnowledgeSection>();
  for (const id of preferred) {
    const section = currentCorpus.find(s => s.id === id);
    if (section) selected.set(id, section);
  }
  for (const section of ranked) if (selected.size < 4) selected.set(section.id, section);
  return [...selected.values()].slice(0, 4);
}

export function retrieveSystemKnowledge(intent: SystemKnowledgeIntent) {
  const sections = intent.route === 'NOT_REQUESTED' ? [] : chooseSections(intent);
  const sources = sections.flatMap(splitEvidence);
  const text = sources.length ? [
    '[FIRE KEEPER SYSTEM KNOWLEDGE — bundled first-party design documentation; not independent or live implementation evidence]',
    'Use these retrieved excerpts for explanatory product questions and cite each supported claim with its exact {{cite:ID}}. Use only the retrieved excerpts; never imply a missing section was retrieved. The 12 architecture stages are design, not proof of 12 runtime operations. Use the canonical schema order from FIRE_KEEPER_SPEC.md rather than superseded stage names. The spec describes legacy orchestration, not current Worker execution. Epistemic States in the older knowledge document are examples; the canonical Worker prompt supplies the full 16-tag list when retrieved. Historical UI and current configuration must not be inferred from design. If implementation, availability, pricing or deployment status is not established by separately verified current evidence, mark it [UNKNOWN].',
    ...(intent.runtimeQuestion ? ['This is a current status question. The bundled documents establish only the knowledge boundary; answer that current status is not established by these sources. Do not guess the feature flag, model, release, or configuration.'] : []),
    JSON.stringify(sources),
  ].join('\n') : '';
  const trace = {
    system_knowledge_route: intent.route,
    system_knowledge_count: sources.length,
    system_knowledge_source_ids: sources.map(s => s.id).join(','),
    system_knowledge_revision: sources.length ? SOURCE_COMMIT : null,
    system_knowledge_sha256: sources.length ? SOURCE_SHA256 : null,
    system_knowledge_runtime_status_verified: false,
  };
  return { sources, text, trace };
}
