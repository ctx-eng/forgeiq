-- ForgeIQ v0.2.5 platform audit table.
-- Versioned migration for forgeiq_platform_audit, previously created at runtime
-- by apps/web/src/lib/forgeiq/audit.ts. Kept idempotent (IF NOT EXISTS) so it
-- can be applied alongside or after the runtime safety net without destroying data.

CREATE TABLE IF NOT EXISTS forgeiq_platform_audit (
  id TEXT PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL,
  actor TEXT NOT NULL,
  actor_role TEXT,
  correlation_id TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  repository TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'failure', 'denied')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS forgeiq_platform_audit_at_idx ON forgeiq_platform_audit (at DESC);
CREATE INDEX IF NOT EXISTS forgeiq_platform_audit_repo_idx ON forgeiq_platform_audit (repository, at DESC);
CREATE INDEX IF NOT EXISTS forgeiq_platform_audit_correlation_idx ON forgeiq_platform_audit (correlation_id) WHERE correlation_id IS NOT NULL;
