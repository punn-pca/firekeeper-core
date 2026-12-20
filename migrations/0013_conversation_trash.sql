-- Reuse the existing row; no duplicate copy of chat content.
ALTER TABLE conversations ADD COLUMN trash_expires_at TEXT;
ALTER TABLE conversations ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE conversations ADD COLUMN trash_generation INTEGER NOT NULL DEFAULT 0;

CREATE INDEX idx_conversations_user_trash ON conversations(user_id, trash_expires_at)
  WHERE trash_expires_at IS NOT NULL;
CREATE INDEX idx_conversations_trash_expiry ON conversations(trash_expires_at)
  WHERE trash_expires_at IS NOT NULL;

-- Short-lived ID-only fence for retries of an original empty creation.
CREATE TABLE conversation_deleted_ids (
  id TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_conversation_deleted_ids_expiry ON conversation_deleted_ids(expires_at);

-- This queue has no chat text/title, only keys needed for deletion.
CREATE TABLE conversation_r2_cleanup (
  r2_key TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  available_at TEXT NOT NULL
);
CREATE INDEX idx_conversation_r2_cleanup_expiry ON conversation_r2_cleanup(available_at);
CREATE INDEX idx_conversation_r2_cleanup_conversation ON conversation_r2_cleanup(conversation_id);

CREATE TRIGGER conversation_delete_fence AFTER DELETE ON conversations
BEGIN
  INSERT INTO conversation_deleted_ids(id, expires_at)
    VALUES(OLD.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 minutes'))
    ON CONFLICT(id) DO UPDATE SET expires_at = excluded.expires_at;
  INSERT INTO conversation_r2_cleanup(r2_key, conversation_id, available_at)
    SELECT OLD.r2_key, OLD.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE OLD.r2_key IS NOT NULL
    ON CONFLICT(r2_key) DO NOTHING;
END;

CREATE TRIGGER conversation_r2_key_change AFTER UPDATE OF r2_key ON conversations
WHEN OLD.r2_key IS NOT NEW.r2_key
BEGIN
  DELETE FROM conversation_r2_cleanup WHERE r2_key = NEW.r2_key;
  INSERT INTO conversation_r2_cleanup(r2_key, conversation_id, available_at)
    SELECT OLD.r2_key, OLD.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE OLD.r2_key IS NOT NULL
    ON CONFLICT(r2_key) DO NOTHING;
END;
