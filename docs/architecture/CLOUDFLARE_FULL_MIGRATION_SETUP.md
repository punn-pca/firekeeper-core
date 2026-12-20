# คู่มือ Deploy `firekeeper-core` บน Cloudflare Workers + D1 + R2 (เลิกใช้ Cloud Run & Firebase)

โค้ดเฟส 1 ในโปรเจกต์นี้ถูกย้ายไปรันแบบเต็มตัวบน **Cloudflare Workers (Hono) + D1 (SQLite) + R2** พร้อมระบบ **D1 Auth** (PBKDF2-SHA256 + HttpOnly Cookie / Bearer Token) โดยไม่พึ่งพา Google Cloud Run หรือ Firebase SDK อีกต่อไป

## สิ่งที่สร้างและอัปเดตแล้ว (Phase 1 + Phase 2 + Guest Mode)
- **Wrangler & Schema:** `wrangler.jsonc`, `migrations/0001_init.sql`, `.dev.vars.example`
- **Cloudflare Worker API (`worker/`):**
  - **D1 Auth & Guest Mode:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/guest` (เซสชัน Guest แยกอิสระ 3 วัน โควต้าทดลองใช้ 5 ครั้ง/วัน และป้องกันไม่ให้เข้าถึง Admin/Workspace)
  - **Account & Diagnostics:** `GET /healthz`, `GET /api/health`, `GET /api/config/status`, `GET /api/account/plan`, `GET /api/audit/recent`
  - **Conversations & Memory:** `GET/POST/PATCH/DELETE /api/conversations` (+ R2 offload อัตโนมัติเมื่อเปิดใช้งาน R2), `/api/conversations/:id/export`, `GET/POST/DELETE /api/memory`, `GET /api/memory/analytics`
  - **Document Resources:** `GET/POST/DELETE /api/document-resources` (แตกข้อความจาก `.txt`/`.md`/`.json`/`.docx` เก็บ chunks ใน D1 และเก็บไฟล์ดิบใน R2 เมื่อเปิดใช้งาน)
  - **PCA Stream & Epistemic Governance:** `POST /api/pca/stream` (Multi-provider LLM SSE Streaming, 16 Epistemic Taxonomy Tags, X Evidence `[UNVERIFIED]` boundary, Execution Trace จริง และ SHA-256 Hash-Chained Audit Log ลง D1), `POST /api/compress-context`, `POST /api/llm/test-connection`
  - **Workspaces, Admin & Billing:** `/api/workspaces/*` (พร้อมบังคับ Separation of Duties ในการอนุมัติ), `/api/admin/*` (Usage, Policy, Governance Dashboard, Public Article Studio), `/api/public/articles*`, `/api/billing/*` (Stripe Web Crypto Verification)
- **Frontend (`src/`):** ถอด Firebase SDK ออก 100%, ปรับโฉม UI ใหม่ให้ทันสมัยรองรับทั้ง Dark/Light Mode พร้อมปุ่มเริ่มใช้งานโหมด Guest แบบคลิกเดียวทุกหน้าหลัก และอัปเดตข้อความ/เอกสารในเว็บให้ตรงกับความสามารถจริง

---

## ขั้นตอน Deploy ขึ้น Cloudflare จริง

### 1. ติดตั้งแพ็กเกจ (ต้องมี Node.js 20+ ในเครื่อง)
```bash
npm install
npx wrangler login
```

### 2. สร้างฐานข้อมูล D1 และ R2 Bucket
```bash
npx wrangler d1 create firekeeper-core-db
npx wrangler r2 bucket create firekeeper-core-assets
```
นำค่า `database_id` ที่ได้จากคำสั่ง `wrangler d1 create` ไปแทนที่ `REPLACE_WITH_YOUR_D1_DATABASE_ID` ในไฟล์ `wrangler.jsonc`

### 3. รัน D1 Migrations และ Generate Types
```bash
npm run cf:db:migrate:local
npm run cf:db:pending:remote
npm run cf:types
```
คำสั่งตรวจ pending ใช้กับฐานที่มี ledger แล้วเท่านั้น ส่วนการ apply ระยะไกลต้องระบุชื่อไฟล์ที่อนุมัติครบทุกไฟล์ และห้ามใช้ bulk apply หากยังมี migration 0002 ที่พักไว้ ดู [แผนย้ายระบบ](../CLOUDFLARE_ONLY_MIGRATION.md#remote-migration-and-acceptance-handoff) ก่อนรันจริง

### 4. ตั้งค่า Secrets บน Cloudflare (อย่างน้อย 1 LLM Provider)
```bash
npx wrangler secret put DEEPSEEK_API_KEY
# หรือผู้ให้บริการอื่นตามต้องการ:
# npx wrangler secret put GEMINI_API_KEY
# npx wrangler secret put OPENAI_API_KEY
# npx wrangler secret put ANTHROPIC_API_KEY

# กำหนดอีเมลผู้ดูแลระบบ (คั่นด้วยจุลภาคได้)
npx wrangler secret put ADMIN_EMAILS
```

### 5. ทดสอบและ Deploy ขึ้น Production
```bash
npm run lint
npm run test:cloudflare-bridge
npm run cf:deploy
```

### 6. ตรวจสอบหลัง Deploy
- เปิด `https://firekeeper.site/api/health` → ต้องได้ `200 OK` พร้อม `"runtime": "cloudflare-workers"` และ `"d1": true`
- เปิด `https://firekeeper.site/` → กด **สมัครสมาชิก (Sign Up)** ด้วยอีเมลและรหัสผ่าน → ทดลองส่งคำถามในแชท PCA
- เมื่อยืนยันว่าทำงานสมบูรณ์แล้ว สามารถปิด/ลบ service บน Google Cloud Run ได้ทันที
