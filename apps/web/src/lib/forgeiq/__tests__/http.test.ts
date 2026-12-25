import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { ForgeIQServiceError } from "../errors";
import { jsonSuccess, parseJsonBody, parsePagination, routeHandler } from "../http";

describe("routeHandler error envelope", () => {
  it("maps service errors to their status and keeps the request id", async () => {
    const handler = routeHandler(async () => {
      throw new ForgeIQServiceError("FORBIDDEN", "Role 'read-only' is not permitted to perform 'queue:replay'.");
    });
    const response = await handler(
      new Request("http://localhost/api/forgeiq/operations/queue/1/replay", {
        method: "POST",
        headers: { origin: "http://localhost" }
      })
    );
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe("FORBIDDEN");
    expect(body.error.message).toContain("queue:replay");
    expect(typeof body.error.requestId).toBe("string");
  });

  it("returns a generic 500 for unexpected failures so internals do not leak", async () => {
    const handler = routeHandler(async () => {
      throw new Error("connection string postgres://user:secret@host/db exploded");
    });
    const response = await handler(new Request("http://localhost/api/forgeiq/status"));
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error.code).toBe("INTERNAL");
    expect(body.error.message).toBe("Unexpected server error.");
    expect(JSON.stringify(body)).not.toContain("secret");
  });

  it("rejects cross-origin mutations", async () => {
    const handler = routeHandler(async () => jsonSuccess({ ok: true }, {}));
    const response = await handler(
      new Request("http://localhost/api/forgeiq/operations/queue/1/replay", {
        method: "POST",
        headers: { origin: "https://evil.example" },
      })
    );
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe("FORBIDDEN");
  });

  it("allows same-origin mutations", async () => {
    const handler = routeHandler(async () => jsonSuccess({ ok: true }, {}));
    const response = await handler(
      new Request("http://localhost/api/forgeiq/operations/queue/1/replay", {
        method: "POST",
        headers: { origin: "http://localhost" },
      })
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.ok).toBe(true);
    expect(body.meta.requestId).toBeTruthy();
  });
});

describe("parsePagination", () => {
  it("computes offsets and pages", () => {
    const pagination = parsePagination(new URLSearchParams("page=3&limit=20"));
    expect(pagination.offset).toBe(40);
    expect(pagination.totalPages(41)).toBe(3);
  });

  it("rejects invalid pages and oversized limits", () => {
    expect(() => parsePagination(new URLSearchParams("page=0"))).toThrow(ForgeIQServiceError);
    expect(() => parsePagination(new URLSearchParams("limit=5000"))).toThrow(ForgeIQServiceError);
    expect(() => parsePagination(new URLSearchParams("limit=abc"))).toThrow(ForgeIQServiceError);
  });
});

describe("parseJsonBody", () => {
  const schema = z.object({ confirm: z.literal(true) });

  it("requires a JSON content type", async () => {
    const request = new Request("http://localhost/x", { method: "POST", body: "{}" });
    await expect(parseJsonBody(request, schema)).rejects.toMatchObject({ code: "INVALID_REQUEST" });
  });

  it("returns field issues for schema failures", async () => {
    const request = new Request("http://localhost/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: false }),
    });
    await expect(parseJsonBody(request, schema)).rejects.toMatchObject({
      code: "INVALID_REQUEST",
      details: { issues: expect.any(Array) },
    });
  });

  it("accepts a valid payload", async () => {
    const request = new Request("http://localhost/x", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ confirm: true })
    });
    await expect(parseJsonBody(request, schema)).resolves.toEqual({ confirm: true });
  });
});

describe("routeHandler origin and internal trust", () => {
  const ORIGINAL_INTERNAL_SECRET = process.env.FORGEIQ_INTERNAL_SECRET;
  afterEach(() => {
    if (ORIGINAL_INTERNAL_SECRET === undefined) delete process.env.FORGEIQ_INTERNAL_SECRET;
    else process.env.FORGEIQ_INTERNAL_SECRET = ORIGINAL_INTERNAL_SECRET;
  });

  const mutationHandler = routeHandler(async () => jsonSuccess({ ok: true }, {}));

  it("allows same-origin mutations", async () => {
    const response = await mutationHandler(
      new Request("http://localhost/api/forgeiq/operations/queue/1/replay", {
        method: "POST",
        headers: { origin: "http://localhost" }
      })
    );
    expect(response.status).toBe(200);
  });

  it("rejects cross-origin mutations", async () => {
    const response = await mutationHandler(
      new Request("http://localhost/api/forgeiq/operations/queue/1/replay", {
        method: "POST",
        headers: { origin: "https://evil.example" }
      })
    );
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("FORBIDDEN");
  });

  it("rejects mutations with a missing Origin header", async () => {
    const response = await mutationHandler(
      new Request("http://localhost/api/forgeiq/operations/queue/1/replay", { method: "POST" })
    );
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("FORBIDDEN");
  });

  it("rejects forged internal headers that rely on presence alone", async () => {
    delete process.env.FORGEIQ_INTERNAL_SECRET;
    const response = await mutationHandler(
      new Request("http://localhost/api/forgeiq/operations/queue/1/replay", {
        method: "POST",
        headers: { origin: "https://evil.example", "x-forgeiq-bff": "1" }
      })
    );
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("FORBIDDEN");
  });

  it("rejects invalid internal authentication", async () => {
    process.env.FORGEIQ_INTERNAL_SECRET = "correct-secret";
    const response = await mutationHandler(
      new Request("http://localhost/api/forgeiq/operations/queue/1/replay", {
        method: "POST",
        headers: { origin: "https://evil.example", authorization: "Bearer wrong-secret" }
      })
    );
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("FORBIDDEN");
  });

  it("allows trusted internal authentication even cross-origin", async () => {
    process.env.FORGEIQ_INTERNAL_SECRET = "correct-secret";
    const response = await mutationHandler(
      new Request("https://internal-forgeiq/api/forgeiq/operations/queue/1/replay", {
        method: "POST",
        headers: { origin: "https://internal-forgeiq", authorization: "Bearer correct-secret" }
      })
    );
    expect(response.status).toBe(200);
  });
});
