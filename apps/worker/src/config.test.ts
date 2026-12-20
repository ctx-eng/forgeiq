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
