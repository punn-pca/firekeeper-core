# FIRE KEEPER v1.0: ขอบเขตความสามารถที่ตรวจสอบได้ และสิ่งที่ยังไม่ควรอ้าง

> **AI assists. Humans decide.**  
> FIRE KEEPER เป็น Model-Agnostic AI Governance & Decision Intelligence Workspace ในสถานะ Working AI Governance MVP ไม่ใช่ Proven Enterprise AI Governance Platform

## ทำไมต้องลดคำกล่าวอ้าง

ระบบ AI ที่ตอบได้ดีไม่ได้แปลว่าข้อสรุปมีหลักฐานรองรับ และการมี audit hash ก็ไม่ได้แปลว่ากระบวนการให้เหตุผลทำงานครบทุกขั้น FIRE KEEPER จึงแยกสามเรื่องออกจากกัน:

1. **Integrity** — ข้อมูล trace ที่บันทึกไว้เปลี่ยนแปลงหรือไม่
2. **Process execution** — runtime ทำงานตามที่อ้างจริงหรือไม่
3. **Epistemic validity** — หลักฐานรองรับข้อกล่าวอ้างและคำตอบหรือไม่

SHA-256 ช่วยตรวจความคงสภาพของข้อมูลเมื่อเทียบกับ hash ที่คำนวณไว้ แต่ไม่ได้พิสูจน์ว่าข้อมูลต้นทางเป็นจริง stage ทำงานจริง หรือคำตอบถูกต้อง

## Operating model v1.0

v1.0 จัดขอบเขตผลิตภัณฑ์เป็น 5 ความรับผิดชอบ:

1. **Intent & Scope** — ทำความเข้าใจคำขอ เป้าหมาย ข้อจำกัด และผลกระทบ
2. **Evidence & Context** — รวบรวมหลักฐานที่ผูกกับ request พร้อม source, locator, relevance และ verification status
3. **Competing Hypotheses** — เป้าหมายคือพิจารณาทางเลือก 2–3 ข้อเมื่อโจทย์เหมาะสม แต่ runtime ปัจจุบันเป็น STUB เมื่อร้องขอ; ทางเลือกที่อยู่ในคำตอบเป็นข้อความจาก LLM โดยตรง ไม่ใช่ผลเปรียบเทียบสมมติฐานที่ผ่านการตรวจสอบ
4. **Risk & Options** — แสดงความเสี่ยง ช่องว่างข้อมูล ทางเลือก และ trade-offs โดยไม่สร้างความน่าจะเป็นที่ไม่มีข้อมูลรองรับ
5. **Human Boundary** — ให้คำแนะนำโดยไม่ยึดอำนาจตัดสินใจหรืออนุมัติแทนมนุษย์

นี่คือ target operating model ไม่ใช่หลักฐานว่าทั้งห้า stage ผ่านการพิสูจน์อิสระใน runtime แล้ว ชื่อ stage ภายในรุ่นเก่าที่คงอยู่ใน repository ไม่ควรถูกนำไปใช้เป็นคำโฆษณาความสามารถ

## Evidence & Context: สิ่งที่โค้ด increment ปัจจุบันทำ

การเปลี่ยนแปลง v1.0 increment เพิ่ม conservative lexical relevance filter และการเปิดเผยผลการคัดกรอง:

- ไฟล์แนบในคำขอปัจจุบันถูกแยกเป็น request-scoped input
- การค้นคลังเอกสารเดิมต้องเกิดจากคำขออย่างชัดเจน ไม่ดึงเอกสารเก่ามาเป็น ambient evidence สำหรับคำถามทั่วไป
- candidate ที่ถูกปฏิเสธจะไม่เข้าสู่ admitted evidence set และไม่ควรถูกแสดงเป็นแหล่งอ้างอิงที่สนับสนุนคำตอบ
- trace รับข้อมูลจำนวนไฟล์แนบและจำนวน chunk ที่ parse, admit หรือ reject เมื่อ runtime มีข้อมูลนั้น
- Official Publication hash ถูกแยกจาก canonical evidence hash และตรวจความตรงกันก่อนรับเข้า evidence path

**ข้อจำกัด:** lexical overlap ไม่ใช่ semantic entailment, claim verification หรือการพิสูจน์ความจริง การผ่าน relevance gate ไม่ทำให้หลักฐานกลายเป็น VERIFIED การทดสอบ end-to-end กับเอกสารจริงและการแยกข้าม session ยังเป็น release gate

## Epistemic vocabulary

v1.0 ใช้ป้ายกำกับหลัก 6 รายการ:

- [FACT] — มีหลักฐานที่ผ่านการตรวจยืนยันอย่างชัดเจน
- [USER_CLAIM] — ผู้ใช้เป็นผู้กล่าวหรือให้ข้อมูล ยังไม่ยืนยันอิสระ
- [UNKNOWN] — ยังไม่มีข้อมูลพอจะยืนยัน
- [INFERENCE] — ข้อสรุปที่อนุมานจาก premises
- [RISK] — ความเป็นไปได้ของผลเสีย โดยไม่แต่ง probability
- [TRADE_OFF] — ข้อแลกเปลี่ยนระหว่างทางเลือก

ป้ายกำกับเป็นตัวช่วยสื่อสารสถานะ ไม่ใช่สิ่งที่พิสูจน์ความจริงด้วยตัวเอง

## สิ่งที่พักการอ้างใน v1.0

- Bayesian posterior และ empirical confidence calibration
- Full ACH / MECE และการสร้างสมมติฐานหลายข้อทุกคำถาม
- Admiralty A–F scoring
- Full relationship / causal DAG
- Zero contamination หรือ absolute isolation หากไม่มีผลทดสอบเฉพาะขอบเขต
- Enterprise readiness, certification, WORM storage หรือ trusted timestamp ที่ไม่มีหลักฐานแยกต่างหาก

## Capability attestation และ completeness theater

สถานะเป้าหมายของแต่ละ stage คือ PROVEN, PARTIAL, STUB, NOT_IMPLEMENTED และ NOT_ASSESSED แต่ generic stage attestation ยังไม่ควรถูกอ้างว่าครอบคลุมทุก stage จนกว่าจะมี runtime contract และ test ที่รองรับจริง

หาก stage เป็น STUB หรือ NOT_IMPLEMENTED ต้องเปิดเผยเมื่อมีผลต่อคำตอบ หาก stage ไม่ได้ถูกเรียกใช้ ให้ระบุ NOT_ATTEMPTED หรือ NOT_APPLICABLE ตามเหตุผล ไม่ใช้ hash ที่ VALID มาแทนการพิสูจน์ process

## Human authority

Recommendation ไม่ใช่ Approval งานที่ policy กำหนดต้องผ่าน workflow ของผู้มีอำนาจอนุมัติ PENDING และ REJECTED ไม่ใช่สถานะอนุมัติ และโมเดลไม่สามารถอนุมัติคำแนะนำของตัวเอง

## Standards reference

ISO/IEC 42001 และ NIST AI RMF ใช้เป็นแหล่งอ้างอิงด้านการออกแบบ governance เท่านั้น ไม่ใช่ใบรับรองหรือหลักฐาน compliance ของผลิตภัณฑ์

## Release qualification

ก่อนเปลี่ยนสถานะจาก Working AI Governance MVP ต้องมี end-to-end evidence สำหรับไฟล์จริง, request/user/workspace/session isolation, relevant/irrelevant/conflicting evidence, rejected-evidence exclusion, stage attestation, measured trace timing, human approval states และชุดทดสอบเต็ม

เอกสารอ้างอิงหลัก:
- [FIREKEEPER v1.0 Scope](FIREKEEPER_V1_SCOPE.md)
- [FIREKEEPER v1.0 Public Claims](FIREKEEPER_V1_PUBLIC_CLAIMS.md)
- [Product & System Specification](FIRE_KEEPER_SPEC.md)
