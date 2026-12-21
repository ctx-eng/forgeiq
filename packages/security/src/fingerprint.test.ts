import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeSecurityFindingFingerprint } from "./fingerprint.js";

describe("computeSecurityFindingFingerprint", () => {
  it("is stable for identical inputs", () => {
    const input = {
      repository: "Owner/Repo",
      provider: "github:dependabot",
      alertId: "42"
    };
    assert.equal(
      computeSecurityFindingFingerprint(input),
      computeSecurityFindingFingerprint({ ...input, repository: "owner/repo" })
    );
  });

  it("produces a 64-char hex digest", () => {
    const fingerprint = computeSecurityFindingFingerprint({
      repository: "o/r",
      provider: "github:code-scanning",
      alertId: "7"
    });
    assert.match(fingerprint, /^[0-9a-f]{64}$/);
  });

  it("changes when the alert id changes", () => {
    const base = { repository: "o/r", provider: "p" };
    assert.notEqual(
      computeSecurityFindingFingerprint({ ...base, alertId: "1" }),
      computeSecurityFindingFingerprint({ ...base, alertId: "2" })
    );
  });

  it("falls back to ruleId+path+line composite without an alert id", () => {
    const a = computeSecurityFindingFingerprint({
      repository: "o/r",
      provider: "sarif",
      ruleId: "js/sql-injection",
      path: "src/db.ts",
      startLine: 10
    });
    const b = computeSecurityFindingFingerprint({
      repository: "o/r",
      provider: "sarif",
      ruleId: "js/sql-injection",
      path: "src/db.ts",
      startLine: 11
    });
    assert.notEqual(a, b);
  });

  it("rejects missing identity and malformed repositories", () => {
    assert.throws(() =>
      computeSecurityFindingFingerprint({ repository: "o/r", provider: "p" })
    );
    assert.throws(() =>
      computeSecurityFindingFingerprint({ repository: "noslash", provider: "p", alertId: "1" })
    );
    assert.throws(() =>
      computeSecurityFindingFingerprint({ repository: "o/r", provider: "", alertId: "1" })
    );
  });
});
