# Governance API Boundary

Status: **Foundation design / implementation audit**  
Target: FIRE KEEPER Core  
Parent work: P0 repository alignment and canonical Decision Object contract

## Purpose

Define which HTTP operations are supported integration contracts, which are internal application routes, and which are server-to-server integrations. This document does not claim that the API is versioned or that every route has completed a security review.

## Current state observed in the repository

- The Express application is registered in the root `server.ts`; user-facing, administrative, billing, workspace, and integration routes are currently colocated.
- The published OpenAPI document describes a subset of routes under unversioned `/api` paths. It is not a complete inventory of the Express route table.
- User authentication is provided by `requireAuth`, which accepts an active local session or validates a Firebase ID token, rejects expired/untrusted tokens, and denies guest sessions on protected routes.
- Administrative and resource-level authorization are separate middleware/helpers. A valid bearer token alone must not be treated as permission to access another user's resource.
- The n8n gateway uses a dedicated server-to-server bearer secret (`N8N_SERVICE_TOKEN`) for machine operations. Human review routes use authenticated user identity and a server-configured approver allowlist. These credentials are not interchangeable.
- Rate limiting primarily uses Firestore, with a bounded in-process fallback when persistent rate-limit storage is unavailable. The fallback is not a globally coordinated limit across multiple instances.
- Workspace membership and approval workflow code exists, but account policy is currently documented as account-scoped rather than inherited from a workspace.

## API surface classification

| Surface | Current path family | Intended classification | Publication rule |
|---|---|---|---|
| Health | `/api/health` | Public operational endpoint | May be exposed without user authentication; return no secrets or tenant data |
| Conversation CRUD | `/api/conversations` | Authenticated user API | User identity must be derived from the verified token; enforce ownership on every read/write/delete |
| PCA stream | `/api/pca/stream` | Authenticated user API | Advisory output only; enforce account policy, quotas, request limits, and conversation isolation |
| Decision audit | `/api/audit/decision` | Governance API candidate | Validate the canonical Decision Object and approval binding on the server |
| Workspace approvals | `/api/workspaces/{workspaceId}/approvals` | Governance API candidate | Require authenticated workspace membership and role-specific authorization; document all implemented methods before publication |
| Security events | `/api/admin/security-events` | Account-scoped administrative API | Enforce entitlement and account ownership; metadata-only disclosure |
| Billing portal | `/api/billing/create-portal-session` | Authenticated account API | Use server-owned billing customer identity; never accept a client-supplied customer ID |
| n8n gateway | `/api/integrations/n8n/*` | Private server-to-server integration | Dedicated service credential for machine calls; separate human reviewer authentication; never publish as a general public API without a separate threat review |
| Other `/api/*` routes | Various | Internal / legacy / unclassified | Not a public contract until inventoried, classified, documented, and tested |

The OpenAPI file is an allowlist of documented operations, not proof that all other routes are private at the network layer. Authentication and authorization must be enforced by the runtime.

## Versioning policy

The current public paths are unversioned. Do not describe them as versioned APIs.

For the next compatible public contract:

1. Introduce a stable `/api/v1` namespace through an explicit router or adapter layer.
2. Keep internal application routes out of that router.
3. Publish only operations with request/response schemas, authentication requirements, authorization rules, error semantics, and integration tests.
4. Do not implement path rewriting or wildcard forwarding from `/api/v1` to the monolithic application. Route adapters must call shared service functions and preserve middleware ordering.
5. Keep the existing unversioned routes as legacy compatibility paths during migration; document their status and do not silently change their semantics.
6. Make breaking changes in a new major API namespace. Additive optional fields may remain within v1 when backward-compatible.
7. Add explicit deprecation dates and migration notes before removing any legacy path.

## Authentication and authorization policy

### Human / user requests

- Require a verified bearer identity for protected operations.
- Derive the actor ID from the verified request identity; ignore caller-supplied actor or owner IDs for authorization.
- Apply authorization after authentication: resource ownership, workspace membership, role, entitlement, and approval state are independent checks.
- Fail closed when required identity, policy, membership, or persistent authorization state cannot be established.
- Do not treat a client-provided `human_decision`, role, plan, confidence value, or approval status as server authorization.

### Service-to-service requests

- Use a dedicated service credential with constant-time comparison and explicit rotation procedure.
- Scope credentials to the integration and minimum required operations.
- Do not allow service credentials to approve human decisions.
- Keep machine submission, human review, and execution authorization as distinct operations.
- Execution must be denied unless the persisted server-side decision state is explicitly approved.

### Rate limits and availability

- Apply limits by authenticated principal and operation class where appropriate, not IP alone.
- A local in-memory fallback is best-effort per instance, not a distributed enforcement guarantee.
- Sensitive governance writes must fail closed if persistence is unavailable.

## Required work before declaring Governance API Foundation complete

- [ ] Inventory every Express route and assign public, private, admin, or service-to-service classification.
- [ ] Reconcile the route inventory with OpenAPI; specifically review implemented methods missing from OpenAPI.
- [ ] Extract the selected public governance operations behind an explicit versioned router without changing existing runtime semantics.
- [ ] Verify authentication and resource authorization independently for each operation.
- [ ] Define organization/workspace tenant boundaries and prevent cross-tenant reads, writes, and approvals.
- [ ] Add contract tests for unauthenticated, unauthorized, wrong-tenant, stale-approval, and storage-unavailable cases.
- [ ] Add API compatibility tests and generate/validate OpenAPI from the canonical contract where practical.
- [ ] Document service credential rotation, rate-limit guarantees, and operational error behavior.

## Non-goals

This foundation does not create a public SDK, Developer Portal, global network, governance certification, or an enterprise compliance claim. Those depend on a stable, independently reviewed API boundary.

## Route inventory

See [API_ROUTE_INVENTORY.md](./API_ROUTE_INVENTORY.md) for the current route-by-route snapshot, observed middleware, candidate v1 routes, and security review cautions. The inventory is descriptive and does not certify object-level authorization or tenant isolation.

## Related design contract

See [API_ROUTE_INVENTORY.md](./API_ROUTE_INVENTORY.md) for the current route-by-route snapshot, observed middleware, candidate v1 routes, and security review cautions.

See [ENTERPRISE_BOUNDARY.md](./ENTERPRISE_BOUNDARY.md) for the proposed tenant/workspace ownership model, role matrix, policy precedence, data model direction, and required isolation tests. That document separates current behavior from future requirements; it does not claim tenant isolation is implemented or certified.
