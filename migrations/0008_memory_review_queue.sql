-- Keep the review queue separate from active memories, including on rollback.
CREATE TABLE IF NOT EXISTS memory_candidates (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  content TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  layer TEXT NOT NULL CHECK (layer IN ('Context', 'Fact', 'Preference', 'Constraint')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'DISMISSED')),
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memory_candidates_user ON memory_candidates(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_memory_candidates_expiry ON memory_candidates(expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_memory_unique ON memory_candidates(user_id, fingerprint) WHERE status = 'PENDING';
