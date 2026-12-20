import test from "node:test";
import assert from "node:assert/strict";
import type { CodeReviewResult, GitHubPullRequestSnapshot, ReviewFinding } from "@forgeiq/contracts";
import {
  mapReviewFindingsToCheckConclusion,
  publishGitHubPullRequestCheckRun,
  type GitHubCheckFetch
} from "./check-run-publisher.js";

const snapshot: GitHubPullRequestSnapshot = {
  provider: "github",
  repository: {
    owner: "acme",
    name: "sample",
    fullName: "acme/sample",
    htmlUrl: "https://github.com/acme/sample",
    defaultBranch: "main"
  },
  pullRequest: {
    number: 7,
    title: "Improve login",
    body: null,
    state: "open",
    draft: false,
    htmlUrl: "https://github.com/acme/sample/pull/7",
    author: "developer",
    base: { ref: "main", sha: "base-sha" },
    head: { ref: "feature/login", sha: "head-sha" }
  },
  files: [],
  filesTruncated: false
};

function result(severity: ReviewFinding["severity"] = "high"): CodeReviewResult {
  const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  counts[severity] = 1;
  return {
    schemaVersion: "0.2.4",
    generatedAt: "2026-12-11T00:00:00.000Z",
    repository: { root: "/workspace/sample", name: "sample" },
    git: { base: "base-sha", head: "head-sha" },
    summary: {
      filesReviewed: 1,
      filesSkipped: 0,
      findings: 1,
      findingsBySeverity: counts,
      staticFindings: 1,
      aiFindings: 0,
      changedFilesWithoutTestCandidates: 0
    },
    findings: [{
      id: "finding-1",
      fingerprint: "fingerprint-1",
      ruleId: "security.test",
      title: "Sensitive title",
      message: "Source evidence must not appear",
      severity,
      confidence: 0.99,
      category: "security",
      path: "src/secret.ts",
      startLine: 42,
      endLine: 42,
      evidence: "const credential = \"do-not-publish\";",
      recommendation: "Fix it",
      source: "static"
    }],
    modelUsage: null,
    warnings: []
  };
}

function response(value: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => value };
}

test("defaults reviews to advisory and blocks only by explicit policy", () => {
  assert.equal(mapReviewFindingsToCheckConclusion(result()), "neutral");
  assert.equal(
    mapReviewFindingsToCheckConclusion(result("medium"), { mode: "blocking", blockingSeverityThreshold: "high" }),
    "success"
  );
  assert.equal(
    mapReviewFindingsToCheckConclusion(result("critical"), { mode: "blocking", blockingSeverityThreshold: "high" }),
    "failure"
  );
});

test("publishes a safe check at the exact PR head SHA", async () => {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  const fetchImpl: GitHubCheckFetch = async (url, init) => {
    calls.push(init.body === undefined
      ? { url, method: init.method }
      : { url, method: init.method, body: init.body });
    if (url.includes("/check-runs?")) return response({ check_runs: [] });
    if (init.method === "POST") return response({ id: 123 }, 201);
    return response({ state: "open", draft: false, head: { sha: "head-sha" } });
  };

  const published = await publishGitHubPullRequestCheckRun({
    snapshot,
    result: result(),
    deliveryId: "delivery-123",
    token: "installation-token",
    fetch: fetchImpl
  });

  assert.equal(published.status, "published");
  assert.equal(published.headSha, "head-sha");
  assert.equal(published.conclusion, "neutral");
  const post = calls.find((call) => call.method === "POST");
  assert.ok(post);
  const body = JSON.parse(post.body ?? "{}") as {
    head_sha: string;
    conclusion: string;
    external_id: string;
    output: { summary: string };
  };
  assert.equal(body.head_sha, "head-sha");
  assert.equal(body.conclusion, "neutral");
  assert.equal(body.external_id, "forgeiq:review:delivery-123");
  assert.doesNotMatch(body.output.summary, /do-not-publish|Source evidence|Sensitive title/);
  assert.match(body.output.summary, /Findings: 1/);
});

test("does not publish against an advanced PR head", async () => {
  let postCount = 0;
  const fetchImpl: GitHubCheckFetch = async (_url, init) => {
    if (init.method === "POST") postCount += 1;
    return response({ state: "open", draft: false, head: { sha: "new-head-sha" } });
  };
  const stale = await publishGitHubPullRequestCheckRun({
    snapshot,
    result: result(),
    deliveryId: "delivery-123",
    token: "installation-token",
    fetch: fetchImpl
  });
  assert.deepEqual(stale, {
    status: "stale",
    headSha: "head-sha",
    currentHeadSha: "new-head-sha"
  });
  assert.equal(postCount, 0);
});

test("deduplicates retries and updates an existing ForgeIQ check", async () => {
  let patchCount = 0;
  let postCount = 0;
  const fetchImpl: GitHubCheckFetch = async (url, init) => {
    if (url.includes("/check-runs?")) {
      return response({ check_runs: [{
        id: 55,
        head_sha: "head-sha",
        external_id: "forgeiq:review:delivery-123"
      }] });
    }
    if (init.method === "POST") postCount += 1;
    if (init.method === "PATCH") {
      patchCount += 1;
      return response({ id: 55 });
    }
    return response({ state: "open", draft: false, head: { sha: "head-sha" } });
  };

  const duplicate = await publishGitHubPullRequestCheckRun({
    snapshot,
    result: result(),
    deliveryId: "delivery-123",
    token: "installation-token",
    fetch: fetchImpl
  });
  assert.equal(duplicate.status, "duplicate");
  assert.equal(postCount, 0);
  assert.equal(patchCount, 0);

  const fetchUpdate: GitHubCheckFetch = async (url, init) => {
    if (url.includes("/check-runs?")) {
      return response({ check_runs: [{
        id: 55,
        head_sha: "head-sha",
        external_id: "forgeiq:review:older-delivery"
      }] });
    }
    if (init.method === "PATCH") {
      patchCount += 1;
      return response({ id: 55 });
    }
    if (init.method === "POST") postCount += 1;
    return response({ state: "open", draft: false, head: { sha: "head-sha" } });
  };
  const updated = await publishGitHubPullRequestCheckRun({
    snapshot,
    result: result(),
    deliveryId: "delivery-456",
    token: "installation-token",
    fetch: fetchUpdate
  });
  assert.equal(updated.status, "updated");
  assert.equal(patchCount, 1);
  assert.equal(postCount, 0);
});
