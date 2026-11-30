# FIRE KEEPER Core (ฉบับภาษาไทย)

[English Version](README.md) | **ภาษาไทย**

**FIRE KEEPER** คือชั้นการกำกับดูแล (Governance Layer) และระบบปัญญาเพื่อการตัดสินใจ (Decision Intelligence) ของ **PUNN Predictive Cognitive Architecture (PCA)** ซึ่งเป็นกรอบการทำงานของ AI สำหรับการให้เหตุผลเชิงโครงสร้าง การตรวจสอบความถูกต้องของหลักฐาน การจัดการความไม่แน่นอน และการรักษาอำนาจการควบคุมของมนุษย์

> **หลักการสำคัญ:** AI มีหน้าที่สนับสนุนการตัดสินใจ แต่มนุษย์ยังคงเป็นผู้ถือครองอำนาจในการตัดสินใจสูงสุด (AI supports the decision. Humans retain decision authority.)

---

## FIRE KEEPER คืออะไร?

FIRE KEEPER คือระบบที่นำแนวคิดการกำกับดูแลของ PUNN Predictive Cognitive Architecture มาพัฒนาใช้งานจริง มีเป้าหมายเพื่อให้การให้เหตุผลที่ขับเคลื่อนด้วย AI มี**โครงสร้างชัดเจน ตรวจสอบย้อนกลับได้ อิงหลักฐานเชิงประจักษ์ และมีความรับผิดชอบ** โดยไม่ปล่อยให้คำตอบดิบจากโมเดลภาษาขนาดใหญ่ (LLM) ถูกนำมาใช้เป็นข้อสรุปที่ปราศจากการตรวจสอบ

โปรเจกต์นี้มี codebase แบบ Full-Stack ที่อยู่ระหว่างการพัฒนา: หน้าจอโต้ตอบ React สำหรับพื้นที่ปฏิบัติการ, รันไทม์ API ด้วย Express, ระบบ State Machine ด้านการกำกับดูแล, ระบบบันทึกการตรวจสอบย้อนกลับด้วยการเข้ารหัสลับ (Cryptographic Audit Logging), กลไกด้านหลักฐานและ Governance และชุดทดสอบ Regression โดยบางโมดูลด้าน Reasoning และ Calibration ยังอยู่ในสถานะทดลองหรือพักการใช้งานตามขอบเขต v1.0
> **สถานะใบอนุญาต:** เวอร์ชันปัจจุบันของ repository เป็น source-available ภายใต้ Business Source License 1.1 (BSL 1.1) ไม่ใช่ Open Source license อนุญาตให้ใช้แบบ non-production; การใช้ใน production ต้องมี commercial license แยกต่างหาก เว้นแต่ `LICENSE` จะระบุ Additional Use Grant ไว้ โปรดดู [`LICENSE`](LICENSE) และ [`NOTICE`](NOTICE) ส่วนเวอร์ชันเก่าที่เคยเผยแพร่ภายใต้ Apache License 2.0 ยังคงอยู่ภายใต้สิทธิ์เดิมของเวอร์ชันนั้น

---

## รูปแบบการทำงาน FIRE KEEPER v1.0

FIRE KEEPER v1.0 กำหนดขอบเขตการทำงานที่ผู้ใช้มองเห็นเป็น 5 กระบวนการหลัก นี่คือขอบเขตเป้าหมายของ v1.0 ไม่ใช่การรับรองว่าทุกขั้นผ่านการพิสูจน์ใน Production แล้ว รายละเอียดการย้าย Runtime และเกณฑ์ Release อยู่ใน [`docs/FIREKEEPER_V1_SCOPE.md`](docs/FIREKEEPER_V1_SCOPE.md) และ [`docs/FIREKEEPER_V1_PUBLIC_CLAIMS.md`](docs/FIREKEEPER_V1_PUBLIC_CLAIMS.md)

1. **Intent & Scope** — ระบุเจตนา เป้าหมาย ข้อจำกัด และผลกระทบของการตัดสินใจ
2. **Evidence & Context** — รวบรวมหลักฐานที่ผูกกับ Request พร้อมที่มา ตำแหน่ง ความเกี่ยวข้อง และสถานะการตรวจสอบ
3. **Competing Hypotheses** — เป้าหมายคือเปรียบเทียบทางเลือก 2–3 ข้อเมื่อเหมาะกับโจทย์ แต่ runtime ปัจจุบันเป็น STUB เมื่อผู้ใช้ร้องขอ; ทางเลือกที่ปรากฏในคำตอบเป็นข้อความจาก LLM โดยตรง ไม่ใช่ผลเปรียบเทียบที่ผ่านการตรวจสอบ
4. **Risk & Options** — แสดงความเสี่ยง ทางเลือก ความเชื่อมโยง และข้อแลกเปลี่ยน โดยไม่สร้างค่าความน่าจะเป็นขึ้นเอง
5. **Human Boundary** — ให้คำแนะนำพร้อมข้อจำกัด โดยมนุษย์ยังคงเป็นผู้มีอำนาจตัดสินใจ และต้องผ่าน Approval Workflow เมื่อมีนโยบายกำหนด

Repository ยังคงมีชื่อ Stage ภายในจาก PCA รุ่นเดิมเพื่อรองรับความเข้ากันได้ระหว่างการย้ายระบบ การมีชื่อ Stage ในโค้ดหรือ Trace ไม่ได้พิสูจน์ว่ามีการประมวลผลจริง ต้องยึดสถานะที่มาจาก Runtime เท่านั้น

### ขอบเขตความสามารถ v1.0

- Epistemic Tags ที่ใช้แสดงผลมี 6 รายการ: `[FACT]`, `[USER_CLAIM]`, `[UNKNOWN]`, `[INFERENCE]`, `[RISK]`, `[TRADE_OFF]`
- พักการอ้าง Bayesian posterior/calibration จนกว่าจะมีที่มาของค่าความน่าจะเป็นและชุดข้อมูลสอบเทียบเชิงประจักษ์
- พัก Full MECE/ACH, Admiralty A–F และ Relationship DAG เต็มรูปแบบ
- Memory ใช้เป็นบริบทเท่านั้น ไม่ถือเป็นหลักฐานประกอบการตัดสินใจโดยอัตโนมัติ
- คง SHA-256 event chain และ hash สำหรับตรวจสอบความถูกต้องไว้ก่อน จนกว่าจะมีผลวัดประสิทธิภาพรองรับการเปลี่ยนแปลง

**สถานะผลิตภัณฑ์:** Working AI Governance MVP — ยังไม่ใช่ Proven Enterprise AI Governance Platform

---
## รูปแบบการกำกับดูแล (Governance Model)

FIRE KEEPER ยึดมั่นในหลักการ **การกำกับดูแลที่สอดคล้องกับหลักฐานเชิงประจักษ์ (Evidence-Aligned Governance)** ภายใต้กฎพื้นฐานที่เข้มงวด:

```text
IMPLEMENTED (ทำโค้ดแล้ว)  ≠  VERIFIED (ตรวจสอบแล้ว)  ≠  CERTIFIED (รับรองแล้ว)
```

ความสามารถของระบบที่ถูกเขียนขึ้นในโค้ด ไม่ได้หมายความว่าความสามารถนั้นผ่านการทดสอบเชิงประจักษ์หรือได้รับการรับรองจากองค์กรภายนอก ระบบมี runtime attestation สำหรับความรับผิดชอบ 5 ด้าน โดยอ้างอิง event ที่ runtime บันทึกจริง แต่ยังไม่ครอบคลุม legacy stage ทุกตัว และยังไม่มี stage ใดได้รับสถานะ PROVEN:

| สถานะ (State) | ความหมาย | การทำงานของระบบ |
| --- | --- | --- |
| `VERIFIED` / `EMPIRICAL_VERIFIED` | ตรวจยืนยันเฉพาะข้อกล่าวอ้าง ภายใต้วิธีและขอบเขตที่ระบุ | ไม่ใช่สถานะรับรองระบบโดยรวม และไม่ใช่การรับประกันคำตอบ |
| `IMPLEMENTED` | โค้ดทำงานได้ แต่ยังอยู่ระหว่างรอการทดสอบเทียบเคียงเชิงประจักษ์ | แสดงผลพร้อมคำเตือนขอบเขตข้อจำกัด |
| `NOT_VERIFIED` | การประเมินแบบฮิวริสติกส์ทั่วไป ข้อมูลภายนอกยังไม่ได้รับการยืนยัน | ต้องระบุข้อจำกัดและห้ามนำเสนอเป็นข้อเท็จจริงที่ตรวจยืนยันแล้ว |
| `INSUFFICIENT_EVIDENCE` | ไม่มีหลักฐานที่วัดผลได้ หรือไม่มีแหล่งอ้างอิงที่น่าเชื่อถือ | คงสถานะ UNKNOWN / N/A และห้ามสร้างหลักฐานหรือความมั่นใจขึ้นเอง |
| `THEORETICAL` | ข้อเสนอแนะเชิงแนวคิดหรือสถาปัตยกรรมทางทฤษฎีเท่านั้น | ใช้เป็นข้อมูลประกอบเท่านั้น ห้ามใช้สั่งการ |

---

## ขอบเขตความเชื่อมั่นและความน่าจะเป็น (Confidence & Probability Boundary)

v1.0 พักการอ้าง Bayesian posterior และ empirical confidence calibration ในฐานะความสามารถที่เปิดใช้งานและผ่านการพิสูจน์ จนกว่าจะมีที่มาของ prior/likelihood และชุดข้อมูลสอบเทียบที่เหมาะสม

- การไม่มีหลักฐานไม่ทำให้ข้อกล่าวอ้างกลายเป็นข้อเท็จจริง
- ความน่าเชื่อถือของแหล่งข้อมูล ความเกี่ยวข้อง การสนับสนุนข้อกล่าวอ้าง และสถานะการตรวจสอบ เป็นคนละมิติ
- สิ่งที่ยังไม่รู้ต้องคงสถานะ UNKNOWN ไม่สร้างเปอร์เซ็นต์ความมั่นใจขึ้นเอง
- หากไม่มีการวัดผลและฐาน calibration ที่ตรวจสอบได้ ให้ใช้ N/A หรือ null

ดู [FIRE KEEPER v1.0 Public Claims](docs/FIREKEEPER_V1_PUBLIC_CLAIMS.md) สำหรับขอบเขตการกล่าวอ้างทั้งหมด

---

## การตรวจสอบย้อนกลับและการเข้ารหัสลับ (Cryptographic Auditability)

FIRE KEEPER มีกลไกการรักษาความปลอดภัยและตรวจสอบย้อนกลับระดับ Audit-Grade:

- **Execution Trace Hash Chaining:** ทุกขั้นตอนในการตัดสินใจจะถูกแฮชเชื่อมโยงกันเป็นห่วงโซ่แบบลำดับ (`eventHash = SHA256(prevHash + stepData)`)
- **Merkle Tree Root Calculation:** คำนวณ Merkle Root ของเหตุการณ์ทั้งหมดเพื่อสร้าง錨 (Anchor) ในการยืนยันความถูกต้องของข้อมูลทั้งชุด
- **Tamper-evident trace:** SHA-256 chaining และ Merkle-root logic ช่วยตรวจจับ trace ที่ไม่สอดคล้องกัน แต่ไม่ใช่การอ้างว่า storage เป็น WORM immutable
- **Sensitive Data Redaction:** ระบบ Audit Sanitizer อัตโนมัติคอยตัด API Keys, Token, รหัสผ่าน และข้อมูลส่วนบุคคล (PII) ออกก่อนบันทึกลงฐานข้อมูลและก่อน Export

---

---

## สถานะปัจจุบัน

FIRE KEEPER v1.0 อยู่ในสถานะ **Working AI Governance MVP** และยังไม่ควรเรียกว่า Proven Enterprise AI Governance Platform

สิ่งที่เปิดเผยใน v1.0 ต้องยึด runtime และหลักฐานจริง:
- ใช้หก epistemic labels: [FACT], [USER_CLAIM], [UNKNOWN], [INFERENCE], [RISK], [TRADE_OFF]
- Evidence relevance ปัจจุบันเป็น conservative lexical filter ไม่ใช่ semantic entailment หรือ factual verification
- Current-turn attachments เป็น request-scoped; persistent document retrieval ต้องเกิดจากคำขออย่างชัดเจน
- Competing Hypotheses stage เป็น STUB เมื่อผู้ใช้ร้องขอการวิเคราะห์แบบนี้; ทางเลือกในคำตอบไม่ใช่ผล ACH ที่ผ่านการเปรียบเทียบอิสระ
- Bayesian posterior และ empirical confidence calibration ยังไม่ใช่ความสามารถที่ประกาศใน v1.0
- SHA-256/Merkle mechanisms ใช้เป็น integrity signal ไม่ใช่หลักฐานว่า process ทำงานครบ คำตอบถูกต้อง หรือ storage เป็น WORM

สถานะนี้เป็นขอบเขตปัจจุบันของ v1.0 และต้องแยก **IMPLEMENTED ≠ VERIFIED ≠ CERTIFIED** เสมอ

---

## การรองรับโมเดลหลากหลายค่าย (Multi-Provider & Model Architecture)

FIRE KEEPER ใช้ชั้นเชื่อมต่อแบบ provider-agnostic โดย provider และ model ที่ใช้ได้จริงขึ้นกับ configuration ของ deployment นั้น ๆ ไม่ควรตีความรายชื่อ provider เป็น governance capability

- **Groq:** รองรับผ่าน provider path แบบ OpenAI-compatible เมื่อเปิดใช้งาน
- **OpenAI-compatible providers:** รองรับการกำหนด provider/base URL ตาม deployment
- **Local / custom providers:** รองรับเมื่อ configuration ของ deployment มี adapter ที่เกี่ยวข้อง
- การเปลี่ยน provider/model ไม่เปลี่ยนขอบเขต governance v1.0: AI เป็น advisory, สถานะ evidence แยกจาก model output และอำนาจอนุมัติยังอยู่กับมนุษย์

---

## การจัดเก็บข้อมูลและความปลอดภัยของ BYOK

FIRE KEEPER แยกการทำงานเป็น 2 โหมดอย่างชัดเจน:
- **Offline Mode:** conversation, memory และ settings อยู่ในเครื่องผู้ใช้ และไม่บันทึกลง Firestore ของ Hosted Mode
- **Hosted Mode:** Backend บันทึก conversation, memory และ audit log ของผู้ใช้ที่ยืนยันตัวตนแล้ว โดยกำหนดวันหมดอายุที่ปรับค่าได้ ดูรายละเอียดใน [นโยบายการเก็บรักษาข้อมูล](docs/DATA_RETENTION.md)
- **BYOK API Key:** เก็บใน `localStorage` ของเบราว์เซอร์ ส่งเข้า backend เฉพาะตอนเรียก provider ที่เลือก และไม่เขียนลง Firestore หรือดิสก์ของเซิร์ฟเวอร์ Backend จะลบ reference จาก request และปล่อยตัวแปรคีย์หลังจบงาน แต่ string ใน JavaScript ไม่สามารถ zeroize หน่วยความจำแบบรับประกันได้
- **ผู้ใช้ควบคุมได้:** สามารถล้าง เปลี่ยน หรือ rotate คีย์จาก Chat Settings

ห้ามโฆษณา Hosted Mode ว่าเป็น “Zero-Persistence”

---

## โครงสร้างโปรเจกต์ (Project Structure)

```text
firekeeper-core/
├── docs/                        # เอกสารข้อกำหนดสถาปัตยกรรมและการกำกับดูแล
│   ├── ARCHITECTURE.md          # โครงสร้างสถาปัตยกรรมระบบและการทำงานแต่ละชั้น
│   ├── EVIDENCE_MODEL.md        # วงจรชีวิตของหลักฐานและสถานะทางญาณวิทยา
│   ├── FIRE_KEEPER_SPEC.md      # ข้อกำหนดทางวิศวกรรมและคุณสมบัติระบบ
│   ├── GOVERNANCE.md            # นโยบายการกำกับดูแลและการควบคุมโดยมนุษย์
│   ├── PUBLIC_RELEASE.md        # ขอบเขตความปลอดภัยและแนวทางการเผยแพร่สาธารณะ
│   └── screenshots/             # ภาพหน้าจอระบบและสเปกโครงสร้าง
├── public/                      # ไฟล์ Static, โลโก้ และภาพเวกเตอร์
├── scripts/                     # ชุดสคริปต์ทดสอบระบบ การสอบเทียบ และความปลอดภัย
│   ├── testGovernance.ts        # ทดสอบการบังคับใช้นโยบาย (BLOCK, REVISE, PASS)
│   ├── testConfidenceCalibration.ts # ทดสอบสูตรคณิตศาสตร์และน้ำหนักคะแนน
│   ├── testAdversarialAudit.ts  # ทดสอบการดัดแปลงแฮชและ Merkle Root ปลอม
│   └── testConversationMerge.ts # ทดสอบการซิงค์ข้อมูล LocalStorage/Firestore
├── src/
│   ├── components/              # UI Components (Workspace, Audit Viewer, ConfidenceCard)
│   ├── context/                 # State Management ระดับแอปและเซสชันการสนทนา
│   ├── lib/                     # ตัวเชื่อมต่อ Firebase Client และสิ่งแวดล้อม
│   ├── server/                  # API และระบบประมวลผลฝั่งเซิร์ฟเวอร์
│   │   ├── middleware/          # ระบบรักษาความปลอดภัย, Auth และ Rate Limiting
│   │   └── services/            # เอนจิน PCA, รันไทม์ AI, State Machine ตรวจสอบหลักฐาน
│   └── types.ts                 # โครงสร้าง Type ทางภาษา TypeScript
├── server.ts                    # จุดเริ่มต้นของ Express Backend Server
├── package.json                 # การตั้งค่า Dependencies และคำสั่ง Build Pipeline
├── vite.config.ts               # การตั้งค่า Vite พร้อม Tailwind CSS v4
├── README.md                    # คู่มือภาพรวมโครงการ (ภาษาอังกฤษ)
├── README.th.md                 # คู่มือภาพรวมโครงการ (ภาษาไทย)
├── SECURITY_AUDIT.md            # เอกสารประเมินสถาปัตยกรรมความปลอดภัย
├── WHITEPAPER.md                # เอกสาร Whitepaper เชิงทฤษฎีของ PCA
└── CHANGES.md                   # บันทึกประวัติการแก้ไขและปรับปรุงความปลอดภัย
```

---

## การติดตั้งและเริ่มใช้งานในเครื่อง (Run Locally)

### สิ่งที่จำเป็นต้องมี (Prerequisites)

- **Node.js:** v18.0.0 ขึ้นไป (แนะนำ Node.js 20+)
- **npm:** v9.0.0 ขึ้นไป
- **DeepSeek API Key:** จำเป็นต้องมีสำหรับฟังก์ชัน AI (`DEEPSEEK_API_KEY`)
- **การตั้งค่า Firebase:** ระบุในไฟล์ `firebase-applet-config.json`

### 1. ติดตั้งโปรเจกต์

```bash
git clone https://github.com/punn-pca/firekeeper-core.git
cd firekeeper-core
npm install
```

### 2. ตั้งค่าไฟล์สภาพแวดล้อม (Environment Variables)

คัดลอกไฟล์ `.env.example` เป็น `.env` และกรอกค่าที่จำเป็น:

```bash
cp .env.example .env
```

ตัวแปรสำคัญในระบบ:

| ตัวแปร | คำอธิบาย |
| --- | --- |
| `DEEPSEEK_API_KEY` | คีย์ API ของ DeepSeek สำหรับเรียกใช้โมเดล `deepseek-chat` และ `deepseek-reasoner` |
| `APP_URL` | URL ฐานของแอปพลิเคชัน (ใช้สำหรับ Callback และ CORS) |
| `FIREKEEPER_ADMIN_PASSWORD` | รหัสผ่านสำหรับเข้าสู่ระบบผู้ดูแลระบบ (เพื่อดู Telemetry) |
| `ADMIN_UID` | Firebase UID ของผู้ดูแลระบบที่ได้รับสิทธิ์พิเศษ |
| `SERVICE_SECRET` | คีย์ลับสำหรับ Worker หรือฟังก์ชันเบื้องหลัง |

### 3. รัน Development Server

รันทั้ง Frontend Vite และ Backend Express พร้อมกันในโหมดพัฒนา:

```bash
npm run dev
```

เปิดใช้งานผ่านเบราว์เซอร์ที่ `http://localhost:5173` (หรือตามพอร์ตที่แสดงใน Terminal)

### 4. การรันชุดทดสอบ (Test Suite)

FIRE KEEPER รันคำสั่ง regression ที่ดูแลต่อเนื่อง ครอบคลุม governance, การเชื่อม Claim กับ Evidence, ขอบเขตของ probability, ความสมบูรณ์ของ cryptographic audit, ความปลอดภัยเครือข่าย, session และ decision-quality extensions. ณ วันที่ 1 ตุลาคม 2026 `npm test` เรียกใช้ regression test 40 ชุด รวมการทดสอบ server-authoritative conversation/prompt boundary โดยให้ `package.json` เป็นรายการอ้างอิงที่เป็นปัจจุบัน:

```bash
npm test
```

หรือเลือกรันการตรวจสอบบางส่วนได้ (ตัวอย่าง):

```bash
# ทดสอบการบังคับใช้นโยบายการกำกับดูแล (BLOCK, REVISE, PASS)
npx tsx scripts/testGovernance.ts

# ทดสอบสูตรคำนวณคณิตศาสตร์และการสอบเทียบความเชื่อมั่น
npx tsx scripts/testConfidenceCalibration.ts

# ทดสอบความทนทานต่อการโจมตีและการปลอมแปลงข้อมูลรหัสลับ (Adversarial Audit)
npx tsx scripts/testAdversarialAudit.ts

# ทดสอบการผสานข้อมูลข้ามเซสชัน Local/Firestore และป้องกัน Race Condition
npx tsx scripts/testConversationMerge.ts
```

### 5. ตรวจสอบ Type และ Lint

```bash
npm run lint
```

### 6. การ Build สำหรับ Production

สร้าง Bundle สำหรับการใช้งานจริงผ่าน Vite และ esbuild:

```bash
npm run build
npm run start
```

---

## การสอดคล้องกับมาตรฐานสากล (Standards Alignment)

FIRE KEEPER ได้รับการออกแบบตามแนวทางของกรอบมาตรฐานความปลอดภัยและการกำกับดูแล AI ระดับสากล:

- **ISO/IEC 42001:2023:** Artificial Intelligence Management System (ระบบการจัดการปัญญาประดิษฐ์)
- **NIST AI Risk Management Framework (AI RMF 1.0):** ฟังก์ชัน Governance, Map, Measure, Manage
- **NIST Cybersecurity Framework (CSF 2.0)**
- **Trusted timestamping:** ยังไม่อ้างว่า RFC 3161 integration ถูก implement แล้ว

> *หมายเหตุ: การอ้างอิงมาตรฐานข้างต้นเป็นการอธิบายแนวทางการออกแบบและสถาปัตยกรรมทางวิศวกรรม มิได้เป็นการอ้างว่าได้รับการรับรองจากองค์กรภายนอก (Third-Party Certification)*

---

## ดัชนีเอกสารทั้งหมด (Documentation Index)

- [`docs/FIREKEEPER_V1_SCOPE.md`](docs/FIREKEEPER_V1_SCOPE.md) — ขอบเขตและ operating model เป้าหมาย v1.0
- [`docs/FIREKEEPER_V1_PUBLIC_CLAIMS.md`](docs/FIREKEEPER_V1_PUBLIC_CLAIMS.md) — ข้อกล่าวอ้างที่อนุญาตและขอบเขตความสามารถ

- [`README.md`](README.md) — คู่มือและภาพรวมโครงการฉบับภาษาอังกฤษ (English)
- [`docs/`](docs/) — เอกสาร Cognitive Architecture และ Epistemic Transparency
- [`docs/developers/`](docs/developers/) — Developer Portal, Decision Object และ JSON Schema
- [`WHITEPAPER.md`](WHITEPAPER.md) — เอกสารทฤษฎีฉบับขยาย
- [`docs/FIRE_KEEPER_SPEC.md`](docs/FIRE_KEEPER_SPEC.md) — ข้อกำหนดเชิงเทคนิคและคุณลักษณะของระบบฉบับสมบูรณ์
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — สถาปัตยกรรมระบบ การแบ่งเลเยอร์ และวงจรการประมวลผล
- [`docs/EVIDENCE_MODEL.md`](docs/EVIDENCE_MODEL.md) — โมเดลการจำแนกหลักฐานและวงจรชีวิตความรู้
- [`docs/GOVERNANCE.md`](docs/GOVERNANCE.md) — นโยบายการกำกับดูแลและการควบคุมโดยมนุษย์
- [`docs/PUBLIC_RELEASE.md`](docs/PUBLIC_RELEASE.md) — ขอบเขตการเปิดเผยสาธารณะและการรักษาความปลอดภัย
- [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md) — การประเมินความปลอดภัย การควบคุมสิทธิ์ และการตรวจสอบภายใน
- [`CHANGES.md`](CHANGES.md) — บันทึกประวัติการปรับปรุง แก้ไข และการตรวจสอบระบบ
