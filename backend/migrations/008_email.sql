-- Email as a second channel: contacts can have an email address (and need
-- at least one of phone or email), each message picks text, email or both,
-- and each delivery records which channel it used.
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS email_enc TEXT;
ALTER TABLE contacts ALTER COLUMN phone_enc DROP NOT NULL;
ALTER TABLE contacts DROP CONSTRAINT IF EXISTS contacts_reachable_check;
ALTER TABLE contacts ADD CONSTRAINT contacts_reachable_check CHECK (phone_enc IS NOT NULL OR email_enc IS NOT NULL);

ALTER TABLE message_templates ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'sms';
ALTER TABLE message_templates DROP CONSTRAINT IF EXISTS message_templates_channel_check;
ALTER TABLE message_templates ADD CONSTRAINT message_templates_channel_check CHECK (channel IN ('sms', 'email', 'both'));
ALTER TABLE message_templates ADD COLUMN IF NOT EXISTS subject_enc TEXT;

ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'sms';
ALTER TABLE deliveries DROP CONSTRAINT IF EXISTS deliveries_channel_check;
ALTER TABLE deliveries ADD CONSTRAINT deliveries_channel_check CHECK (channel IN ('sms', 'email'));
ALTER TABLE deliveries DROP CONSTRAINT IF EXISTS deliveries_activation_id_template_id_contact_id_key;
ALTER TABLE deliveries DROP CONSTRAINT IF EXISTS deliveries_one_per_channel;
ALTER TABLE deliveries ADD CONSTRAINT deliveries_one_per_channel UNIQUE (activation_id, template_id, contact_id, channel);
