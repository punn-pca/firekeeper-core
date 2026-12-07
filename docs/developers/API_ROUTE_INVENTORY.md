# API Route Inventory

> Snapshot of the Express route declarations in `server.ts` and the separately mounted n8n gateway on the P1 Governance API branch. This is a route-discovery document, not a security certification. Middleware presence does not by itself prove object-level authorization or tenant isolation.

## Versioned API

| Method | Path | Current boundary | v1 status |
|---|---|---|---|
| GET | `/api/v1/health` | Explicit versioned router; no user data | Published |
| GET | `/api/v1/conversations/:id` | Bearer/session authentication, rate limit, server-side ownership verification; no caller-supplied user identity | Published in branch; CI pending |

No other legacy route is implicitly exposed through `/api/v1`. Do not add wildcard forwarding or mount the entire legacy router under a version prefix.

## Legacy route inventory

### Public / unauthenticated or externally authenticated

| Method | Path | Observed boundary / notes |
|---|---|---|
| GET | `/api/health` | Basic process health |
| GET | `/api/config/status` | Runtime configuration/status response; review returned fields before external API adoption |
| GET | `/api/vision/status` | Vision provider status |
| POST | `/api/auth/guest` | Creates a guest session; guest identity is not equivalent to an authenticated account |
| GET | `/api/public/articles` | Public article listing |
| GET | `/api/public/articles/:slug` | Public article retrieval |
| POST | `/api/billing/webhook` | Provider webhook; signature validation is the external trust boundary |

### Authenticated account routes

These declarations use `requireAuth` (often with `rateLimiter`). Their existence does not establish that every nested resource check is sufficient for future organization/tenant APIs.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/document-resources` | Lists resources scoped using the authenticated user ID |
| POST | `/api/document-resources` | Creates a user-scoped document resource |
| DELETE | `/api/document-resources/:documentId` | Deletes a resource through the user-scoped service |
| POST | `/api/flood/live-data` | Authenticated flood-data lookup |
| POST | `/api/flood/weather` | Authenticated weather lookup |
| POST | `/api/flood/analyze` | Authenticated analysis |
| POST | `/api/flood/follow-up` | Authenticated follow-up |
| POST | `/api/flood/hydrology` | Authenticated hydrology lookup |
| GET | `/api/conversations` | Account-scoped conversation listing |
| GET | `/api/conversations/:id` | Reads conversation using authenticated user scope |
| POST | `/api/conversations` | Creates a conversation |
| DELETE | `/api/conversations/:id` | Deletes a conversation using authenticated user scope |
| POST | `/api/audit/decision` | Persists a decision/audit record |
| GET | `/api/memory` | Account-scoped memory listing |
| POST | `/api/memory` | Account-scoped memory creation |
| DELETE | `/api/memory/:id` | Account-scoped memory deletion |
| POST | `/api/compress-context` | Authenticated context operation |
| POST | `/api/contextual-search/resolve` | Authenticated; additionally checks plan feature |
| GET | `/api/ollama/status` | Authenticated provider status; accepts a custom base URL and needs SSRF review before external exposure |
| POST | `/api/llm/test-connection` | Authenticated provider connection test; sensitive credential-handling surface |
| GET | `/api/account/plan` | Authenticated account plan/usage |
| GET | `/api/workspaces` | Authenticated; workspace plan gate |
| POST | `/api/workspaces` | Authenticated; workspace plan gate |
| GET | `/api/workspaces/:workspaceId` | Authenticated; verify membership/object-level authorization before broader use |
| GET | `/api/workspaces/:workspaceId/approvals` | Authenticated; approval feature gate; verify approver/member authorization |
| POST | `/api/workspaces/:workspaceId/members` | Authenticated; membership mutation; verify owner/admin authorization |
| POST | `/api/workspaces/:workspaceId/approvals` | Authenticated; approval creation; verify requester and workspace authorization |
| PATCH | `/api/workspaces/:workspaceId/approvals/:approvalId` | Authenticated; consequential approval mutation; preserve human approver checks |
| GET | `/api/admin/audit` | Despite the path name, observed middleware is authentication plus a business-plan gate; do not assume admin-only |
| GET | `/api/admin/security-events` | Observed authentication plus business-plan gate; do not assume admin-only |
| GET | `/api/admin/policy` | Observed authentication plus business-plan gate; policy scope is account-level in current design |
| PUT | `/api/admin/policy` | Observed authentication plus business-plan gate; policy mutation needs explicit authorization review |
| GET | `/api/admin/governance-dashboard` | Observed authentication plus business-plan gate |
| POST | `/api/billing/create-checkout-session` | Authenticated billing operation |
| POST | `/api/billing/create-portal-session` | Authenticated billing operation |
| POST | `/api/pca/stream` | Authenticated analysis stream; high-sensitivity request/response path |
| POST | `/api/governance/verify-integrity` | Authenticated lexical/tag-count endpoint; current response includes compliance/quality assertions that must not be treated as certification or substantive verification |
| GET | `/api/conversations/:id/export` | Authenticated; loads conversation under user-scoped path |
| GET | `/api/memory/analytics` | Authenticated; reads account-scoped memories |

### Explicit administrator middleware

| Method | Path | Observed boundary |
|---|---|---|
| GET | `/api/admin/x/status` | `requireAuth` + `requireAdmin` |
| POST | `/api/admin/articles/generate` | `requireAuth` + `requireAdmin` |
| POST | `/api/admin/articles/publish` | `requireAuth` + `requireAdmin` |
| GET | `/api/admin/articles` | `requireAuth` + `requireAdmin` |
| PUT | `/api/admin/articles/:slug` | `requireAuth` + `requireAdmin` |
| DELETE | `/api/admin/articles/:slug` | `requireAuth` + `requireAdmin` |
| GET | `/api/admin/usage` | `requireAuth` + `requireAdmin` |
| GET | `/api/admin/audit-lookup` | `requireAuth` + `requireAdmin`; response intentionally excludes content payloads |
| GET | `/api/system/diagnostics` | `requireAuth` + `requireAdmin` |

### Service-to-service routes

The n8n gateway is mounted separately and uses `requireN8nService`, not a human session token. Its observed routes are:

- `GET /api/integrations/n8n/health`
- `GET /api/integrations/n8n/decisions/:decisionId`
- `POST /api/integrations/n8n/decisions`
- `POST /api/integrations/n8n/decisions/:decisionId/authorize-execution`

Human approval remains a distinct boundary. A service token must not be treated as human approval or as permission to execute a decision.

## Candidate selection for future v1 routes

Do not promote routes solely because they already exist. Before an adapter is added, require:

1. A stable request/response contract and runtime schema validation.
2. Explicit authentication and authorization semantics, including object-level ownership/membership checks.
3. Cross-account and cross-workspace isolation tests (including guessed IDs).
4. Negative tests for unauthenticated, unauthorized, stale/rejected approval, and unavailable storage states where relevant.
5. OpenAPI coverage generated or validated against the same canonical contract.
6. A documented compatibility and deprecation policy for the legacy route.

Read-only conversation retrieval has been admitted as the first data-bearing v1 route after adding explicit authentication middleware, server-side ownership lookup, forbidden/not-found/storage-unavailable outcomes, OpenAPI coverage, and runtime tests. The runtime test uses a controlled authentication middleware and injected ownership outcomes; the hosted persistence helper has separate account-isolation and storage-fault tests. Workspace and approval routes remain excluded until membership/role enforcement is demonstrated by route-level tests.

Do not expose the following as general public governance APIs without redesign/review: analysis streaming, policy mutation, approval mutation/execution authorization, billing, provider connection tests, custom-base-URL provider checks, admin diagnostics, or the current integrity-verification endpoint.

## Known gaps and cautions

- This inventory records declared route middleware and visible handler intent; it does not certify every downstream service query or every object-level authorization branch.
- Some paths containing `/admin/` are not guarded by `requireAdmin`. Route names are not authorization policy.
- Account-scoped policy is not organization/workspace policy inheritance.
- The current governance integrity endpoint counts textual tags and emits strong-sounding fields; those outputs must not be represented as ISO/NIST certification or proof that claims are true.
- The separately mounted n8n integration is a service boundary, not a public developer API.
- `/api/test/create-user-token` is only registered when both `NODE_ENV=test` and `ENABLE_TEST_AUTH=true`; it is intentionally excluded from production route inventory.

## Source and status

- Source reviewed: `server.ts` and `src/server/integrations/n8nGateway.ts` on `feat/p1-governance-api-boundary`.
- Status: implementation inventory for review; v1 conversation read is implemented on this branch but remains subject to CI and review. This is not a security audit, deployment record, or certification.
- Update this document when routes or middleware change, and keep it aligned with OpenAPI and automated route tests.
