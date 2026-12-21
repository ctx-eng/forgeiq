import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AddressInfo } from "node:net";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildAppManifest, exchangeManifestCode, renderEnvFile, FORGEIQ_DEFAULT_PERMISSIONS } from "./manifest.js";
import { createSetupServer } from "./server.js";

describe("buildAppManifest", () => {
  it("produces a manifest with ForgeIQ permissions and local redirect", () => {
    const manifest = buildAppManifest({ publicUrl: "http://localhost:3000/" });
    assert.ok(manifest.name.startsWith("forgeiq-app-"));
    assert.equal(manifest.url, "http://localhost:3000");
    assert.equal(manifest.hook_attributes.url, "http://localhost:3000/webhooks/github");
    assert.equal(manifest.redirect_url, "http://localhost:3000/callback");
    assert.equal(manifest.public, false);
    assert.equal(manifest.default_permissions.contents, "write");
    assert.equal(manifest.default_permissions.vulnerability_alerts, "read");
    assert.deepEqual(manifest.default_events, ["pull_request", "push"]);
  });
});

describe("exchangeManifestCode", () => {
  it("posts to the conversions endpoint with basic auth", async () => {
    const calls: Array<{ url: string; auth?: string }> = [];
    const fakeFetch = (async (url: any, init: any) => {
      calls.push({ url: String(url), auth: init?.headers?.Authorization });
      return {
        ok: true,
        status: 201,
        json: async () => ({
          id: 42, slug: "forgeiq-x", name: "ForgeIQ X",
          client_id: "Iv1.x", client_secret: "sec", pem: "PEM",
          webhook_secret: "whsec"
        }),
        text: async () => ""
      } as Response;
    }) as typeof fetch;
    const result = await exchangeManifestCode({
      code: "tmp-code", clientId: "cid", clientSecret: "csec", fetch: fakeFetch
    });
    assert.equal(result.slug, "forgeiq-x");
    assert.equal(calls[0]!.url, "https://api.github.com/app-manifests/tmp-code/conversions");
    assert.equal(calls[0]!.auth, `Basic ${Buffer.from("cid:csec").toString("base64")}`);
  });

  it("requires wizard client credentials", async () => {
    await assert.rejects(
      exchangeManifestCode({ code: "x", clientId: "", clientSecret: "" }),
      /SETUP_GITHUB_CLIENT_ID/
    );
  });
});

describe("createSetupServer", () => {
  async function withServer(fn: (base: string) => Promise<void>): Promise<void> {
    const server = createSetupServer({ publicUrl: "http://localhost:3000", wizardClientId: "cid", wizardClientSecret: "csec" });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    try {
      await fn(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  it("serves the wizard index", async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/`);
      assert.equal(res.status, 200);
      const body = await res.text();
      assert.ok(body.includes("Register a GitHub App"));
    });
  });

  it("serves an auto-submit manifest form", async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/manifest`);
      const body = await res.text();
      assert.ok(body.includes("github.com/settings/apps/new"));
      assert.ok(body.includes('name="manifest"'));
      assert.ok(body.includes("forgeiq-app-"));
    });
  });

  it("rejects callbacks with unknown state", async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/callback?code=x&state=bogus`);
      assert.equal(res.status, 400);
    });
  });

  it("completes the flow and writes .env.setup", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "forgeiq-setup-"));
    try {
      const fakeFetch = (async (url: any) => ({
        ok: true, status: 201,
        json: async () => ({
          id: 7, slug: "forgeiq-test", name: "ForgeIQ Test",
          client_id: "cid", client_secret: "csec", pem: "PEM-DATA", webhook_secret: "wh"
        }),
        text: async () => ""
      })) as typeof fetch;
      const envPath = path.join(dir, ".env.setup");
      const server = createSetupServer({
        publicUrl: "http://localhost:3000",
        wizardClientId: "cid",
        wizardClientSecret: "csec",
        envOutputPath: envPath,
        fetch: fakeFetch
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const port = (server.address() as AddressInfo).port;
      try {
        const manifestRes = await fetch(`http://127.0.0.1:${port}/manifest`);
        const manifestHtml = await manifestRes.text();
        const state = /name="state" value="([^"]+)"/.exec(manifestHtml)![1]!;
        const res = await fetch(`http://127.0.0.1:${port}/callback?code=abc&state=${state}`);
        assert.equal(res.status, 200);
        const body = await res.text();
        assert.ok(body.includes("GitHub App created"));
        const env = await readFile(envPath, "utf8");
        assert.ok(env.includes('FORGEIQ_GITHUB_APP_ID="7"'));
        assert.ok(env.includes('FORGEIQ_GITHUB_WEBHOOK_SECRET="wh"'));
        assert.ok(env.includes('FORGEIQ_GITHUB_APP_PRIVATE_KEY="PEM-DATA"'));
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("renderEnvFile", () => {
  it("escapes newlines in the PEM", () => {
    const env = renderEnvFile({
      id: 1, slug: "s", name: "n", client_id: "c", client_secret: "cs",
      pem: "line1\nline2", webhook_secret: "w"
    }, "http://localhost:3000");
    assert.ok(env.includes('FORGEIQ_GITHUB_APP_PRIVATE_KEY="line1\\nline2"'));
  });
});
