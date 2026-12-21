# Cloudflare Workers Migration Assessment

Status: assessment only; no runtime migration or production deployment is performed by this document.

## Current repository facts checked on `main`

- Frontend: React 19 + Vite; the existing Vite build produces browser assets in `dist/`.
- Backend: `server.ts` is an Express application. Its current build script bundles it as a Node.js CommonJS server at `dist/server.cjs`.
- Startup: `server.ts` calls `app.listen(...)` inside `startServer()`; it does not export a Worker-compatible fetch handler or an Express server instance for a Cloudflare adapter.
- Firebase: `src/server/infrastructure/firebase.ts` initializes Firebase client Firestore and attempts to initialize `firebase-admin/firestore`.
- Authentication: `src/server/middleware/auth.ts` verifies Firebase ID tokens, fetches Google's signing certificates, and keeps process-local `Map` stores for users and sessions.
- Data access: `server.ts` contains Firestore document, subcollection, and transaction operations for user plans, governance policies, usage reservations, and other application records.
- Runtime assumptions: the backend uses Node.js process lifecycle handlers, filesystem access, local paths, and Node crypto APIs.
- No `wrangler.toml`, `wrangler.json`, or `wrangler.jsonc` was present at the repository root on `main` when this assessment was made.

## What the latest Cloudflare build log establishes

- `npm run build` completed successfully.
- The configured deploy command `npx wrangler preview` failed because this command requires a `previews` block.
- The Cloudflare dashboard screenshot subsequently showed the deploy command changed to `npx wrangler deploy`.
- Changing the deploy command addresses that specific CLI error only. It does not, by itself, define the Worker entry point, adapt the Express server, or replace Firebase dependencies.

## Runtime approach

Cloudflare Workers supports an Express integration using the Workers Node.js compatibility runtime and `cloudflare:node`'s `httpServerHandler`. Therefore, replacing Express with another framework is not a prerequisite.

However, the existing backend cannot be treated as Worker-ready merely by adding `nodejs_compat`:
- The current server startup must be refactored so Worker initialization is explicit and does not install unsupported process-level lifecycle behavior.
- The existing Firebase Admin / Firestore server integration must be replaced or isolated behind a storage interface. Do not assume the Firebase Admin SDK's gRPC-based Firestore transport is compatible with Workers.
- Process-local `Map` storage is not durable or globally consistent across Worker isolates and must not be used as the production account/session database.
- Filesystem-dependent paths and writes must be inventoried and moved to supported storage (for example, R2 for object/file content and D1 for relational application records) or removed where unnecessary.
- Each Node.js package and API used by the backend must be checked against Workers runtime support; compatibility flags do not make every Node.js API fully functional.

## Migration sequence and gates

### Phase 0 — Preserve the current service
- Keep the currently working production service available until replacement tests pass.
- Inventory all Firebase Auth, Firestore, Firebase Admin, local filesystem, process-local memory, and external provider dependencies.
- Do not delete Firebase projects, databases, credentials, or user records during this phase.

### Phase 1 — Worker runtime adapter
- Introduce a dedicated Worker entry point and explicit Wrangler configuration.
- Adapt the existing Express application using Cloudflare's documented Node.js HTTP server integration.
- Separate application construction from local Node.js startup and development-only Vite middleware.
- Configure static assets and API routing deliberately.
- Add Worker-specific smoke tests for health, authentication boundary, streaming endpoints, file handling, and error handling.
- Deploy only to a non-production Worker environment until all required routes pass.

### Phase 2 — Storage abstraction and D1
- Define storage interfaces around current Firestore use cases before changing persistence.
- Design D1 schema and indexes for users, sessions, conversations, usage reservations, governance policies, and audit metadata.
- Preserve transaction/idempotency semantics for quota reservation and audit writes.
- Write export/import tooling with counts, checksums, retry behavior, and reconciliation reports.
- Run migration in a controlled test environment before any production cutover.

### Phase 3 — Authentication and sessions
- Choose and implement a Workers-compatible authentication design only after mapping the current Firebase ID-token and account flows.
- Preserve password verification requirements, admin authorization, ownership checks, expiry, revocation, and session isolation.
- Replace in-memory sessions with durable, appropriately scoped storage.
- Test account recovery and migration of existing identities before cutover.

### Phase 4 — Object storage and cutover
- Move user files and generated artifacts to R2 where appropriate.
- Verify D1, R2, authentication, streaming, provider calls, audit integrity, backups, and rollback procedures.
- Switch production traffic only after acceptance tests and data reconciliation pass.
- Retain a documented rollback window; retire Firebase and Google Cloud resources only after explicit verification that no production path depends on them.

## Non-goals for this assessment

- No production deploy.
- No Firebase or Firestore deletion.
- No user-data migration.
- No replacement of the current authentication system yet.
- No claim that FIREKEEPER is already Worker-compatible.
- No changes to PCA or Governance behavior.

## Acceptance criteria before production cutover

- All required API routes work on Workers, including streaming and large request/file paths.
- No production code path depends on Firebase Admin, Firestore, Cloud Run, local disk persistence, or process-local session state.
- Existing users can authenticate and retain the correct account ownership and admin boundaries.
- Usage reservation, idempotency, governance policy, and audit-integrity tests pass against the new storage implementation.
- Data import/export reconciliation is complete and independently reviewable.
- Rollback has been rehearsed and the production deployment has passed smoke and regression tests.
