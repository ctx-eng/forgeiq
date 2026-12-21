import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * OPS-002 — Append-only audit trail for remediation activity. Every
 * security-relevant action (pipeline outcomes, approvals, publications,
 * merges, dead-letters) is recorded with actor attribution so operators can
 * answer "who/what did this and when" after the fact.
 */

export interface RemediationAuditEvent {
  id: string;
  /** ISO-8601 timestamp. */
  at: string;
  repository: string;
  jobId?: string;
  findingFingerprint?: string;
  /** Dotted action name, e.g. "sweep.validated", "publish.published". */
  action: string;
  actor: string;
  detail?: Record<string, unknown>;
}

export type RemediationAuditEventInput = Omit<RemediationAuditEvent, "id" | "at">;

export interface RemediationAuditLog {
  record(event: RemediationAuditEventInput): Promise<void>;
  list?(filter?: { repository?: string; findingFingerprint?: string; jobId?: string; limit?: number }): Promise<RemediationAuditEvent[]>;
  close?(): Promise<void>;
}

export class InMemoryRemediationAuditLog implements RemediationAuditLog {
  readonly events: RemediationAuditEvent[] = [];

  async record(event: RemediationAuditEventInput): Promise<void> {
    this.events.push({ id: randomUUID(), at: new Date().toISOString(), ...event });
  }

  async list(filter?: { repository?: string; findingFingerprint?: string; jobId?: string; limit?: number }): Promise<RemediationAuditEvent[]> {
    let events = this.events;
    if (filter?.repository) events = events.filter((e) => e.repository === filter.repository);
    if (filter?.findingFingerprint) events = events.filter((e) => e.findingFingerprint === filter.findingFingerprint);
    if (filter?.jobId) events = events.filter((e) => e.jobId === filter.jobId);
    const limit = filter?.limit ?? events.length;
    return events.slice(-limit);
  }
}

export class JsonlRemediationAuditLog implements RemediationAuditLog {
  constructor(private readonly filePath: string) {}

  async record(event: RemediationAuditEventInput): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const entry: RemediationAuditEvent = { id: randomUUID(), at: new Date().toISOString(), ...event };
    await appendFile(this.filePath, `${JSON.stringify(entry)}\n`, "utf8");
  }

  async list(filter?: { repository?: string; findingFingerprint?: string; jobId?: string; limit?: number }): Promise<RemediationAuditEvent[]> {
    let raw: string;
    try {
      raw = await readFile(this.filePath, "utf8");
    } catch {
      return [];
    }
    const events = raw.split("\n").filter(Boolean).map((line) => JSON.parse(line) as RemediationAuditEvent);
    let filtered = events;
    if (filter?.repository) filtered = filtered.filter((e) => e.repository === filter.repository);
    if (filter?.findingFingerprint) filtered = filtered.filter((e) => e.findingFingerprint === filter.findingFingerprint);
    if (filter?.jobId) filtered = filtered.filter((e) => e.jobId === filter.jobId);
    const limit = filter?.limit ?? filtered.length;
    return filtered.slice(-limit);
  }
}

export interface PgPoolLike {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
}

const AUDIT_TABLE_DDL = `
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
`;

export class PostgresRemediationAuditLog implements RemediationAuditLog {
  constructor(private readonly pool: PgPoolLike) {
    void this.pool.query(AUDIT_TABLE_DDL).catch((error: unknown) => {
      console.error("Failed to ensure remediation_audit table exists:", error);
    });
  }

  async record(event: RemediationAuditEventInput): Promise<void> {
    const full: RemediationAuditEvent = { id: randomUUID(), at: new Date().toISOString(), ...event };
    await this.pool.query(
      `INSERT INTO remediation_audit (id, at, repository, job_id, finding_fingerprint, action, actor, detail)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        full.id,
        full.at,
        full.repository,
        full.jobId ?? null,
        full.findingFingerprint ?? null,
        full.action,
        full.actor,
        full.detail ? JSON.stringify(full.detail) : null
      ]
    );
  }

  async list(filter?: { repository?: string; findingFingerprint?: string; jobId?: string; limit?: number }): Promise<RemediationAuditEvent[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (filter?.repository) { values.push(filter.repository); conditions.push(`repository = $${values.length}`); }
    if (filter?.findingFingerprint) { values.push(filter.findingFingerprint); conditions.push(`finding_fingerprint = $${values.length}`); }
    if (filter?.jobId) { values.push(filter.jobId); conditions.push(`job_id = $${values.length}`); }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = Math.min(filter?.limit ?? 100, 1000);
    values.push(limit);
    const { rows } = await this.pool.query(
      `SELECT id, at, repository, job_id AS "jobId", finding_fingerprint AS "findingFingerprint",
              action, actor, detail
       FROM remediation_audit ${where} ORDER BY at DESC LIMIT $${values.length}`,
      values
    );
    return (rows as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id),
      at: row.at instanceof Date ? row.at.toISOString() : String(row.at),
      repository: String(row.repository),
      ...(row.jobId ? { jobId: String(row.jobId) } : {}),
      ...(row.findingFingerprint ? { findingFingerprint: String(row.findingFingerprint) } : {}),
      action: String(row.action),
      actor: String(row.actor),
      ...(row.detail ? { detail: typeof row.detail === "string" ? JSON.parse(row.detail) : row.detail as Record<string, unknown> } : {})
    }));
  }
}

/** Creates an audit log from a `--audit <path>|postgres` style option. */
export async function createRemediationAuditLog(
  option: string | undefined,
  postgresPool?: () => Promise<PgPoolLike>
): Promise<RemediationAuditLog> {
  if (!option) return new InMemoryRemediationAuditLog();
  if (option === "postgres") {
    if (!postgresPool) throw new Error("Postgres audit log requires a pool factory.");
    return new PostgresRemediationAuditLog(await postgresPool());
  }
  return new JsonlRemediationAuditLog(path.resolve(option));
}
