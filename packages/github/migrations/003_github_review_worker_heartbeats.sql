CREATE TABLE IF NOT EXISTS forgeiq_github_review_workers (
  worker_id text PRIMARY KEY,
  last_seen_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS forgeiq_github_review_workers_last_seen_idx
  ON forgeiq_github_review_workers (last_seen_at);

CREATE TABLE IF NOT EXISTS forgeiq_github_review_observations (
  event_name text NOT NULL,
  outcome text NOT NULL DEFAULT '',
  value bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (event_name, outcome)
);
