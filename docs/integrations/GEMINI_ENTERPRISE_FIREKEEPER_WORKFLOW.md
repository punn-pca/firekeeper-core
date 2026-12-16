# Gemini Enterprise + FIRE KEEPER API Workflow (Experimental)

Status: design baseline / non-production
Branch: feat/gemini-enterprise-workflow
Production deployment: prohibited unless the owner explicitly authorizes it.

## Objective

Use Gemini Enterprise as the upstream research and analysis system and FIRE KEEPER as the independent governance and decision-audit layer. The integration must improve an operational workflow, not transfer decision authority to either model.

## Product/API boundary

"Gemini Enterprise" is not interchangeable with the Gemini Developer API or the Vertex AI Gemini model API.

- Gemini Enterprise programmatic access uses Google Cloud APIs and supports REST/client libraries with Application Default Credentials (ADC).
- Google recommends Workload Identity Federation for workloads outside Google Cloud.
- The existing repository already depends on `@google/genai`; that package alone does not prove that the Gemini Enterprise application API is integrated.
- Do not silently substitute Vertex AI `generateContent` for Gemini Enterprise `StreamAssist`, Discovery Engine, or A2A APIs.

Reference: https://docs.cloud.google.com/gemini/enterprise/docs/authentication

## Proposed workflow

1. A human starts a named decision-analysis workflow in Gemini Enterprise.
2. Gemini produces a structured analysis package with claim-level provenance, alternatives, assumptions, contradictions, risks, and evidence gaps.
3. The package is submitted to a dedicated FIRE KEEPER integration endpoint over authenticated HTTPS.
4. FIRE KEEPER validates the request schema, caller identity, tenant/user boundary, request idempotency, size limits, and required provenance fields.
5. FIRE KEEPER records the Gemini output as externally supplied analysis, never as verified fact.
6. PUNN PCA governance independently evaluates claims, evidence status, contradictions, risks, and decision gaps.
7. FIRE KEEPER returns an advisory governance result and trace identifier to the calling workflow.
8. Any consequential action remains blocked until an authenticated human approval path authorizes it.

## Proposed API contract

Base path (experimental): `/api/integrations/gemini-enterprise`

- `GET /health`: integration readiness only; must not expose secrets or project configuration.
- `POST /analyses`: accept one structured Gemini analysis package; require authenticated service identity and an idempotency key.
- `GET /analyses/:analysisId`: return the stored analysis status and governance result to the same authorized integration principal.

The first implementation must be ingestion + governance handoff only. It must not execute external actions, create approvals, change account plans, or write to production systems.

### Request envelope

```json
{
  "schemaVersion": "firekeeper.gemini-enterprise.analysis.v1",
  "source": "gemini-enterprise",
  "workflowId": "string",
  "eventId": "string",
  "decisionContext": {
    "question": "string",
    "context": "string",
    "constraints": ["string"]
  },
  "analysis": {
    "claims": [
      {
        "claimId": "string",
        "text": "string",
        "epistemicStatus": "FACT | EVIDENCE | USER_CLAIM | MODEL_KNOWLEDGE | UNVERIFIED | INFERENCE | HYPOTHESIS | ESTIMATE | SCENARIO | UNCERTAINTY | UNKNOWN | CONTRADICTION | ASSUMPTION | CONSTRAINT | TRADE_OFF | DECISION_GAP",
        "sourceUri": "string or null",
        "sourceExcerpt": "string or null"
      }
    ],
    "assumptions": ["string"],
    "hypotheses": ["string"],
    "alternatives": ["string"],
    "contradictions": ["string"],
    "risks": ["string"],
    "evidenceGaps": ["string"],
    "recommendedNextChecks": ["string"]
  }
}
```

The example is a contract illustration, not a claim that the endpoint already exists. The server must reject unknown schema versions, malformed types, oversized payloads, missing required identifiers, and unsupported epistemic labels. The sender cannot set `verified`, `approved`, `executionAuthorized`, reviewer identity, or governance outcome.

## Security and identity

Preferred deployment identity for a Cloudflare-hosted workload calling Google APIs: Workload Identity Federation, avoiding long-lived service-account JSON keys. The exact Google Cloud principal, IAM role, workload identity pool/provider, and API scope must be established before live calls.

If Gemini Enterprise calls a FIRE KEEPER A2A agent, follow Gemini Enterprise's documented OAuth 2.0 / A2A authorization flow. Do not assume Gemini Enterprise can attach an arbitrary static API key or custom header to a registered A2A agent.

Secrets must remain server-side. Never put Google credentials, OAuth client secrets, service tokens, or signing keys in browser code, Vite variables, public Worker bindings, logs, or Git.

## Governance invariants

- Gemini output is external input, not evidence verification.
- RETRIEVED is not VERIFIED.
- UNVERIFIED is not FACT.
- UNKNOWN is not FALSE.
- No confidence score is accepted as a verified probability without provenance and calibration.
- Preserve source URI, source excerpt, retrieval time, and claim-to-source linkage when available.
- Contradictions must remain unresolved when the evidence cannot distinguish competing claims.
- FIRE KEEPER is advisory; humans retain final decision authority.
- No endpoint in this integration may grant execution authorization.

## Implementation sequence

1. Confirm the exact Google product surface: Gemini Enterprise app / StreamAssist, Gemini Enterprise A2A agent, or Vertex AI Gemini model API. Do not code against an assumed product.
2. Implement the FIRE KEEPER inbound adapter and strict schema validation on a non-production branch.
3. Add authentication, tenant isolation, idempotency, rate/size limits, audit trace, and fail-closed behavior.
4. Add contract and security tests, including malformed payloads, duplicate events, spoofed approval fields, unauthorized callers, cross-tenant reads, and storage outage.
5. Connect a non-production Gemini Enterprise workflow using the documented auth flow.
6. Run a fixed evaluation set and compare Gemini-only output with Gemini + FIRE KEEPER governance.
7. Review the diff and tests; create a draft PR for human review.
8. Do not merge, configure production secrets, run remote migrations, or deploy without explicit authorization.

## Acceptance criteria

- The integration can ingest a valid Gemini analysis package in a non-production environment.
- Invalid, duplicate, unauthorized, or cross-tenant requests fail closed.
- All received claims retain their supplied provenance and are not silently promoted to verified facts.
- FIRE KEEPER returns a traceable governance assessment with explicit evidence gaps and unresolved contradictions.
- No automated approval or external execution is possible.
- Existing API, governance, and Cloudflare bridge tests remain green.

## Current branch implementation status

The experimental branch now contains a Cloudflare Worker ingress adapter and a D1 inbox migration. It is intentionally an ingestion boundary, not yet an end-to-end autonomous workflow:

- Worker routes: `/api/integrations/gemini-enterprise/health`, `POST /analyses`, and `GET /analyses/:analysisId`.
- D1 stores the source payload, workspace/owner binding, idempotency key, payload hash, and pending governance status.
- The configured workspace is server-selected through `GEMINI_ENTERPRISE_WORKSPACE_ID`; the request cannot choose another workspace.
- The service credential is a Worker secret named `GEMINI_ENTERPRISE_SERVICE_TOKEN`.
- The migration `0002_gemini_enterprise_analyses.sql` is local to this branch and has not been applied to any remote database.
- The integration currently records `RECEIVED_PENDING_GOVERNANCE`; it does not yet invoke the PCA analysis engine or claim that governance evaluation has completed.

### Confirmed Google product surface: Agent Designer / Flow Builder

The owner supplied a Google Cloud URL ending in `/r/agent-flow-create`, identifying the Agent Designer / Flow Builder experience. Treat this as the selected Gemini Enterprise interface for this experiment, not as a request to call the standalone Gemini model API.

Target topology:

1. Create a Gemini Enterprise Root Agent in Agent Designer / Flow Builder.
2. Configure its instructions and model for task intake, delegation, and response synthesis.
3. Register FIRE KEEPER as a remote A2A agent and import it as a subagent from Agent Registry (or the available A2A import flow).
4. Route governance validation to FIRE KEEPER; keep Gemini responsible for research/analysis and synthesis.
5. Return FIRE KEEPER's advisory result to the Root Agent and then to the human decision maker.

The current Worker implementation is only a REST ingestion inbox. It is not yet an A2A server: it does not expose an A2A Agent Card or the A2A v0.3 HTTP+JSON message/task endpoints. Do not register the current REST endpoint as an A2A agent.

## Authentication and A2A requirements

Google's Gemini Enterprise A2A registration documentation states that registered agents cannot rely on arbitrary static API keys or custom headers supplied by Gemini Enterprise. Use the supported OAuth 2.0 authorization configuration for an agent endpoint that requires an end-user token, or the appropriate Google service identity mechanism when hosting on a supported default Cloud Run URL. For a Cloudflare custom domain, do not assume Gemini Enterprise will send Cloud Run's `X-Serverless-Authorization` header.

Before A2A registration, implement and test:

- A valid Agent Card using A2A protocol version 0.3.
- The HTTP+JSON A2A endpoints required by the supported Gemini Enterprise proxy flow.
- OAuth token validation (issuer, audience, expiry, and required scopes) at the edge or a trusted API gateway.
- Mapping the authenticated principal to an explicitly authorized FIRE KEEPER workspace; never trust a workspace ID supplied by the caller.
- A2A task lifecycle and error semantics, while preserving advisory-only governance and human approval boundaries.

Do not weaken authentication to make registration appear to work. Official references: https://docs.cloud.google.com/gemini/enterprise/docs/register-and-manage-an-a2a-agent and https://docs.cloud.google.com/gemini/enterprise/docs/invoke-agent-a2a.

#
### A2A v0.3 Worker implementation (non-production branch)

The branch now exposes the initial Gemini Enterprise-compatible HTTP+JSON surface:

- `GET /api/integrations/gemini-enterprise/a2a/v1/card`: A2A 0.3.0 Agent Card.
- `POST /api/integrations/gemini-enterprise/a2a/v1/message:send`: accepts the documented `message.role = ROLE_USER`, `content[].text`, and unique `messageId` shape.
- The A2A endpoint validates Google OAuth access tokens by calling Google's token introspection endpoint server-to-server. It checks the configured OAuth client audience, optional authorized party, expiry, subject, and every configured required scope.
- The Google subject is validated but is not echoed in the A2A response; workspace selection remains server-side through `GEMINI_ENTERPRISE_WORKSPACE_ID`.
- A2A requests are persisted as `RECEIVED_PENDING_GOVERNANCE`. The response explicitly states that PCA governance has not run, no claims were verified, and no approval or execution is authorized.
- A replay with the same message ID and content is idempotent; reusing the same ID with a different payload is rejected.

Required non-secret Worker variables:
- `GEMINI_ENTERPRISE_OAUTH_CLIENT_ID`: OAuth client ID configured in Gemini Enterprise.
- `GEMINI_ENTERPRISE_OAUTH_SUBJECT`: the one explicitly authorized Google subject for the configured workspace. The A2A route fails closed if it is absent or does not match the introspected token subject; this is a single-principal boundary, not multi-user workspace authorization.
- `GEMINI_ENTERPRISE_OAUTH_REQUIRED_SCOPES`: space-separated minimum scopes granted to the end-user token; the endpoint fails closed if this is empty.
- `GEMINI_ENTERPRISE_A2A_BASE_URL`: optional externally reachable base URL advertised in the Agent Card.

Existing `GEMINI_ENTERPRISE_WORKSPACE_ID` remains server-selected. Do not set a shared static service token as a substitute for Gemini Enterprise OAuth. No OAuth client secret, user token, production secret, D1 remote migration, or Cloudflare deployment was configured by this code change.

Current limitations are explicit: the A2A streaming and asynchronous task methods are not implemented; the request is stored for governance and is not yet routed into the PCA execution pipeline. Therefore this is an A2A-compatible intake milestone, not a completed Gemini-to-PCA governance workflow. Do not register it for production use until the PCA execution adapter, lifecycle semantics, and end-to-end authorization mapping are completed and reviewed.

## Non-production configuration (not performed)

- Create a dedicated non-production workspace and set `GEMINI_ENTERPRISE_WORKSPACE_ID`.
- Set `GEMINI_ENTERPRISE_SERVICE_TOKEN` as a Cloudflare Worker secret only after the intermediary and access policy are chosen.
- Apply the D1 migration only to a non-production database.
- Do not set production secrets, run remote migrations, or deploy until explicitly authorized.

### Remaining implementation work

1. Select the actual Gemini Enterprise connection surface and identity model (StreamAssist API, registered A2A agent, or a trusted intermediary).
2. Implement the matching OAuth / workload identity flow; no service-account JSON key or browser-exposed secret.
3. Connect accepted payloads to the existing PCA governance execution path and persist its trace/result.
4. Add tenant/workspace isolation, replay, payload-size, rate-limit, and auth tests for the final identity model.
5. Run CI and a non-production end-to-end test with the user's Gemini Enterprise app.


## Owner selection (2026-12-16)

Selected interface: Gemini Enterprise Agent Designer / Flow Builder, based on the supplied `vertexaisearch.cloud.google/.../agent-flow-create` URL. The next implementation milestone is to turn the FIRE KEEPER Worker integration into a standards-compliant A2A agent with supported OAuth authentication, then import it into the Gemini Enterprise flow as a remote subagent. This is not yet implemented or deployed.
