import { deepWebRetrieve } from './webAccess/webAccessLayer';
import { sanitizeErrorForLog } from '../security/sanitizeError';
import { ConversationTurn, EvidenceItem, ConflictRecord, MemoryItem, PCAState } from '../../types';
import { calculateGovernedContextAuditMetrics } from './contextAuditGovernance';
import { assessClaimEvidence } from './evidenceGovernanceCore';
import { verifyClaimAgainstEvidence } from './adversarialEvidenceVerifier';
import { evidenceStrengthFromScore, normalizeEvidenceScore } from '../../utils/evidenceScoreNormalization';
import { evaluateDecisionRelevance, performCounterfactualAudit, detectConflicts } from './pcaEpistemicAnalysis';
import { ControlActivationPlan } from '../../types';
import { searchXEvidence } from './xEvidenceProvider';
import { PDFParse } from 'pdf-parse';
import JSZip from 'jszip';
import Tesseract from 'tesseract.js';
import type { WebSearchExecutionResult } from './webSearch';

export type MemoryRecord = MemoryItem;

export interface ParsedAttachmentChunk {
  source: string;
  content: string;
  mimeType: string;
  chunkIndex: number;
  locator: string;
}

export interface AttachmentParseResult {
  success: boolean;
  filename: string;
  mimeType: string;
  chunks: ParsedAttachmentChunk[];
  error?: string;
}

export interface PCAStateInternal extends PCAState {
  web_search_results?: WebSearchExecutionResult;
}

/** Detect the dominant user language without depending on the legacy PCA implementation. */
export function detectLanguage(text: string): 'th' | 'en' {
  const thaiMatches = text.match(/[\u0E00-\u0E7F]/g) || [];
  const englishMatches = text.match(/[a-zA-Z]/g) || [];
  if (thaiMatches.length === 0) return 'en';

  const totalLetters = thaiMatches.length + englishMatches.length;
  if (totalLetters > 50) {
    const enRatio = englishMatches.length / totalLetters;
    if (enRatio > 0.8) return 'en';
    const techTokens = text.match(/\b(trace|runtime|logic|bayesian|system|id|hash|metadata|pipeline|intent)\b/gi);
    if (techTokens && techTokens.length > 3 && enRatio > 0.5) return 'en';
  }
  return 'th';
}

export function routeKnowledge(query: string, attachments: any[]): {
  route: 'General' | 'Personal Context' | 'Current' | 'Specialized' | 'Mixed';
  justification: string;
  decisionFlow: string[];
} {
  const queryLower = (query || '').toLowerCase().trim();
  const isTemporal = /(นายก|รัฐมนตรี|ราคา|หุ้น|สภาพอากาศ|สถิติ|ล่าสุด|ปัจจุบัน|ข่าว|เหตุการณ์|today|current|now|latest|price|weather|stock|news|president|pm|ใครดำรงตำแหน่ง|คนปัจจุบัน)/i.test(queryLower);
  const isPersonal = /(ฉัน|ผม|ประวัติ|ของฉัน|คุย|สนทนา|my|me|personal|history|ความทรงจำ)/i.test(queryLower);
  const isSpecialized = /(กฎหมาย|พ\.ร\.บ\.|iso|nist|พระราชบัญญัติ|ระเบียบ|มาตรฐาน|law|act|regulation|compliance|standard|42001)/i.test(queryLower);
  const flow = [
    `Analyzing User Query: "${query.slice(0, 50)}..."`,
    `Step 1: Check Temporal Sensitivity Signal: ${isTemporal ? 'DETECTED' : 'NOT DETECTED'}`,
    `Step 2: Check Domain Specialization (ISO/Legal/NIST) Signal: ${isSpecialized ? 'DETECTED' : 'NOT DETECTED'}`,
    `Step 3: Check Personal Context / Continuity Signal: ${isPersonal ? 'DETECTED' : 'NOT DETECTED'}`,
  ];
  if (isTemporal) { flow.push('Decision: Route to [CURRENT] and activate External Retrieval Engine.'); return { route: 'Current', justification: 'พบสัญญาณความอ่อนไหวเชิงเวลา (Temporal Sensitivity) เช่น การถามตำแหน่ง ข่าวสาร ราคา สถิติ หรือสภาวะปัจจุบัน จึงนำทางเข้าสู่ชั้นประมวลผลข้อมูลภายนอก (External Retrieval Layer)', decisionFlow: flow }; }
  if (isSpecialized) { flow.push('Decision: Route to [SPECIALIZED] and activate Authoritative Databases.'); return { route: 'Specialized', justification: 'พบสัญญาณหัวข้อเชิงเทคนิคหรือข้อกำหนดมาตรฐานระดับสากล (ISO/NIST/PDPA) จึงนำทางเข้าสู่ฐานความรู้อ้างอิงที่เป็นทางการ (Authoritative Databases)', decisionFlow: flow }; }
  if (isPersonal) { flow.push('Decision: Route to [PERSONAL CONTEXT] and load Long-Term Memory.'); return { route: 'Personal Context', justification: 'พบสัญญาณอ้างอิงถึงตัวตนของผู้ใช้หรือความทรงจำที่สะสมไว้ จึงนำทางเข้าสู่ Long-Term Memory (LTM) เพื่อรักษาความต่อเนื่อง', decisionFlow: flow }; }
  if (attachments && attachments.length > 0) { flow.push('Decision: Route to [MIXED] as attachments are provided.'); return { route: 'Mixed', justification: 'ตรวจพบเอกสารหรือไฟล์แนบร่วมกับการวิเคราะห์ จึงประมวลผลแบบผสมผสานหลายแหล่งข้อมูล (Mixed Multi-source Layer)', decisionFlow: flow }; }
  flow.push('Decision: Route to [GENERAL] as no specific signal was detected.');
  return { route: 'General', justification: 'เป็นคำถามทั่วไปที่ไม่มีคุณสมบัติเฉพาะตัวเป็นพิเศษ จึงใช้ความรู้ดั้งเดิมร่วมกับ Cognitive Engine ทั่วไป', decisionFlow: flow };
}

export function classifyInputDocument(inputText: string, attachments: any[]): {
  isReportOrReference: boolean;
  documentType: string;
  detectedHeadings: string[];
  skipRedundantAssessment: boolean;
} {
  const text = (inputText || '') + ' ' + (attachments || []).map((a) => a.textContent || a.name || '').join(' ');
  const length = text.trim().length;
  const hasStructuralHeadings = /Executive Summary|สรุปผู้บริหาร|Introduction|บทนำ|Conclusion|บทสรุป|Section|Chapter|#\s+รายงาน|#\s+Report|สารบัญ|Table of Contents/i.test(text);
  const isLongReport = length > 2500 && hasStructuralHeadings;
  if (isLongReport || (attachments && attachments.some((a) => a.type === 'application/pdf' || (a.textContent && a.textContent.length > 2000)))) {
    const headings: string[] = [];
    if (/Executive Summary|สรุปผู้บริหาร/i.test(text)) headings.push('Executive Summary');
    if (/Introduction|บทนำ/i.test(text)) headings.push('Introduction');
    if (/Conclusion|บทสรุป/i.test(text)) headings.push('Conclusion');
    if (/Section|Chapter/i.test(text)) headings.push('Structured Sections');
    return { isReportOrReference: true, documentType: length > 5000 ? 'Executive Report' : 'Technical Document', detectedHeadings: headings, skipRedundantAssessment: true };
  }
  return { isReportOrReference: false, documentType: 'Standard Question', detectedHeadings: [], skipRedundantAssessment: false };
}

export function rankAndRetrieveMemories(query: string, bank: MemoryRecord[]) {
  if (!bank || bank.length === 0) return [];
  const queryTerms = (query || '').toLowerCase()
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"']/g, ' ')
    .split(/\s+/)
    .filter((term) => term.length > 1);
  const matched = bank.map((memory) => {
    let score = 0.05;
    const contentLower = (memory.content || '').toLowerCase();
    queryTerms.forEach((term) => { if (contentLower.includes(term)) score += 0.25; });
    if (memory.layer === 'Constraint' || memory.layer === 'System') score += 0.15;
    const relevanceScore = Number(Math.min(0.99, score).toFixed(2));
    return {
      ...memory,
      relevanceScore,
      decision: relevanceScore >= 0.12 ? 'ACCEPT' as const : 'ISOLATE' as const,
      is_isolated: relevanceScore < 0.12,
      isolation_reason: relevanceScore < 0.12 ? 'Relevance score below the isolation threshold (0.12)' : undefined,
    };
  });
  return matched.sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));
}

export function recordStageTrace(
  state: PCAStateInternal,
  stage: string,
  stageNumber: number,
  stageThLabel: string,
  startTimeMs: number,
  endTimeMs: number,
  runStartMs: number,
  output: Record<string, unknown>,
  options?: {
    promptTokens?: number;
    completionTokens?: number;
    executionType?: 'LLM_GENERATION' | 'SEMANTIC_RERANKER' | 'BAYESIAN_COMPUTATION' | 'HEURISTIC_EVAL' | 'RULE_CHECK' | 'AUDIT_LOGIC';
  }
) {
  const durationMs = Math.max(1, endTimeMs - startTimeMs);
  const promptTokens = options?.promptTokens;
  const completionTokens = options?.completionTokens;
  const executionType = options?.executionType ?? (stageNumber === 10 ? 'LLM_GENERATION' : stageNumber === 4 ? 'SEMANTIC_RERANKER' : stageNumber === 6 ? 'BAYESIAN_COMPUTATION' : stageNumber === 9 ? 'RULE_CHECK' : 'HEURISTIC_EVAL');
  const durationSec = Math.max(0.01, durationMs / 1000);
  const tokensPerSec = completionTokens === undefined ? undefined : Math.round(completionTokens / durationSec);
  state.trace.push({
    stage,
    stage_number: stageNumber,
    stage_th_label: stageThLabel,
    timestamp: new Date(endTimeMs).toISOString(),
    start_time_ms: startTimeMs,
    end_time_ms: endTimeMs,
    start_rel_ms: startTimeMs - runStartMs,
    end_rel_ms: endTimeMs - runStartMs,
    duration_ms: durationMs,
    promptTokens,
    completionTokens,
    tokensPerSec,
    executionType,
    output,
  });
}

export async function runStage(
  state: PCAStateInternal,
  stageId: string,
  stageNumber: number,
  stageThLabel: string,
  runStartMs: number,
  fn: () => Record<string, unknown> | Promise<Record<string, unknown>>,
  stageTypeOptions?: {
    promptTokens?: number;
    completionTokens?: number;
    executionType?: 'LLM_GENERATION' | 'SEMANTIC_RERANKER' | 'BAYESIAN_COMPUTATION' | 'HEURISTIC_EVAL' | 'RULE_CHECK' | 'AUDIT_LOGIC';
  }
): Promise<Record<string, unknown>> {
  if (Date.now() - runStartMs > 120_000) throw new Error('Request exceeded max execution time');
  const stageStartMs = Date.now();
  try {
    const output = await fn();
    const stageEndMs = Date.now();
    recordStageTrace(state, stageId, stageNumber, stageThLabel, stageStartMs, stageEndMs, runStartMs, output || {}, stageTypeOptions);
    return output || {};
  } catch (err: any) {
    console.error(`[PCA Engine] Stage ${stageId} failed:`, sanitizeErrorForLog(err));
    recordStageTrace(state, stageId, stageNumber, stageThLabel, stageStartMs, Date.now(), runStartMs, { error: err?.message || 'Unknown stage error' }, stageTypeOptions);
    throw err;
  }
}

/**
 * Conservative token estimate for routing small attachments through full-document
 * injection. ASCII text is estimated at 4 chars/token; non-ASCII text at 1 char/token
 * to avoid under-counting Thai and other CJK scripts.
 */
export function estimateAttachmentTokens(text: string): number {
  const value = String(text || '');
  const ascii = (value.match(/[\x00-\x7F]/g) || []).length;
  const nonAscii = value.length - ascii;
  return Math.ceil(ascii / 4 + nonAscii);
}

/** Preserve extracted text; small files bypass chunking, large files split on boundaries. */
export function splitAttachmentIntoChunks(
  text: string,
  filename: string,
  mimeType: string,
  options: { maxChars?: number; overlapRatio?: number; fullDocumentTokenLimit?: number } = {}
): ParsedAttachmentChunk[] {
  const sourceText = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!sourceText) return [];
  if (estimateAttachmentTokens(sourceText) <= (options.fullDocumentTokenLimit ?? 4000)) {
    return [{ source: filename, content: sourceText, mimeType, chunkIndex: 0, locator: filename }];
  }

  const maxChars = Math.max(500, options.maxChars ?? 2500);
  const overlap = Math.min(maxChars - 1, Math.max(0, Math.floor(maxChars * (options.overlapRatio ?? 0.18))));
  const chunks: ParsedAttachmentChunk[] = [];
  let start = 0;
  while (start < sourceText.length) {
    let end = Math.min(sourceText.length, start + maxChars);
    if (end < sourceText.length) {
      const minBoundary = start + Math.floor(maxChars * 0.6);
      const candidates = [
        sourceText.lastIndexOf('\n\n', end), sourceText.lastIndexOf('\n', end),
        sourceText.lastIndexOf('. ', end), sourceText.lastIndexOf('? ', end),
        sourceText.lastIndexOf('! ', end), sourceText.lastIndexOf('。', end),
        sourceText.lastIndexOf('？', end), sourceText.lastIndexOf('！', end),
        sourceText.lastIndexOf(' ', end)
      ].filter((position) => position >= minBoundary);
      if (candidates.length) end = candidates.reduce((best, value) => Math.max(best, value), -1) + 1;
      // Do not split a grouped number such as 15,000,000 or a lexical token.
      while (end < sourceText.length && /[\d,]/.test(sourceText[end - 1] || '') && /[\d,]/.test(sourceText[end] || '')) end++;
      if (end < sourceText.length && !/\s/.test(sourceText[end - 1] || '') && !/\s/.test(sourceText[end] || '')) {
        while (end < sourceText.length && !/\s/.test(sourceText[end])) end++;
      }
    }
    const chunkIndex = chunks.length;
    chunks.push({
      source: filename, content: sourceText.slice(start, end), mimeType, chunkIndex,
      locator: `${filename} (Chunk ${chunkIndex + 1}, chars ${start + 1}-${end})`
    });
    if (end >= sourceText.length) break;
    let nextStart = Math.max(start + 1, end - overlap);
    while (nextStart > start && !/\s/.test(sourceText[nextStart - 1] || '')) nextStart--;
    start = Math.max(start + 1, nextStart);
  }
  return chunks;
}

export function rerankAndFilterEvidence(
  chunks: ParsedAttachmentChunk[],
  query: string,
  maxTop: number = 12
): { selected: ParsedAttachmentChunk[]; totalRetrieved: number; totalSelected: number } {
  const totalRetrieved = chunks.length;
  if (totalRetrieved <= maxTop) return { selected: chunks, totalRetrieved, totalSelected: totalRetrieved };
  const queryLower = query.toLowerCase();
  const terms = queryLower.replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"']/g, ' ').split(/\s+/).filter((term) => term.length > 1);
  const thaiKeywords = ['พ.ร.บ.', 'กฎหมาย', 'pdpa', 'iso', 'nist', 'มาตรฐาน', 'ระเบียบ', 'สิทธิ์', 'ลงทะเบียน', 'สำเร็จ', 'วันที่', 'เปิดระบบ', 'ราคา', 'ค่า', 'บาท', 'tor', 'pay', 'nvidia', 'pathumma', 'learn', 'earn', 'plern'];
  const matchedThaiKeywords = thaiKeywords.filter((keyword) => queryLower.includes(keyword));
  const allSearchTerms = Array.from(new Set([...terms, ...matchedThaiKeywords]));
  const scoredChunks = chunks.map((chunk) => {
    let score = 0;
    const contentLower = chunk.content.toLowerCase();
    const sourceLower = chunk.source.toLowerCase();
    allSearchTerms.forEach((term) => {
      const matches = contentLower.split(term).length - 1;
      if (matches > 0) score += matches * 2.5;
      if (sourceLower.includes(term)) score += 6.0;
    });
    return { chunk, score };
  });
  scoredChunks.sort((a, b) => b.score - a.score || a.chunk.chunkIndex - b.chunk.chunkIndex);
  const seedLimit = Math.max(1, Math.ceil(maxTop * 0.67));
  const selected = new Map<string, ParsedAttachmentChunk>();
  const add = (chunk: ParsedAttachmentChunk) => selected.set(`${chunk.source}::${chunk.chunkIndex}`, chunk);
  const seeds = scoredChunks.slice(0, seedLimit).map(({ chunk }) => chunk);
  seeds.forEach(add);
  for (const seed of seeds) {
    for (const neighborIndex of [seed.chunkIndex - 1, seed.chunkIndex + 1]) {
      if (selected.size >= maxTop) break;
      const neighbor = chunks.find((candidate) => candidate.source === seed.source && candidate.chunkIndex === neighborIndex);
      if (neighbor) add(neighbor);
    }
    if (selected.size >= maxTop) break;
  }
  const ordered = Array.from(selected.values()).sort((a, b) =>
    a.source.localeCompare(b.source) || a.chunkIndex - b.chunkIndex
  );
  return { selected: ordered, totalRetrieved, totalSelected: ordered.length };
}

export async function parseAttachmentSingle(att: any): Promise<AttachmentParseResult> {
  const filename = String(att?.name || 'unnamed_file');
  const filenameLower = filename.toLowerCase();
  // Android/Chrome document pickers frequently omit MIME or report
  // application/octet-stream. Infer the effective type from the filename so
  // valid PDFs/DOCX/images are not treated as arbitrary UTF-8 text.
  const suppliedMimeType = String(att?.type || '').toLowerCase();
  const inferredMimeType =
    filenameLower.endsWith('.pdf') ? 'application/pdf' :
    filenameLower.endsWith('.docx') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' :
    filenameLower.match(/\.(jpg|jpeg)$/) ? 'image/jpeg' :
    filenameLower.endsWith('.png') ? 'image/png' :
    filenameLower.endsWith('.webp') ? 'image/webp' :
    filenameLower.endsWith('.gif') ? 'image/gif' :
    filenameLower.endsWith('.json') ? 'application/json' :
    filenameLower.match(/\.(txt|md|csv|log|yaml|yml|xml|js|ts|tsx|jsx|py|html|css|sql)$/) ? 'text/plain' :
    '';
  const mimeType = (!suppliedMimeType || suppliedMimeType === 'application/octet-stream')
    ? (inferredMimeType || 'application/octet-stream')
    : suppliedMimeType;
  try {
    let text = '';
    if (att?.base64 || att?.dataUrl) {
      const encoded = String(att.base64 || att.dataUrl);
      const rawBase64 = encoded.replace(/^data:[^;,]+;base64,/, '').replace(/\s+/g, '');
      if (!rawBase64) throw new Error('Attachment payload is empty');
      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.length === 0) throw new Error('Attachment payload could not be decoded');
      if (mimeType === 'application/pdf' || filename.toLowerCase().endsWith('.pdf')) {
        try {
          const pdfParser = new PDFParse({ data: buffer });
          try { const parsed = await pdfParser.getText(); text = parsed.text || ''; }
          finally { await pdfParser.destroy(); }
          if (!text.trim()) throw new Error('PDF extracted text is empty (might be scanned/image-only PDF)');
        } catch (pdfErr: any) { throw new Error(`PDF Parsing Error: ${pdfErr.message || pdfErr}`); }
      } else if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || filename.toLowerCase().endsWith('.docx')) {
        try {
          const zip = await JSZip.loadAsync(buffer);
          const docXmlFile = zip.file('word/document.xml');
          if (!docXmlFile) throw new Error('Missing word/document.xml inside DOCX file structure');
          const docXmlText = await docXmlFile.async('string');
          const textMatches = docXmlText.match(/<w:t[^>]*>(.*?)<\/w:t>/g);
          text = textMatches ? textMatches.map((val) => val.replace(/<[^>]+>/g, '')).join(' ') : docXmlText.replace(/<[^>]+>/g, ' ');
          if (!text.trim()) throw new Error('DOCX extracted text is empty');
        } catch (docxErr: any) { throw new Error(`DOCX Parsing Error: ${docxErr.message || docxErr}`); }
      } else if (mimeType.startsWith('image/') || filename.toLowerCase().match(/\.(jpg|jpeg|png|webp|gif)$/)) {
        try {
          const { data: { text: ocrText } } = await Tesseract.recognize(buffer, 'tha+eng');
          text = ocrText && ocrText.trim() ? `[รูปภาพแนบ: ${filename} (OCR ข้อความที่ตรวจพบ)]: ${ocrText.trim()}` : `[รูปภาพแนบ: ${filename} (${mimeType}) - ส่งต่อไปยัง DeepSeek Vision Model เพื่อประมวลผลเชิงทัศนศาสตร์]`;
        } catch { text = `[รูปภาพแนบ: ${filename} (${mimeType}) - ส่งต่อไปยัง DeepSeek Vision Model เพื่อประมวลผลเชิงทัศนศาสตร์]`; }
      } else { text = buffer.toString('utf8'); }
    } else if (att.textContent) { text = att.textContent; }
    else { throw new Error('Missing file data (neither base64 nor textContent is provided)'); }
    if (!text || text.trim().length === 0) throw new Error('No readable text content extracted from file');
    const chunks = splitAttachmentIntoChunks(text, filename, mimeType);
    return { success: true, filename, mimeType, chunks };
  } catch (err: any) { return { success: false, filename, mimeType, chunks: [], error: err.message }; }
}


/** Normalize externally produced evidence scores to the canonical 0..100 unit and perform PCA v3.0 analysis. */
function normalizeAndAnalyzeEvidenceList(query: string, items: EvidenceItem[], activationPlan?: ControlActivationPlan): { items: EvidenceItem[], conflicts: ConflictRecord[] } {
  const normalized = items.map((item) => {
    const credibilityScore = normalizeEvidenceScore(item.credibilityScore);
    const reliabilityScore = item.reliabilityScore === undefined
      ? undefined
      : normalizeEvidenceScore(item.reliabilityScore);
    
    const enriched: EvidenceItem = {
      ...item,
      credibilityScore,
      reliabilityScore,
      strength: evidenceStrengthFromScore(credibilityScore)
    };

    // Adaptive PCA v3.0 Analysis
    if (activationPlan?.evidenceGrounding === 'REQUIRED') {
      enriched.relevance = evaluateDecisionRelevance(query, enriched);
    }
    
    if (activationPlan?.counterfactualAudit === 'REQUIRED') {
      enriched.counterfactualImpact = performCounterfactualAudit(enriched);
    }

    return enriched;
  });

  const conflicts: ConflictRecord[] = [];
  if (activationPlan?.conflictDetection === 'REQUIRED') {
    for (let i = 0; i < normalized.length; i++) {
      for (let j = i + 1; j < normalized.length; j++) {
        const conflict = detectConflicts(normalized[i], normalized[j]);
        if (conflict) {
          conflicts.push(conflict);
          normalized[i].isContradictory = true;
          normalized[j].isContradictory = true;
          normalized[i].conflictId = conflict.id;
          normalized[j].conflictId = conflict.id;
        }
      }
    }
  }

  return { items: normalized, conflicts };
}

/** Map verification state to claim confidence without leaking source credibility into epistemic confidence. */
function confidenceFromVerification(
  status: 'VERIFIED' | 'PARTIALLY_VERIFIED' | 'UNVERIFIED' | 'CONFLICTING'
): 'HIGH' | 'MEDIUM' | 'LOW' {
  switch (status) {
    case 'VERIFIED': return 'HIGH';
    case 'PARTIALLY_VERIFIED': return 'MEDIUM';
    case 'UNVERIFIED':
    case 'CONFLICTING':
    default: return 'LOW';
  }
}

/**
 * Stable identifier for a retrieved web source. The identifier is derived from
 * its canonical URL (or title + publisher fallback), not its array position.
 * Two independent 32-bit FNV-1a passes provide a compact deterministic key.
 */
export function createStableWebEvidenceId(sourceUrl: string, title = '', publisher = ''): string {
  const identity = String(sourceUrl || '').trim() || `${publisher.trim()}|${title.trim()}`;
  const input = identity.toLowerCase();
  const hash32 = (seed: number): number => {
    let hash = seed >>> 0;
    for (let index = 0; index < input.length; index++) {
      hash ^= input.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  };
  const high = hash32(0x811c9dc5).toString(16).padStart(8, '0');
  const low = hash32(0x9e3779b9).toString(16).padStart(8, '0');
  return `web-${high}${low}`;
}

/**
 * Production evidence retrieval boundary.
 */
export async function retrieveExternalEvidenceAsync(
  query: string, 
  route: string, 
  options?: { searchEnabled?: boolean, deepRetrieval?: () => ReturnType<typeof deepWebRetrieve>, activationPlan?: ControlActivationPlan, verifierLlm?: { provider?: string; model?: string; apiKey?: string; baseUrl?: string; ollamaBaseUrl?: string; signal?: AbortSignal } }
) {
  const nowStr = new Date().toISOString();
  let result: any;

  if (options?.searchEnabled === false) {
    result = {
      source: 'OFFLINE_MODE',
      sourceType: 'none',
      provenance: '',
      retrievedAt: nowStr,
      publishedAt: '',
      verificationStatus: 'UNVERIFIED',
      confidence: 'LOW',
      crossCheckResults: 'Search Mode ปิดอยู่: ระบบข้ามการสืบค้นและดึงข้อมูลภายนอกทั้งหมดตามคำสั่งผู้ใช้',
      content: 'ไม่ได้ดึงข้อมูลภายนอกเนื่องจากโหมดการค้นหาถูกปิดใช้งาน',
      isUnavailable: true,
      evidenceList: []
    };
  } else {
    try {
      // Resolve original article bodies before promoting search snippets to evidence.
      // Deep retrieval handles date constraints, index links and content eligibility.
      const deep = await (options?.deepRetrieval ? options.deepRetrieval() : deepWebRetrieve(query, { maxSearchResults: 10, maxArticlesToFetch: 8 }));
      const eligible = deep.articles.filter(article => article.summary_eligible && article.body?.trim());
      if (eligible.length > 0) {
        const evidenceList: EvidenceItem[] = eligible.map((article, index) => ({
          id: createStableWebEvidenceId(article.canonical_url || article.original_url, article.title, article.publisher),
          source: article.publisher || article.source_domain,
          content: `[${article.title}] ${article.body.slice(0, 10000)}`,
          sourceUrl: article.canonical_url || article.original_url,
          publishedAt: article.published_at,
          locator: article.title,
          credibilityScore: undefined,
          reliabilityScore: undefined,
          relevanceScore: undefined,
          strength: undefined,
          type: 'Empirical' as const,
          citationQuote: (article.snippet || article.body).slice(0, 500)
        }));
        result = {
          source: eligible[0].publisher || eligible[0].source_domain,
          sourceType: 'article',
          provenance: eligible[0].canonical_url,
          retrievedAt: nowStr,
          publishedAt: eligible[0].published_at || '',
          verificationStatus: 'UNVERIFIED',
          confidence: 'LOW',
          crossCheckResults: `Full article body extracted from ${eligible.length} source(s); claims require separate verification`,
          content: deep.evidenceModelText,
          searchQueries: [query],
          evidenceList
        };
      } else {
        // Headlines are discovery metadata, not factual evidence. Preserve the
        // retrieval diagnostic without passing snippets to the claim verifier.
        result = {
          source: 'UNAVAILABLE',
          sourceType: 'unavailable',
          provenance: '',
          retrievedAt: nowStr,
          publishedAt: '',
          verificationStatus: 'UNVERIFIED',
          confidence: 'LOW',
          crossCheckResults: deep.statusMessage,
          content: deep.evidenceModelText,
          searchQueries: [query],
          isUnavailable: true,
          evidenceList: []
        };
      }
    } catch (err) {
      console.warn('[PCA Engine] performWebSearch failed:', sanitizeErrorForLog(err));
    }

    result ||= {
      source: 'UNAVAILABLE',
      sourceType: 'unavailable',
      provenance: '',
      retrievedAt: nowStr,
      publishedAt: '',
      verificationStatus: 'UNVERIFIED',
      confidence: 'LOW',
      crossCheckResults: 'ไม่พบหลักฐานภายนอกที่ตรวจสอบได้จากการสืบค้นครั้งนี้',
      content: 'ไม่สามารถดึงหลักฐานจากแหล่งข้อมูลภายนอกที่ตรวจสอบได้',
      searchQueries: [String(query || '').toLowerCase().trim()],
      isUnavailable: true,
      evidenceList: []
    };
  }
  const rawEvidence = Array.isArray((result as any)?.evidenceList)
    ? (result as any).evidenceList
    : [];

  // X is a selective external evidence source: only call it when the user
  // explicitly asks about X/social discourse or when the query is freshness-sensitive.
  // This avoids spending X API quota on timeless questions.
  const shouldSearchX = (() => {
    if (options?.searchEnabled === false) return false;
    const normalizedQuery = String(query || '').toLowerCase();
    const signals = [
      /(^|\s)x(\s|$)/,
      /twitter/,
      /ทวิต(?:เตอร์)?/,
      /โซเชียล/,
      /social\s+media/,
      /กระแส/,
      /คนพูดถึง/,
      /พูดถึงอะไร/,
      /ล่าสุด/,
      /ข่าวล่าสุด/,
      /วันนี้/,
      /ตอนนี้/,
      /current/,
      /latest/,
      /breaking/,
      /trending/,
    ];
    return signals.some((signal) => signal.test(normalizedQuery));
  })();

  const xResult = shouldSearchX
    ? await searchXEvidence(query)
    : { enabled: false, evidenceList: [], searchQuery: query, status: 'NOT_REQUESTED' as const };

  const combinedEvidence = [
    ...rawEvidence,
    ...xResult.evidenceList.filter((xItem) =>
      !rawEvidence.some((item: EvidenceItem) => item.sourceUrl && item.sourceUrl === xItem.sourceUrl)
    ),
  ];

  const { items: evidenceList, conflicts } = normalizeAndAnalyzeEvidenceList(query, combinedEvidence, options?.activationPlan);

  if (evidenceList.length === 0) {
    return {
      ...result,
      source: 'UNAVAILABLE',
      sourceType: 'unavailable',
      provenance: '',
      retrievedAt: (result as any)?.retrievedAt || new Date().toISOString(),
      publishedAt: '',
      verificationStatus: 'UNVERIFIED',
      confidence: 'LOW',
      evidenceQuality: 'NONE',
      claimEvidenceLinks: [],
      crossCheckResults: 'ไม่สามารถยืนยันจากแหล่งข้อมูลภายนอกได้',
      content: 'ไม่สามารถดึงหลักฐานจากแหล่งข้อมูลภายนอกได้',
      searchQueries: [query],
      evidenceList: [],
      isUnavailable: true,
      conflicts: [],
       xSearchStatus: {
        requested: shouldSearchX,
        status: xResult.status,
        resultCount: xResult.evidenceList.length,
        ...(xResult.error ? { error: xResult.error } : {}),
      },
    };
  }

  const governableEvidence = evidenceList.map((item) => ({
    id: item.id,
    source: item.source,
    content: item.content,
    sourceUrl: item.sourceUrl,
    locator: (item as any).locator,
    documentId: (item as any).documentId
  }));
  const semanticVerification = options?.verifierLlm
    ? await verifyClaimAgainstEvidence(query, governableEvidence, options.verifierLlm)
    : null;
  const assessment = assessClaimEvidence({
    claim: query,
    evidence: governableEvidence,
    semanticLinks: semanticVerification?.relations || [],
    verificationMethod: semanticVerification ? 'EXPLICIT_VERIFIER' : 'NONE'
  });

  const distinctSources = new Set(
    evidenceList.map((item) => String(item.source || '').trim()).filter(Boolean)
  ).size;
  const measuredCredibility = evidenceList
    .map((item) => item.credibilityScore)
    .filter((score): score is number => typeof score === 'number' && Number.isFinite(score));
  const evidenceQuality = evidenceList.length === 0
    ? 'NONE'
    : measuredCredibility.length === 0
      ? 'UNMEASURED'
      : measuredCredibility.some((score) => score >= 85 || (score <= 1 && score >= 0.85))
        ? 'HIGH'
        : 'MEDIUM';

  return {
    ...result,
    evidenceList,
    conflicts,
    xSearchStatus: {
      requested: shouldSearchX,
      status: xResult.status,
      resultCount: xResult.evidenceList.length,
      ...(xResult.error ? { error: xResult.error } : {}),
    },
    claimEvidenceLinks: assessment.links,
    claimEvidenceLinkScores: assessment.linkScores,
    claimEvidenceLinkMethod: assessment.linkMethod,
    verificationStatus: conflicts.length > 0 ? 'CONFLICTING' : assessment.verificationStatus,
    confidence: confidenceFromVerification(conflicts.length > 0 ? 'CONFLICTING' : assessment.verificationStatus),
    evidenceQuality,
    crossCheckResults: [
      `Evidence retrieval: ${evidenceList.length} source(s) retrieved`,
      `distinct source labels: ${distinctSources}`,
      `conflicts detected: ${conflicts.length}`,
      `Claim verification: ${assessment.verificationStatus} — ${assessment.verificationReason}`,
      `Linker: ${assessment.linkMethod}`
    ].join(' | ')
  };
}

/** Production context-audit boundary using only explicit context signals. */
export function calculateContextAuditMetrics(rankedMemories: any[]) {
  const memories = Array.isArray(rankedMemories) ? rankedMemories : [];
  const turns: ConversationTurn[] = memories.map((memory: any) => ({
    role: 'user',
    content: String(memory?.content || '')
  } as ConversationTurn));
  return calculateGovernedContextAuditMetrics(turns);
}

/** Canonical context compression with governed audit metrics. */
export function generateCompressedContext(history: ConversationTurn[], existingCompressed?: any) {
  const turns = Array.isArray(history) ? history : [];
  const auditMetrics = calculateGovernedContextAuditMetrics(turns);

  if (turns.length === 0) {
    return {
      goal: 'ยังไม่มีบริบทประวัติการสนทนาในเซสชันนี้',
      facts: [],
      constraints: ['คุ้มครองเสรีภาพการตัดสินใจของผู้ใช้ (Preserve Human Agency)'],
      evidence: [],
      decision: [],
      openQuestions: [],
      auditMetrics,
      metrics: {
        originalEstimatedTokens: 0,
        compressedTokens: 0,
        reductionPercentage: 0,
        turnsCompressed: 0,
        lastCompressedAt: new Date().toISOString(),
      },
    };
  }

  const rawChars = turns.reduce((sum, turn) => sum + (turn.content || '').length, 0);
  const originalEstimatedTokens = Math.max(120, Math.round(rawChars * 0.75));
  const noiseRegex = /^(สวัสดี|สวัสดีครับ|สวัสดีค่ะ|หวัดดี|ขอบคุณ|ขอบคุณครับ|ขอบคุณค่ะ|hello|hi|thanks|thank you|ok|โอเค|กระผม|ดิฉัน)\b/i;
  const filteredTurns = turns.filter((turn) => {
    const text = (turn.content || '').trim();
    return !(text.length < 15 && noiseRegex.test(text));
  });
  const userTurns = filteredTurns.filter((turn) => turn.role === 'user');

  let goal = existingCompressed?.goal || '';
  if (userTurns.length > 0) {
    const firstUserQuery = userTurns[0].content.replace(noiseRegex, '').trim();
    const latestUserQuery = userTurns[userTurns.length - 1].content.replace(noiseRegex, '').trim();
    goal = firstUserQuery === latestUserQuery || userTurns.length === 1
      ? `วิเคราะห์เชิงลึกและเสนอแนะยุทธศาสตร์สำหรับโจทย์: "${firstUserQuery.slice(0, 150)}"`
      : `ประมวลผลยุทธศาสตร์หลัก: "${firstUserQuery.slice(0, 120)}" พร้อมประเด็นติดตาม: "${latestUserQuery.slice(0, 120)}"`;
  }

  const factsSet = new Set<string>(existingCompressed?.facts || []);
  filteredTurns.forEach((turn) => {
    const content = turn.content || '';
    const factMatches = content.match(/\[ข้อเท็จจริง\][^\n]+/g) || content.match(/Fact:[^\n]+/g);
    factMatches?.forEach((fact) => factsSet.add(fact.replace(/\[ข้อเท็จจริง\]|Fact:/, '').trim()));
  });

  const compressedTokens = Math.max(40, Math.round(originalEstimatedTokens * 0.35));
  return {
    goal,
    facts: Array.from(factsSet).slice(0, 8),
    constraints: ['รักษา Human Agency ของผู้ใช้เสมอ ห้ามตัดสินใจแทนมนุษย์อย่างเด็ดขาด'],
    evidence: [],
    decision: [],
    openQuestions: [],
    auditMetrics,
    metrics: {
      originalEstimatedTokens,
      compressedTokens,
      reductionPercentage: Number((((originalEstimatedTokens - compressedTokens) / originalEstimatedTokens) * 100).toFixed(1)) || 0,
      turnsCompressed: turns.length,
      lastCompressedAt: new Date().toISOString(),
    },
  };
}
