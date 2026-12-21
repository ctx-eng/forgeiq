import assert from "node:assert/strict";
import test from "node:test";
import { loadWorkerRemediationConfig, parseRemediationRepos } from "./remediation.js";

test("remediation is disabled by default", () => {
  assert.equal(loadWorkerRemediationConfig({}), undefined);
  assert.equal(loadWorkerRemediationConfig({ FORGEIQ_REMEDIATION_ENABLED: "false" }), undefined);
  assert.equal(loadWorkerRemediationConfig({ FORGEIQ_REMEDIATION_ENABLED: "0" }), undefined);
});

test("enabled remediation requires a repos list", () => {
  assert.throws(
    () => loadWorkerRemediationConfig({ FORGEIQ_REMEDIATION_ENABLED: "true" }),
    /FORGEIQ_REMEDIATION_REPOS is required/
  );
});

test("parses repo=checkout pairs and options", () => {
  const config = loadWorkerRemediationConfig({
    FORGEIQ_REMEDIATION_ENABLED: "true",
    FORGEIQ_REMEDIATION_REPOS: "acme/api=/srv/checkouts/api, acme/web=/srv/checkouts/web",
    FORGEIQ_REMEDIATION_INTERVAL_MS: "60000",
    FORGEIQ_REMEDIATION_ALLOW_CODE_PATCH: "true",
    FORGEIQ_REMEDIATION_VALIDATE_COMMAND: "npm test",
    FORGEIQ_REMEDIATION_SANDBOX_IMAGE: "node:22-alpine",
    FORGEIQ_REMEDIATION_REGEN_LOCKFILE: "npm install --package-lock-only --ignore-scripts"
  });
  assert.ok(config);
  assert.deepEqual(config.repos, [
    { repository: "acme/api", checkoutDir: "/srv/checkouts/api" },
    { repository: "acme/web", checkoutDir: "/srv/checkouts/web" }
  ]);
  assert.equal(config.intervalMs, 60_000);
  assert.equal(config.allowCodePatch, true);
  assert.equal(config.validateCommand, "npm test");
  assert.equal(config.sandboxImage, "node:22-alpine");
  assert.equal(config.regenLockfile, "npm install --package-lock-only --ignore-scripts");
});

test("rejects malformed repo entries", () => {
  assert.throws(() => parseRemediationRepos("acme/api"), /expected owner\/name=\/path/);
  assert.throws(() => parseRemediationRepos("acme/api=relative/path"), /absolute path/);
  assert.throws(() => parseRemediationRepos("badformat=x/y"), /owner\/name/);
  assert.throws(() => parseRemediationRepos(""), /at least one/);
});

test("rejects invalid enabled values and intervals", () => {
  assert.throws(
    () => loadWorkerRemediationConfig({ FORGEIQ_REMEDIATION_ENABLED: "maybe", FORGEIQ_REMEDIATION_REPOS: "a/b=/x" }),
    /FORGEIQ_REMEDIATION_ENABLED/
  );
  assert.throws(
    () => loadWorkerRemediationConfig({
      FORGEIQ_REMEDIATION_ENABLED: "true",
      FORGEIQ_REMEDIATION_REPOS: "a/b=/x",
      FORGEIQ_REMEDIATION_INTERVAL_MS: "10"
    }),
    /FORGEIQ_REMEDIATION_INTERVAL_MS/
  );
});
