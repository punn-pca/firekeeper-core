-- Persist Stripe webhook ordering and entitlement state in D1.
-- Apply before deploying Worker code that reads these columns.

ALTER TABLE users ADD COLUMN billing_event_created_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN billing_event_id TEXT;
ALTER TABLE users ADD COLUMN billing_status TEXT NOT NULL DEFAULT 'inactive';
ALTER TABLE users ADD COLUMN billing_past_due INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN billing_cancel_at_period_end INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS stripe_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  event_created_at INTEGER NOT NULL,
  user_id TEXT,
  processed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stripe_webhook_events_created
  ON stripe_webhook_events(event_created_at DESC);
