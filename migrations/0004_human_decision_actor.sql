-- Snapshot actor identity at decision time. Existing records retain their actor_id;
-- NULL means the display name/session kind was not recorded, not an inferred identity.
ALTER TABLE human_decisions ADD COLUMN actor_display_name TEXT;
ALTER TABLE human_decisions ADD COLUMN actor_kind TEXT CHECK (actor_kind IN ('ACCOUNT', 'GUEST'));
