-- Reported outcomes are separate from decision authorization and evidence truth.
CREATE TABLE IF NOT EXISTS human_decision_outcomes (
  id TEXT PRIMARY KEY,
  audit_id TEXT NOT NULL,
  decision_version INTEGER NOT NULL,
  decision_hash TEXT NOT NULL CHECK(length(decision_hash)=64),
  actor_id TEXT NOT NULL,
  outcome_status TEXT NOT NULL CHECK(outcome_status IN ('NOT_STARTED','IN_PROGRESS','ACHIEVED','NOT_ACHIEVED','MIXED','UNKNOWN')),
  notes TEXT NOT NULL CHECK(length(trim(notes)) BETWEEN 1 AND 2000),
  observed_on TEXT,
  reported_at TEXT NOT NULL,
  report_hash TEXT NOT NULL CHECK(length(report_hash)=64),
  FOREIGN KEY (audit_id, decision_version) REFERENCES human_decisions(audit_id,version) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_decision_outcomes_audit ON human_decision_outcomes(audit_id,reported_at,id);
CREATE TRIGGER IF NOT EXISTS human_decision_outcomes_no_update BEFORE UPDATE ON human_decision_outcomes
BEGIN SELECT RAISE(ABORT,'Outcome reports are immutable'); END;
CREATE TRIGGER IF NOT EXISTS human_decision_outcomes_no_direct_delete BEFORE DELETE ON human_decision_outcomes
WHEN EXISTS (SELECT 1 FROM pca_audit_logs WHERE id=OLD.audit_id)
BEGIN SELECT RAISE(ABORT,'Outcome reports follow audit retention'); END;
