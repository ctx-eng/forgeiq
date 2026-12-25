-- ForgeIQ v0.2.5 durable publication intents.
-- Supports idempotent fix-PR publication: an operation is reserved with an
-- idempotency key before calling GitHub, so retries after interruption do not
-- create duplicate fix PRs.

CREATE TABLE IF NOT EXISTS forgeiq_publication_intents (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  job_id TEXT NOT NULL,
  repository TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'reserved'
    CHECK (state IN ('reserved', 'published', 'failed')),
  base_ref TEXT NOT NULL DEFAULT 'main',
  draft BOOLEAN NOT NULL DEFAULT true,
  actor TEXT,
  pull_request_number INTEGER,
  pull_request_url TEXT,
  pull_request_html_url TEXT,
  commit_sha TEXT,
  branch TEXT,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS forgeiq_publication_intents_idempotency_key_idx
  ON forgeiq_publication_intents (idempotency_key);

CREATE INDEX IF NOT EXISTS forgeiq_publication_intents_job_idx ON forgeiq_publication_intents (job_id);
CREATE INDEX IF NOT EXISTS forgeiq_publication_intents_state_idx ON forgeiq_publication_intents (state);
