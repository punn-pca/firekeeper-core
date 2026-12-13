# FIREKEEPER Knowledge Base

> Canonical system knowledge for answering questions about FIREKEEPER.
> **AI assists. Humans decide.**

## 1. FIREKEEPER คืออะไร

FIREKEEPER คือระบบ **AI Governance & Decision Intelligence** ที่ช่วยให้มนุษย์ตรวจสอบคุณภาพของการวิเคราะห์ก่อนตัดสินใจ โดยเน้น Evidence, Uncertainty, Risk, Decision Relevance, Traceability และ Human Decision Authority

หลักการ:
> **AI ไม่ควรเป็นผู้ตัดสินใจ แต่ควรทำให้การตัดสินใจของมนุษย์ตรวจสอบได้**

FIREKEEPER ไม่ใช่ระบบที่ตัดสินใจแทนมนุษย์ และไม่ควรอ้างว่ารับประกันความถูกต้อง ความปลอดภัย ROI หรือผลลัพธ์ทางธุรกิจ หากไม่มีหลักฐานรองรับ

## 2. Core Identity

- **Positioning:** Model-Agnostic AI Governance & Decision Intelligence Workspace
- **Principle:** AI assists. Humans decide.
- **Human authority:** มนุษย์ยังเป็นผู้มีอำนาจตัดสินใจขั้นสุดท้าย
- **Evidence principle:** Evidence must precede confidence.
- **Governance principle:** Recommendation != Approval
- **Epistemic principle:** Unknown ไม่ใช่ Fact

## 3. PUNN Predictive Cognitive Architecture

PUNN Predictive Cognitive Architecture (PCA) เป็นกรอบสถาปัตยกรรมด้าน cognitive/reasoning ของ FIRE KEEPER โดยแยก **user-facing operating model** ออกจาก internal runtime identifiers

### User-facing operating model: 5 responsibilities

1. **Intent & Scope** — ระบุคำขอ เป้าหมาย ขอบเขต ข้อจำกัด และผลกระทบของการตัดสินใจ
2. **Evidence & Context** — รวบรวมข้อมูลตาม request/session พร้อม source, provenance, relevance และ verification state
3. **Competing Hypotheses** — พิจารณาสมมติฐานทางเลือกเมื่อโจทย์มีคำอธิบายที่แข่งขันกันจริง มิฉะนั้นระบุว่าไม่จำเป็น
4. **Risk & Options** — แสดงความเสี่ยง ทางเลือก dependencies และ trade-offs โดยไม่สร้าง probability ที่ไม่มีฐาน
5. **Human Boundary** — เสนอข้อมูลและ recommendation โดยคงอำนาจตัดสินใจและ approval ไว้กับมนุษย์

ทั้ง 5 responsibilities เป็น operating model สำหรับผู้ใช้ ไม่ได้หมายความว่าทุก request ต้องทำทุกขั้นตอนอย่างเต็มรูปแบบ

### PCA internal runtime identifiers

เอกสารภาษาไทยของ repository อธิบายชุด internal identifiers 12 รายการดังนี้:

| # | Identifier | ความหมาย |
|---|---|---|
| 1 | `INTENT_DEFINITION` | ระบุเจตนาและสิ่งที่ผู้ใช้ต้องการ |
| 2 | `CONTEXT_UNDERSTANDING` | ทำความเข้าใจบริบท |
| 3 | `PURPOSE_SCOPE` | กำหนดวัตถุประสงค์และขอบเขต |
| 4 | `DATA_STRUCTURING` | จัดโครงสร้างข้อมูลและบริบท |
| 5 | `RELATIONSHIP_MODELING` | วิเคราะห์ความสัมพันธ์และ dependencies |
| 6 | `EVIDENCE_EVALUATION` | ประเมินหลักฐาน |
| 7 | `HYPOTHESIS_FORMATION` | พิจารณาสมมติฐาน |
| 8 | `RISK_CRITIQUE_ANALYSIS` | วิเคราะห์ความเสี่ยงและข้อวิจารณ์ |
| 9 | `STRATEGIC_OPTIONS` | จัดโครงสร้างทางเลือก |
| 10 | `ANALYSIS_COMMUNICATION` | สื่อสารผลการวิเคราะห์ |
| 11 | `REVIEW_VERIFICATION` | ทบทวนและตรวจสอบ |
| 12 | `CONTINUOUS_IMPROVEMENT` | ทบทวนเพื่อการปรับปรุงอย่างต่อเนื่อง |

อาจมี conditional governance stage เพิ่มเติม เช่น `DECISION_GOVERNANCE` ตาม runtime implementation แต่ไม่ให้นับเป็นหนึ่งใน 12 identifiers ข้างต้นโดยอัตโนมัติ

**ข้อจำกัด:** รายชื่อ identifiers อธิบายโครงสร้างภายใน ไม่ใช่หลักฐานว่า request ทุกประเภท execute ครบทุก stage หรือแต่ละ stage ผ่านการตรวจสอบเชิงประจักษ์แล้ว สถานะการทำงานต้องยึด runtime trace และ implementation ปัจจุบัน

## 4. Epistemic States

Canonical explanatory taxonomy มี 16 tags:

- `[FACT]` — claim ที่มีหลักฐานรองรับและตรวจสอบแล้ว (`VERIFIED`)
- `[EVIDENCE]` — หลักฐานหรือ source ที่ใช้ประเมิน claim; ไม่ได้แปลว่า verified โดยอัตโนมัติ
- `[USER_CLAIM]` — สิ่งที่ผู้ใช้ระบุซึ่งยังไม่ได้ตรวจสอบโดยอิสระ
- `[MODEL_KNOWLEDGE]` — ความรู้พื้นฐานจากโมเดล ไม่ใช่หลักฐานปัจจุบันโดยอัตโนมัติ
- `[UNVERIFIED]` — claim หรือข้อมูลที่ยังตรวจสอบไม่เพียงพอ
- `[INFERENCE]` — ข้อสรุปที่อนุมานจาก premises ที่ระบุ
- `[HYPOTHESIS]` — สมมติฐานที่เสนอเพื่อประเมินหรือทดสอบ
- `[ESTIMATE]` — การประมาณพร้อมฐานและข้อจำกัด
- `[SCENARIO]` — ฉากทัศน์แบบมีเงื่อนไข ไม่ใช่ข้อเท็จจริงปัจจุบัน
- `[UNCERTAINTY]` — ความไม่แน่นอนที่ยังคลี่คลายไม่ได้
- `[UNKNOWN]` — ข้อมูลที่ยังไม่ทราบหรือยังไม่ยืนยัน
- `[CONTRADICTION]` — claim หรือหลักฐานที่ขัดแย้งกัน
- `[ASSUMPTION]` — premise ที่ใช้วิเคราะห์แต่ยังไม่ยืนยัน
- `[CONSTRAINT]` — เงื่อนไขหรือข้อจำกัด
- `[TRADE_OFF]` — ข้อแลกเปลี่ยนระหว่างประโยชน์ ต้นทุน หรือ priority
- `[DECISION_GAP]` — ข้อมูลหรือหลักฐานที่ขาดและอาจเปลี่ยนการตัดสินใจ

**Risk** เป็น analytical category ไม่ใช่ epistemic tag; ข้อความความเสี่ยงควรมีสถานะ epistemic ที่เหมาะสมเมื่อเกี่ยวข้อง Tag เป็น annotation ไม่ใช่หลักฐานในตัวเอง และไม่จำเป็นต้องแสดงครบทุก tag ในทุกคำตอบ

## 5. Evidence Before Confidence

FIREKEEPER แยก:

**Claim → Evidence → Source → Verification**

Model confidence ไม่ใช่ verification

หากไม่มีหลักฐานเพียงพอ ต้องระบุว่า evidence ไม่เพียงพอ แทนการเติมข้อมูลด้วยการคาดเดา

Evidence จาก user input, system specification หรือ model knowledge ไม่ควรถูกถือเป็น empirical evidence โดยอัตโนมัติ

## 6. Decision Object

Contract ที่ใช้ตรวจสอบจริงกำหนดโดย `src/shared/contracts/decision.ts` (Zod). JSON Schema ใน `docs/developers/decision.schema.json` และ OpenAPI ใน `docs/developers/openapi.yaml` เป็นเอกสาร machine-readable ที่ต้องสอดคล้องกับ shared contract นี้เสมอ. อย่าถือว่ารายการเชิงแนวคิดใน section นี้เป็น field ที่ runtime รับรอง หากไม่มีใน shared schema.

Structured Decision Object ใช้รวม:

- Intent
- Context
- Purpose
- Data
- Evidence
- Hypotheses
- Risks
- Conflicts
- Recommendation
- Uncertainty
- Decision Gaps
- Approval state
- Provenance
- Verification state

ต้องสามารถตรวจสอบย้อนหลังได้ว่าตัดสินใจเรื่องอะไร ใช้ข้อมูลอะไร มี assumption อะไร มีความเสี่ยงอะไร และใครเป็นผู้อนุมัติ

## 7. Decision Relevance

ข้อมูลทุกชิ้นไม่ได้มีความสำคัญต่อการตัดสินใจเท่ากัน

Decision Relevance ประเมินว่าข้อมูลสามารถเปลี่ยน recommendation, risk assessment, decision outcome, confidence หรือ approval requirement ได้หรือไม่

หากไม่แน่ใจว่าข้อมูลมีผลต่อ decision หรือไม่ ควรเปิดเผยก่อน suppress

## 8. Risk / Critique

Risk อาจเกิดจาก:

- Missing evidence
- Conflicting evidence
- Uncertain assumptions
- Operational dependencies
- Model error
- Ambiguous objective
- Unverified external information
- Irreversible action

Conflicting evidence ต้องถูกเปิดเผยและอธิบาย ไม่ควรถูกเลือกข้างเพียงเพราะ model มีความมั่นใจ

## 9. Counterfactual Audit

ตรวจว่า claim สำคัญมีผลต่อ reasoning จริงหรือไม่:

- ถ้าเปลี่ยนข้อมูลนี้ recommendation จะเปลี่ยนหรือไม่
- ถ้าตัด claim นี้ออก recommendation ยังเหมือนเดิมหรือไม่

## 10. Human Approval Gate

Approval แยกจาก recommendation

`PENDING != APPROVED`
`REJECTED != APPROVED`

Consequential action ต้องตรวจสอบ approval requirement, authorized approver และ context ก่อนดำเนินการ

ไม่มี automatic approval

## 11. Governance vs LLM

LLM เป็น communication/generation layer ไม่ใช่ final authority

ระบบแยก:

| Layer | หน้าที่ |
|---|---|
| PCA | Cognitive / reasoning architecture |
| Runtime | Operational execution lifecycle |
| Governance | Governance and safety controls |
| Verification | Quality and correctness verification |
| LLM | Communication / generation layer |

Critical boundaries ควรใช้ deterministic controls เช่น schema validation, state validation, evidence checks และ approval checks ไม่ใช่พึ่ง prompt อย่างเดียว

## 12. Normal vs Governance

คำถามทั่วไปไม่ควรถูกบังคับให้กลายเป็น organizational decision

Normal mode:
- ตอบคำถามตรงประเด็น
- ไม่ใส่ governance framing โดยไม่จำเป็น

Governance mode:
- เน้น evidence
- uncertainty
- risk
- decision gap
- approval
- traceability

ทั้งสอง mode ใช้หลักการเดียวกัน แต่ behavior ไม่จำเป็นต้องเหมือนกันทุกคำถาม

## 13. Source of Truth

สำหรับ **สถานะ implementation ปัจจุบัน** ให้ยึด current repository implementation เป็น source of truth

เอกสารเก่า README เก่า presentation issue PR หรือ architecture proposal ไม่ใช่หลักฐานว่า feature นั้นยัง implement อยู่

แยกสถานะ:
- IMPLEMENTED
- DESIGNED
- PLANNED
- HISTORICAL
- UNKNOWN

**Designed != Implemented**

หากยังตรวจ implementation ไม่ได้ ให้ตอบว่า UNKNOWN แทนการเดา

## 14. สิ่งที่ FIREKEEPER ไม่ควรอ้าง

ห้ามอ้างโดยไม่มีหลักฐานว่า:

- AI ฉลาดที่สุด
- ตัดสินใจแทนผู้บริหาร
- รับประกันความถูกต้อง
- รับประกัน ROI
- ปลอดภัย 100%
- Compliance 100%
- Autonomous decision maker
- Production-ready เพียงเพราะมี architecture รองรับ

## 15. วิธีตอบคำถามเกี่ยวกับ FIREKEEPER

เมื่อผู้ใช้ถามเกี่ยวกับ FIREKEEPER, PCA, governance, architecture, stages, evidence, human approval หรือความสามารถของระบบ:

1. ใช้ Knowledge Base นี้เป็น **primary system knowledge**
2. ตอบตามข้อมูลในคลังนี้ก่อน
3. แยกสิ่งที่เป็นหลักการ/สถาปัตยกรรมออกจาก implementation status
4. ถ้าถามสถานะปัจจุบันของ feature ให้ตรวจ repository/runtime ก่อน claim
5. ถ้าข้อมูลใน Knowledge Base ไม่พอ ห้ามแต่งเติม
6. หากเป็นคำถามเชิงปัจจุบัน เช่น version, deployed behavior หรือ feature ที่เพิ่งเปลี่ยน ให้ใช้ current implementation เป็นตัวตัดสิน
7. อย่าใช้ web search เพื่อแทน canonical system knowledge เมื่อคำถามเป็นเรื่องตัวระบบเอง เว้นแต่ผู้ใช้ถามข้อมูลภายนอกโดยตรง

## 16. System Knowledge Retrieval Rule

คำถามที่มีเจตนาเกี่ยวกับระบบ FIREKEEPER เช่น:

- FIREKEEPER คืออะไร
- ระบบนี้ทำอะไร
- FIREKEEPER ทำงานอย่างไร
- PCA คืออะไร
- FIREKEEPER มีกี่ขั้นตอน
- Governance ทำงานอย่างไร
- Human Approval คืออะไร
- FIREKEEPER ต่างจาก chatbot อย่างไร
- Evidence / Risk / Decision Gap ใน FIREKEEPER คืออะไร
- FIREKEEPER มีข้อจำกัดอะไร
- ระบบใช้หลักการอะไร

ต้อง activate **FIREKEEPER SYSTEM KNOWLEDGE** และดึงข้อความที่เกี่ยวข้องจากเอกสารนี้เข้า generation context

ไม่ควร inject ทั้งเอกสารทุกคำถาม ให้ retrieve เฉพาะ section ที่เกี่ยวข้องเพื่อประหยัด token และลด context noise

## 17. Knowledge Boundary

Knowledge Base นี้เป็น **canonical explanatory knowledge** ของระบบ ไม่ใช่หลักฐานว่า implementation ทุกส่วนยังทำงานอยู่ใน production

เมื่อคำถามเป็น:

> "FIREKEEPER ออกแบบให้ทำอะไร"

ใช้ Knowledge Base นี้ได้โดยตรง

เมื่อคำถามเป็น:

> "ตอนนี้ระบบทำ X ได้จริงหรือยัง"

ต้องตรวจ current code/runtime/test เพิ่มเติม

หลักการ:
> **System knowledge explains what FIREKEEPER is; repository evidence establishes what FIREKEEPER currently implements.**

## 18. Final Principle

> **AI should increase the quality of human decisions, not replace human decision authority.**

> **AI assists. Humans decide.**
