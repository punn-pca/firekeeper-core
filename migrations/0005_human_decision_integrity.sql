-- Personal decisions bind the exact selected response excerpt and the audit version.
-- Older rows remain readable but cannot be represented as integrity-checked.
ALTER TABLE human_decisions ADD COLUMN selected_option TEXT;
ALTER TABLE human_decisions ADD COLUMN decision_hash TEXT CHECK (decision_hash IS NULL OR length(decision_hash) = 64);
ALTER TABLE human_decisions ADD COLUMN authority_scope TEXT CHECK (authority_scope IN ('ACCOUNT_OWNER', 'GUEST_SESSION'));
CREATE TRIGGER IF NOT EXISTS human_decisions_no_update
BEFORE UPDATE ON human_decisions
BEGIN
  SELECT RAISE(ABORT, 'Human decisions are immutable');
END;
