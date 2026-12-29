-- Delivery tracking: each text is retried a few times before it counts as
-- failed, and Twilio's delivery receipts are recorded when they arrive.
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 1;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS last_attempt_at TIMESTAMPTZ;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS provider_status TEXT;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE deliveries DROP CONSTRAINT IF EXISTS deliveries_status_check;
ALTER TABLE deliveries ADD CONSTRAINT deliveries_status_check
  CHECK (status IN ('sending', 'retrying', 'sent', 'delivered', 'undelivered', 'failed'));

CREATE INDEX IF NOT EXISTS deliveries_provider_idx ON deliveries(provider_id);
CREATE INDEX IF NOT EXISTS deliveries_retry_idx ON deliveries(next_attempt_at) WHERE status = 'retrying';
