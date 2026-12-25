import type { RemediationJob, RemediationState } from "./types.js";

export interface RemediationJobStore {
  /** Inserts or replaces the job record keyed by job id. */
  save(job: RemediationJob): Promise<void>;
  /**
   * Atomically replaces the job only when its current state matches
   * `expectedState`. Returns true when the replacement was applied; false when
   * the job's state has already changed (concurrent modification).
   */
  saveIfState(id: string, expectedState: RemediationState, job: RemediationJob): Promise<boolean>;
  get(id: string): Promise<RemediationJob | null>;
  findByFinding(fingerprint: string): Promise<RemediationJob | null>;
  listByRepository(repository: string): Promise<RemediationJob[]>;
  close?(): Promise<void>;
}

// ---------------------------------------------------------------------------
// In-memory store (tests, one-shot CLI runs)
// ---------------------------------------------------------------------------

export class InMemoryRemediationJobStore implements RemediationJobStore {
  private readonly jobs = new Map<string, RemediationJob>();

  async save(job: RemediationJob): Promise<void> {
    this.jobs.set(job.id, structuredClone(job));
  }

  async saveIfState(id: string, expectedState: RemediationState, job: RemediationJob): Promise<boolean> {
    const current = this.jobs.get(id);
    if (!current || current.state !== expectedState) return false;
    this.jobs.set(id, structuredClone(job));
    return true;
  }

  async get(id: string): Promise<RemediationJob | null> {
    const job = this.jobs.get(id);
    return job ? structuredClone(job) : null;
  }

  async findByFinding(fingerprint: string): Promise<RemediationJob | null> {
    const matches = [...this.jobs.values()]
      .filter((job) => job.findingFingerprint === fingerprint)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const job = matches[0];
    return job ? structuredClone(job) : null;
  }

  async listByRepository(repository: string): Promise<RemediationJob[]> {
    const needle = repository.toLowerCase();
    return [...this.jobs.values()]
      .filter((job) => job.repository.toLowerCase() === needle)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((job) => structuredClone(job));
  }

  async close(): Promise<void> {}
}

// ---------------------------------------------------------------------------
// JSONL store (single-node deployments, no external services)
// ---------------------------------------------------------------------------

export class JsonlRemediationJobStore implements RemediationJobStore {
  private readonly filePath: string;
  private cache: Map<string, RemediationJob> | null = null;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private async load(): Promise<Map<string, RemediationJob>> {
    if (this.cache) return this.cache;
    const map = new Map<string, RemediationJob>();
    try {
      const fs = await import("node:fs/promises");
      const data = await fs.readFile(this.filePath, "utf8");
      for (const line of data.split("\n")) {
        if (!line.trim()) continue;
        const record = JSON.parse(line) as RemediationJob;
        if (typeof record.id === "string") map.set(record.id, record);
      }
    } catch {
      // Missing file is a valid empty store.
    }
    this.cache = map;
    return map;
  }

  private async persist(map: Map<string, RemediationJob>): Promise<void> {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const lines = [...map.values()].map((job) => JSON.stringify(job)).join("\n");
    await fs.writeFile(this.filePath, lines.length > 0 ? `${lines}\n` : "", "utf8");
  }

  async save(job: RemediationJob): Promise<void> {
    const map = await this.load();
    map.set(job.id, job);
    await this.persist(map);
  }

  async saveIfState(id: string, expectedState: RemediationState, job: RemediationJob): Promise<boolean> {
    const map = await this.load();
    const current = map.get(id);
    if (!current || current.state !== expectedState) return false;
    map.set(id, job);
    await this.persist(map);
    return true;
  }

  async get(id: string): Promise<RemediationJob | null> {
    return (await this.load()).get(id) ?? null;
  }

  async findByFinding(fingerprint: string): Promise<RemediationJob | null> {
    const matches = [...(await this.load()).values()]
      .filter((job) => job.findingFingerprint === fingerprint)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return matches[0] ?? null;
  }

  async listByRepository(repository: string): Promise<RemediationJob[]> {
    const needle = repository.toLowerCase();
    return [...(await this.load()).values()]
      .filter((job) => job.repository.toLowerCase() === needle)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async close(): Promise<void> {}
}

// ---------------------------------------------------------------------------
// Postgres store (shared with the durable worker deployments)
// ---------------------------------------------------------------------------

export interface PgPoolLike {
  query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>;
}

export class PostgresRemediationJobStore implements RemediationJobStore {
  constructor(private readonly pool: PgPoolLike) {
    void this.ensureTable().catch((error: unknown) => {
      console.error("Failed to ensure remediation_jobs table exists:", error);
    });
  }

  private async ensureTable(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS remediation_jobs (
        id VARCHAR(100) PRIMARY KEY,
        repository VARCHAR(255) NOT NULL,
        finding_fingerprint VARCHAR(64) NOT NULL,
        state VARCHAR(30) NOT NULL,
        job JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_remediation_jobs_repository ON remediation_jobs(repository);
      CREATE INDEX IF NOT EXISTS idx_remediation_jobs_finding ON remediation_jobs(finding_fingerprint);
      CREATE INDEX IF NOT EXISTS idx_remediation_jobs_state ON remediation_jobs(state);
    `);
  }

  async save(job: RemediationJob): Promise<void> {
    await this.pool.query(
      `INSERT INTO remediation_jobs (id, repository, finding_fingerprint, state, job, updated_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, now())
       ON CONFLICT (id) DO UPDATE SET
         repository = EXCLUDED.repository,
         finding_fingerprint = EXCLUDED.finding_fingerprint,
         state = EXCLUDED.state,
         job = EXCLUDED.job,
         updated_at = now()`,
      [job.id, job.repository, job.findingFingerprint, job.state, JSON.stringify(job)]
    );
  }

  async saveIfState(id: string, expectedState: RemediationState, job: RemediationJob): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE remediation_jobs
        SET state = $1, job = $2::jsonb, updated_at = now()
        WHERE id = $3 AND state = $4`,
      [job.state, JSON.stringify(job), id, expectedState]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async get(id: string): Promise<RemediationJob | null> {
    const result = await this.pool.query(
      "SELECT job FROM remediation_jobs WHERE id = $1",
      [id]
    );
    const row = result.rows[0];
    return row ? (row.job as RemediationJob) : null;
  }

  async findByFinding(fingerprint: string): Promise<RemediationJob | null> {
    const result = await this.pool.query(
      `SELECT job FROM remediation_jobs
       WHERE finding_fingerprint = $1
       ORDER BY updated_at DESC
       LIMIT 1`,
      [fingerprint]
    );
    const row = result.rows[0];
    return row ? (row.job as RemediationJob) : null;
  }

  async listByRepository(repository: string): Promise<RemediationJob[]> {
    const result = await this.pool.query(
      "SELECT job FROM remediation_jobs WHERE repository = $1 ORDER BY updated_at DESC",
      [repository]
    );
    return result.rows.map((row: any) => row.job as RemediationJob);
  }

  async close(): Promise<void> {}
}
