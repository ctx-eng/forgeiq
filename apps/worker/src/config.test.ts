import assert from "node:assert/strict";
import test from "node:test";
import { loadWorkerConfig } from "./config.js";

test("worker config requires database and publisher settings", () => {
  assert.throws(
    () => loadWorkerConfig({}),
    /FORGEIQ_POSTGRES_URL is required/
  );
  assert.throws(
    () => loadWorkerConfig({ FORGEIQ_POSTGRES_URL: "postgresql://localhost/forgeiq" }),
    /FORGEIQ_GITHUB_APP_PUBLISHER_LOGIN is required/
  );
});

test("worker config validates integers and worker identifiers", () => {
  assert.throws(
    () => loadWorkerConfig({
      FORGEIQ_POSTGRES_URL: "postgresql://localhost/forgeiq",
      FORGEIQ_GITHUB_APP_PUBLISHER_LOGIN: "forgeiq[bot]",
      FORGEIQ_WORKER_POLL_INTERVAL_MS: "0"
    }),
    /FORGEIQ_WORKER_POLL_INTERVAL_MS/
  );
  assert.throws(
    () => loadWorkerConfig({
      FORGEIQ_POSTGRES_URL: "postgresql://localhost/forgeiq",
      FORGEIQ_GITHUB_APP_PUBLISHER_LOGIN: "forgeiq[bot]",
      FORGEIQ_WORKER_ID: "bad worker"
    }),
    /FORGEIQ_WORKER_ID/
  );
});

test("worker config leaves check publishing disabled by default", () => {
  const config = loadWorkerConfig({
    FORGEIQ_POSTGRES_URL: "postgresql://localhost/forgeiq",
    FORGEIQ_GITHUB_APP_PUBLISHER_LOGIN: "forgeiq[bot]"
  });
  assert.equal(config.checkPolicy, undefined);
});

test("worker config parses advisory and blocking check policies", () => {
  const base = {
    FORGEIQ_POSTGRES_URL: "postgresql://localhost/forgeiq",
    FORGEIQ_GITHUB_APP_PUBLISHER_LOGIN: "forgeiq[bot]"
  };
  assert.deepEqual(
    loadWorkerConfig({ ...base, FORGEIQ_WORKER_CHECK_POLICY: "advisory" }).checkPolicy,
    { mode: "advisory" }
  );
  assert.deepEqual(
    loadWorkerConfig({
      ...base,
      FORGEIQ_WORKER_CHECK_POLICY: "blocking",
      FORGEIQ_WORKER_CHECK_BLOCKING_SEVERITY: "critical"
    }).checkPolicy,
    { mode: "blocking", blockingSeverityThreshold: "critical" }
  );
  assert.throws(
    () => loadWorkerConfig({ ...base, FORGEIQ_WORKER_CHECK_POLICY: "required" }),
    /FORGEIQ_WORKER_CHECK_POLICY/
  );
  assert.throws(
    () => loadWorkerConfig({ ...base, FORGEIQ_WORKER_CHECK_POLICY: "advisory", FORGEIQ_WORKER_CHECK_BLOCKING_SEVERITY: "high" }),
    /FORGEIQ_WORKER_CHECK_BLOCKING_SEVERITY/
  );
  assert.throws(
    () => loadWorkerConfig({ ...base, FORGEIQ_WORKER_CHECK_POLICY: "blocking", FORGEIQ_WORKER_CHECK_BLOCKING_SEVERITY: "severe" }),
    /FORGEIQ_WORKER_CHECK_BLOCKING_SEVERITY/
  );
});
