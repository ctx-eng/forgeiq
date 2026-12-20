import test from "node:test";
import assert from "node:assert/strict";
import {
  EnvironmentSecretManager,
  GITHUB_APP_SECRET_NAMES,
  loadGitHubAppCredentials,
  SecretManagerError
} from "./secret-manager.js";

test("EnvironmentSecretManager prefers mounted secret files and trims values", async () => {
  const accesses: Array<[string, string]> = [];
  const manager = new EnvironmentSecretManager({
    environment: {
      FORGEIQ_GITHUB_WEBHOOK_SECRET_FILE: "/run/secrets/webhook"
    },
    readTextFile: async () => "  webhook-secret\n",
    audit: (name, operation) => accesses.push([name, operation])
  });

  assert.equal(await manager.getSecret(GITHUB_APP_SECRET_NAMES.webhookSecret), "webhook-secret");
  assert.deepEqual(accesses, [[GITHUB_APP_SECRET_NAMES.webhookSecret, "read"]]);
});

test("EnvironmentSecretManager falls back to an environment value", async () => {
  const manager = new EnvironmentSecretManager({
    environment: { FORGEIQ_GITHUB_APP_ID: "12345" }
  });

  assert.equal(await manager.getSecret(GITHUB_APP_SECRET_NAMES.appId), "12345");
});

test("EnvironmentSecretManager reports missing secrets without exposing values", async () => {
  const accesses: Array<[string, string]> = [];
  const manager = new EnvironmentSecretManager({
    environment: {},
    audit: (name, operation) => accesses.push([name, operation])
  });

  await assert.rejects(
    manager.getSecret(GITHUB_APP_SECRET_NAMES.privateKey),
    (error: unknown) => error instanceof SecretManagerError
      && error.message === "Secret FORGEIQ_GITHUB_APP_PRIVATE_KEY is not configured."
  );
  assert.deepEqual(accesses, [[GITHUB_APP_SECRET_NAMES.privateKey, "missing"]]);
});

test("loadGitHubAppCredentials loads app credentials through a secret manager", async () => {
  const values: Record<string, string> = {
    [GITHUB_APP_SECRET_NAMES.appId]: "12345",
    [GITHUB_APP_SECRET_NAMES.privateKey]: "test-private-key",
    [GITHUB_APP_SECRET_NAMES.webhookSecret]: "test-webhook-secret"
  };

  const credentials = await loadGitHubAppCredentials({
    getSecret: async (name) => values[name] ?? ""
  });

  assert.deepEqual(credentials, {
    appId: "12345",
    privateKey: "test-private-key",
    webhookSecret: "test-webhook-secret"
  });
});
