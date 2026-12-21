import assert from "node:assert/strict";
import test from "node:test";
import { loadWorkerSecuritySyncConfig } from "./security-sync.js";

test("security sync is disabled by default", () => {
  assert.equal(loadWorkerSecuritySyncConfig({}), undefined);
  assert.equal(loadWorkerSecuritySyncConfig({ FORGEIQ_SECURITY_SYNC_ENABLED: "false" }), undefined);
});

test("enabled sync requires repos and a credential", () => {
  assert.throws(
    () => loadWorkerSecuritySyncConfig({ FORGEIQ_SECURITY_SYNC_ENABLED: "true" }),
    /FORGEIQ_SECURITY_SYNC_REPOS is required/
  );
  assert.throws(
    () => loadWorkerSecuritySyncConfig({ FORGEIQ_SECURITY_SYNC_ENABLED: "true", FORGEIQ_SECURITY_SYNC_REPOS: "a/b" }),
    /TOKEN_ENV or FORGEIQ_SECURITY_SYNC_INSTALLATION_ID/
  );
});

test("parses repos, providers, gate, and token env", () => {
  const config = loadWorkerSecuritySyncConfig({
    FORGEIQ_SECURITY_SYNC_ENABLED: "true",
    FORGEIQ_SECURITY_SYNC_REPOS: "acme/api, acme/web",
    FORGEIQ_SECURITY_SYNC_PROVIDERS: "dependabot, secret-scanning",
    FORGEIQ_SECURITY_SYNC_GATE_SEVERITY: "high",
    FORGEIQ_SECURITY_SYNC_TOKEN_ENV: "FORGEIQ_GITHUB_READ_TOKEN",
    FORGEIQ_SECURITY_SYNC_INTERVAL_MS: "600000"
  });
  assert.ok(config);
  assert.deepEqual(config.repos, ["acme/api", "acme/web"]);
  assert.deepEqual(config.providers, ["dependabot", "secret-scanning"]);
  assert.equal(config.gateSeverity, "high");
  assert.equal(config.tokenEnv, "FORGEIQ_GITHUB_READ_TOKEN");
  assert.equal(config.intervalMs, 600_000);
});

test("parses installation-id credential path", () => {
  const config = loadWorkerSecuritySyncConfig({
    FORGEIQ_SECURITY_SYNC_ENABLED: "1",
    FORGEIQ_SECURITY_SYNC_REPOS: "acme/api",
    FORGEIQ_SECURITY_SYNC_INSTALLATION_ID: "12345"
  });
  assert.equal(config?.installationId, 12_345);
  assert.equal(config?.tokenEnv, undefined);
});

test("rejects malformed config", () => {
  assert.throws(
    () => loadWorkerSecuritySyncConfig({
      FORGEIQ_SECURITY_SYNC_ENABLED: "true",
      FORGEIQ_SECURITY_SYNC_REPOS: "not-a-repo",
      FORGEIQ_SECURITY_SYNC_TOKEN_ENV: "X"
    }),
    /owner\/name/
  );
  assert.throws(
    () => loadWorkerSecuritySyncConfig({
      FORGEIQ_SECURITY_SYNC_ENABLED: "true",
      FORGEIQ_SECURITY_SYNC_REPOS: "a/b",
      FORGEIQ_SECURITY_SYNC_PROVIDERS: "bogus",
      FORGEIQ_SECURITY_SYNC_TOKEN_ENV: "X"
    }),
    /Unknown provider/
  );
  assert.throws(
    () => loadWorkerSecuritySyncConfig({
      FORGEIQ_SECURITY_SYNC_ENABLED: "true",
      FORGEIQ_SECURITY_SYNC_REPOS: "a/b",
      FORGEIQ_SECURITY_SYNC_GATE_SEVERITY: "bogus",
      FORGEIQ_SECURITY_SYNC_TOKEN_ENV: "X"
    }),
    /GATE_SEVERITY/
  );
});
