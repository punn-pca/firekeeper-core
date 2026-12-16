export type ResponseIntegrityFinding = {
  code: 'UNSUPPORTED_NUMERIC_TARGET' | 'UNSOURCED_INDUSTRY_STANDARD' | 'INCOMPLETE_MEASUREMENT_METHOD' | 'UNLABELED_INFERENCE' | 'UNVERIFIABLE_FUTURE_COMMITMENT';
  severity: 'WARNING';
  message: string;
  excerpt: string;
};

export interface ResponseIntegrityAudit {
  status: 'PASS' | 'WARNING';
  findings: ResponseIntegrityFinding[];
}

const NUMERIC_TARGET_CONTEXT = /(accuracy|ความถูกต้อง|resolution\s*rate|อัตรา(?:การ)?แก้(?:ไข|ปัญหา)|response\s*time|เวลาตอบสนอง|เวลา(?:รอ|แก้ปัญหา)|KPI|ตัวชี้วัด|เป้าหมาย|เกณฑ์|threshold|target|benchmark)/i;
const TARGET_LANGUAGE = /(เป้าหมาย|ต้อง|ควร|อย่างน้อย|ไม่เกิน|มากกว่า|น้อยกว่า|สูงกว่า|ต่ำกว่า|target|threshold|must|should|at least|no more than|greater than|less than|above|below|[<>≤≥]=?)/i;
const NUMERIC_VALUE = /\d+(?:[.,]\d+)?\s*(?:%|เปอร์เซ็นต์|วินาที|นาที|ชั่วโมง|วัน|ครั้ง|คะแนน|เท่า)?/i;
const EXPLICITLY_ILLUSTRATIVE = /(ตัวอย่าง(?:สมมติ|ประกอบ)?|สมมติ(?:ว่า)?|ตัวเลขสมมติ|เพื่อ(?:ยกตัวอย่าง|สาธิต)|illustrative|hypothetical|example only|fictional)/i;
const SOURCE_MARKER = /(https?:\/\/|\[[Ee][Vv][Ii][Dd][Ee][Nn][Cc][Ee]\]|\[\d+\]|\(แหล่งที่มา:|อ้างอิง:|source:|doi:|ISO\/IEC\s*\d|NIST\s+[A-Z])/i;
const INDUSTRY_STANDARD = /(มาตรฐานอุตสาหกรรม|industry\s+standard|industry\s+benchmark|เป็นมาตรฐานทั่วไป|standard\s+practice|best\s+practice)/i;
const MEASUREMENT_METHOD = /(A\s*\/\s*B\s*test|A-B\s*test|สุ่มตรวจ|สุ่มตัวอย่าง|sample(?:d|\s+size)?|sampling|วัดผล|วิธีวัด|เกณฑ์การให้คะแนน|evaluation\s+criteria)/i;
const INFERENTIAL_LANGUAGE = /(อาจ|เป็นไปได้|คาดว่า|น่าจะ|มีแนวโน้ม|สมมติฐาน|hypothesis|assume|likely|probably)/i;
const EPISTEMIC_LABEL = /(\[INFERENCE\]|\[HYPOTHESIS\]|\[ASSUMPTION\]|สมมติฐาน\s*\/\s*ข้อเสนอ|ข้ออนุมาน|สมมติฐาน)/i;
const FUTURE_PROMISE = /(เราจะ(?:ปรับปรุง|แก้ไข|พัฒนา|รับประกัน)|จะ(?:ปรับปรุง|แก้ไข|พัฒนาให้|ดำเนินการให้)ในอนาคต|รับประกันว่าจะ|we(?:'ll| will)\s+(?:improve|fix|deliver|guarantee)|will be fixed|guaranteed to improve)/i;


function cleanLines(text: string): string[] {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Deterministic, conservative response audit.
 * It flags unsupported claims for review; it never invents a target or blocks
 * the human decision-maker. Evidence must be cited alongside the relevant claim.
 */
export function auditResponseIntegrity(markdown: string): ResponseIntegrityAudit {
  const findings: ResponseIntegrityFinding[] = [];
  const lines = cleanLines(markdown);

  for (const line of lines) {
    const illustrative = EXPLICITLY_ILLUSTRATIVE.test(line);
    if (!illustrative && NUMERIC_TARGET_CONTEXT.test(line) && TARGET_LANGUAGE.test(line) && NUMERIC_VALUE.test(line) && !SOURCE_MARKER.test(line)) {
      findings.push({
        code: 'UNSUPPORTED_NUMERIC_TARGET',
        severity: 'WARNING',
        message: 'ตัวเลขที่มีลักษณะเป็นเป้าหมายหรือเกณฑ์ยังไม่มีแหล่งอ้างอิงในบรรทัดเดียวกัน; ระบุว่าเป็นตัวอย่างสมมติหรือเว้นเป้าหมายไว้ก่อน',
        excerpt: line.slice(0, 240),
      });
    }
    if (INDUSTRY_STANDARD.test(line) && !SOURCE_MARKER.test(line)) {
      findings.push({
        code: 'UNSOURCED_INDUSTRY_STANDARD',
        severity: 'WARNING',
        message: 'มีการอ้างมาตรฐานหรือแนวปฏิบัติอุตสาหกรรมโดยไม่มีแหล่งอ้างอิงที่ตรวจสอบได้',
        excerpt: line.slice(0, 240),
      });
    }
  }

  if (lines.some((line) => INFERENTIAL_LANGUAGE.test(line)) && !lines.some((line) => EPISTEMIC_LABEL.test(line))) {
    findings.push({
      code: 'UNLABELED_INFERENCE',
      severity: 'WARNING',
      message: 'พบถ้อยคำเชิงอนุมานหรือสมมติฐาน แต่ยังไม่มีป้ายกำกับแยกจากข้อเท็จจริง/ข้อมูลตามโจทย์',
      excerpt: lines.find((line) => INFERENTIAL_LANGUAGE.test(line))?.slice(0, 240) || '',
    });
  }

  const futurePromiseLine = lines.find((line) => FUTURE_PROMISE.test(line));
  if (futurePromiseLine) {
    findings.push({
      code: 'UNVERIFIABLE_FUTURE_COMMITMENT',
      severity: 'WARNING',
      message: 'พบคำมั่นว่าจะดำเนินการหรือปรับปรุงในอนาคต; ให้แทนด้วยการตรวจสอบหรือการดำเนินการที่ทำได้จริงในคำตอบปัจจุบัน',
      excerpt: futurePromiseLine.slice(0, 240),
    });
  }

  const methodLines = lines.filter((line) => MEASUREMENT_METHOD.test(line));
  if (methodLines.length) {
    const joined = lines.join(' ');
    const missing: string[] = [];
    if (!/(sample\s*size|ขนาดตัวอย่าง|จำนวนตัวอย่าง|n\s*=\s*\d+)/i.test(joined)) missing.push('ขนาดตัวอย่าง');
    if (!/(ช่วงเวลา|ระยะเวลา|ระหว่างวันที่|รายสัปดาห์|รายเดือน|\b\d+\s*(?:วัน|สัปดาห์|เดือน)\b|period)/i.test(joined)) missing.push('ช่วงเวลา');
    if (!/(วิธีสุ่ม|สุ่มแบบ|random(?:ized)?|stratified|sampling method)/i.test(joined)) missing.push('วิธีสุ่ม');
    if (!/(ผู้ตรวจ|ผู้ประเมิน|reviewer|evaluator|auditor)/i.test(joined)) missing.push('ผู้ตรวจ');
    if (!/(เกณฑ์(?:การ)?ให้คะแนน|rubric|scoring criteria|evaluation criteria)/i.test(joined)) missing.push('เกณฑ์ให้คะแนน');
    if (missing.length) {
      findings.push({
        code: 'INCOMPLETE_MEASUREMENT_METHOD',
        severity: 'WARNING',
        message: `วิธีวัดยังระบุรายละเอียดไม่ครบ: ขาด${missing.join('、')}`,
        excerpt: methodLines[0].slice(0, 240),
      });
    }
  }

  return { status: findings.length ? 'WARNING' : 'PASS', findings };
}
