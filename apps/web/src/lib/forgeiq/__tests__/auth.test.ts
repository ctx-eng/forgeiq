import { afterEach, describe, expect, it } from "vitest";
import { authorize, hasPermission, resolvePrincipal, type Principal } from "../auth";
import { ForgeIQServiceError } from "../errors";

const ORIGINAL_ENV = { ...process.env };

function restoreEnv() {
  for (const key of ["NODE_ENV", "FORGEIQ_WEB_AUTH_MODE", "FORGEIQ_WEB_DEV_ROLE"]) {
    if (ORIGINAL_ENV[key] === undefined) delete process.env[key];
    else process.env[key] = ORIGINAL_ENV[key];
  }
}

afterEach(restoreEnv);

describe("platform role permissions", () => {
  it("defaults the local development operator to read-only", async () => {
    delete process.env.FORGEIQ_WEB_DEV_ROLE;
    const principal = await resolvePrincipal(new Request("http://localhost/api"));
    expect(principal).not.toBeNull();
    expect(principal?.role).toBe("read-only");
    expect(hasPermission(principal as Principal, "queue:read")).toBe(true);
    expect(hasPermission(principal as Principal, "queue:replay")).toBe(false);
  });

  it("requires an explicit privileged role before allowing replay", async () => {
    process.env.FORGEIQ_WEB_DEV_ROLE = "admin";
    const principal = await resolvePrincipal(new Request("http://localhost/api"));
    expect(principal?.role).toBe("admin");
    expect(hasPermission(principal as Principal, "queue:replay")).toBe(true);
    expect(hasPermission(principal as Principal, "remediation:publish")).toBe(true);
  });

  it("keeps security reviewers away from fix PR publication", async () => {
    process.env.FORGEIQ_WEB_DEV_ROLE = "security-reviewer";
    const principal = await resolvePrincipal(new Request("http://localhost/api"));
    expect(hasPermission(principal as Principal, "remediation:approve")).toBe(true);
    expect(hasPermission(principal as Principal, "remediation:publish")).toBe(false);
    expect(hasPermission(principal as Principal, "ai:configure")).toBe(false);
  });

  it("falls back to read-only for an unknown role name", async () => {
    process.env.FORGEIQ_WEB_DEV_ROLE = "superuser";
    const principal = await resolvePrincipal(new Request("http://localhost/api"));
    expect(principal?.role).toBe("read-only");
  });
});

describe("server-authoritative authorization", () => {
  it("fails closed in production because no identity provider is wired", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.FORGEIQ_WEB_DEV_ROLE = "admin";
    const principal = await resolvePrincipal(new Request("https://forgeiq.example/api"));
    expect(principal).toBeNull();
    await expect(authorize(new Request("https://forgeiq.example/api"), "queue:replay")).rejects.toMatchObject({
      code: "AUTH_NOT_CONFIGURED",
    });
  });

  it("rejects a permitted-less role with FORBIDDEN", async () => {
    delete process.env.FORGEIQ_WEB_DEV_ROLE;
    const request = new Request("http://localhost/api", { method: "POST" });
    await expect(authorize(request, "queue:replay")).rejects.toBeInstanceOf(ForgeIQServiceError);
    await expect(authorize(request, "queue:replay")).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
  });

  it("honours an explicit auth mode override that disables local dev", async () => {
    process.env.FORGEIQ_WEB_AUTH_MODE = "unconfigured";
    const principal = await resolvePrincipal(new Request("http://localhost/api"));
    expect(principal).toBeNull();
  });
});
