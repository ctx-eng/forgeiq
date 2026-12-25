import { describe, expect, it } from "vitest";
import type { Pool, PoolClient } from "pg";
import { withTransaction } from "../db";
import { recordAuditEvent } from "../audit";
import { ForgeIQServiceError } from "../errors";

interface TrackedClient {
  client: PoolClient;
  calls: string[];
  failOn?: string;
}

function trackedClient(options: { failOn?: string } = {}): TrackedClient {
  const calls: string[] = [];
  const client = {
    query: async (sql: string): Promise<{ rows: unknown[]; rowCount: number }> => {
      calls.push(sql);
      const key = sql.trimStart().toUpperCase();
      if (options.failOn && key.startsWith(options.failOn.toUpperCase())) {
        throw new Error("boom");
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => {
      calls.push("RELEASE");
      return Promise.resolve();
    }
  } as unknown as PoolClient;
  return { client, calls };
}

function trackedPool(client: PoolClient): Pool {
  return { connect: async () => client } as unknown as Pool;
}

describe("withTransaction", () => {
  it("issues BEGIN then COMMIT and releases on success", async () => {
    const { client, calls } = trackedClient();
    const result = await withTransaction(trackedPool(client), async (c) => {
      await c.query("UPDATE remediation_jobs SET state = 'approved' WHERE id = 'job-1'");
      return "done";
    });
    expect(result).toBe("done");
    expect(calls.some((c) => c.trimStart().toUpperCase() === "BEGIN")).toBe(true);
    expect(calls.some((c) => c.trimStart().toUpperCase() === "COMMIT")).toBe(true);
    expect(calls.some((c) => c === "RELEASE")).toBe(true);
  });

  it("issues BEGIN then ROLLBACK and releases when the callback throws", async () => {
    const { client, calls } = trackedClient({ failOn: "UPDATE" });
    const pool = trackedPool(client);
    await expect(withTransaction(pool, async () => {
      await client.query("UPDATE remediation_jobs SET state = 'approved' WHERE id = 'job-1'");
    })).rejects.toThrow("boom");
    expect(calls.some((c) => c.trimStart().toUpperCase() === "BEGIN")).toBe(true);
    expect(calls.some((c) => c.trimStart().toUpperCase() === "ROLLBACK")).toBe(true);
    expect(calls.some((c) => c.trimStart().toUpperCase() === "COMMIT")).toBe(false);
    expect(calls.some((c) => c === "RELEASE")).toBe(true);
  });
});

describe("recordAuditEvent", () => {
  it("wraps a client query error as a DATABASE_UNAVAILABLE service error", async () => {
    const { client } = trackedClient({ failOn: "INSERT" });
    await expect(
      recordAuditEvent(
        {
          action: "security.finding.dismissed",
          resourceType: "security_finding",
          resourceId: "fp-1",
          outcome: "success",
          principal: null
        },
        client
      )
    ).rejects.toMatchObject({ code: "DATABASE_UNAVAILABLE" });
  });

  it("does not leak raw driver messages into the thrown error", async () => {
    const { client } = trackedClient({ failOn: "INSERT" });
    try {
      await recordAuditEvent(
        {
          action: "security.finding.dismissed",
          resourceType: "security_finding",
          resourceId: "fp-1",
          outcome: "success",
          principal: null
        },
        client
      );
    } catch (error) {
      expect(error).toBeInstanceOf(ForgeIQServiceError);
      expect((error as ForgeIQServiceError).message).not.toContain("boom");
    }
  });
});
