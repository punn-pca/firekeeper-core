-- Preserve existing v1 receipts verbatim, then allow append-only revisions.
DROP TRIGGER IF EXISTS human_decisions_no_update;
CREATE TABLE human_decisions_versioned (
  audit_id TEXT NOT NULL REFERENCES pca_audit_logs(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version BETWEEN 1 AND 100),
  actor_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACCEPTED','CONDITIONAL','REJECTED','REQUEST_MORE_EVIDENCE','REVOKED')),
  notes TEXT NOT NULL CHECK (length(notes) <= 2000),
  created_at TEXT NOT NULL,
  response_hash TEXT NOT NULL CHECK (length(response_hash) = 64),
  actor_display_name TEXT,
  actor_kind TEXT CHECK (actor_kind IN ('ACCOUNT','GUEST')),
  selected_option TEXT,
  decision_hash TEXT CHECK (decision_hash IS NULL OR length(decision_hash) = 64),
  authority_scope TEXT CHECK (authority_scope IN ('ACCOUNT_OWNER','GUEST_SESSION')),
  conditions TEXT CHECK (conditions IS NULL OR length(conditions) <= 2000),
  previous_decision_hash TEXT CHECK (previous_decision_hash IS NULL OR length(previous_decision_hash) = 64),
  hash_version INTEGER NOT NULL CHECK (hash_version IN (1,2)),
  PRIMARY KEY (audit_id, version),
  CHECK ((version = 1 AND previous_decision_hash IS NULL) OR (version > 1 AND previous_decision_hash IS NOT NULL)),
  CHECK (status <> 'CONDITIONAL' OR (conditions IS NOT NULL AND length(trim(conditions)) > 0))
);
INSERT INTO human_decisions_versioned (
  audit_id,version,actor_id,status,notes,created_at,response_hash,actor_display_name,actor_kind,
  selected_option,decision_hash,authority_scope,conditions,previous_decision_hash,hash_version
) SELECT audit_id,1,actor_id,status,notes,created_at,response_hash,actor_display_name,actor_kind,
  selected_option,decision_hash,authority_scope,NULL,NULL,1 FROM human_decisions;
DROP TABLE human_decisions;
ALTER TABLE human_decisions_versioned RENAME TO human_decisions;
CREATE TRIGGER human_decisions_no_update BEFORE UPDATE ON human_decisions
BEGIN
  SELECT RAISE(ABORT, 'Human decisions are immutable');
END;
-- Only parent-audit retention/deletion may remove the associated history.
CREATE TRIGGER human_decisions_no_direct_delete BEFORE DELETE ON human_decisions
WHEN EXISTS (SELECT 1 FROM pca_audit_logs WHERE id = OLD.audit_id)
BEGIN
  SELECT RAISE(ABORT, 'Human decision history must retain all versions');
END;
