CREATE TABLE IF NOT EXISTS gemini_enterprise_analyses (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('RECEIVED_PENDING_GOVERNANCE', 'GOVERNANCE_COMPLETED', 'FAILED')),
  governance_evaluated INTEGER NOT NULL DEFAULT 0 CHECK (governance_evaluated IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, workflow_id, event_id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_gemini_enterprise_analyses_owner_created
  ON gemini_enterprise_analyses(owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_gemini_enterprise_analyses_workspace_created
  ON gemini_enterprise_analyses(workspace_id, created_at DESC);
