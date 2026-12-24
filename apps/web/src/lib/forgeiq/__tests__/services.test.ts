import { afterEach, describe, expect, it } from "vitest";
import { redactAuditValue } from "../audit";
import { ForgeIQServiceError } from "../errors";
import { mapQueueRow, parseQueueJobId } from "../services/operations";
import { isOpenStatus, resolveGateSeverity, severityRank, staleCutoffIso } from "../services/security";

const ORIGINAL_ENV = { ...process.env };
afterEach(() => {
  if (ORIGINAL_ENV.FORGEIQ_SECURITY_GATE_SEVERITY === undefined) delete process.env.FORGEIQ_SECURITY_GATE_SEVERITY;
  else process.env.FORGEIQ_SECURITY_GATE_SEVERITY = ORIGINAL_ENV.FORGEIQ_SECURITY_GATE_SEVERITY;
});

describe("queue row mapping", () => {
  const payload = {
    deliveryId: "delivery-1",
    event: {
      action: "opened",
      repository: { fullName: "khulnasoft-bot/forgeiq", htmlUrl: "https://github.com/khulnasoft-bot/forgeiq" },
      pullRequest: {
        number: 42,
        title: "Fix queue replay",
        htmlUrl: "https://github.com/khulnasoft-bot/forgeiq/pull/42",
        headSha: "abcdef1234567890",
        baseSha: "0987654321fedcba",
        author: "octocat",
      },
    },
  };

  it("extracts repository and pull request context from the job payload", () => {
    const job = mapQueueRow({
      id: 7,
      delivery_id: "delivery-1",
      payload,
      state: "queued",
      attempts: 2,
      available_at: new Date("2026-01-01T00:00:00Z"),
      locked_by: null,
      locked_until: null,
      last_error_code: "review_failed",
      created_at: new Date("2026-01-01T00:00:00Z"),
      updated_at: new Date("2026-01-01T00:05:00Z"),
      completed_at: null,
      dead_lettered_at: null,
    });
    expect(job).toMatchObject({
      id: "7",
      repository: "khulnasoft-bot/forgeiq",
      pullRequestNumber: 42,
      pullRequestTitle: "Fix queue replay",
      headSha: "abcdef1234567890",
      action: "opened",
      attempts: 2,
      failureCode: "review_failed",
      invalidPayload: false,
    });
  });

  it("flags expired leases and records invalid payloads without throwing", () => {
    const job = mapQueueRow(
      {
        id: "9",
        delivery_id: "delivery-9",
        payload: "not-json",
        state: "leased",
        attempts: 1,
        available_at: "2026-01-01T00:00:00Z",
        locked_by: "worker-1",
        locked_until: "2020-01-01T00:00:00Z",
        last_error_code: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      new Date("2026-01-02T00:00:00Z")
    );
    expect(job.leaseExpired).toBe(true);
    expect(job.invalidPayload).toBe(true);
    expect(job.repository).toBeNull();
  });

  it("rejects non-numeric queue job ids", () => {
    expect(parseQueueJobId("123")).toBe("123");
    expect(() => parseQueueJobId("1 OR 1=1")).toThrow(ForgeIQServiceError);
    expect(() => parseQueueJobId("0")).toThrow(ForgeIQServiceError);
  });
});

describe("audit redaction", () => {
  it("redacts secret-shaped values and sensitive keys recursively", () => {
    const redacted = redactAuditValue({
      token: "should-not-leak",
      nested: { authorization: "Bearer abc.def.ghi", note: "hello" },
      message: "failed with ghp_abcdefghijklmnopqrstuvwxyz0123456789 during publish",
      list: ["ok", "sk-abcdefghijklmnopqrstuvwx"],
    });
    const text = JSON.stringify(redacted);
    expect(text).not.toContain("should-not-leak");
    expect(text).not.toContain("abc.def.ghi");
    expect(text).not.toContain("ghp_");
    expect(text).not.toContain("sk-abc");
    expect(text).toContain("hello");
    expect(text).toContain("ok");
  });
});

describe("security finding helpers", () => {
  it("treats resolved and dismissed as closed while stale-prone states stay open", () => {
    expect(isOpenStatus("open")).toBe(true);
    expect(isOpenStatus("pr-open")).toBe(true);
    expect(isOpenStatus("dismissed")).toBe(false);
    expect(isOpenStatus("resolved")).toBe(false);
  });

  it("ranks severities from critical to info", () => {
    expect(severityRank("critical")).toBeGreaterThan(severityRank("high"));
    expect(severityRank("info")).toBe(1);
  });

  it("defaults the gate to high and honours a valid override", () => {
    delete process.env.FORGEIQ_SECURITY_GATE_SEVERITY;
    expect(resolveGateSeverity()).toBe("high");
    process.env.FORGEIQ_SECURITY_GATE_SEVERITY = "critical";
    expect(resolveGateSeverity()).toBe("critical");
    process.env.FORGEIQ_SECURITY_GATE_SEVERITY = "nonsense";
    expect(resolveGateSeverity()).toBe("high");
  });

  it("computes a stale cutoff in the past", () => {
    expect(new Date(staleCutoffIso(14)).getTime()).toBeLessThan(Date.now());
  });
});
