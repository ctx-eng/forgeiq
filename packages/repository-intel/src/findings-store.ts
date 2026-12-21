// ---------------------------------------------------------------------------
// Finding lifecycle states
// ---------------------------------------------------------------------------

export type FindingStatus = "open" | "fixed" | "regressed" | "accepted-risk";

// ---------------------------------------------------------------------------
// Finding record — what we store persistently
// ---------------------------------------------------------------------------

export interface StoredFinding {
  id: string;           // stable uuid or hash-based id
  fingerprint: string;  // sha256 hash for dedup
  policyId: string;
  ruleType: string;
  severity: string;
  status: FindingStatus;
  lastSeen: number;     // epoch ms
  resolvedAt?: number;  // epoch ms (undefined if still open)
  actor?: string;       // who changed the state
  evidence: string;     // the edge/path
  path?: string;        // file path (for file-level violations)
  expires?: string;     // exemption expiry ISO-8601
  createdAt: number;    // epoch ms
}

// ---------------------------------------------------------------------------
// Findings store abstraction
// ---------------------------------------------------------------------------

export interface FindingsStore {
  /** Find a finding by its stable fingerprint. */
  findByFingerprint(fingerprint: string): Promise<StoredFinding | null>;

  /** Find findings by policyId and status. */
  findByPolicyAndStatus(policyId: string, status: FindingStatus): Promise<StoredFinding[]>;

  /** Insert a new finding (open status). */
  insert(finding: Omit<StoredFinding, "lastSeen" | "createdAt">): Promise<StoredFinding>;

  /** Update a finding's status and metadata. */
  updateStatus(
    fingerprint: string,
    updates: {
      status: FindingStatus;
      actor?: string;
      resolvedAt?: number;
    }
  ): Promise<void>;

  /** Mark all findings as "lastSeen" for a given evaluation timestamp. */
  touchAll(timestamp: number): Promise<void>;

  /** Close the store (release connections). */
  close(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Postgres-backed implementation
// ---------------------------------------------------------------------------

export class PostgresFindingsStore implements FindingsStore {
  private pool: any;

  constructor(pool: any) {
    this.pool = pool;
    // Ensure table exists on first use
    this.ensureTable().catch((err: unknown) =>
      console.error("Failed to ensure findings table exists:", err)
    );
  }

  private async ensureTable(): Promise<void> {
    const createTableQuery = `
      CREATE TABLE IF NOT EXISTS findings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fingerprint VARCHAR(255) UNIQUE NOT NULL,
        policy_id VARCHAR(255) NOT NULL,
        rule_type VARCHAR(50) NOT NULL,
        severity VARCHAR(20) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'open',
        last_seen TIMESTAMP NOT NULL,
        resolved_at TIMESTAMP,
        actor VARCHAR(255),
        evidence VARCHAR(255) NOT NULL,
        path VARCHAR(255),
        expires VARCHAR(255),
        created_at TIMESTAMP DEFAULT now(),
        updated_at TIMESTAMP DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_findings_fingerprint ON findings(fingerprint);
      CREATE INDEX IF NOT EXISTS idx_findings_policy_status ON findings(policy_id, status);
      CREATE INDEX IF NOT EXISTS idx_findings_last_seen ON findings(last_seen DESC);
    `;
    await this.pool.query(createTableQuery);
  }

  async findByFingerprint(fingerprint: string): Promise<StoredFinding | null> {
    const res = await this.pool.query(
      "SELECT * FROM findings WHERE fingerprint = $1",
      [fingerprint]
    );
    if (res.rowCount === 0) return null;
    return this.rowToFinding(res.rows[0]);
  }

  async findByPolicyAndStatus(
    policyId: string,
    status: FindingStatus
  ): Promise<StoredFinding[]> {
    const res = await this.pool.query(
      "SELECT * FROM findings WHERE policy_id = $1 AND status = $2 ORDER BY last_seen DESC",
      [policyId, status]
    );
    return res.rows.map((row: any) => this.rowToFinding(row));
  }

  async insert(finding: Omit<StoredFinding, "lastSeen" | "createdAt">): Promise<StoredFinding> {
    const now = Date.now();
    const { rows } = await this.pool.query(
      `INSERT INTO findings (fingerprint, policy_id, rule_type, severity, status, last_seen, evidence, path, expires, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'open', $5, $6, $7, $8, $9, now())
       ON CONFLICT (fingerprint)
       DO NOTHING
       RETURNING *`,
      [
        finding.fingerprint,
        finding.policyId,
        finding.ruleType,
        finding.severity,
        now,
        finding.evidence,
        finding.path ?? null,
        finding.expires ?? null,
        now
      ]
    );
    if (rows.length > 0) return this.rowToFinding(rows[0]);
    // Record already exists — return the cached version
    const existing = await this.findByFingerprint(finding.fingerprint);
    if (!existing) throw new Error(`Finding ${finding.fingerprint} not found after insert`);
    return existing;
  }

  async updateStatus(
    fingerprint: string,
    updates: { status: FindingStatus; actor?: string; resolvedAt?: number }
  ): Promise<void> {
    const now = Date.now();
    const sets: string[] = ["last_seen = $1"];
    const params: (string | number)[] = [now];
    let paramIdx = 2;

    if (updates.status) {
      sets.push(`status = $${paramIdx}`);
      params.push(updates.status);
      paramIdx++;
    }
    if (updates.actor) {
      sets.push(`actor = $${paramIdx}`);
      params.push(updates.actor);
      paramIdx++;
    }
    if (updates.resolvedAt !== undefined) {
      sets.push(`resolved_at = $${paramIdx}`);
      params.push(updates.resolvedAt);
      paramIdx++;
    }

    params.push(fingerprint);

    await this.pool.query(
      `UPDATE findings SET ${sets.join(", ")} WHERE fingerprint = $${paramIdx}`,
      params
    );
  }

  async touchAll(timestamp: number): Promise<void> {
    await this.pool.query(
      "UPDATE findings SET last_seen = $1 WHERE last_seen < $1",
      [new Date(timestamp)]
    );
  }

  async close(): Promise<void> {
    // No explicit close needed for a shared pool, but we keep the interface
  }

  private rowToFinding(row: any): StoredFinding {
    return {
      id: row.id,
      fingerprint: row.fingerprint,
      policyId: row.policy_id,
      ruleType: row.rule_type,
      severity: row.severity,
      status: row.status,
      lastSeen: row.last_seen.getTime(),
      resolvedAt: row.resolved_at ? row.resolved_at.getTime() : undefined,
      actor: row.actor,
      evidence: row.evidence,
      path: row.path ?? undefined,
      expires: row.expires ?? undefined,
      createdAt: row.created_at.getTime(),
    };
  }
}

// ---------------------------------------------------------------------------
// JSONL fallback store (no external deps)
// ---------------------------------------------------------------------------

export class JsonlFindingsStore implements FindingsStore {
  private readonly filePath: string;
  private cache: Map<string, StoredFinding> = new Map();

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private async loadCache(): Promise<void> {
    try {
      const fs = await import("node:fs/promises");
      const data = await fs.readFile(this.filePath, "utf8");
      for (const line of data.split("\n")) {
        if (line.trim()) {
          const record: StoredFinding = JSON.parse(line);
          this.cache.set(record.fingerprint, record);
        }
      }
    } catch {
      // File doesn't exist yet — that's fine, cache stays empty
    }
  }

  private async saveCache(): Promise<void> {
    const fs = await import("node:fs/promises");
    const entries = Array.from(this.cache.values());
    const lines = entries.map((f) => JSON.stringify(f)).join("\n") + "\n";
    await fs.writeFile(this.filePath, lines, "utf8");
  }

  async findByFingerprint(fingerprint: string): Promise<StoredFinding | null> {
    await this.ensureLoaded();
    return this.cache.get(fingerprint) ?? null;
  }

  async findByPolicyAndStatus(
    policyId: string,
    status: FindingStatus
  ): Promise<StoredFinding[]> {
    await this.ensureLoaded();
    return Array.from(this.cache.values())
      .filter((f) => f.policyId === policyId && f.status === status)
      .sort((a, b) => b.lastSeen - a.lastSeen);
  }

  async insert(finding: Omit<StoredFinding, "lastSeen" | "createdAt">): Promise<StoredFinding> {
    await this.ensureLoaded();
    const record: StoredFinding = {
      ...finding,
      lastSeen: Date.now(),
      createdAt: Date.now(),
    };
    this.cache.set(record.fingerprint, record);
    await this.saveCache();
    return record;
  }

  async updateStatus(
    fingerprint: string,
    updates: { status: FindingStatus; actor?: string; resolvedAt?: number }
  ): Promise<void> {
    await this.ensureLoaded();
    const record = this.cache.get(fingerprint);
    if (!record) return;
    record.status = updates.status;
    if (updates.actor !== undefined) record.actor = updates.actor;
    if (updates.resolvedAt !== undefined) record.resolvedAt = updates.resolvedAt;
    record.lastSeen = Date.now();
    await this.saveCache();
  }

  async touchAll(timestamp: number): Promise<void> {
    await this.ensureLoaded();
    for (const record of this.cache.values()) {
      record.lastSeen = timestamp;
    }
    await this.saveCache();
  }

  async close(): Promise<void> {
    // No-op for JSONL
  }

  private async ensureLoaded(): Promise<void> {
    if (this.cache.size === 0) await this.loadCache();
  }
}