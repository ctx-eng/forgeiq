import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import type { GitHubAlertFetch } from "./github-alerts.js";
import { InMemorySecurityFindingsStore } from "./store.js";
import { syncRepositorySecurityAlerts } from "./sync.js";

const NOW = new Date("2026-01-01T00:00:00.000Z");

function dependabotPayload(number: number, state = "open"): Record<string, unknown> {
  return {
    number,
    state,
    dependency: {
      package: { ecosystem: "npm", name: `pkg-${number}` },
      manifest_path: "package.json"
    },
    security_advisory: { summary: `Vuln ${number}`, severity: "high" },
    security_vulnerability: {
      severity: "high",
      vulnerable_version_range: "< 1.0.0",
      first_patched_version: { identifier: "1.0.0" }
    },
    html_url: `https://github.com/o/r/security/dependabot/${number}`,
    created_at: "2025-12-01T00:00:00Z",
    updated_at: "2025-12-02T00:00:00Z"
  };
}

function codeScanningPayload(number: number, state = "open"): Record<string, unknown> {
  return {
    number,
    state,
    rule: { id: `rule-${number}`, severity: "error", name: `Rule ${number}` },
    tool: { name: "CodeQL" },
    most_recent_instance: { location: { path: `src/f${number}.ts`, start_line: 1 } },
    html_url: `https://github.com/o/r/security/code-scanning/${number}`,
    created_at: "2025-12-01T00:00:00Z",
    updated_at: "2025-12-02T00:00:00Z"
  };
}

function routerFetch(routes: Record<string, unknown[][]>): { fetch: GitHubAlertFetch; calls: string[] } {
  const calls: string[] = [];
  const counters = new Map<string, number>();
  const fetchImpl: GitHubAlertFetch = async (url) => {
    calls.push(url);
    const key = url.includes("/dependabot/alerts")
      ? "dependabot"
      : url.includes("/code-scanning/alerts")
        ? "code-scanning"
        : "unknown";
    const index = counters.get(key) ?? 0;
    counters.set(key, index + 1);
    const pages = routes[key] ?? [[]];
    const data = pages[Math.min(index, pages.length - 1)] ?? [];
    return { ok: true, status: 200, json: async () => data };
  };
  return { fetch: fetchImpl, calls };
}

describe("syncRepositorySecurityAlerts", () => {
  it("ingests and deduplicates alerts across repeated syncs", async () => {
    const store = new InMemorySecurityFindingsStore();
    const { fetch } = routerFetch({
      dependabot: [[dependabotPayload(1), dependabotPayload(2)]],
      "code-scanning": [[codeScanningPayload(10)]]
    });
    const options = {
      owner: "o",
      repository: "r",
      token: "t",
      fetch,
      store,
      now: NOW
    };

    const first = await syncRepositorySecurityAlerts(options);
    assert.equal(first.repository, "o/r");
    assert.equal(first.findings.length, 3);
    const dependabot = first.providers.find((p) => p.provider === "dependabot");
    assert.equal(dependabot?.created, 2);
    assert.equal(dependabot?.fetched, 2);

    const second = await syncRepositorySecurityAlerts({
      ...options,
      now: new Date("2026-01-02T00:00:00.000Z")
    });
    assert.equal(second.providers.find((p) => p.provider === "dependabot")?.unchanged, 2);
    assert.equal(second.providers.find((p) => p.provider === "code-scanning")?.created, 0);
    assert.equal(second.providers.find((p) => p.provider === "code-scanning")?.unchanged, 1);
    assert.equal((await store.listByRepository("o/r")).length, 3);
  });

  it("transitions status when upstream alerts are fixed or dismissed", async () => {
    const store = new InMemorySecurityFindingsStore();
    let state = "open";
    const fetchImpl: GitHubAlertFetch = async (url) => {
      if (url.includes("/dependabot/alerts")) {
        return { ok: true, status: 200, json: async () => [dependabotPayload(5, state)] };
      }
      return { ok: true, status: 200, json: async () => [] };
    };
    const options = { owner: "o", repository: "r", token: "t", fetch: fetchImpl, store, now: NOW };

    await syncRepositorySecurityAlerts(options);
    state = "fixed";
    const report = await syncRepositorySecurityAlerts(options);
    const finding = report.findings.find((f) => f.source.alertId === "5");
    assert.equal(finding?.status, "resolved");
    assert.equal(report.providers.find((p) => p.provider === "dependabot")?.updated, 1);
  });

  it("preserves remediation status when upstream alert stays open", async () => {
    const store = new InMemorySecurityFindingsStore();
    const { fetch } = routerFetch({
      dependabot: [[dependabotPayload(9)]],
      "code-scanning": [[]]
    });
    const options = { owner: "o", repository: "r", token: "t", fetch, store, now: NOW };
    const first = await syncRepositorySecurityAlerts(options);
    const fingerprint = first.findings[0]!.fingerprint;
    await store.updateStatus(fingerprint, "fix-proposed");

    const second = await syncRepositorySecurityAlerts(options);
    const finding = second.findings.find((f) => f.fingerprint === fingerprint);
    assert.equal(finding?.status, "fix-proposed");
  });

  it("reports stale findings without auto-dismissing them", async () => {
    const store = new InMemorySecurityFindingsStore();
    const { fetch } = routerFetch({
      dependabot: [[dependabotPayload(1)], []],
      "code-scanning": [[]]
    });
    const options = { owner: "o", repository: "r", token: "t", fetch, store, now: NOW };

    await syncRepositorySecurityAlerts(options);
    const second = await syncRepositorySecurityAlerts({
      ...options,
      now: new Date("2026-01-02T00:00:00.000Z")
    });
    assert.equal(second.stale.length, 1);
    assert.equal(second.stale[0]?.status, "open");
    const stored = await store.findByFingerprint(second.stale[0]!.fingerprint);
    assert.equal(stored?.status, "open");
  });

  it("records provider errors and continues with other providers", async () => {
    const store = new InMemorySecurityFindingsStore();
    const fetchImpl: GitHubAlertFetch = async (url) => {
      if (url.includes("/dependabot/alerts")) {
        return { ok: false, status: 403, json: async () => ({}) };
      }
      if (url.includes("/code-scanning/alerts")) {
        return { ok: true, status: 200, json: async () => [codeScanningPayload(3)] };
      }
      return { ok: true, status: 200, json: async () => [] };
    };
    const report = await syncRepositorySecurityAlerts({
      owner: "o",
      repository: "r",
      token: "t",
      fetch: fetchImpl,
      store,
      now: NOW
    });
    const dependabot = report.providers.find((p) => p.provider === "dependabot");
    assert.ok(dependabot?.error);
    assert.equal(report.findings.length, 1);
  });

  it("throws when every provider fails", async () => {
    const store = new InMemorySecurityFindingsStore();
    const fetchImpl: GitHubAlertFetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
    await assert.rejects(() =>
      syncRepositorySecurityAlerts({
        owner: "o",
        repository: "r",
        token: "t",
        fetch: fetchImpl,
        store,
        now: NOW
      })
    );
  });

  it("keeps human-dismissed findings dismissed across syncs", async () => {
    const store = new InMemorySecurityFindingsStore();
    const { fetch } = routerFetch({
      dependabot: [[dependabotPayload(4)]],
      "code-scanning": [[]]
    });
    const options = { owner: "o", repository: "r", token: "t", fetch, store, now: NOW };
    const first = await syncRepositorySecurityAlerts(options);
    await store.updateStatus(first.findings[0]!.fingerprint, "dismissed");
    const second = await syncRepositorySecurityAlerts(options);
    assert.equal(second.findings[0]?.status, "dismissed");
  });

  it("ingests SARIF files as local findings", async () => {
    const store = new InMemorySecurityFindingsStore();
    const dir = await mkdtemp(path.join(tmpdir(), "forgeiq-sarif-"));
    try {
      const sarifPath = path.join(dir, "results.sarif");
      await writeFile(sarifPath, JSON.stringify({
        version: "2.1.0",
        runs: [{
          tool: { driver: { name: "TestTool", rules: [{ id: "sec/one", properties: { categories: ["security"] } }] } },
          results: [{
            ruleId: "sec/one",
            level: "error",
            message: { text: "bad" },
            locations: [{ physicalLocation: { artifactLocation: { uri: "a.ts" }, region: { startLine: 1 } } }]
          }]
        }]
      }));
      const { fetch } = routerFetch({ dependabot: [[]], "code-scanning": [[]] });
      const report = await syncRepositorySecurityAlerts({
        owner: "o",
        repository: "r",
        token: "t",
        fetch,
        store,
        sarifFiles: [sarifPath],
        now: NOW
      });
      const sarif = report.providers.find((p) => p.provider === "sarif");
      assert.equal(sarif?.created, 1);
      assert.equal(report.findings[0]?.category, "code-security");
      assert.equal(report.findings[0]?.source.provider, "sarif:TestTool");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("runs the malware blocklist scan against local manifests", async () => {
    const store = new InMemorySecurityFindingsStore();
    const dir = await mkdtemp(path.join(tmpdir(), "forgeiq-mal-"));
    try {
      await writeFile(path.join(dir, "package.json"), JSON.stringify({ dependencies: { "evil-pkg": "1.0.0" } }));
      const { fetch } = routerFetch({ dependabot: [[]], "code-scanning": [[]] });
      const report = await syncRepositorySecurityAlerts({
        owner: "o",
        repository: "r",
        token: "t",
        fetch,
        store,
        providers: ["dependabot"],
        malwareScan: { root: dir, blocklist: [{ name: "evil-pkg", severity: "critical" }] },
        now: NOW
      });
      const malware = report.providers.find((p) => p.provider === "malware");
      assert.equal(malware?.created, 1);
      assert.equal(report.findings.find((f) => f.category === "malware")?.severity, "critical");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("evaluates the severity policy gate and summarizes findings", async () => {
    const store = new InMemorySecurityFindingsStore();
    const { fetch } = routerFetch({
      dependabot: [[dependabotPayload(1), dependabotPayload(2, "fixed")]],
      "code-scanning": [[]]
    });
    const report = await syncRepositorySecurityAlerts({
      owner: "o",
      repository: "r",
      token: "t",
      fetch,
      store,
      providers: ["dependabot"],
      gate: "high",
      now: NOW
    });
    assert.equal(report.summary.total, 2);
    assert.equal(report.summary.byProvider["github:dependabot"], 2);
    assert.equal(report.gate?.passed, false);
    assert.equal(report.gate?.openViolations, 1);
    assert.equal(report.gate?.violatingFingerprints.length, 1);
  });
});
