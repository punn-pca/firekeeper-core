-- Personal human decisions are separate from immutable PCA audit payloads
-- and from role-gated workspace approvals. Expiry follows the parent audit.
CREATE TABLE IF NOT EXISTS human_decisions (
  audit_id TEXT PRIMARY KEY REFERENCES pca_audit_logs(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACCEPTED', 'REJECTED', 'REQUEST_MORE_EVIDENCE')),
  notes TEXT NOT NULL CHECK (length(notes) <= 2000),
  created_at TEXT NOT NULL,
  response_hash TEXT NOT NULL CHECK (length(response_hash) = 64)
);
