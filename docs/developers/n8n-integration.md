# n8n Governance Gateway (Cloudflare Workers + D1)

FIRE KEEPER provides an advisory decision record and a human-controlled gate.
n8n is the trigger and external execution layer. The Worker never performs the side effect.

## Activation and migration

The Worker gateway is disabled by default. Configure a **staging** environment first:

- Apply the additive D1 migration `0009_n8n_governance_gateway.sql` to the intended staging DB.
- `N8N_GATEWAY_ENABLED=true` only after acceptance; an existing token alone cannot activate it.
- `N8N_SERVICE_TOKEN`: a dedicated high-entropy Worker secret; never use a member session token.
- `N8N_WORKSPACE_ID`: server-configured D1 workspace ID. A token is scoped to this one workspace.
- `N8N_ALLOWED_APPROVER_UIDS`: comma-separated D1 user IDs (not Firebase UIDs).
  Each must also be a current workspace owner/reviewer. Caller-provided approver lists are ignored.

Keep the legacy gateway off after cutover. Legacy Firestore proposals/approvals are
not imported or trusted automatically; export them read-only if needed and re-submit
required proposals using a valid D1 decision record for new human approval.

## Contract

Service requests use `Authorization: Bearer <N8N_SERVICE_TOKEN>`. Human review
requires an authenticated, non-guest FIRE KEEPER D1 member session; a service token
cannot substitute for it. Use JSON for POSTs.

### 1. Create an immutable proposal

`POST /api/integrations/n8n/decisions`

```json
{
  "workflowId": "document-label",
  "eventId": "event-123",
  "decisionRecordId": "run-...",
  "summary": "Apply the reviewed internal document label",
  "action": "{\"operation\":\"label\",\"target\":\"fixture-123\",\"value\":\"reviewed\"}",
  "risk": "low"
}
```

`decisionRecordId` is the actual **D1 audit record ID** of a current,
integrity-matching PCA advisory result belonging to the configured workspace owner.
It is not an arbitrary execution ID or a user-supplied proof. The source must remain
available and valid. If its stored human-agency state or the current owner account
policy requires a separate formal approval, this gateway fails closed; it does not
stand in for that formal approval route. Restricted-topic policies are applied.

`action` is the exact serialized action string (including whitespace), not a
mutable object reference. Do not include API keys, access tokens or unnecessary
personal data. The Worker returns SHA-256 `proposalHash` and `actionHash`.
Optional confidence/risk values are caller claims, not calibrated measurements.
The initial state is PENDING and executionAuthorized is false.
An identical workflow/event replay returns the same record (HTTP 200); a changed
proposal for that workflow/event returns 409 rather than overwriting approval.

### 2. A human reviews the precise proposal

- `GET /api/integrations/n8n/decisions/:decisionId/review` (human session)
- Review the source audit ID/hash, exact action bytes, summary and claims.
- `POST /api/integrations/n8n/decisions/:decisionId/approve` or `/reject`, with
  `{"proposalHash":"<digest shown at review>"}` (human session).

The human must be in the stored creation-time approver snapshot, still in the
server allowlist, still a workspace owner/reviewer, and have an active D1 session.
The review transition is atomic and terminal. Actor and timestamp are stored.
The approval response uses `approvalGranted: true` when approved but
`executionAuthorized: false` until the final gate. Status, health and review
reads do not authorize execution.

### 3. Request a one-time grant immediately before the side effect

`POST /api/integrations/n8n/decisions/:decisionId/authorize-execution` (service token)

```json
{"proposalHash":"<approved digest>","actionHash":"<SHA-256 of exact action bytes>"}
```

Recompute the hash from the actual action that n8n is about to send. Never just copy
a digest onto a different action. The Worker rechecks the audit and current policy,
reviewer membership/configuration, proposal and action hashes, then issues a grant
only through a single conditional D1 update. Only the successful final response
with `executionAuthorized: true` and `grantId` authorizes one attempt.
Concurrent/retried grant requests return 409; pending/rejected or revoked/expired
records cannot execute.

If the grant response is lost, stop for human reconciliation; **do not retry the
side effect** based on status or manually reuse a grant. n8n must enforce the
same grant ID as an idempotency key where the external target supports it, block
automatic side-effect retries and retain its own outcome record. The gateway
cannot observe/guarantee the actual external action or exactly-once execution.
An issued grant is not proof of completed execution.

## Staging acceptance and release gate

Local workerd + disposable D1 regression covers source ownership/integrity/expiry,
required policy approval, idempotent creation, caller spoofing, reviewer snapshot,
concurrent review, mismatched hashes, rejection, one-time grants and current
policy changes. Test the actual n8n workflow, actor interface, source retention,
grant-loss reconciliation and outcome handling on staging before enabling.
Set a suitable record retention/cleanup policy before production because this
migration retains proposal and review history; it does not delete it automatically.
Do not import historic approvals or deploy production as part of migration.

The old Express implementation is retained only for compatibility regression
until the Cloudflare-only retirement gate passes. The stricter D1 contract
requires updating existing workflows (source ID, action string, approval and
authorization hashes, one-time grant handling).
