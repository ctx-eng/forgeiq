import { describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { countTrackedRepositories } from "@/lib/forgeiq/services/dashboard";

interface RepoRow {
  repository: string;
}

function scriptedPool(dataset: {
  securityFindings: RepoRow[];
  remediationJobs: RepoRow[];
}): Pool {
  return {
    query: async (sql: string) => {
      const isTracked =
        sql.includes("security_findings") &&
        sql.includes("remediation_jobs") &&
        sql.includes("UNION");
      if (isTracked) {
        const repositories = new Set([
          ...dataset.securityFindings,
          ...dataset.remediationJobs
        ].map((row) => row.repository));
        return { rows: [{ count: String(repositories.size) }] };
      }
      return { rows: [], rowCount: 0 };
    }
  } as unknown as Pool;
}

describe("countTrackedRepositories", () => {
  it("counts duplicate repositories only once", async () => {
    const pool = scriptedPool({
      securityFindings: [{ repository: "org/repo" }, { repository: "org/repo" }],
      remediationJobs: [{ repository: "org/repo" }]
    });
    expect(await countTrackedRepositories(pool)).toBe(1);
  });

  it("counts repositories present only in remediation history", async () => {
    const pool = scriptedPool({
      securityFindings: [],
      remediationJobs: [{ repository: "org/remediation-only" }]
    });
    expect(await countTrackedRepositories(pool)).toBe(1);
  });

  it("returns zero when there are no findings or remediation jobs", async () => {
    const pool = scriptedPool({ securityFindings: [], remediationJobs: [] });
    expect(await countTrackedRepositories(pool)).toBe(0);
  });

  it("counts distinct repositories across organizations", async () => {
    const pool = scriptedPool({
      securityFindings: [
        { repository: "org-a/repo-1" },
        { repository: "org-a/repo-2" },
        { repository: "org-b/repo-1" }
      ],
      remediationJobs: [{ repository: "org-b/repo-2" }]
    });
    expect(await countTrackedRepositories(pool)).toBe(4);
  });

  it("does not double count a repository in both findings and remediation", async () => {
    const pool = scriptedPool({
      securityFindings: [{ repository: "org/shared" }],
      remediationJobs: [{ repository: "org/shared" }]
    });
    expect(await countTrackedRepositories(pool)).toBe(1);
  });
});
