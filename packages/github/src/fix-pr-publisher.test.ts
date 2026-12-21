import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { publishFixPullRequest, type GitHubWriteFetch } from "./fix-pr-publisher.js";

const BASE_SHA = "a".repeat(40);
const TREE_SHA = "b".repeat(40);
const COMMIT_SHA = "c".repeat(40);

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

function mockFetch(handler: (call: Call) => { status: number; body: unknown }): {
  fetch: GitHubWriteFetch;
  calls: Call[];
} {
  const calls: Call[] = [];
  const fetchImpl: GitHubWriteFetch = async (url, init) => {
    const call: Call = {
      method: init.method,
      url,
      ...(init.body !== undefined ? { body: JSON.parse(init.body) } : {})
    };
    calls.push(call);
    const { status, body } = handler(call);
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body
    };
  };
  return { fetch: fetchImpl, calls };
}

const BASE_OPTIONS = {
  owner: "acme",
  repository: "demo",
  token: "tok",
  baseSha: BASE_SHA,
  branch: "forgeiq/fix-abc123",
  title: "fix",
  body: "body",
  commitMessage: "msg",
  files: [{ path: "package.json", content: "{}" }]
};

describe("publishFixPullRequest", () => {
  it("creates tree, commit, ref, and PR in order", async () => {
    const { fetch, calls } = mockFetch((call) => {
      if (call.method === "POST" && call.url.endsWith("/git/trees")) return { status: 201, body: { sha: TREE_SHA } };
      if (call.method === "POST" && call.url.endsWith("/git/commits")) return { status: 201, body: { sha: COMMIT_SHA } };
      if (call.method === "POST" && call.url.endsWith("/git/refs")) return { status: 201, body: { ref: "refs/heads/x" } };
      if (call.method === "GET" && call.url.includes("/pulls?")) return { status: 200, body: [] };
      if (call.method === "POST" && call.url.endsWith("/pulls")) {
        return { status: 201, body: { number: 7, url: "https://api.github.com/x", html_url: "https://github.com/x/pull/7" } };
      }
      return { status: 500, body: { message: `unhandled ${call.method} ${call.url}` } };
    });
    const result = await publishFixPullRequest({ ...BASE_OPTIONS, fetch });
    assert.equal(result.createdPullRequest, true);
    assert.equal(result.pullRequestNumber, 7);
    assert.equal(result.commitSha, COMMIT_SHA);
    assert.equal(result.baseSha, BASE_SHA);
    const methods = calls.map((c) => `${c.method} ${new URL(c.url).pathname}`);
    assert.deepEqual(methods, [
      "POST /repos/acme/demo/git/trees",
      "POST /repos/acme/demo/git/commits",
      "POST /repos/acme/demo/git/refs",
      "GET /repos/acme/demo/pulls",
      "POST /repos/acme/demo/pulls"
    ]);
    const prBody = calls[4]!.body as Record<string, unknown>;
    assert.equal(prBody.draft, true);
    assert.equal(prBody.head, "forgeiq/fix-abc123");
  });

  it("reuses an existing open PR instead of duplicating", async () => {
    const { fetch } = mockFetch((call) => {
      if (call.url.endsWith("/git/trees")) return { status: 201, body: { sha: TREE_SHA } };
      if (call.url.endsWith("/git/commits")) return { status: 201, body: { sha: COMMIT_SHA } };
      if (call.url.endsWith("/git/refs")) return { status: 422, body: { message: "exists" } };
      if (call.url.includes("/git/refs/heads/")) return { status: 200, body: { ref: "x" } };
      if (call.method === "GET" && call.url.includes("/pulls?")) {
        return { status: 200, body: [{ number: 9, url: "u", html_url: "h" }] };
      }
      return { status: 500, body: {} };
    });
    const result = await publishFixPullRequest({ ...BASE_OPTIONS, fetch });
    assert.equal(result.createdPullRequest, false);
    assert.equal(result.pullRequestNumber, 9);
  });

  it("resolves baseSha from the base ref when omitted", async () => {
    const { fetch, calls } = mockFetch((call) => {
      if (call.method === "GET" && call.url.endsWith("/git/ref/heads/main")) {
        return { status: 200, body: { ref: "refs/heads/main", object: { sha: BASE_SHA } } };
      }
      if (call.url.endsWith("/git/trees")) return { status: 201, body: { sha: TREE_SHA } };
      if (call.url.endsWith("/git/commits")) return { status: 201, body: { sha: COMMIT_SHA } };
      if (call.url.endsWith("/git/refs")) return { status: 201, body: {} };
      if (call.method === "GET" && call.url.includes("/pulls?")) return { status: 200, body: [] };
      if (call.method === "POST" && call.url.endsWith("/pulls")) return { status: 201, body: { number: 1, url: "u", html_url: "h" } };
      return { status: 500, body: {} };
    });
    const { baseSha: _omit, ...rest } = BASE_OPTIONS;
    const result = await publishFixPullRequest({ ...rest, fetch });
    assert.equal(result.baseSha, BASE_SHA);
    assert.equal(calls[0]!.method, "GET");
  });

  it("rejects invalid branch names and empty file sets", async () => {
    const { fetch } = mockFetch(() => ({ status: 500, body: {} }));
    await assert.rejects(
      publishFixPullRequest({ ...BASE_OPTIONS, branch: "bad..branch", fetch }),
      /Invalid fix branch/
    );
    await assert.rejects(
      publishFixPullRequest({ ...BASE_OPTIONS, files: [], fetch }),
      /no files/
    );
    await assert.rejects(
      publishFixPullRequest({ ...BASE_OPTIONS, files: [{ path: "../escape", content: "x" }], fetch }),
      /Invalid patch file path/
    );
  });
});
