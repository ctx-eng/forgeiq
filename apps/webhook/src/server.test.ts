import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { createWebhookServer, type WebhookQueue } from "./server.js";

const secret = "test-webhook-secret";
const payload = {
  action: "opened",
  installation: { id: 123 },
  repository: {
    name: "sample",
    full_name: "acme/sample",
    html_url: "https://github.com/acme/sample",
    owner: { login: "acme" }
  },
  pull_request: {
    number: 7,
    title: "Add webhook receiver",
    html_url: "https://github.com/acme/sample/pull/7",
    draft: false,
    user: { login: "developer" },
    base: { ref: "main", sha: "base-sha" },
    head: { ref: "feature/webhook", sha: "head-sha" }
  }
};

function signedHeaders(body: string, deliveryId = "delivery-123"): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-github-event": "pull_request",
    "x-github-delivery": deliveryId,
    "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`
  };
}

async function withServer(queue: WebhookQueue, callback: (baseUrl: string) => Promise<void>): Promise<void> {
  const server = createWebhookServer({ webhookSecret: secret, queue });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("accepts a signed webhook and acknowledges it after enqueue", async () => {
  let enqueued = 0;
  await withServer({ enqueue: async () => { enqueued += 1; return { accepted: true }; } }, async (baseUrl) => {
    const body = JSON.stringify(payload);
    const response = await fetch(baseUrl + "/webhooks/github", {
      method: "POST",
      headers: signedHeaders(body),
      body
    });
    assert.equal(response.status, 202);
    assert.deepEqual(await response.json(), { status: "queued", deliveryId: "delivery-123" });
  });
  assert.equal(enqueued, 1);
});

test("returns duplicate acknowledgement for an existing delivery", async () => {
  await withServer({ enqueue: async () => ({ accepted: false }) }, async (baseUrl) => {
    const body = JSON.stringify(payload);
    const response = await fetch(baseUrl + "/webhooks/github", {
      method: "POST",
      headers: signedHeaders(body),
      body
    });
    assert.equal(response.status, 202);
    assert.deepEqual(await response.json(), { status: "duplicate", deliveryId: "delivery-123", duplicate: true });
  });
});

test("rejects invalid signatures before enqueue", async () => {
  await withServer({ enqueue: async () => { throw new Error("must not enqueue"); } }, async (baseUrl) => {
    const body = JSON.stringify(payload);
    const response = await fetch(baseUrl + "/webhooks/github", {
      method: "POST",
      headers: { ...signedHeaders(body), "x-hub-signature-256": "sha256=" + "0".repeat(64) },
      body
    });
    assert.equal(response.status, 401);
  });
});

test("returns retryable 503 when durable persistence fails", async () => {
  await withServer({ enqueue: async () => { throw new Error("database unavailable"); } }, async (baseUrl) => {
    const body = JSON.stringify(payload);
    const response = await fetch(baseUrl + "/webhooks/github", {
      method: "POST",
      headers: signedHeaders(body),
      body
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("retry-after"), "5");
  });
});

test("rejects oversized and malformed bodies", async () => {
  const server = createWebhookServer({
    webhookSecret: secret,
    queue: { enqueue: async () => ({ accepted: true }) },
    maxBodyBytes: 32
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/webhooks/github`, {
      method: "POST",
      headers: signedHeaders("x"),
      body: "x".repeat(33)
    });
    assert.equal(response.status, 413);

    const malformed = "{";
    const malformedResponse = await fetch(`http://127.0.0.1:${address.port}/webhooks/github`, {
      method: "POST",
      headers: signedHeaders(malformed),
      body: malformed
    });
    assert.equal(malformedResponse.status, 400);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
