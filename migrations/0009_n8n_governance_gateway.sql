-- Native D1 n8n approval requests. No Firestore approvals are imported.
CREATE TABLE IF NOT EXISTS n8n_decisions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  decision_record_id TEXT NOT NULL,
  audit_hash TEXT NOT NULL,
  proposal_json TEXT NOT NULL CHECK (json_valid(proposal_json)),
  proposal_hash TEXT NOT NULL,
  action_hash TEXT NOT NULL,
  allowed_approvers_json TEXT NOT NULL CHECK (json_valid(allowed_approvers_json)),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by TEXT,
  reviewed_at TEXT,
  grant_id TEXT UNIQUE,
  granted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(workspace_id, workflow_id, event_id),
  CHECK ((status = 'PENDING' AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (status <> 'PENDING' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
  CHECK ((grant_id IS NULL AND granted_at IS NULL)
    OR (status = 'APPROVED' AND grant_id IS NOT NULL AND granted_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_n8n_decisions_workspace_created ON n8n_decisions(workspace_id, created_at DESC);
