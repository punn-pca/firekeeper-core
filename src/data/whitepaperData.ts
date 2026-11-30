export interface WhitepaperSection {
  id: string;
  secNumber: string;
  titleTh: string;
  titleEn: string;
  badge?: string;
  summary: string;
  content: string[];
  subsections?: {
    subId: string;
    title: string;
    description: string;
    keyPoints?: string[];
    formula?: string;
    standardsRef?: string;
  }[];
}

export const WHITEPAPER_METADATA = {
  version: '1.0',
  title: 'FIRE KEEPER & PUNN PREDICTIVE COGNITIVE ARCHITECTURE (PCA)',
  subtitle: 'v1.0 Public Whitepaper: Product Boundary, Evidence Admission, Uncertainty, and Human Authority',
  lastUpdated: 'November 30, 2026',
  classification: 'Working AI Governance MVP — Public Scope and Claims Boundary',
  authors: 'Firekeeper Core Engineering & AI Cognitive Architecture Working Group',
  citation: 'FIRE KEEPER Project — v1.0 Public Whitepaper (2026)',
};

export const FULL_WHITEPAPER_MARKDOWN = `# FIRE KEEPER v1.0 Public Whitepaper
## Decision Quality Controls, Evidence Governance & Auditable AI

*Release Version: 1.0 (2026 Edition) · Working MVP Scope*

> **Documentation boundary:** เอกสารนี้อธิบายว่า FIRE KEEPER คืออะไร ทำอะไรได้ และขอบเขต implementation ปัจจุบันเท่านั้น รายละเอียดกรอบเป้าหมาย 5 responsibilities และขอบเขต capability อยู่ใน **PUNN PCA Specification (/punn-pca)**; วิธีใช้งานอยู่ที่ **Getting Started (/guide)**; API และ integration อยู่ที่ **Developer Docs (/developers)**; หนังสือ/บทความอยู่ที่ **Publication (/publication)**.

---

## Executive Summary

FIRE KEEPER เป็น Working AI Governance MVP และ Decision Intelligence Workspace ที่ช่วยจัดโครงสร้างข้อกล่าวอ้าง หลักฐานที่ผ่านการคัดกรอง ความไม่แน่นอน ความเสี่ยง และการทบทวนโดยมนุษย์

หลักสำคัญคือ **AI assists; human decides.** ระบบไม่ถือว่าคำตอบจากโมเดลเป็นข้อเท็จจริงโดยอัตโนมัติ และไม่สร้าง confidence, verification หรือ Bayesian probability เมื่อไม่มี measurement/provenance ที่รองรับ

## What the Product Provides

- Multi-provider AI runtime และ BYOK ตาม provider ที่ deployment เปิดใช้
- Evidence candidate admission with a conservative lexical relevance filter; this is not semantic verification
- Six active epistemic labels and explicit unknown / evidence-gap disclosure
- Dedicated competing-hypothesis stage is a STUB when requested; any alternatives in the answer are direct LLM-generated text, not independently compared
- Human decision authority; approval state depends on the configured governance workflow
- Request-scoped attachments; persistent document-library retrieval requires explicit user intent
- Decision Record และ SHA-256 based tamper-evident trace ตามขอบเขต runtime

## Evidence & Confidence Boundary

Evidence kind, verification status, source credibility, authority, quality, relevance และ claim-support เป็นคนละมิติและต้องไม่ใช้แทนกัน

- ไม่มี measured evidence → confidence ต้องเป็น N/A/null
- VERIFIED ไม่ได้แปลว่า quality = 100%
- Credibility ไม่ใช่ Authority และไม่ใช่ Bayesian likelihood
- Heuristic relevance ใช้ช่วย ranking ได้ แต่ไม่ถือเป็น empirical measurement
- Bayesian posterior and empirical confidence calibration are deferred from v1.0 public capability claims until probability provenance and calibration data are demonstrated

รายละเอียด taxonomy, stage gates และ canonical architecture ให้ยึด **/punn-pca** เป็น source of truth

## Auditability

Runtime รองรับ execution/trace identifiers, evidence/risk/conflict summaries, Decision Record และ SHA-256 integrity hashes เพื่อช่วยตรวจจับการเปลี่ยนแปลงของ trace ตามข้อมูลที่บันทึก

ขอบเขตที่ต้องแยกให้ชัด: tamper-evident hash ไม่เท่ากับ storage-enforced WORM, trusted timestamp หรือ external certification และ audit trace ไม่ได้พิสูจน์ว่าข้อเท็จจริงในคำตอบถูกต้องโดยอัตโนมัติ

## Deployment & Security Boundary

ระบบเป็น React/TypeScript + Express runtime และสามารถ deploy แบบ containerized service ได้ การเชื่อม provider, Firebase, logging หรือ enterprise integrations ขึ้นกับ configuration ของ deployment นั้น ๆ ข้อมูล secret ควรถูกจัดการฝั่ง server หรือผ่าน BYOK boundary ที่กำหนดไว้ ไม่ควรตีความเอกสารนี้เป็นการรับรอง security certification

## Human Agency

FIRE KEEPER เป็นระบบสนับสนุนการตัดสินใจ ไม่ใช่ผู้มีอำนาจตัดสินใจแทนมนุษย์ งานผลกระทบสูงควรมี human review/approval และแสดง assumptions, unknowns, conflicts และ evidence gaps อย่างชัดเจน

## Current vs Planned

**Current implementation increment:** conservative lexical evidence admission, exclusion of rejected candidates from the admitted evidence path, explicit opt-in for persistent document retrieval, trace diagnostics for evidence counts, and regression coverage. End-to-end session isolation and semantic relevance are not yet proven.

**Planned / requires separate validation:** storage-enforced immutability, external trusted timestamping, broader multimodal evidence anchoring, cross-organization verification และ integrations ที่ยังไม่มี deployment evidence

Roadmap ไม่ใช่คำรับประกันกำหนดส่งมอบ

---

## Canonical Documentation Map

| ต้องการอ่านเรื่อง | Source of truth |
| --- | --- |
| เริ่มใช้งาน | **/guide** |
| PCA v1.0 target operating model, six active tags, and capability boundaries | **/punn-pca** |
| Product/technical overview และ implementation boundary | **/whitepaper** (หน้านี้) |
| API, contracts, integration | **/developers** |
| Privacy, security, governance disclosures | **/privacy** |
| หนังสือ บทความ และงานเผยแพร่ | **/publication** |

*FIRE KEEPER Whitepaper เป็น overview ไม่ใช่สำเนา PCA Specification หรือ Publication.*`

export const WHITEPAPER_SECTIONS: WhitepaperSection[] = [
  {
    id: 'sec-exec', secNumber: 'SEC 0', titleTh: 'บทคัดย่อเชิงผู้บริหาร', titleEn: 'Executive Summary & Current Status', badge: 'Current Status',
    summary: 'ภาพรวมขอบเขตผลิตภัณฑ์ v1.0 และสถานะ Working AI Governance MVP',
    content: [
      'FIRE KEEPER v1.0 เป็น Working AI Governance MVP ที่ช่วยจัดโครงสร้างข้อกล่าวอ้าง หลักฐานที่ผ่านการคัดกรอง ความไม่แน่นอน ความเสี่ยง และการทบทวนโดยมนุษย์',
      'สถานะที่กล่าวอ้างได้คือ Decision Record และ SHA-256 tamper-evident audit trace ตามขอบเขต deployment ไม่ใช่ WORM immutable, trusted timestamp หรือ certification ภายนอก'
    ]
  },
  {
    id: 'sec-philosophy', secNumber: 'SEC 1', titleTh: 'ปรัชญาญาณวิทยาและผู้รักษาไฟ', titleEn: 'Epistemic Philosophy & Human Agency', badge: 'Core Philosophy',
    summary: 'AI สนับสนุนการคิด แต่มนุษย์ยังเป็นผู้มีอำนาจตัดสินใจ',
    content: [
      'PUNN คือผู้สร้างแนวคิดและสถาปัตยกรรม ไม่ใช่ชื่อ AI. ระบบจัดรูปแบบข้อมูลเพื่อให้ผู้ใช้ทบทวนได้ แต่ไม่เปิดเผย hidden chain-of-thought และไม่รับประกันความถูกต้องของคำตอบ',
      'No evidence is not a fact; plausible is not true; unknown is not false.'
    ]
  },
  {
    id: 'sec-pipeline', secNumber: 'SEC 2', titleTh: 'กรอบการทำงาน 5 ด้าน v1.0', titleEn: 'Five-Responsibility Target Operating Model', badge: 'Architecture',
    summary: 'กรอบเป้าหมาย 5 ด้าน ไม่ใช่การรับรองว่าทุก stage ผ่านการพิสูจน์ใน runtime',
    content: [
      'Intent & Scope, Evidence & Context, Competing Hypotheses, Risk & Options และ Human Boundary เป็น operating model เป้าหมายของ v1.0',
      'การมี stage ในเอกสาร โค้ด หรือ trace ไม่ใช่หลักฐานว่ามี substantive operation ทำงานจริง ต้องอาศัย runtime attestation และ end-to-end tests',
      'งานที่ policy หรือ deployment กำหนดให้อนุมัติต้องผ่าน workflow ของผู้มีอำนาจ โดย recommendation ไม่ใช่ approval'
    ]
  },
  {
    id: 'sec-confidence', secNumber: 'SEC 3', titleTh: 'ขอบเขตหลักฐานและความไม่แน่นอน', titleEn: 'Evidence Admission & Uncertainty Boundary', badge: 'Evidence Boundary',
    summary: 'ไม่เปลี่ยน heuristic เป็น probability หรือความแม่นยำที่ยืนยันไม่ได้',
    content: [
      'ตัวกรอง relevance ปัจจุบันเป็น lexical filter ไม่ใช่ semantic entailment หรือ factual verification; การถูก admit ไม่ได้ทำให้ evidence กลายเป็น VERIFIED',
      'Bayesian posterior และ empirical confidence calibration ถูกพักจาก public v1.0 capability claims จนกว่าจะมี probability provenance และ calibration dataset',
      'Hypotheses ต้องแยกว่าแข่งขันกันจริงหรือเป็นคนละมิติ และต้องมีหลักฐานที่ช่วยแยกความต่าง'
    ]
  },
  {
    id: 'sec-standards', secNumber: 'SEC 4', titleTh: 'มาตรฐานและธรรมาภิบาล', titleEn: 'Governance References & Boundaries', badge: 'Governance',
    summary: 'ออกแบบโดยอ้างอิงหลักการ governance ที่เกี่ยวข้อง แต่ไม่อ้างการรับรองภายนอก',
    content: [
      'กรอบอ้างอิงรวม NIST AI RMF, NIST CSF, ISO/IEC 42001 และแนวทางความเป็นส่วนตัวที่เกี่ยวข้อง',
      'Alignment ไม่เท่ากับ certification; การรับรองต้องเกิดจากกระบวนการภายนอกที่แยกต่างหาก'
    ]
  },
  {
    id: 'sec-audit', secNumber: 'SEC 5', titleTh: 'Audit Trace และความสมบูรณ์ของข้อมูล', titleEn: 'Tamper-Evident Audit Trace', badge: 'Auditability',
    summary: 'Integrity hash ช่วยตรวจการเปลี่ยนแปลงของข้อมูล ไม่ได้พิสูจน์ process หรือ answer correctness',
    content: [
      'Runtime บันทึก identifiers, governance/evidence/risk/conflict summaries, Decision Record และ SHA-256 integrity hashes ตามระดับ log ที่กำหนด',
      'การส่งออกหรือเชื่อมต่อ audit metadata ขึ้นอยู่กับ integration และ configuration ของ deployment; ไม่ควรอนุมานว่ามีการเปิดใช้ในทุก deployment',
      'Trace เป็น tamper-evident control ไม่ใช่ storage-enforced WORM, RFC 3161 trusted timestamp หรือ external certification'
    ]
  },
  {
    id: 'sec-roadmap', secNumber: 'SEC 6', titleTh: 'สถานะและทิศทาง', titleEn: 'Current Controls & Planned Work', badge: 'Roadmap',
    summary: 'แยก implementation, runtime verification และ certification ออกจากกัน',
    content: [
      'PR v1.0 increment มี lexical evidence admission, request-scoped attachment diagnostics, explicit document-library opt-in และ trace disclosure; ยังต้องทดสอบ end-to-end กับไฟล์จริงและ cross-session cases',
      'Multi-modal evidence, graph retrieval, storage-enforced immutability, trusted timestamping และ cross-organization verification ยังเป็นงานที่จะต้องทดสอบและมี deployment evidence ก่อนประกาศใช้'
    ]
  }
];