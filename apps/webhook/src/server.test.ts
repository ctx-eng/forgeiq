import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { createWebhookServer, type WebhookQueue } from "./server.js";

const secret = "test-webhook-secret";
const metricsSecret = "test-metrics-secret";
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
  const server = createWebhookServer({ webhookSecret: secret, queue, metricsBearerToken: metricsSecret });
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

test("requires bearer authentication for Prometheus metrics while keeping readiness public", async () => {
  await withServer({
    enqueue: async () => ({ accepted: true }),
    checkHealth: async () => {}
  }, async (baseUrl) => {
    assert.equal((await fetch(baseUrl + "/readyz")).status, 200);
    const unauthorized = await fetch(baseUrl + "/metrics");
    assert.equal(unauthorized.status, 401);
    assert.equal(unauthorized.headers.get("www-authenticate"), 'Bearer realm="forgeiq-metrics"');

    const wrongToken = await fetch(baseUrl + "/metrics", {
      headers: { authorization: "Bearer wrong-token" }
    });
    assert.equal(wrongToken.status, 401);

    const authorized = await fetch(baseUrl + "/metrics", {
      headers: { authorization: `Bearer ${metricsSecret}` }
    });
    assert.equal(authorized.status, 200);
  });
});

test("exposes database readiness and aggregate Prometheus metrics without request payloads", async () => {
  const originalLog = console.log;
  const logLines: string[] = [];
  console.log = (...args: unknown[]) => { logLines.push(args.join(" ")); };
  const queue: WebhookQueue = {
    enqueue: async () => ({ accepted: true }),
    checkHealth: async () => {},
    getOperationalSnapshot: async () => ({
      queued: 3,
      leased: 1,
      expiredLeases: 0,
      deadLetters: 2,
      oldestQueuedAgeSeconds: 8,
      activeWorkers: 1,
      eventCounts: [
        { event: "webhook_queued", outcome: "", count: 12 },
        { event: "review_outcome", outcome: "published_stale", count: 2 }
      ]
    })
  };
  try {
    await withServer(queue, async (baseUrl) => {
      const body = JSON.stringify({ ...payload, privateText: "source-secret-do-not-export" });
      const response = await fetch(baseUrl + "/webhooks/github", {
        method: "POST",
        headers: signedHeaders(body),
        body
      });
      assert.equal(response.status, 202);

      const ready = await fetch(baseUrl + "/readyz");
      assert.equal(ready.status, 200);
      const metrics = await fetch(baseUrl + "/metrics", {
        headers: { authorization: `Bearer ${metricsSecret}` }
      });
      assert.equal(metrics.status, 200);
      const text = await metrics.text();
      assert.match(text, /forgeiq_events_total\{event="webhook_queued"\} 12/);
      assert.match(text, /forgeiq_review_publish_outcomes_total\{outcome="published_stale"\} 2/);
      assert.match(text, /forgeiq_review_queue_depth\{state="dead_letter"\} 2/);
      assert.match(text, /forgeiq_review_workers_active 1/);
      assert.equal(text.includes("source-secret-do-not-export"), false);
      assert.equal(text.includes("test-webhook-secret"), false);
    });
  } finally {
    console.log = originalLog;
  }
  assert.equal(logLines.join("\n").includes("source-secret-do-not-export"), false);
  assert.equal(logLines.join("\n").includes("test-webhook-secret"), false);
});

test("reports PostgreSQL failure as not ready while keeping liveness successful", async () => {
  const queue: WebhookQueue = {
    enqueue: async () => ({ accepted: true }),
    checkHealth: async () => { throw new Error("database credentials must not be exposed"); }
  };
  await withServer(queue, async (baseUrl) => {
    assert.equal((await fetch(baseUrl + "/healthz")).status, 200);
    const ready = await fetch(baseUrl + "/readyz");
    assert.equal(ready.status, 503);
    assert.equal(await ready.text(), JSON.stringify({ status: "not_ready" }));
    const metrics = await fetch(baseUrl + "/metrics", {
      headers: { authorization: `Bearer ${metricsSecret}` }
    });
    assert.equal(metrics.status, 200);
    assert.match(await metrics.text(), /forgeiq_database_ready 0/);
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
