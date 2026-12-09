# Cloudflare Workers Migration Foundation

Status: planning and compatibility assessment only. This document does not claim that FIREKEEPER runs on Workers yet.

## Goal

Remove the production dependency on Google Cloud Run and Firebase without losing accounts, conversations, memory, governance records, billing state, or audit history.

Target platform:
- Cloudflare Workers: HTTP/API runtime.
- Cloudflare D1: relational application data after an explicit data-model and migration review.
- Cloudflare KV: short-lived session/cache data only; not the authority for critical records.
- Cloudflare R2: uploaded documents and binary objects where required.
- Cloudflare Queues or Durable Objects: only where background processing or concurrency semantics require them.

## Repository facts verified on the migration branch base

- The current backend entry point is `server.ts`, built around Express and Node.js APIs.
- The backend imports `firebase/firestore` and relies extensively on `adminDb.collection(...)`, transactions, document subcollections, and Firestore FieldValue operations.
- The browser Firebase module `src/lib/firebase.ts` initializes Firebase Authentication and Firestore and exports Firestore helper wrappers.
- Server authentication in `src/server/middleware/auth.ts` accepts Firebase ID tokens and also has process-local Maps for sessions and users. Process-local Maps are not durable or shared across Worker isolates.
- `src/server/infrastructure/firebase.ts` initializes both the Firebase client SDK and Firebase Admin SDK.
- `package.json` includes `firebase`, `firebase-admin`, `@google-cloud/firestore`, and the app's current Node/Express build and test scripts.
- No Wrangler configuration was present at the inspected repository root.

## Non-negotiable migration rules

1. Do not delete Firebase projects, Firestore data, credentials, rules, or Cloud Run services during code migration.
2. Do not dual-write critical records without an idempotency key, reconciliation process, and explicit source-of-truth rule.
3. Never treat KV or in-memory state as the authoritative store for accounts, entitlements, billing, approvals, conversations, or audit events.
4. Preserve user IDs and ownership boundaries during migration.
5. Password hashes must be migrated only if their exact algorithm and parameters are supported; otherwise require a secure password reset. Never export plaintext passwords.
6. Firebase ID tokens must not be accepted as proof of identity after Firebase Auth is retired. Introduce and verify the replacement token/session contract first.
7. Keep the existing production path available until parity, data reconciliation, security tests, and rollback are proven.

## Recommended implementation sequence

### Phase 0 — Inventory and freeze the contract
- Enumerate every Firestore collection, subcollection, query, transaction, batch, listener, and server timestamp/increment usage.
- Classify each record by owner, retention, sensitivity, consistency requirement, and migration priority.
- Inventory Firebase Auth providers, account linking, email verification, password reset, guest access, admin claims, and existing user IDs.
- Inventory Cloud Run-only Node APIs and dependencies, scheduled/background jobs, streaming endpoints, file processing, and external integrations.
- Record the current deployed Cloudflare Worker configuration and routes before changing them.

Exit gate: a reviewed data/auth/API inventory and an export/restore rehearsal.

### Phase 1 — Introduce storage ports behind the current runtime
- Define typed interfaces for identity, account/profile, conversations, memory, usage/quota, workspace, approvals, audit, and document metadata.
- Keep the existing Firestore implementation as the first adapter.
- Move callers behind these interfaces without changing behavior.
- Add contract tests that run against the Firestore adapter and the future D1 adapter.

Exit gate: current tests pass and application behavior is unchanged.

### Phase 2 — Build the Workers runtime separately
- Create a dedicated Worker entry point; do not attempt to boot the Express server unchanged.
- Port routes in small groups, starting with health/read-only endpoints.
- Replace Node-only crypto, filesystem, process, server lifecycle, and streaming assumptions with Workers-compatible APIs.
- Keep PCA orchestration/provider integrations behind runtime-neutral interfaces.
- Verify streaming behavior and request limits in the actual Cloudflare deployment.

Exit gate: route parity tests and security tests pass in a non-production Worker environment.

### Phase 3 — D1 schema and data migration
- Design normalized D1 tables from the completed Firestore inventory; do not mechanically map arbitrary Firestore documents.
- Preserve stable IDs, ownership, timestamps, status transitions, and audit-chain fields.
- Export Firestore, transform in a repeatable script, import into D1, and reconcile row/document counts plus critical field-level checks.
- Establish a controlled cutover window and a documented rollback point.

Exit gate: reconciliation is clean and restore/rollback is rehearsed.

### Phase 4 — Replace authentication
- Implement durable account records and server-managed sessions.
- Use secure, HttpOnly, Secure, SameSite cookies where browser architecture permits; protect state-changing requests against CSRF.
- Use Web Crypto-compatible password verification (or a vetted identity provider compatible with the desired Cloudflare deployment).
- Preserve account identity and admin authorization; never trust client-supplied role/plan values.
- Migrate/reset credentials safely and test login, logout, expiry, revocation, recovery, and account isolation.

Exit gate: all auth/security tests pass and users can sign in through the replacement flow.

### Phase 5 — Cut over and retire Google services
- Switch reads/writes only after parity and reconciliation.
- Monitor errors, latency, quota, and data divergence.
- Keep Firebase read-only during the agreed rollback window.
- Retire Firebase Auth, Firestore, and Cloud Run only after production acceptance and verified backups.

## Immediate next engineering task

Complete Phase 0 as a repository-wide inventory before changing runtime or data. The code currently contains direct Firestore usage in `server.ts` and service modules; replacing only `src/server/infrastructure/firebase.ts` would not remove the dependency and could silently break transactional behavior.

## Acceptance checklist

- [ ] Complete Firestore collection/query/transaction inventory
- [ ] Complete Firebase Auth/provider/account-linking inventory
- [ ] Cloudflare Worker routes and bindings documented from the deployed configuration
- [ ] Storage interfaces and Firestore adapter added
- [ ] D1 schema reviewed against real data
- [ ] Repeatable export/import/reconciliation and rollback tested
- [ ] Replacement authentication and session lifecycle tested
- [ ] Worker route parity, streaming, security, and integration tests pass
- [ ] Production cutover approved
- [ ] Firebase and Cloud Run retired only after acceptance
