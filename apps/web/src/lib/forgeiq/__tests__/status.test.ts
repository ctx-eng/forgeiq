import { afterEach, describe, expect, it } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as statusGet } from "@/app/api/forgeiq/status/route";
import { getPlatformStatus } from "@/lib/forgeiq/services/dashboard";
import { authorizeAdmin } from "@/lib/forgeiq/auth";

const ORIGINAL_DEV_ROLE = process.env.FORGEIQ_WEB_DEV_ROLE;
const ORIGINAL_POSTGRES_URL = process.env.FORGEIQ_POSTGRES_URL;
const ORIGINAL_DATABASE_URL = process.env.DATABASE_URL;

function clearDatabaseEnv(): void {
  delete process.env.FORGEIQ_POSTGRES_URL;
  delete process.env.DATABASE_URL;
}

afterEach(() => {
  if (ORIGINAL_DEV_ROLE === undefined) delete process.env.FORGEIQ_WEB_DEV_ROLE;
  else process.env.FORGEIQ_WEB_DEV_ROLE = ORIGINAL_DEV_ROLE;
  if (ORIGINAL_POSTGRES_URL === undefined) delete process.env.FORGEIQ_POSTGRES_URL;
  else process.env.FORGEIQ_POSTGRES_URL = ORIGINAL_POSTGRES_URL;
  if (ORIGINAL_DATABASE_URL === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = ORIGINAL_DATABASE_URL;
});

describe("GET /api/health", () => {
  it("returns a minimal operational response without authentication", async () => {
    const response = await healthGet(new Request("http://localhost/health"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toEqual({ status: "ok" });
  });
});

describe("GET /api/forgeiq/status authorization", () => {
  it("rejects non-administrator roles with 403", async () => {
    delete process.env.FORGEIQ_WEB_DEV_ROLE; // defaults to read-only
    const response = await statusGet(new Request("http://localhost/api/forgeiq/status"));
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe("FORBIDDEN");
  });

  it("allows administrator roles and returns sanitized status", async () => {
    clearDatabaseEnv();
    process.env.FORGEIQ_WEB_DEV_ROLE = "admin";
    const response = await statusGet(new Request("http://localhost/api/forgeiq/status"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.mode).toBe("unavailable");
    expect(body.data.database.configured).toBe(false);
    expect(body.data.database.reachable).toBe(false);
    // No credentials are ever exposed.
    const text = JSON.stringify(body);
    expect(text).not.toContain("FORGEIQ_GITHUB_PUBLISH_TOKEN");
    expect(text).not.toContain("FORGEIQ_WEB_DEV_ROLE");
    expect(body.data.auth.role).toBe("admin");
  });

  it("fails closed when production identity integration is absent", async () => {
    process.env.FORGEIQ_WEB_DEV_ROLE = "developer";
    const response = await statusGet(new Request("http://localhost/api/forgeiq/status"));
    expect(response.status).toBe(403);
  });
});

describe("getPlatformStatus sanitization", () => {
  it("reports a generic database error instead of the raw driver message", async () => {
    // Configured but pointing at a dead port: reachable=false deterministically
    // without relying on whether a database happens to be running in CI.
    process.env.FORGEIQ_POSTGRES_URL =
      "postgresql://forgeiq:forgeiq@127.0.0.1:1/forgeiq_test?connect_timeout=1";
    const status = await getPlatformStatus();
    expect(status.database.configured).toBe(true);
    expect(status.database.reachable).toBe(false);
    expect(status.database.error).toBe("database unreachable");
    expect(status.database.error).not.toContain("connection");
    expect(status.database.error).not.toContain("refused");
  });

  it("never exposes credentials regardless of configuration", async () => {
    process.env.FORGEIQ_GITHUB_PUBLISH_TOKEN = "ghp_secret1234567890";
    process.env.FORGEIQ_WEB_DEV_ROLE = "admin";
    const status = await getPlatformStatus();
    const text = JSON.stringify(status);
    expect(text).not.toContain("ghp_secret");
    expect(text).not.toContain("FORGEIQ_GITHUB_PUBLISH_TOKEN");
  });
});

describe("authorizeAdmin", () => {
  const request = new Request("http://localhost/api/forgeiq/status");

  it("requires the owner or admin role", async () => {
    delete process.env.FORGEIQ_WEB_DEV_ROLE;
    await expect(authorizeAdmin(request)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("allows owner and admin", async () => {
    for (const role of ["owner", "admin"]) {
      process.env.FORGEIQ_WEB_DEV_ROLE = role;
      const principal = await authorizeAdmin(request);
      expect(principal.role).toBe(role);
    }
  });
});
