# Gemini Enterprise Agent Designer Setup

Status: integration configuration guide for the draft `feat/gemini-enterprise-workflow` branch.

This guide prepares the Gemini Enterprise Agent Designer configuration. It does **not** register an agent, change Google Cloud or Cloudflare settings, deploy the Worker, or authorize production traffic.

## 1. Architecture and authority boundary

Use Gemini Enterprise as the user-facing root agent and FIRE KEEPER as an A2A governance/analysis subagent.

1. The root agent receives the user's request and coordinates research or other tools.
2. The FIRE KEEPER A2A agent runs the configured PUNN PCA advisory analysis and returns structured findings and a partial runtime trace.
3. The root agent synthesizes the result for the user.
4. A human remains the final decision maker.

FIRE KEEPER does not approve decisions, execute consequential actions, or grant autonomous authority. Treat its output as advisory, not as a verified fact or approval.

## 2. A2A endpoint contract

After the feature branch is reviewed, merged, deployed, and configured, the intended production base URL is:

```text
https://firekeeper.site/api/integrations/gemini-enterprise/a2a
```

The implemented endpoints are:

| Purpose | Method | Path |
|---|---|---|
| Agent Card | GET | `/v1/card` |
| Synchronous message | POST | `/v1/message:send` |
| Streaming message | POST | `/v1/message:stream` |

Important implementation limits:

- The synchronous message endpoint is the supported execution path.
- Streaming currently returns HTTP 501.
- Asynchronous task/blocking-false requests currently return HTTP 501.
- The Agent Card is served at `/v1/card`; do not substitute `/.well-known/agent-card.json`.
- The production URL is not live merely because it is documented here. The feature branch has not been deployed.

## 3. OAuth configuration

Gemini Enterprise A2A integration requires OAuth 2.0 for this custom endpoint. Do not configure a static API key or assume Gemini Enterprise will send a Cloud Run-specific authorization header.

Before registration, an administrator must configure the OAuth client and agree on:

- OAuth client ID / expected audience.
- Required OAuth scopes.
- The permitted Google subject (single-subject allowlist in the current implementation).
- The FIRE KEEPER workspace ID to use for execution.

The Worker-side configuration names are:

| Variable | Purpose |
|---|---|
| `GEMINI_ENTERPRISE_OAUTH_CLIENT_ID` | Expected OAuth audience/client ID |
| `GEMINI_ENTERPRISE_OAUTH_REQUIRED_SCOPES` | Required scopes, according to the deployment's configured format |
| `GEMINI_ENTERPRISE_OAUTH_SUBJECT` | Explicit allowed Google subject |
| `GEMINI_ENTERPRISE_WORKSPACE_ID` | Server-selected FIRE KEEPER workspace |
| `GEMINI_ENTERPRISE_A2A_BASE_URL` | Public A2A base URL |
| Existing provider secret (for example `DEEPSEEK_API_KEY`) | Server-side model provider credential |

Never put provider keys, OAuth client secrets, bearer tokens, or user credentials in the Agent Card, Agent Designer prompt, repository, or A2A request body. Set secrets only through the approved secret-management process after deployment authorization.

The current implementation validates the Google OAuth token's audience, authorized party when present, expiry, required scopes, and configured subject allowlist. It selects the workspace server-side and resolves the workspace owner from FIRE KEEPER data. The request body cannot choose a trusted workspace, user, role, plan, provider, or BYOK credential.

## 4. Agent Designer configuration

In Gemini Enterprise Agent Designer, create a draft root agent and configure an A2A subagent using the A2A integration option available in the tenant:

1. Use the root agent for user interaction, task decomposition, external research/tool coordination, and final synthesis.
2. Add FIRE KEEPER as an A2A subagent.
3. Set the A2A service URL to the deployed base URL above, and use the Agent Card endpoint `/v1/card` if the UI requests a card URL explicitly.
4. Configure OAuth 2.0 using the administrator-approved client, audience, scopes, and authorization flow. Do not paste a static API key.
5. Keep the subagent's role limited to evidence classification, uncertainty and contradiction analysis, risk critique, decision-gap analysis, and advisory trace reporting.
6. Do not grant the subagent permissions to approve, purchase, publish, modify external systems, or execute consequential actions.
7. Save as a draft and validate the connection only after the backend has been deployed to a non-production environment with matching OAuth configuration.

The exact labels and field layout in Agent Designer may vary by tenant/version. Do not register or publish the agent against production until the deployment and security checks below are explicitly approved.

## 5. Suggested root-agent instruction

Use the following as a starting instruction for the Gemini Enterprise root agent:

> You are the coordinating assistant. Use FIRE KEEPER as an advisory governance and decision-analysis subagent when a request benefits from structured evidence assessment, uncertainty analysis, contradiction detection, risk critique, or decision-gap analysis. Treat its output as analysis, not authorization. Preserve distinctions between facts, user claims, retrieved evidence, inference, hypotheses, estimates, and unknowns. Do not imply that retrieved information is verified unless independently verified. Never delegate final decisions or consequential approvals to FIRE KEEPER. The human user retains final authority. If FIRE KEEPER is unavailable, disclose that limitation and continue only within the capabilities and evidence actually available.

## 6. Pre-registration validation checklist

- [ ] Review and merge the draft PR only after human review.
- [ ] Deploy to a non-production Worker/environment; do not point Agent Designer at production prematurely.
- [ ] Configure OAuth client, audience, scopes, allowed subject, workspace ID, and provider secret through approved secret management.
- [ ] Confirm the workspace owner exists and is valid.
- [ ] Confirm Guest/member plan policy, quota reservation, idempotency, usage accounting, and audit persistence.
- [ ] Verify the Agent Card and synchronous A2A request with an authorized test identity.
- [ ] Verify invalid audience, expired token, missing scope, disallowed subject, missing workspace owner, and duplicate message behavior.
- [ ] Confirm responses remain advisory-only and never represent approval or external execution.
- [ ] Confirm streaming and asynchronous task capabilities are not enabled in Agent Designer until implemented and tested.
- [ ] Obtain explicit production deployment and agent-registration approval before any production change.

## 7. Current implementation status

The feature branch contains the synchronous A2A-to-PCA execution path and automated regression coverage. The latest recorded CI checks passed at commit `db6431abb1f66eeba797d559159b3f4ce9d4af2c`.

This guide is configuration preparation only. At the time it was written, the pull request remained a draft, the feature was not deployed, no production secrets were changed, no remote D1 migration was applied, and no Gemini Enterprise agent was registered.
