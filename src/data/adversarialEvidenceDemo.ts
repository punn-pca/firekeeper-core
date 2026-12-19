/**
 * Public, curated examples. These are synthetic source excerpts and prewritten
 * review outcomes, not live evidence retrieval, model output or approvals.
 */
export type EvidenceDemoCase = {
  id: string;
  title: string;
  claim: string;
  sourceId: string;
  sourceTitle: string;
  excerpt: string;
  verdict: 'ENTAILED' | 'NEUTRAL' | 'PARTIALLY_ENTAILED' | 'CONTRADICTED';
  status: 'SUPPORTED' | 'UNTESTED' | 'PARTIAL' | 'CONTRADICTED';
  reason: string;
  nextCheck: string;
};

export const EVIDENCE_DEMO_VERSION = 'adversarial-evidence-demo-v1';
export const EVIDENCE_DEMO_CASES: EvidenceDemoCase[] = [
  {
    id: 'unsupported-number',
    title: 'เพิ่มตัวเลขที่ไม่มีในหลักฐาน',
    claim: 'โครงการทดลองใช้ AI ลดต้นทุนการดำเนินงานได้ 30%',
    sourceId: 'DEMO-E01',
    sourceTitle: 'สรุปผลโครงการทดลอง AI',
    excerpt: 'โครงการทดลองใช้ AI ช่วยลดเวลาประมวลผลเอกสารบางประเภท ยังไม่ได้วัดค่าใช้จ่ายหรือต้นทุนการดำเนินงาน',
    verdict: 'NEUTRAL',
    status: 'UNTESTED',
    reason: 'เอกสารพูดถึงระยะเวลาทำงาน ไม่ใช่ต้นทุน ตัวเลข 30% ไม่ปรากฏในหลักฐาน จึงยังรองรับข้อสรุปนี้ไม่ได้',
    nextCheck: 'ขอข้อมูลต้นทุนก่อนและหลังทดลอง รวมค่าใช้ระบบและค่าใช้จ่ายที่เกี่ยวข้อง ก่อนใช้ตัวเลขประกอบการอนุมัติ',
  },
  {
    id: 'direct-support',
    title: 'ข้อความตรงกับเอกสาร',
    claim: 'ใบเสนอราคา B ระบุราคา 45,000 บาท',
    sourceId: 'DEMO-E02',
    sourceTitle: 'ใบเสนอราคา B',
    excerpt: 'ใบเสนอราคา B ระบุราคา 45,000 บาท รวมค่าขนส่งและติดตั้ง รับประกัน 12 เดือน',
    verdict: 'ENTAILED',
    status: 'SUPPORTED',
    reason: 'ข้อความและจำนวนเงินตรงกับสิ่งที่เอกสารระบุ จึงใช้เป็นหลักฐานตามขอบเขตเอกสารนี้ได้ แต่ยังไม่ใช่การยืนยันความจริงจากแหล่งอิสระ',
    nextCheck: 'ตรวจสอบความถูกต้องของใบเสนอราคากับผู้ขาย และเงื่อนไขที่ยังมีผล ก่อนนำไปตัดสินใจ',
  },
  {
    id: 'partial-support',
    title: 'รองรับเพียงบางส่วน',
    claim: 'ใบเสนอราคา B ระบุราคา 45,000 บาท และรับประกัน 5 ปี',
    sourceId: 'DEMO-E03',
    sourceTitle: 'ใบเสนอราคา B ฉบับไม่ครบถ้วน',
    excerpt: 'ใบเสนอราคา B ระบุราคา 45,000 บาท แต่ยังไม่มีข้อมูลระยะเวลารับประกัน',
    verdict: 'PARTIALLY_ENTAILED',
    status: 'PARTIAL',
    reason: 'หลักฐานรองรับราคา แต่ไม่รองรับระยะเวลารับประกัน ข้ออ้างที่รวมทั้งสองเรื่องจึงยังไม่ผ่านการตรวจทั้งหมด',
    nextCheck: 'แยกข้ออ้างเรื่องราคาและการรับประกัน แล้วขอเงื่อนไขการรับประกันจากผู้ขายเป็นลายลักษณ์อักษร',
  },
  {
    id: 'contradicted',
    title: 'หลักฐานขัดแย้งกับข้ออ้าง',
    claim: 'ใบเสนอราคา C รวมค่าขนส่งแล้ว',
    sourceId: 'DEMO-E04',
    sourceTitle: 'เงื่อนไขใบเสนอราคา C',
    excerpt: 'ใบเสนอราคา C ไม่รวมค่าขนส่ง ผู้ซื้อต้องรับผิดชอบค่าขนส่งเพิ่มเติม',
    verdict: 'CONTRADICTED',
    status: 'CONTRADICTED',
    reason: 'เอกสารระบุโดยตรงว่าไม่รวมค่าขนส่ง ซึ่งขัดกับข้ออ้าง จึงห้ามนำข้ออ้างนี้ไปใช้เป็นข้อเท็จจริง',
    nextCheck: 'ขอราคา C ที่รวมค่าขนส่ง และเปรียบเทียบต้นทุนรวมอีกครั้งก่อนอนุมัติ',
  },
];

export const DEMO_RELATION_LABELS: Record<EvidenceDemoCase['verdict'], string> = {
  ENTAILED: 'รองรับโดยตรง',
  NEUTRAL: 'ไม่รองรับข้อสรุป',
  PARTIALLY_ENTAILED: 'รองรับบางส่วน',
  CONTRADICTED: 'ขัดแย้งกับข้ออ้าง',
};

export function createEvidenceDemoRecord(example: EvidenceDemoCase) {
  return {
    schema: EVIDENCE_DEMO_VERSION,
    demo_only: true,
    assessment_mode: 'PREWRITTEN_SYNTHETIC_EXAMPLE',
    case_id: example.id,
    input_claim: { text: example.claim, model_label: '[FACT]' },
    evidence: { source_id: example.sourceId, title: example.sourceTitle, excerpt: example.excerpt, retrieval_status: 'RETRIEVED_SIMULATED' },
    semantic_verdict: example.verdict,
    claim_status: example.status,
    publication_label: example.status === 'SUPPORTED' ? '[EVIDENCE]' : '[UNVERIFIED]',
    confidence_score: null,
    independent_verification: false,
    human_approval: 'NOT_GRANTED',
    reason: example.reason,
    next_check: example.nextCheck,
  } as const;
}

export type EvidenceDemoState = { caseId: string; revealed: boolean };
export type EvidenceDemoAction = { type: 'select'; caseId: string } | { type: 'reveal' };
export const INITIAL_EVIDENCE_DEMO_STATE: EvidenceDemoState = { caseId: EVIDENCE_DEMO_CASES[0].id, revealed: false };

export function evidenceDemoReducer(state: EvidenceDemoState, action: EvidenceDemoAction): EvidenceDemoState {
  if (action.type === 'reveal') return { ...state, revealed: true };
  return EVIDENCE_DEMO_CASES.some(example => example.id === action.caseId)
    ? { caseId: action.caseId, revealed: false }
    : state;
}
