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

### Direct Gemini Enterprise connectivity caveat

The current Bearer-token ingress is suitable only for a trusted intermediary that can securely send the configured token. It must not be assumed to work as a directly registered Gemini Enterprise A2A agent endpoint: Google's A2A registration guidance says Gemini Enterprise does not supply arbitrary static API keys or custom headers to registered A2A agents and documents OAuth 2.0 authorization instead.

For direct A2A connectivity, implement and test the documented OAuth 2.0 flow before enabling the agent registration. Alternatively, use a trusted integration orchestrator that supports a server-side secret and can call this ingress. Do not weaken authentication to make a direct connection appear to work.

### Non-production configuration (not performed)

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
