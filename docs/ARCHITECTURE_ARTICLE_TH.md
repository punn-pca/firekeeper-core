# FIRE KEEPER — สถาปัตยกรรมและขอบเขตความสามารถ

**Product position:** Model-Agnostic AI Governance & Decision Intelligence Workspace  
**Release qualification:** Working AI Governance MVP — ยังไม่ใช่ Proven Enterprise AI Governance Platform  
**Core principle:** AI assists. Humans decide.

เอกสารนี้อธิบายสถาปัตยกรรมจาก repository ปัจจุบัน โดยแยกสิ่งที่มีอยู่ในโค้ดออกจากสิ่งที่ผ่านการทดสอบ การใช้งานจริง และการรับรองจากบุคคลภายนอก

## 1. FIRE KEEPER ทำหน้าที่อะไร

FIRE KEEPER เป็น workspace สำหรับจัดโครงสร้างการวิเคราะห์โดย AI ช่วยแยกข้อมูล หลักฐาน ข้ออ้าง การอนุมาน ความไม่แน่นอน ความเสี่ยง และทางเลือก เพื่อให้มนุษย์ตรวจสอบและตัดสินใจเอง

ระบบไม่ได้รับประกันว่าคำตอบจากโมเดลจะถูกต้อง และไม่ได้เปิดเผย hidden chain-of-thought แต่แสดงข้อมูลประกอบการวิเคราะห์และสถานะที่ runtime บันทึกได้

## 2. สถาปัตยกรรมที่อยู่ใน repository

```text
React 19 + Vite
       |
       | HTTPS / SSE
       v
Cloudflare Workers (Hono)
       |
       +---- D1 (hosted application records)
       |
       +---- R2 (optional; only when bucket binding is provisioned)
       |
       +---- Configured AI provider APIs

Local development / regression:
Vite + server.ts (Node.js / Express)
```

Production Worker entry point: `worker/index.ts`  
Cloudflare configuration: `wrangler.jsonc`  
Database migrations: `migrations/`  
Local Node/Express entry point: `server.ts`

Firebase-related dependencies or legacy modules may remain in the repository. Their presence does not establish that production traffic uses Firestore; equally, do not claim they have all been removed until imports, dependencies, and any historical data obligations have been checked.

## 3. รูปแบบการทำงานที่ผู้ใช้เห็น

v1.0 สื่อสารความสามารถผ่าน 5 ความรับผิดชอบ:

1. **Intent & Scope** — ทำความเข้าใจคำขอ เป้าหมาย ขอบเขต และข้อจำกัด
2. **Evidence & Context** — จัดข้อมูลพร้อมแหล่งที่มา ความเกี่ยวข้อง และสถานะการตรวจสอบ
3. **Competing Hypotheses** — พิจารณาทางเลือกเมื่อโจทย์มีสมมติฐานแข่งขันกันจริง
4. **Risk & Options** — แสดงความเสี่ยง ทางเลือก และข้อแลกเปลี่ยนโดยไม่สร้างตัวเลขที่ไม่มีฐาน
5. **Human Boundary** — นำเสนอข้อมูลและข้อเสนอแนะ โดยคงอำนาจตัดสินใจไว้กับมนุษย์

Repository อาจยังมีชื่อ stage ภายในจากสถาปัตยกรรมรุ่นก่อน การปรากฏของ stage identifier ไม่ได้พิสูจน์ว่าทุก request ประมวลผลครบทุก stage ต้องยึด execution trace จริง

## 4. หลักฐานและสถานะความรู้

ระบบต้องแยก:

- `FACT`: ข้อกล่าวอ้างที่มีผลการตรวจสอบและหลักฐานรองรับ
- `EVIDENCE`: ข้อมูลหรือแหล่งที่นำมาใช้ประเมิน ไม่ได้แปลว่าผ่านการยืนยันแล้ว
- `USER_CLAIM`: สิ่งที่ผู้ใช้ระบุ
- `INFERENCE`: ข้อสรุปจาก premises ที่ระบุ
- `UNKNOWN` / `UNVERIFIED`: สิ่งที่ยังไม่สามารถยืนยันได้
- `UNCERTAINTY` / `CONTRADICTION`: ความไม่แน่นอนหรือหลักฐานที่ขัดแย้งกัน

การค้นพบ URL, การ retrieve, การจัดอันดับแหล่งข้อมูล หรือการคำนวณ hash ไม่ได้พิสูจน์ว่า claim เป็นจริง การใช้ `VERIFIED` ต้องมีผล claim-to-evidence verification และวิธีตรวจสอบที่ระบุได้

## 5. Audit และความสมบูรณ์ของข้อมูล

โค้ดมีการใช้ SHA-256 และ hash-linking ในเส้นทาง trace/audit บางส่วนเพื่อช่วยตรวจจับการเปลี่ยนแปลงเมื่อเทียบกับ hash ที่บันทึกไว้

กลไกดังกล่าวไม่ใช่หลักฐานยืนยันความจริงของเนื้อหา ไม่ได้แปลว่า storage เป็น WORM/immutable และไม่เท่ากับการตรวจสอบอิสระจากผู้ตรวจประเมินภายนอก การกล่าวว่า audit สำเร็จต้องผูกกับ record และ verification ที่เกิดขึ้นจริง

## 6. มาตรฐานและขอบเขตการรับรอง

FIRE KEEPER อาจอ้างอิงแนวทางจาก NIST AI RMF, NIST CSF และ ISO/IEC 42001 ในการออกแบบ แต่การอ้างอิงมาตรฐานไม่ใช่การรับรอง การผ่านข้อกำหนด หรือการรับรองจากหน่วยงานภายนอก

ใช้คำสถานะให้ชัด:

- **IMPLEMENTED** — มี implementation ใน codebase
- **VERIFIED** — มีผลทดสอบหรือหลักฐานเชิงประจักษ์รองรับขอบเขตที่ระบุ
- **CERTIFIED** — ได้รับการรับรองจากหน่วยงานอิสระที่เกี่ยวข้องเท่านั้น

## 7. Provider และ Model IDs

ระบบรองรับ provider ตาม adapter และ configuration ที่มีใน runtime เช่น DeepSeek, Gemini, OpenAI, Anthropic และ provider ที่เข้ากันได้ การมีชื่อ provider หรือ model ใน UI/configuration ไม่รับประกันว่า API model ID นั้นยังเปิดให้ใช้ ต้องตรวจสอบกับเอกสาร/API model list ปัจจุบันของผู้ให้บริการและทดสอบ connection ก่อนประกาศว่าใช้งานได้

## 8. สิ่งที่ยังไม่ควรกล่าวอ้าง

หากไม่มีหลักฐานเฉพาะ ห้ามสื่อว่า FIRE KEEPER:

- เป็นแพลตฟอร์ม Enterprise ที่ผ่านการพิสูจน์ในตลาดแล้ว
- ได้รับ ISO/IEC 42001 หรือ NIST certification/compliance
- ผ่าน independent security audit
- สอบเทียบ Bayesian confidence เชิงประจักษ์แล้ว
- ทำงานครบทุก PCA stage ในทุกคำขอ
- ให้ WORM storage หรือ immutable audit ledger
- รับประกันว่า AI output ถูกต้องหรือปราศจาก hallucination

**FIRE KEEPER ช่วยให้การวิเคราะห์มีโครงสร้างและตรวจสอบได้มากขึ้น โดยไม่ตัดสินใจแทนมนุษย์**

---

*อ้างอิง implementation และเอกสารใน [FIRE KEEPER Core](https://github.com/punn-pca/firekeeper-core). สถานะ production ต้องตรวจสอบจาก deployment และ runtime evidence แยกต่างหาก.*