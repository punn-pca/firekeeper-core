# Gemini Enterprise → PUNN PCA Execution Design

Status: IMPLEMENTED ON FEATURE BRANCH — A2A now invokes the shared Worker PCA execution service; production remains unchanged.

## Current verified boundary

The A2A v0.3 endpoint accepts a synchronous user message, validates the configured Google OAuth audience, expiry, scopes, and one allowlisted Google subject, resolves the configured Workspace owner from D1, and invokes the shared PCA execution service. It persists the standardized result and audit metadata before returning a completed response. Duplicate message IDs return the stored result without executing again.

## Why direct route reuse is unsafe

The existing `POST /api/pca/stream` handler is an authenticated HTTP/SSE boundary. The first extraction increment now provides shared services for account-policy loading/evaluation, feature entitlement, daily quota checks, request reservation, model invocation, and audit/usage persistence. The handler still owns context hydration, prompt assembly, trace composition, and SSE transport. Direct internal route reuse remains unsafe.

- session resolution and user context;
- provider configuration and account-policy checks;
- plan entitlements and daily quota checks;
- analysis-request reservation/idempotency;
- memory, document, attachment, and X evidence hydration;
- prompt construction and LLM streaming;
- epistemic/taxonomy standardization;
- trace creation, audit hash-chain persistence, usage accounting, and completion/failure state.

Calling this route internally, forging an `AuthUser`, or bypassing its middleware would create a second trust path and could weaken policy, quota, or audit guarantees.

## Required execution identity binding

Before A2A can execute PCA, the integration must resolve a trusted execution principal from server-side records only:

1. Validate the Google OAuth access token as the A2A ingress currently does.
2. Resolve the configured Workspace and its `owner_id` from D1.
3. Load the corresponding FIRE KEEPER user record and effective plan/role from D1.
4. Verify that the allowlisted Google subject is explicitly bound to that Workspace/user. Do not accept `owner_id`, `userId`, plan, role, or Workspace identifiers from the A2A request body.
5. Fail closed if any binding is absent, ambiguous, inactive, or inconsistent.

The current single-subject environment binding is an interim allowlist, not a multi-user identity federation design.

## Shared PCA Execution Service contract

Extract the computational pipeline from the HTTP route into a Worker service with an explicit typed input and result. The service must not create or impersonate an authenticated session.

### Trusted input

- server-resolved `AuthUser` / execution principal;
- validated question and bounded conversation history;
- server-approved provider configuration;
- account policy and effective plan loaded from D1;
- server-generated analysis request, execution, and trace identifiers;
- explicit integration source metadata (Gemini Enterprise A2A).

### Service-owned controls

- provider allowlist and custom-endpoint restrictions;
- restricted-topic policy;
- plan entitlement and daily quota reservation;
- idempotent analysis-request reservation;
- per-user memory/document retrieval and attachment limits;
- existing prompt standard and epistemic taxonomy;
- provider invocation and standardized output publication gate;
- complete/failed analysis state, usage accounting, activity update;
- existing audit hash-chain persistence and trace contract.

No caller may pass trusted policy, quota, audit status, model identity, confidence, approval state, or execution authorization as authoritative values.

### Result

Return a structured result containing the standardized response, execution/trace identifiers, provider/model metadata, trace, audit persistence state, and human-authority status. Do not return raw model reasoning or provider scratchpad content.

The HTTP/SSE route should become a transport adapter over this service while preserving its current event contract. The A2A route is a second transport adapter over the shared execution service and returns a synchronous A2A response only after the service has completed and persisted its audit record.

## Human authority and lifecycle

- A2A remains advisory only.
- Account policy requiring approval must be represented as pending human approval; the integration must never mark it approved.
- The service must not execute external actions, write business systems, or approve a decision.
- A2A execution remains advisory only. If account policy requires approval, the response carries `PENDING_HUMAN_APPROVAL`; the service never approves it.
- A2A streaming and asynchronous task lifecycle remain explicitly unsupported (HTTP 501).

## Implementation sequence and current state

1. Identity binding: implemented as a fail-closed single Google-subject → configured Workspace → D1 owner resolution; multi-user federation remains out of scope.
2. Shared policy, feature entitlement, quota, and request-reservation services: extracted and wired into the existing Web/SSE route. Guest and BYOK boundaries are retained; regression tests are added.
3. Model invocation service: extracted to buffer provider output, preserve reasoning-stage notification, and return token/reasoning metrics without publishing raw output.
4. Audit/usage service: extracted to persist the existing audit record, then update usage, request completion, and user activity.
5. The SSE route now delegates to these shared services, but context hydration, prompt assembly, trace composition, and SSE transport remain in the route.
6. A2A is wired to the shared execution service. The service resolves the Workspace owner from D1, applies provider/topic policy, plan entitlements, quota and request reservation, retrieves user memory/document/X context, uses the canonical PCA prompt and taxonomy standardizer, invokes the shared model service, writes the hash-chained audit record and usage state, and returns a partial Worker trace plus explicit human-authority status.
7. End-to-end gateway tests now mock Google OAuth and the provider stream, then assert a completed PCA result, audit persistence, advisory-only authority, and idempotent replay. Broader cross-user federation and production Gemini Enterprise testing remain outstanding.

## Non-goals and deployment boundary

This design does not authorize a production rollout, Cloudflare secret changes, remote D1 migration, Gemini Enterprise agent registration, PR merge, or production deployment. All implementation work remains on `feat/gemini-enterprise-workflow` until explicitly reviewed.
