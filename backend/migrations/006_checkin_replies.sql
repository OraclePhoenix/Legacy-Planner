-- Checking in without signing in: by replying to a check-in text, or by
-- opening the one-time link in it.

-- Keyed hash of the owner's phone number, so an incoming text can be matched
-- to an account without decrypting every number. Filled in by the server.
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_hash TEXT;
CREATE INDEX IF NOT EXISTS users_phone_hash_idx ON users(phone_hash);

CREATE TABLE IF NOT EXISTS checkin_links (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS checkin_links_user_idx ON checkin_links(user_id);
