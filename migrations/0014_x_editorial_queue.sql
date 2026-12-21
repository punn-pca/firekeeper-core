CREATE TABLE IF NOT EXISTS x_editorial_queue (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL UNIQUE,
  source_chapter TEXT NOT NULL,
  run_at INTEGER NOT NULL UNIQUE,
  updated_at INTEGER NOT NULL,
  approved_by TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  dispatch_authorized INTEGER NOT NULL DEFAULT 0 CHECK (dispatch_authorized IN (0, 1)),
  state TEXT NOT NULL CHECK (state IN ('queued', 'sending', 'posted', 'cancelled', 'attention')),
  remote_id TEXT,
  outcome TEXT
);
CREATE INDEX IF NOT EXISTS idx_x_editorial_due ON x_editorial_queue(state, run_at);
