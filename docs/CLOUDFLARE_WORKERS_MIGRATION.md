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


## Phase 0 inventory — repository scan (2026-12-09)

This inventory is based on the repository source at the migration branch base and targeted code searches. It is a code-reference inventory, not a live Firestore export. Runtime data volume, unused collections, indexes, TTL policies, and actual provider settings still require inspection of the Firebase project before migration.

### Confirmed Firestore collection families

| Collection / path | Purpose evidenced in code | Migration notes |
|---|---|---|
| `users/{uid}` | Profile, plan, usage counters, Stripe customer/subscription state, login/activity timestamps | Critical account and entitlement record; preserve stable UID and server-owned fields |
| `users/{uid}/analysis_requests/{requestId}` | Analysis quota reservation, idempotency, completion/failure/clarification state | Requires atomic transaction semantics and idempotency |
| `users/{uid}/document_resources/{documentId}` | User-owned uploaded knowledge resource metadata | Preserve owner and metadata |
| `users/{uid}/document_resources/{documentId}/chunks/{chunkId}` | Split document content, locators, authority score, chunk order | Preserve complete content and ordering; consider R2 for source files, D1 for metadata, and an appropriate content/index strategy |
| `users/{uid}/pca_audit_logs/{auditId}` | User-scoped PCA audit records | High-integrity records; preserve hashes, timestamps, and append-only policy |
| `conversations/{conversationId}` | Hosted conversation persistence and ownership | Transactional owner check/write/delete; preserve expiry and stable IDs |
| `memories/{memoryId}` | User-owned memory records | Preserve owner isolation and deletion semantics |
| `daily_stats/{date}` | Aggregated operational usage telemetry | Atomic counters or aggregation strategy needed |
| `governance_policies/{uid}` | Account governance policy | Server-owned policy and default behavior must remain consistent |
| `workspaces/{workspaceId}` | Workspace policy/approval context | Inspect membership and nested records before schema design |
| `approvals/{approvalId}` | Approval records used by account policy workflows | Preserve state transitions and authority boundaries |
| `n8n_decisions/{decisionId}` | n8n governance decisions | Preserve service authentication and transactional decision updates |
| `rate_limits/{key}` | Distributed rate-limit counters | Replace with a shared, atomic limiter; process-local fallback is not equivalent |
| `decision_audits/{id}` | Decision audit collection referenced in backend | Confirm writers/readers and retention from full route inventory |
| `public_articles/{id}` | Public article records referenced in backend | Confirm public read/write rules and whether content is still active |

Additional collection references are defined through helper functions or dynamic path construction and may not appear in a literal-string search. The list above must not be treated as a complete export manifest until the remaining server routes and all service modules are enumerated.

### Confirmed Firebase Authentication flows

- Web client initializes Firebase Auth in `src/lib/firebase.ts`; `AuthModal.tsx` uses email/password sign-up, email/password sign-in, Google popup sign-in, auth-state subscription, and sign-out.
- `App.tsx` and the conversation context subscribe to Firebase auth state.
- Backend `src/server/middleware/auth.ts` verifies Firebase ID tokens using Google Secure Token public certificates and validates issuer/audience against Firebase project IDs.
- Backend also maintains process-local `activeSessions` and `userDatabase` Maps. These are not durable, not shared between isolates/instances, and cannot be the production session store on Workers.
- Mobile `mobile/src/lib/firebaseRestAuth.ts` uses Firebase Identity Toolkit REST for email/password sign-in, registration, Google ID-token exchange, guest account creation, and refresh-token exchange. Mobile `mobile/src/lib/firebase.ts` also initializes Firebase Auth.
- Admin identity is derived from backend environment/claims and policy checks; client-provided role/plan values must never become authoritative.

Migration implications:
1. Decide whether Google sign-in remains as an external identity provider (OAuth/OIDC) or is retired too. Removing Firebase does not require removing Google identity, but the new flow must validate Google tokens independently.
2. Preserve Firebase UID as a legacy subject/mapping key so existing records remain linked to the same person.
3. Inventory password provider accounts and credential migration feasibility. Firebase password hashes are not automatically portable without the required export format/parameters and secure migration procedure. If safe hash import is unavailable, use a verified password-reset flow.
4. Replace ID token verification, refresh, guest identity, logout, revocation, and admin claims together; do not accept old Firebase ID tokens after cutover unless explicitly within a bounded transition design.
5. Use durable sessions and secure cookie/CSRF protections for browser sessions; do not store authoritative sessions in Worker memory or KV without a deliberate security/consistency design.

### Firestore behaviors that must be preserved

- Transactions: analysis quota reservation and idempotency; analysis completion/failure/refund; billing event ordering and subscription binding; conversation ownership writes/deletes; memory deletion; rate-limit counters; governance/n8n approval state.
- Batches: document resource summary + chunk writes and chunk deletion.
- Realtime listeners: web conversation synchronization and recent-decision subscriptions using `onSnapshot`.
- Atomic transforms: server timestamps, increments, array union, and merge writes.
- Ownership/security: Firestore rules are default-deny with explicit access policies; backend Admin SDK bypasses those rules. Equivalent authorization must be enforced in the new API/database layer, not assumed from D1 itself.
- Audit integrity: security rules do not provide hardware WORM. Preserve the existing SHA-256 tamper-evident audit chain and verify continuity during migration.

### Runtime compatibility findings

- Current `server.ts` uses Express, Node crypto, filesystem/path access, process event handlers, Node HTTP server lifecycle, and Firebase Admin SDK. It is not a drop-in Cloudflare Worker entry point.
- `src/server/middleware/rateLimit.ts` uses a Node interval and an in-memory fallback; both require redesign for Workers.
- Realtime Firestore listeners need an explicit replacement design (polling, WebSocket/Durable Objects, or another supported mechanism) before removing the client SDK.
- Mobile currently has direct Firebase client and Identity Toolkit dependencies; a backend API migration alone does not finish mobile migration.

### Phase 0 gaps still open

- Export actual Firestore collection/document counts and inspect nested subcollections, indexes, TTL, and security rules in the live project.
- Enumerate all dynamic collection/document paths and every query/write across the complete repository.
- Confirm current Firebase Auth providers, linked identities, guest-account count, disabled/deleted users, and password-hash export options.
- Confirm Cloudflare deployment bindings, Worker entry point, routes, D1 databases, KV namespaces, R2 buckets, Durable Objects, and current production traffic path.
- Inventory Stripe webhook idempotency, workspace membership, approvals, audit retention, and document file storage end-to-end.
- Produce a data export/restore rehearsal and field-level reconciliation plan before implementing a production cutover.

### Revised next implementation gate

Do not implement a generic Firestore-to-D1 adapter that imitates the Firestore SDK. First define domain-specific ports for identity/session, account/entitlement, conversation, memory, document resources, governance policy/approvals, usage/idempotency, billing, rate limiting, and audit. Then implement the existing Firestore adapter behind those ports and contract-test it. D1 transaction design must explicitly cover the atomic invariants listed above.


## Phase 1 — domain storage contract foundation

Added `src/server/storage/ports.ts` on the migration branch. It defines domain-level interfaces for:

- Conversations and ownership-safe persistence
- User memories
- Document resources and chunks
- Accounts and entitlements
- Billing event idempotency/order
- Governance policies, workspaces, and approval transitions
- Audit append/read
- Usage reservations and daily counters
- Distributed rate limits
- Identity verification and durable sessions

These are domain contracts rather than a Firestore-shaped generic query abstraction. They make atomic operations explicit (for example, `reserveAnalysis`, `transitionApproval`, and `applyIfNewer`) so a D1 implementation cannot silently weaken the existing invariants.

**Important status boundary:** this commit does not yet wire existing services to the interfaces and does not provide a D1 or Firestore adapter. Existing Firestore paths remain the runtime source of truth. The next step is to implement and contract-test one Firestore adapter at a time, starting with conversations and memory ownership, before changing any call sites.


## Phase 1a — Firestore compatibility adapters

Added `src/server/storage/firestoreAdapter.ts` with concrete `FirestoreConversationStore` and `FirestoreMemoryStore` implementations of the domain ports. The adapter delegates to the existing transaction-backed persistence helpers rather than reimplementing their behavior.

Added `scripts/testFirestoreStorageAdapter.ts` and included it in `npm test`. The contract test covers:
- Conversation owner assignment (ignores a caller-supplied spoofed `userId`)
- Owner/non-owner reads
- Non-owner deletion rejection without deleting the record
- Owner deletion
- Memory deletion only by its owner

**Scope boundary:** existing application routes still call the established persistence helpers directly. The new adapter is additive and not yet injected into production routes. The test uses a Firestore transaction fake; it is not a live Firestore integration test. CI/build status must be checked separately before treating this change as validated.
