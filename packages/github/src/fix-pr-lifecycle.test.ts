import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createRemediationCheckRun,
  fetchPullRequestMergeState,
  type GitHubLifecycleFetch
} from "./fix-pr-lifecycle.js";

const HEAD_SHA = "c".repeat(40);

function mockFetch(handler: (url: string, body: unknown) => { status: number; body: unknown }): {
  fetch: GitHubLifecycleFetch;
  calls: Array<{ url: string; body: unknown }>;
} {
  const calls: Array<{ url: string; body: unknown }> = [];
  const fetchImpl: GitHubLifecycleFetch = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url, body });
    const { status, body: responseBody } = handler(url, body);
    return { ok: status >= 200 && status < 300, status, json: async () => responseBody };
  };
  return { fetch: fetchImpl, calls };
}

describe("createRemediationCheckRun", () => {
  it("posts a completed success check run", async () => {
    const { fetch, calls } = mockFetch(() => ({ status: 201, body: { id: 555 } }));
    const result = await createRemediationCheckRun({
      owner: "acme",
      repository: "demo",
      token: "tok",
      headSha: HEAD_SHA,
      detailsUrl: "https://github.com/acme/demo/pull/1",
      fetch
    });
    assert.deepEqual(result, { checkRunId: 555, headSha: HEAD_SHA, conclusion: "success" });
    assert.equal(calls.length, 1);
    assert.ok(calls[0]!.url.endsWith("/repos/acme/demo/check-runs"));
    const body = calls[0]!.body as Record<string, unknown>;
    assert.equal(body.head_sha, HEAD_SHA);
    assert.equal(body.conclusion, "success");
    assert.equal(body.details_url, "https://github.com/acme/demo/pull/1");
  });

  it("rejects malformed head SHAs", async () => {
    const { fetch } = mockFetch(() => ({ status: 500, body: {} }));
    await assert.rejects(
      createRemediationCheckRun({ owner: "a", repository: "b", token: "t", headSha: "short", fetch }),
      /40-character/
    );
  });
});

describe("fetchPullRequestMergeState", () => {
  it("returns merged state and merged_at", async () => {
    const { fetch } = mockFetch(() => ({
      status: 200,
      body: { state: "closed", merged: true, merged_at: "2026-01-02T00:00:00Z", html_url: "https://github.com/acme/demo/pull/3" }
    }));
    const result = await fetchPullRequestMergeState({
      owner: "acme",
      repository: "demo",
      pullNumber: 3,
      token: "tok",
      fetch: fetch as never
    });
    assert.deepEqual(result, {
      state: "closed",
      merged: true,
      mergedAt: "2026-01-02T00:00:00Z",
      htmlUrl: "https://github.com/acme/demo/pull/3"
    });
  });

  it("reports open unmerged PRs", async () => {
    const { fetch } = mockFetch(() => ({
      status: 200,
      body: { state: "open", merged: false, merged_at: null, html_url: "u" }
    }));
    const result = await fetchPullRequestMergeState({
      owner: "acme",
      repository: "demo",
      pullNumber: 4,
      token: "tok",
      fetch: fetch as never
    });
    assert.equal(result.state, "open");
    assert.equal(result.merged, false);
    assert.equal(result.mergedAt, null);
  });
});
