import { afterEach, describe, expect, it } from "vitest";
import { authorizeAdmin } from "@/lib/forgeiq/auth";

const ORIGINAL_AUTH_MODE = process.env.FORGEIQ_WEB_AUTH_MODE;
const ORIGINAL_DEV_ROLE = process.env.FORGEIQ_WEB_DEV_ROLE;

afterEach(() => {
  if (ORIGINAL_AUTH_MODE === undefined) delete process.env.FORGEIQ_WEB_AUTH_MODE;
  else process.env.FORGEIQ_WEB_AUTH_MODE = ORIGINAL_AUTH_MODE;
  if (ORIGINAL_DEV_ROLE === undefined) delete process.env.FORGEIQ_WEB_DEV_ROLE;
  else process.env.FORGEIQ_WEB_DEV_ROLE = ORIGINAL_DEV_ROLE;
});

const request = new Request("http://localhost/api/forgeiq/status");

describe("server-side authorization boundary (Phase 7)", () => {
  it("fails closed when no production identity provider is configured", async () => {
    process.env.FORGEIQ_WEB_AUTH_MODE = "unconfigured";
    delete process.env.FORGEIQ_WEB_DEV_ROLE;
    await expect(authorizeAdmin(request)).rejects.toMatchObject({
      code: "AUTH_NOT_CONFIGURED"
    });
  });

  it("rejects non-administrator roles in local development", async () => {
    delete process.env.FORGEIQ_WEB_AUTH_MODE; // local-dev
    process.env.FORGEIQ_WEB_DEV_ROLE = "read-only";
    await expect(authorizeAdmin(request)).rejects.toMatchObject({
      code: "FORBIDDEN",
      details: { role: "read-only" }
    });
  });

  it("allows owner and admin roles server-side", async () => {
    delete process.env.FORGEIQ_WEB_AUTH_MODE; // local-dev
    for (const role of ["owner", "admin"]) {
      process.env.FORGEIQ_WEB_DEV_ROLE = role;
      const principal = await authorizeAdmin(request);
      expect(principal.role).toBe(role);
      expect(principal.id).toBe("local-operator");
    }
  });

  it("rejects a developer role (browser-supplied identifiers cannot elevate role)", async () => {
    delete process.env.FORGEIQ_WEB_AUTH_MODE; // local-dev
    process.env.FORGEIQ_WEB_DEV_ROLE = "developer";
    await expect(authorizeAdmin(request)).rejects.toMatchObject({
      code: "FORBIDDEN",
      details: { role: "developer" }
    });
  });
});
