import { createHash } from "node:crypto";

export interface FindingFingerprintInput {
  /** Repository as "owner/name"; normalized to lowercase. */
  repository: string;
  /** Provider identifier, e.g. "github:dependabot". */
  provider: string;
  /** Stable provider-native alert id. Preferred dedup key when present. */
  alertId?: string;
  /** Rule id used when no alert id exists (e.g. SARIF ruleId). */
  ruleId?: string;
  path?: string;
  startLine?: number;
}

function normalizePart(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

/**
 * Computes a stable SHA-256 fingerprint for a security finding.
 *
 * The fingerprint is deterministic across syncs: it is derived only from
 * repository, provider and a provider-stable identity (alert id, or the
 * ruleId+path+line composite for providers without alert ids). Timestamps,
 * titles and descriptions are intentionally excluded so that cosmetic
 * provider changes do not fork the finding identity.
 */
export function computeSecurityFindingFingerprint(input: FindingFingerprintInput): string {
  const repository = normalizePart(input.repository);
  const provider = normalizePart(input.provider);
  if (!repository.includes("/")) throw new Error("Fingerprint repository must be in 'owner/name' form.");
  if (!provider) throw new Error("Fingerprint provider must be a non-empty string.");

  let identity: string;
  if (input.alertId !== undefined && input.alertId.trim().length > 0) {
    identity = `alert:${normalizePart(input.alertId)}`;
  } else {
    const ruleId = normalizePart(input.ruleId);
    const path = normalizePart(input.path);
    const line = Number.isSafeInteger(input.startLine) ? String(input.startLine) : "";
    if (!ruleId && !path) {
      throw new Error("Fingerprint requires an alertId, or a ruleId/path composite.");
    }
    identity = `rule:${ruleId}|${path}|${line}`;
  }

  return createHash("sha256")
    .update(`${repository}|${provider}|${identity}`, "utf8")
    .digest("hex");
}
