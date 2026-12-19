# คู่มือ Deploy `firekeeper-core` บน Cloudflare Workers + D1 + R2 (เลิกใช้ Cloud Run & Firebase)

Repository ปัจจุบันมี production Worker entry point บน **Cloudflare Workers (Hono) + D1 (SQLite)** พร้อม optional R2 binding และ D1 Auth (PBKDF2-SHA256 + HttpOnly Cookie / Bearer Token) ทั้งนี้การยืนยันว่า production traffic ใช้ Worker revision นี้จริงต้องตรวจจาก deployment/runtime health evidence แยกต่างหาก; legacy Node/Express และ Firebase-related dependencies/files อาจยังคงอยู่ใน repository จนกว่าจะทำ inventory และ cleanup ครบถ้วน

## สิ่งที่สร้างและอัปเดตแล้ว (Phase 1 + Phase 2 + Guest Mode)
- **Wrangler & Schema:** `wrangler.jsonc`, `migrations/0001_init.sql`, `.dev.vars.example`
- **Cloudflare Worker API (`worker/`):**
  - **D1 Auth & Guest Mode:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/guest` (เซสชัน Guest แยกอิสระ 3 วัน โควต้าทดลองใช้ 5 ครั้ง/วัน และป้องกันไม่ให้เข้าถึง Admin/Workspace)
  - **Account & Diagnostics:** `GET /healthz`, `GET /api/health`, `GET /api/config/status`, `GET /api/account/plan`, `GET /api/audit/recent`
  - **Conversations & Memory:** `GET/POST/PATCH/DELETE /api/conversations` (+ R2 offload อัตโนมัติเมื่อเปิดใช้งาน R2), `/api/conversations/:id/export`, `GET/POST/DELETE /api/memory`, `GET /api/memory/analytics`
  - **Document Resources:** `GET/POST/DELETE /api/document-resources` (แตกข้อความจาก `.txt`/`.md`/`.json`/`.docx` เก็บ chunks ใน D1 และเก็บไฟล์ดิบใน R2 เมื่อเปิดใช้งาน)
  - **PCA Stream & Epistemic Governance:** `POST /api/pca/stream` (Multi-provider LLM SSE Streaming, 16 Epistemic Taxonomy Tags, X Evidence `[UNVERIFIED]` boundary, Execution Trace จริง และ SHA-256 Hash-Chained Audit Log ลง D1), `POST /api/compress-context`, `POST /api/llm/test-connection`
  - **Workspaces, Admin & Billing:** `/api/workspaces/*` (พร้อมบังคับ Separation of Duties ในการอนุมัติ), `/api/admin/*` (Usage, Policy, Governance Dashboard, Public Article Studio), `/api/public/articles*`, `/api/billing/*` (Stripe Web Crypto Verification)
- **Frontend (`src/`):** React/Vite application รองรับ Dark/Light Mode และ Guest entry points ตาม route ที่ implement ไว้ ตรวจสอบการทำงานจริงด้วย regression tests และ production smoke tests ก่อนถือว่า verified
- **Legacy boundary:** package dependencies และ Node/Express modules อาจยังมี Firebase-related references; ห้ามระบุว่า Firebase SDK ถูกถอดออก 100% จนกว่าจะตรวจ dependency tree และ imports ทั้ง repository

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
npm run cf:db:migrate:remote
npm run cf:types
```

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
- **ห้ามลบ Cloud Run/Firebase resources ทันทีจากการผ่าน smoke test เพียงครั้งเดียว** ต้องตรวจ traffic cutover, backup/export, data reconciliation, authentication parity, rollback path และ retention/legal obligations ก่อน decommission
