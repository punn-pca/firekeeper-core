# Enterprise Boundary — Tenant, Workspace and Policy Contract

Status: **Design baseline / implementation not yet complete**
Parent: P0 Repository Alignment (#248) → P1 Governance API Foundation (#251)
Target: FIRE KEEPER Core

## Purpose

Define the security and data-ownership boundary required before exposing organization or workspace operations as a stable Governance API. This document records the current implementation separately from the proposed target. It is not evidence of enterprise readiness, tenant isolation certification, or production security review.

## Current implementation observed on the P1 branch

- Authentication establishes an individual actor from the verified bearer/session identity (`req.userId`). It does not establish an organization or tenant identity.
- Workspaces are stored as individual Firestore documents with `ownerId`, `members`, and `memberIds`.
- Workspace roles currently recognized by the runtime are `owner`, `reviewer`, `analyst`, and `viewer`.
- Workspace plan eligibility is checked against the authenticated account's plan. This is account-level entitlement, not an organization subscription or inherited tenant policy.
- Account governance policy is stored by user ID in `governance_policies/{userId}`. It is not currently a workspace/organization policy.
- Workspace membership helpers enforce owner-only member addition, duplicate prevention, and a plan-based member limit.
- Approval requests are allowed for owner/reviewer/analyst. Approval review is allowed for owner/reviewer. The existing approval routes are legacy `/api/workspaces/*` routes and are not part of the versioned v1 API.
- Current workspace and approval route tests do not yet establish a complete tenant-isolation contract for every read, write, export, audit, and approval operation.

## Boundary vocabulary

| Term | Meaning | Authority |
|---|---|---|
| Actor | Authenticated human or explicitly scoped service identity making a request | Verified authentication middleware |
| Account | Existing individual user account | Verified actor ID |
| Organization / Tenant | Proposed isolation boundary grouping accounts and shared resources | Must be resolved from persisted membership, never request body alone |
| Workspace | Collaboration scope inside an organization or, during migration, an individually owned workspace | Persisted workspace record and membership |
| Resource | Conversation, decision, evidence, approval, audit record, or document | Resource owner and persisted tenant/workspace linkage |
| Policy | Constraints and approval requirements applicable to an account or organization | Server-side persisted policy with explicit scope and precedence |

## Target invariants (required before organization API publication)

1. **Identity is not tenancy.** A valid user token proves actor identity only. It does not prove membership in any organization or workspace.
2. **Resolve tenant server-side.** Tenant and workspace membership must be loaded from trusted persistence. Ignore client-supplied `tenantId`, `organizationId`, `ownerId`, role, plan, and approval status as authorization evidence.
3. **Scope every resource operation.** Reads, writes, lists, exports, deletes, audit lookups, and approval transitions must verify the resource's persisted account/tenant/workspace relationship.
4. **Fail closed.** If membership, policy, or required authorization state cannot be loaded, deny the operation. Do not fall back to account-only access for a tenant-scoped resource.
5. **Separate entitlement from permission.** A plan feature may make an operation available but never grants a role or resource permission.
6. **Separate request and review authority.** A requester cannot approve their own request unless a separately documented policy explicitly permits it; service credentials cannot impersonate a human reviewer.
7. **Bind approvals to immutable decision identity.** Approval must reference a server-persisted decision/version or canonical decision hash, tenant/workspace, requester, reviewer, and state transition. A client-supplied status is never sufficient.
8. **No cross-tenant enumeration.** Non-member access should not reveal resource existence. Use consistent not-found behavior where the threat model requires it; record a metadata-only security event.
9. **Audit scope is explicit.** Every governance/audit record must carry the authoritative account and, when applicable, tenant/workspace identifiers assigned by the server.
10. **Legacy compatibility is explicit.** Existing account-scoped behavior remains account-scoped until a tested migration changes it. Do not silently reinterpret legacy records as tenant-owned.

## Proposed authorization matrix

| Operation | Owner | Reviewer | Analyst | Viewer |
|---|---:|---:|---:|---:|
| Read workspace metadata | Yes | Yes | Yes | Yes |
| Read workspace approvals | Yes | Yes | Yes | Yes |
| Add/remove members | Yes | No | No | No |
| Request approval | Yes | Yes | Yes | No |
| Review pending approval | Yes | Yes | No | No |
| Change organization policy | Explicit org-admin role required | No | No | No |
| Manage tenant billing | Explicit billing-admin role required | No | No | No |

This matrix describes the proposed baseline, not a claim that all operations are currently implemented or tested. Organization administration and billing roles are intentionally not inferred from the existing workspace roles.

## Policy precedence proposal

- Platform safety and legal constraints are non-overridable.
- Organization policy may narrow what its members can do; it must not silently weaken platform constraints.
- Workspace policy may further narrow organization policy.
- Account preferences may narrow an individual's use but must not override organization controls for organization-owned resources.
- Conflicts must be surfaced as a policy conflict / decision gap and fail closed for consequential operations.
- Policy evaluation must return the applied policy IDs, versions, scope, and reason codes for auditability.

This precedence is a proposed contract. It must be reviewed against the existing account policy implementation before any runtime migration.

## Data model direction (proposed; no migration performed)

- `organizations/{organizationId}`: status, display metadata, createdAt, updatedAt.
- `organizations/{organizationId}/members/{userId}`: role, status, invitedBy, joinedAt, roleVersion.
- `workspaces/{workspaceId}`: retain stable workspace ID; add authoritative `organizationId` only when an explicit migration/ownership decision exists.
- Governance policy records: explicit `scopeType` (`account` | `organization` | `workspace`), `scopeId`, `version`, and effective metadata.
- Governance resources: explicit `ownerAccountId` plus optional `organizationId` and `workspaceId`; all links validated server-side.
- Approval records: tenant/workspace scope, decision reference/hash, requester, reviewer, status, and transition timestamps.

Do not backfill `organizationId` from email domain, plan, workspace name, or client-provided values. Migration requires a verified owner/admin decision and a reversible mapping report.

## Required tests before enabling tenant-scoped API routes

- Anonymous and guest requests are rejected.
- Authenticated non-member cannot read, list, mutate, export, or infer tenant resources.
- Member of Tenant A cannot access Tenant B using guessed IDs or modified request bodies.
- Workspace member cannot gain owner/reviewer rights by changing role or user IDs in a request.
- Removing or downgrading a member immediately blocks subsequent operations.
- Concurrent membership changes do not exceed member limits or create duplicate memberships.
- Approval requester/reviewer separation and stale/replayed transitions are enforced transactionally.
- Approval cannot be applied to a different decision version/hash or another tenant's decision.
- Account policy does not accidentally override organization policy; unavailable policy storage fails closed.
- Audit events contain authoritative scope identifiers and do not disclose decision content in denied-access logs.
- Storage outages, malformed identifiers, and inconsistent membership records produce safe failures.

## Delivery gates

1. Agree and freeze the organization/tenant ownership model and role semantics.
2. Add pure authorization policy helpers and unit tests.
3. Add persistence adapters and transaction tests for membership and policy changes.
4. Add route-level tests for all tenant-scoped operations, including negative cross-tenant cases.
5. Add OpenAPI schemas and explicit `/api/v1` adapters only after those tests pass.
6. Run security review and migration rehearsal before enabling tenant data in production.

## Explicit non-claims

This design baseline does not mean FIRE KEEPER currently has organization tenancy, organization-level billing, inherited organization policy, complete RBAC, complete tenant isolation, or enterprise security certification. The current MVP remains account-centric with workspace collaboration features.
