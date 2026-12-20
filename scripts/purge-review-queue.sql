-- Operator-run 30-day retention purge. Review row counts and take a backup first.
\set ON_ERROR_STOP on

BEGIN;

DELETE FROM forgeiq_github_review_jobs
WHERE state = 'completed'
  AND completed_at < NOW() - INTERVAL '30 days';

DELETE FROM forgeiq_github_review_jobs
WHERE state = 'dead_letter'
  AND dead_lettered_at < NOW() - INTERVAL '30 days';

DELETE FROM forgeiq_github_webhook_deliveries d
WHERE NOT EXISTS (
  SELECT 1
  FROM forgeiq_github_review_jobs j
  WHERE j.delivery_id = d.delivery_id
);

COMMIT;
