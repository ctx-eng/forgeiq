import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fetchGitHubCodeScanningAlerts,
  fetchGitHubDependabotAlerts,
  fetchGitHubSecretScanningAlerts,
  mapCodeScanningAlert,
  mapDependabotAlert,
  mapSecretScanningAlert
} from "./github-alerts.js";
import type { GitHubAlertFetch } from "./github-alerts.js";

const NOW = new Date("2026-01-01T00:00:00.000Z");

function dependabotAlert(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    number: 42,
    state: "open",
    dependency: {
      package: { ecosystem: "npm", name: "lodash" },
      manifest_path: "package.json",
      scope: "runtime"
    },
    security_advisory: {
      ghsa_id: "GHSA-xxxx-yyyy-zzzz",
      cve_id: "CVE-2026-0001",
      summary: "Prototype pollution in lodash",
      description: "Lodash is vulnerable to prototype pollution.",
      severity: "high",
      references: [{ url: "https://github.com/advisories/GHSA-xxxx-yyyy-zzzz" }]
    },
    security_vulnerability: {
      package: { ecosystem: "npm", name: "lodash" },
      severity: "high",
      vulnerable_version_range: "< 4.17.21",
      first_patched_version: { identifier: "4.17.21" }
    },
    html_url: "https://github.com/o/r/security/dependabot/42",
    created_at: "2025-12-01T00:00:00Z",
    updated_at: "2025-12-02T00:00:00Z",
    ...overrides
  };
}

function codeScanningAlert(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    number: 7,
    state: "open",
    rule: {
      id: "js/sql-injection",
      name: "SQL injection",
      severity: "error",
      security_severity_level: "high",
      description: "User input reaches a SQL query."
    },
    tool: { name: "CodeQL", version: "2.15.0" },
    most_recent_instance: {
      ref: "refs/heads/main",
      commit_sha: "a".repeat(40),
      location: { path: "src/db.ts", start_line: 10, end_line: 12 }
    },
    html_url: "https://github.com/o/r/security/code-scanning/7",
    created_at: "2025-12-03T00:00:00Z",
    updated_at: "2025-12-04T00:00:00Z",
    ...overrides
  };
}

function mockFetch(pages: unknown[][]): { fetch: GitHubAlertFetch; calls: string[] } {
  const calls: string[] = [];
  let page = 0;
  const fetchImpl: GitHubAlertFetch = async (url) => {
    calls.push(url);
    const data = pages[page] ?? [];
    page += 1;
    return { ok: true, status: 200, json: async () => data };
  };
  return { fetch: fetchImpl, calls };
}

describe("mapDependabotAlert", () => {
  it("normalizes a Dependabot alert into a dependency finding", () => {
    const finding = mapDependabotAlert(dependabotAlert(), "o/r", NOW);
    assert.equal(finding.category, "dependency");
    assert.equal(finding.severity, "high");
    assert.equal(finding.status, "open");
    assert.equal(finding.source.provider, "github:dependabot");
    assert.equal(finding.source.alertId, "42");
    assert.equal(finding.location?.path, "package.json");
    assert.equal(finding.evidence.fixedVersion, "4.17.21");
    assert.equal(finding.evidence.affectedVersion, "< 4.17.21");
    assert.equal(finding.evidence.ruleId, "GHSA-xxxx-yyyy-zzzz");
    assert.ok(finding.evidence.references.length >= 2);
    assert.equal(finding.payload !== undefined, true);
    assert.match(finding.fingerprint, /^[0-9a-f]{64}$/);
  });

  it("maps fixed and dismissed states", () => {
    assert.equal(mapDependabotAlert(dependabotAlert({ state: "fixed" }), "o/r", NOW).status, "resolved");
    assert.equal(mapDependabotAlert(dependabotAlert({ state: "dismissed" }), "o/r", NOW).status, "dismissed");
  });

  it("produces a stable fingerprint across payload timestamp changes", () => {
    const a = mapDependabotAlert(dependabotAlert(), "o/r", NOW);
    const b = mapDependabotAlert(
      dependabotAlert({ updated_at: "2026-06-01T00:00:00Z" }),
      "o/r",
      new Date("2026-06-01T00:00:00Z")
    );
    assert.equal(a.fingerprint, b.fingerprint);
  });

  it("rejects alerts without a number", () => {
    assert.throws(() => mapDependabotAlert({ state: "open" }, "o/r", NOW));
  });
});

describe("mapCodeScanningAlert", () => {
  it("normalizes a code scanning alert into a code-security finding", () => {
    const finding = mapCodeScanningAlert(codeScanningAlert(), "o/r", NOW);
    assert.equal(finding.category, "code-security");
    assert.equal(finding.severity, "high");
    assert.equal(finding.location?.path, "src/db.ts");
    assert.equal(finding.location?.startLine, 10);
    assert.equal(finding.commitSha, "a".repeat(40));
    assert.equal(finding.source.provider, "github:code-scanning");
  });

  it("prefers security_severity_level and maps legacy severities", () => {
    const warning = codeScanningAlert({
      rule: { id: "r", severity: "warning" }
    });
    assert.equal(mapCodeScanningAlert(warning, "o/r", NOW).severity, "medium");
    const note = codeScanningAlert({
      rule: { id: "r", severity: "note", security_severity_level: "low" }
    });
    assert.equal(mapCodeScanningAlert(note, "o/r", NOW).severity, "low");
  });
});

describe("fetchGitHubDependabotAlerts", () => {
  it("follows pagination until a short page", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => dependabotAlert({ number: i + 1 }));
    const page2 = [dependabotAlert({ number: 101 })];
    const { fetch, calls } = mockFetch([page1, page2]);
    const findings = await fetchGitHubDependabotAlerts({
      owner: "o",
      repository: "r",
      token: "t",
      fetch,
      now: NOW
    });
    assert.equal(findings.length, 101);
    assert.equal(calls.length, 2);
    assert.match(calls[0]!, /per_page=100&page=1/);
    assert.match(calls[1]!, /per_page=100&page=2/);
  });

  it("throws SecurityAlertApiError on non-OK responses", async () => {
    const fetchImpl: GitHubAlertFetch = async () => ({ ok: false, status: 403, json: async () => ({}) });
    await assert.rejects(
      () => fetchGitHubDependabotAlerts({ owner: "o", repository: "r", token: "t", fetch: fetchImpl }),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 403);
        return true;
      }
    );
  });

  it("rejects invalid identifiers and missing tokens", async () => {
    await assert.rejects(() =>
      fetchGitHubDependabotAlerts({ owner: "bad owner", repository: "r", token: "t" })
    );
    await assert.rejects(() =>
      fetchGitHubDependabotAlerts({ owner: "o", repository: "r", token: "  " })
    );
  });
});

describe("secret scanning alerts", () => {
  const secretAlert = {
    number: 11,
    state: "open",
    secret_type: "github_personal_access_token",
    secret_type_display_name: "GitHub Personal Access Token",
    validity: "active",
    resolution: null,
    html_url: "https://github.com/o/r/security/secret-scanning/11",
    created_at: "2025-12-01T00:00:00Z",
    updated_at: "2025-12-02T00:00:00Z"
  };

  it("maps secret alerts to secret-category findings", () => {
    const finding = mapSecretScanningAlert(secretAlert, "o/r", NOW);
    assert.equal(finding.category, "secret");
    assert.equal(finding.severity, "high");
    assert.equal(finding.confidence, 0.95);
    assert.equal(finding.status, "open");
    assert.equal(finding.evidence.ruleId, "github_personal_access_token");
    assert.match(finding.title, /Personal Access Token/);
  });

  it("maps resolved state and lowers confidence for inactive secrets", () => {
    const resolved = mapSecretScanningAlert({ ...secretAlert, state: "resolved", validity: "inactive" }, "o/r", NOW);
    assert.equal(resolved.status, "resolved");
    assert.equal(resolved.confidence, 0.4);
  });

  it("fetches secret scanning alerts with pagination", async () => {
    const { fetch, calls } = mockFetch([[secretAlert]]);
    const findings = await fetchGitHubSecretScanningAlerts({
      owner: "o",
      repository: "r",
      token: "t",
      fetch,
      now: NOW
    });
    assert.equal(findings.length, 1);
    assert.match(calls[0]!, /\/secret-scanning\/alerts\?per_page=100&page=1/);
  });
});

describe("fetchGitHubCodeScanningAlerts", () => {
  it("fetches and normalizes code scanning alerts", async () => {
    const { fetch } = mockFetch([[codeScanningAlert(), codeScanningAlert({ number: 8 })]]);
    const findings = await fetchGitHubCodeScanningAlerts({
      owner: "o",
      repository: "r",
      token: "t",
      fetch,
      now: NOW
    });
    assert.equal(findings.length, 2);
    assert.ok(findings.every((finding) => finding.source.provider === "github:code-scanning"));
  });
});
