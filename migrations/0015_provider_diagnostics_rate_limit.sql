-- Separate from analysis quotas: at most one diagnostic allowance row per member.
CREATE TABLE IF NOT EXISTS provider_diagnostic_limits (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0)
);
