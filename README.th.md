# FIRE KEEPER Core (ฉบับภาษาไทย)

[English Version](README.md) | **ภาษาไทย**

**FIRE KEEPER** คือชั้นการกำกับดูแล (Governance Layer) และระบบ Decision Intelligence ของ **PUNN Predictive Cognitive Architecture (PCA)** สำหรับช่วยวิเคราะห์ข้อมูล หลักฐาน ความเสี่ยง และความไม่แน่นอน โดยคงอำนาจการตัดสินใจไว้กับมนุษย์

> **หลักการสำคัญ:** AI supports the decision. Humans retain decision authority.
>
> **Product position:** Model-Agnostic AI Governance & Decision Intelligence Workspace

---

## FIRE KEEPER คืออะไร?

FIRE KEEPER Core เป็น repository ที่มีโค้ด Frontend/Backend, governance logic, evidence processing, decision contracts, security controls, audit/trace logic และ regression tests สำหรับระบบ FIRE KEEPER

ระบบไม่ได้ถือว่าคำตอบจาก LLM เป็นข้อสรุปที่ผ่านการตรวจสอบโดยอัตโนมัติ โดยแยก retrieval, evidence, verification, inference, risk และ human decision boundary ออกจากกันตามที่ runtime และ governance layer กำหนด

**สถานะผลิตภัณฑ์:** Working AI Governance MVP — **ยังไม่ใช่ Proven Enterprise AI Governance Platform**

**สถานะใบอนุญาต:** repository ปัจจุบันใช้ **Business Source License 1.1 (BUSL-1.1)** ตาม `package.json` และ `LICENSE` ไม่ควรเรียกว่า Open Source เว้นแต่เงื่อนไขของใบอนุญาตจะรองรับการใช้งานนั้น

---

## รูปแบบการทำงาน v1.0

ในระดับที่ผู้ใช้มองเห็น v1.0 ใช้ **5-stage operating model**:

1. **Intent & Scope** — ตีความคำขอ เป้าหมาย ขอบเขต ข้อจำกัด และผลกระทบของการตัดสินใจ
2. **Evidence & Context** — รวบรวมหลักฐานตาม request/session พร้อม provenance, relevance และ verification state
3. **Competing Hypotheses** — สร้างสมมติฐานทางเลือก 2–3 ข้อเมื่อโจทย์มีคำอธิบายที่แข่งขันกันจริง มิฉะนั้นสามารถระบุ `NOT_REQUIRED`
4. **Risk & Options** — วิเคราะห์ความเสี่ยง ทางเลือก dependencies และ trade-offs โดยไม่สร้าง probability ที่ไม่มีฐานวัดผล
5. **Human Boundary** — แสดง recommendation และ uncertainty โดยไม่ยึดอำนาจตัดสินใจแทนมนุษย์ และใช้ approval workflow เมื่อ policy กำหนด

5 stages นี้คือ **user-facing operating model** ไม่ใช่การบอกว่าในทุก request จะมี reasoning operation ครบทุก stage

### PCA Runtime 12 Stages

โค้ดปัจจุบันยังมี **PCA 12-stage runtime structure** เป็น canonical internal stage identifiers และมี conditional governance stage 9.5 เพิ่มเติม:

| # | Runtime Stage |
|---|---|
| 1 | `INTENT_DEFINITION` — Intent Definition |
| 2 | `CONTEXT_UNDERSTANDING` — Context Understanding |
| 3 | `PURPOSE_SCOPE` — Purpose & Scope |
| 4 | `DATA_STRUCTURING` — Data Structuring & Memory Retrieval |
| 5 | `RELATIONSHIP_MODELING` — Relationship Modeling |
| 6 | `EVIDENCE_EVALUATION` — Evidence Evaluation |
| 7 | `HYPOTHESIS_FORMATION` — Hypothesis Formation |
| 8 | `RISK_CRITIQUE_ANALYSIS` — Risk & Critique Analysis |
| 9 | `STRATEGIC_OPTIONS` — Strategic Options |
| 9.5 | `DECISION_GOVERNANCE` — Conditional governance stage |
| 10 | `ANALYSIS_COMMUNICATION` — Analysis Communication |
| 11 | `REVIEW_VERIFICATION` — Review & Verification |
| 12 | `CONTINUOUS_IMPROVEMENT` — Continuous Improvement & Human Agency |

**ข้อสำคัญ:** Stage 9.5 เป็น governance stage เพิ่มเติม ไม่ใช่หนึ่งใน 12 canonical PCA identifiers และบาง stage ถูก skip ตาม intent เช่น `GREETING` หรือ `SIMPLE_QUERY` ตาม runtime controller

ดังนั้น **ชื่อ 12 stages ในโค้ดไม่ได้หมายความว่า request ทุกประเภทประมวลผลครบ 12 stages เสมอไป** สถานะ execution ต้องยึด runtime trace จริง

---

## Epistemic Taxonomy

สเปก v1.0 กำหนดป้ายกำกับข้อมูลสำหรับผู้ใช้ 16 ป้าย ตรงกับชุดที่ Cloudflare Worker อนุญาตให้โมเดลใช้ เลือกเฉพาะป้ายที่ตรงกับข้อความ ไม่ต้องใส่ครบทุกป้ายในแต่ละคำตอบ:

- `[FACT]` — ข้อกล่าวอ้างที่มีหลักฐานและสถานะการตรวจสอบเป็น `VERIFIED`
- `[EVIDENCE]` — หลักฐานหรือแหล่งข้อมูลที่ใช้ประเมิน claim; ไม่ได้หมายความว่าหลักฐานนั้น verified แล้ว
- `[USER_CLAIM]` — สิ่งที่ผู้ใช้ระบุหรืออ้างเองและยังไม่ได้ตรวจสอบโดยอิสระ
- `[MODEL_KNOWLEDGE]` — ความรู้เดิมของโมเดล ซึ่งต้องไม่ถูกถือเป็นหลักฐานปัจจุบันโดยอัตโนมัติ
- `[UNVERIFIED]` — ข้อกล่าวอ้างหรือสถานะที่ยังตรวจสอบไม่เพียงพอจากหลักฐานปัจจุบัน
- `[INFERENCE]` — ข้อสรุปที่อนุมานจาก premises ที่ระบุ
- `[HYPOTHESIS]` — สมมติฐานที่เสนอเพื่อการทดสอบหรือหาหลักฐานเพิ่ม
- `[ESTIMATE]` — การประมาณการตัวเลข เวลา หรือผลกระทบ พร้อมระบุฐานและข้อจำกัด
- `[SCENARIO]` — ฉากทัศน์แบบมีเงื่อนไข ไม่ใช่ข้อเท็จจริงปัจจุบัน
- `[UNCERTAINTY]` — ความไม่แน่นอนที่ยังไม่สามารถคลี่คลายได้
- `[UNKNOWN]` — ข้อมูลที่ยังไม่ทราบหรือยังไม่สามารถยืนยันได้
- `[CONTRADICTION]` — ข้อกล่าวอ้างหรือหลักฐานที่ขัดแย้งกันและต้องตรวจสอบต่อ
- `[ASSUMPTION]` — premise ที่ใช้ในการวิเคราะห์แต่ยังไม่ได้ยืนยันเป็น fact
- `[CONSTRAINT]` — เงื่อนไขหรือข้อจำกัดที่การตัดสินใจต้องเคารพ
- `[TRADE_OFF]` — ข้อแลกเปลี่ยนระหว่างประโยชน์ ต้นทุน หรือ priority ที่แข่งขันกัน
- `[DECISION_GAP]` — ข้อมูลหรือหลักฐานที่ยังขาดและอาจเปลี่ยนผลการตัดสินใจ

**RISK เป็น analytical category ไม่ใช่ epistemic tag** ความเสี่ยงต้องติดสถานะที่เหมาะสม เช่น `[INFERENCE]`, `[HYPOTHESIS]`, `[UNCERTAINTY]` หรือ `[SCENARIO]`

Tags เป็น **annotations** ไม่ใช่หัวข้อของคำตอบ และไม่ใช่สิ่งทดแทน evidence

ระบบยังอ่านป้ายแบบเดิมในข้อมูลย้อนหลังได้ เช่น `[DECISION GAP]` ส่วนป้ายมาตรฐานสำหรับข้อมูลใหม่คือ `[DECISION_GAP]`

---

## Evidence และ Verification

ระบบแยก **retrieval → relevance → evidence processing → claim verification** ออกจากกัน

หลักสำคัญ:

- การค้นพบข้อมูลไม่เท่ากับการพิสูจน์ความจริง
- URL, source authority, lexical overlap หรือ content hash เพียงอย่างเดียวไม่ทำให้ claim เป็น `VERIFIED`
- `VERIFIED` ต้องมี explicit claim-to-evidence verification result และ verification method
- `CONTRADICTS` หรือ conflicting evidence สามารถทำให้สถานะเป็น `CONFLICTING`
- หากไม่มีหลักฐานที่เพียงพอ claim ต้องคงสถานะ `UNVERIFIED` หรือ `UNKNOWN`
- Attachment evidence ต้องผูกกับ request/session และ document/chunk provenance
- Evidence ที่มาจาก user input, system specification หรือ model knowledge ไม่ถูกถือเป็น empirical evidence โดยอัตโนมัติ

Stage 6 `EVIDENCE_EVALUATION` ทำงานก่อน Stage 7 `HYPOTHESIS_FORMATION` เพื่อให้ hypothesis ใช้ evidence ที่ผ่านการจัดการโดย governance layer แล้ว

---

## Confidence และ Probability

โค้ดมีโครงสร้างและ regression tests สำหรับ Bayesian/Confidence-related logic แต่ **v1.0 ไม่ควรนำ Bayesian posterior หรือ calibrated confidence ไปแสดงเป็นข้ออ้างเชิง production โดยไม่มี probability provenance และ empirical calibration dataset**

ดังนั้น:

- heuristic score ไม่ควรถูกเรียกว่า statistical probability
- ข้อกำหนด v1.0: ถ้าไม่มีฐานวัดที่เพียงพอ ให้ส่งคะแนนเป็น `null` และแสดง `N/A` แทนตัวเลข
- ความมีอยู่ของ `BayesianMetrics` หรือ test modules ใน repository ไม่ได้แปลว่า confidence engine ผ่าน empirical calibration แล้ว


**ขอบเขต Cloudflare Worker:** เมื่อไม่มีการสอบเทียบ จะส่ง `confidence.global_score` เป็น `null` และแสดง `N/A` การตรวจความหมายด้วย LLM อาจแสดงหลักฐานที่รองรับเป็น `[EVIDENCE]` แต่ไม่ได้ยืนยันข้อเท็จจริงโดยอิสระ; ข้ออ้างที่ยังไม่ผ่านการตรวจจะเป็น `[UNVERIFIED]`

---

## Governance และ Human Decision Authority

หลักการของระบบคือ:

```text
AI assists. Humans decide.
```

ระบบมี governance boundary สำหรับ consequential decisions และมี approval workflow เมื่อ account policy กำหนด

การมี recommendation จาก AI **ไม่เท่ากับการอนุมัติการตัดสินใจ**

เมื่อ policy กำหนด approval:

```text
PENDING_HUMAN_APPROVAL
        ↓
Authorized Human Approval
        ↓
Approved Decision
```

สถานะ pending/rejected ต้องไม่ถูกตีความเป็น approved โดย client หรือ model

---

## Audit และ Cryptographic Traceability

โค้ดปัจจุบันมี tamper-evident audit mechanisms ได้แก่:

- **SHA-256 hashing** สำหรับ input/output/trace และ execution records
- **Execution trace hash chaining** เพื่อเชื่อมโยง event/step
- **Merkle root / canonical trace hashes** ใน execution provenance
- **Sensitive-data sanitization** สำหรับข้อมูลลับ เช่น API keys, tokens และข้อมูลที่ไม่ควรถูกบันทึก

ขอบเขตของกลไกนี้คือ **ตรวจจับความไม่สอดคล้องหรือการเปลี่ยนแปลงของข้อมูลที่บันทึกไว้** ไม่ใช่หลักฐานว่า reasoning หรือ source นั้น “เป็นความจริง” และไม่ควรเรียกว่า WORM/immutable storage หรือ external certification โดยไม่มีระบบดังกล่าวรองรับ

---

## Multi-Provider และ Model Runtime

FIRE KEEPER มี unified model/provider resolution และรองรับ provider หลายประเภทตาม runtime configuration:

- **DeepSeek** — รองรับ text และ DeepSeek Vision ตามเส้นทาง runtime
- **Ollama** — รองรับ local LLM เช่น Qwen/Llama และโมเดลที่กำหนดผ่าน Ollama configuration
- **OpenAI**
- **Anthropic**
- **Google Gemini**
- **Groq**
- **OpenRouter**
- **Mistral**
- **Perplexity**
- **Custom provider/base URL**

**Default/fallback ปัจจุบันใน model resolution คือ DeepSeek** เมื่อไม่มี provider/model ที่ระบุไว้ ไม่ควรเขียนว่า Groq เป็น default จนกว่าโค้ด runtime จะเปลี่ยนจริง

ระบบมีหลักการว่า model/provider ที่แสดงใน trace ต้องสะท้อน provider/model ที่ถูก request และ execute จริง

---

## Memory

Memory ใน v1.0 มีหลาย layer เช่น Context, Fact, Preference, Constraint, System, Observation และ Session State

อย่างไรก็ตาม **Memory ไม่ถูกยกระดับเป็น evidence สำหรับการตัดสินใจโดยอัตโนมัติ**

Memory ที่ใช้ประกอบ context ต้องผ่านขอบเขตการ retrieve/isolation ตาม runtime และ policy ที่กำหนด

---

## Hosted / Edge Runtime และ Data Retention

Production Hosted Runtime ปัจจุบันทำงานบน **Cloudflare Workers (Hono) + Cloudflare D1 (SQLite) + Cloudflare Workers Static Assets** (พร้อมรองรับ **Cloudflare R2** สำหรับออฟโหลดไฟล์แนบและประวัติสนทนาขนาดใหญ่) โดยมีระบบยืนยันตัวตนบน D1 (PBKDF2-SHA256 + HttpOnly Session Cookie), **โหมด Guest (Guest Trial 5 ครั้ง/วัน · อายุเซสชัน 3 วัน)**, การแยกข้อมูลรายบัญชี (`user_id` isolation), Workspaces พร้อมหลัก Separation of Duties (ผู้เสนอกับผู้อนุมัติต้องเป็นคนละบุคคล) และ retention controls (ทั้งนี้ยังคง `server.ts` แบบ Express ไว้ชั่วคราวเพื่อทดสอบความเข้ากันได้ผ่านคำสั่ง legacy โดยเฉพาะ)

ตัวแปร retention ที่มีใน environment configuration ได้แก่:

- `CONVERSATION_RETENTION_DAYS`
- `MEMORY_RETENTION_DAYS`
- `AUDIT_LOG_RETENTION_DAYS`

**ไม่ควรโฆษณา Hosted Mode ว่า “Zero-Persistence”**

BYOK/provider credentials ต้องถูกจัดการตามขอบเขต runtime และ security policy; secret ของ server-side integration เช่น SIEM, Azure Monitor และ n8n ไม่ควรถูก expose ไปยัง browser

---

## โครงสร้างโปรเจกต์หลัก

```text
firekeeper-core/
├── docs/                  # Architecture, Governance และ Evidence specifications
├── migrations/            # Cloudflare D1 SQLite schema migrations (0001_init.sql)
├── public/                # Static assets
├── scripts/               # Regression / governance / security / Worker tests
├── src/
│   ├── components/        # React UI (Dark/Light modern workspace & Guest Mode)
│   ├── context/           # Application/session state (D1-synced conversations)
│   ├── lib/               # Cloudflare D1 Auth client & zero-PII telemetry
│   ├── server/            # Local Node/Express services & shared PCA modules
│   └── types.ts           # TypeScript contracts
├── worker/                # Production Cloudflare Workers backend (Hono + D1 + R2)
│   ├── index.ts           # Worker entrypoint, CORS & security headers
│   ├── lib/               # Web Crypto PBKDF2, D1/R2 queries, multi-provider LLM, X evidence, trace
│   ├── middleware/        # D1 session & Guest Mode auth middleware
│   └── routes/            # Auth, Account, Conversations, Memory, Documents, PCA Stream, Workspaces, Admin, Billing
├── server.ts              # Temporary legacy Node/Express compatibility runtime
├── wrangler.jsonc         # Cloudflare Workers, Static Assets & D1/R2 configuration
├── package.json           # Runtime/build/test source of truth
├── vite.config.ts         # Vite frontend build configuration (dist/client)
├── README.md              # English README
├── README.th.md           # Thai README
├── SECURITY_AUDIT.md
├── WHITEPAPER.md
└── CHANGES.md
```

ชื่อไฟล์หรือ module ที่อยู่ใน repository แต่ไม่ได้ถูกเรียกใช้งานใน runtime ปัจจุบันไม่ควรถูกตีความว่าเป็น active capability เพียงเพราะไฟล์นั้นยังมีอยู่

---

## การติดตั้ง

### Requirements

- Node.js 20+
- npm 9+
- Cloudflare Wrangler (`npx wrangler`) สำหรับการรัน/Deploy บน Cloudflare Workers + D1
- Provider API key อย่างน้อย 1 ค่าย (`DEEPSEEK_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY` หรือ `ANTHROPIC_API_KEY`) ผ่าน Cloudflare Secrets / `.dev.vars` หรือกรอกผ่าน BYOK ในหน้าเว็บ

### Run (Cloudflare Workers Local / Production)

```bash
git clone https://github.com/punn-pca/firekeeper-core.git
cd firekeeper-core
npm install

# รัน D1 migration ในเครื่องและเปิดโหมดพัฒนา Cloudflare Workers
npm run dev

# Deploy ขึ้น Cloudflare Workers Production
npm run cf:deploy
```

### Build และทดสอบ Cloudflare Workers ในเครื่อง

```bash
npm run build
npm run test:worker-http
npm run start
```

คำสั่ง build ใช้ Wrangler dry run ไม่ Deploy และคำสั่งทดสอบใช้ local D1 แบบชั่วคราว ไม่แตะฐานข้อมูล Production ตั้งค่า key สำหรับการพัฒนาใน `.dev.vars` จาก `.dev.vars.example`

Express/Firebase ยังเก็บไว้ชั่วคราวผ่าน `npm run dev:legacy`, `npm run build:legacy`, `npm run start:legacy` เท่านั้น จนกว่าจะผ่าน [เงื่อนไขปลดระวาง Legacy](docs/CLOUDFLARE_ONLY_MIGRATION.md)

### Type Check / Lint

```bash
npm run lint
```

### Regression Tests

รายการ test จริงถูกกำหนดไว้ใน `package.json` และครอบคลุมอย่างน้อย:

- attachment/document ingestion
- logical validation
- natural-language argument checks
- user/session isolation
- account/billing policy boundaries
- conversation prompt boundary
- LLM abort propagation
- decision validation
- stored audit integrity
- mobile navigation
- temporal retrieval
- response policy
- memory persistence/context boundary
- v1 epistemic taxonomy
- governance / governed prompt
- confidence/probability provenance
- verification state machine
- adversarial audit/evidence verification
- claim-evidence linking
- document resources
- adaptive reasoning
- decision-quality extensions
- analysis request idempotency/failure/quota
- HTTP runtime

รันชุดทั้งหมดด้วย:

```bash
npm test
```

รันชุดตามหมวดได้ด้วย `npm run test:core`, `npm run test:governance`, `npm run test:reasoning`, `npm run test:integration`, `npm run test:security` และ `npm run test:runtime`

---

## Standards Alignment

FIRE KEEPER อ้างอิงแนวทางจาก:

- **ISO/IEC 42001:2023**
- **NIST AI Risk Management Framework (AI RMF 1.0)**
- **NIST Cybersecurity Framework (CSF 2.0)**

การอ้างอิงเหล่านี้เป็น **design/architecture alignment** ไม่ใช่การรับรองจาก third party

ระบบยังไม่ควรอ้างว่าได้รับ certification หรือ RFC 3161 trusted timestamp integration หากไม่มี implementation และ evidence ที่ตรวจสอบได้

---

## Source of Truth

เมื่อเอกสารขัดแย้งกับ implementation ให้ยึดตามลำดับ:

1. **Runtime code**
2. **TypeScript contracts / shared contracts**
3. **Regression tests**
4. **Active specifications**
5. **README / marketing documentation**

README นี้จึงมีหน้าที่อธิบาย **สิ่งที่ repository ปัจจุบันรองรับจริงและขอบเขตที่ยังไม่ควร claim** ไม่ใช่การกำหนด capability ใหม่ให้กับโค้ด

---

## เอกสารที่เกี่ยวข้อง

- [`docs/FIREKEEPER_V1_SCOPE.md`](docs/FIREKEEPER_V1_SCOPE.md) — v1.0 scope และ capability boundary
- [`docs/FIRE_KEEPER_SPEC.md`](docs/FIRE_KEEPER_SPEC.md) — system specification
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — architecture
- [`docs/EVIDENCE_MODEL.md`](docs/EVIDENCE_MODEL.md) — evidence model
- [`docs/GOVERNANCE.md`](docs/GOVERNANCE.md) — governance
- [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md) — security assessment
- [`WHITEPAPER.md`](WHITEPAPER.md) — theoretical PCA architecture
- [`CHANGES.md`](CHANGES.md) — change history
