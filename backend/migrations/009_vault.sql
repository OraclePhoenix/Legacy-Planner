-- "For my people": notes the owner leaves for their emergency contacts, such
-- as where documents are, account instructions and final wishes. Encrypted,
-- and shown to emergency contacts only after the owner's messages have gone out.
CREATE TABLE IF NOT EXISTS vault_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'other'
    CHECK (category IN ('documents', 'accounts', 'wishes', 'instructions', 'other')),
  title_enc TEXT NOT NULL,
  body_enc TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vault_entries_user_idx ON vault_entries(user_id);
