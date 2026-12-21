import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SecurityFinding } from "@forgeiq/security";
import type { GitHubWriteFetch } from "@forgeiq/github";
import { publishRemediationJob, RemediationPublishError } from "./publish.js";
import { runRemediationPipeline } from "./pipeline.js";
import { transition } from "./state-machine.js";
import type { RemediationJob } from "./types.js";

const NOW = new Date("2026-01-01T00:00:00.000Z");
const BASE_SHA = "d".repeat(40);

const MANIFEST = JSON.stringify({
  name: "demo",
  dependencies: { lodash: "^4.17.20" }
}, null, 2);

function finding(): SecurityFinding {
  return {
    id: "f1",
    fingerprint: "e".repeat(64),
    repository: "acme/demo",
    commitSha: null,
    category: "dependency",
    source: { provider: "github:dependabot", alertId: "1" },
    severity: "high",
    confidence: 1,
    title: "Vulnerable lodash",
    description: "lodash < 4.17.21",
    location: { path: "package.json" },
    evidence: { affectedVersion: "< 4.17.21", fixedVersion: "4.17.21", references: [] },
    status: "open",
    payload: { dependency: { package: { ecosystem: "npm", name: "lodash" } } },
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString()
  };
}

function githubMock(): GitHubWriteFetch {
  return async (url, init) => {
    const respond = (status: number, body: unknown) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body
    });
    if (init.method === "POST" && url.endsWith("/git/trees")) return respond(201, { sha: "b".repeat(40) });
    if (init.method === "POST" && url.endsWith("/git/commits")) return respond(201, { sha: "c".repeat(40) });
    if (init.method === "POST" && url.endsWith("/git/refs")) return respond(201, { ref: "refs/heads/x" });
    if (init.method === "GET" && url.includes("/pulls?")) return respond(200, []);
    if (init.method === "POST" && url.endsWith("/pulls")) {
      return respond(201, { number: 42, url: "https://api.github.com/pulls/42", html_url: "https://github.com/acme/demo/pull/42" });
    }
    return respond(500, { message: `unhandled ${init.method} ${url}` });
  };
}

function lifecycleMock() {
  return async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => ({
    ok: true,
    status: 201,
    json: async () => ({ id: 900 })
  });
}

async function approvedJob(): Promise<RemediationJob> {
  const result = await runRemediationPipeline(finding(), {
    repository: "acme/demo",
    headCommitSha: BASE_SHA,
    files: { "package.json": MANIFEST },
    validation: { baseFiles: { "package.json": MANIFEST } },
    now: NOW
  });
  assert.equal(result.job.state, "validated");
  return transition(result.job, "approved", { actor: "test", now: NOW });
}

describe("publishRemediationJob", () => {
  it("publishes an approved job and records publication metadata", async () => {
    const job = await approvedJob();
    const result = await publishRemediationJob(job, { token: "tok", fetch: githubMock(), lifecycleFetch: lifecycleMock(), now: NOW });
    assert.equal(result.job.state, "published");
    assert.equal(result.checkRun?.checkRunId, 900);
    assert.equal(result.job.publication?.pullRequestNumber, 42);
    assert.equal(result.job.publication?.branch, "forgeiq/fix-" + "e".repeat(12));
    assert.equal(result.job.publication?.pullRequestHtmlUrl, "https://github.com/acme/demo/pull/42");
    assert.equal(result.publication.createdPullRequest, true);
    assert.ok(result.job.history.some((h) => h.to === "published"));
  });

  it("refuses to publish non-approved or unvalidated jobs", async () => {
    const result = await runRemediationPipeline(finding(), {
      repository: "acme/demo",
      headCommitSha: null,
      files: { "package.json": MANIFEST },
      now: NOW
    });
    await assert.rejects(
      publishRemediationJob(result.job, { token: "tok", fetch: githubMock(), publishCheckRun: false }),
      RemediationPublishError
    );
  });
});
