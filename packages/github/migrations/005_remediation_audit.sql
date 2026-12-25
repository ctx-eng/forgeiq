-- ForgeIQ v0.2.5 remediation audit table.
-- Versioned migration for remediation_audit, previously created at runtime by
-- packages/remediation/src/audit.ts. Kept idempotent (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS remediation_audit (
  id TEXT PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL,
  repository TEXT NOT NULL,
  job_id TEXT,
  finding_fingerprint TEXT,
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  detail JSONB
);

CREATE INDEX IF NOT EXISTS remediation_audit_repository_idx ON remediation_audit (repository, at);
CREATE INDEX IF NOT EXISTS remediation_audit_finding_idx ON remediation_audit (finding_fingerprint);
CREATE INDEX IF NOT EXISTS remediation_audit_action_idx ON remediation_audit (action);
