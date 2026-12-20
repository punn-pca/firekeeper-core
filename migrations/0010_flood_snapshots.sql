-- Short-lived, account-owned Flood Lab retrieval and advisory snapshots.
CREATE TABLE IF NOT EXISTS flood_snapshots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('places','weather','hydrology','report')),
  payload_json TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_flood_snapshots_expiry ON flood_snapshots(expires_at);
CREATE INDEX IF NOT EXISTS idx_flood_snapshots_owner ON flood_snapshots(user_id, kind);
CREATE TABLE IF NOT EXISTS flood_fetch_usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usage_date TEXT NOT NULL,
  request_count INTEGER NOT NULL,
  PRIMARY KEY (user_id, usage_date)
);
