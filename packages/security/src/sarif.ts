import { readFile } from "node:fs/promises";
import type { ReviewSeverity } from "@forgeiq/contracts";
import { computeSecurityFindingFingerprint } from "./fingerprint.js";
import type { SecurityFinding } from "./types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function firstRecordArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/** Reads and parses a SARIF 2.1.0 document from disk. */
export async function readSarifDocument(path: string): Promise<unknown> {
  const text = await readFile(path, "utf8");
  return JSON.parse(text) as unknown;
}

function mapSarifLevel(level: unknown): ReviewSeverity {
  switch (level) {
    case "error":
      return "high";
    case "warning":
      return "medium";
    case "note":
      return "low";
    case "none":
      return "info";
    default:
      return "medium";
  }
}

function mapSecuritySeverity(value: unknown): ReviewSeverity | null {
  switch (value) {
    case "critical":
    case "high":
    case "medium":
    case "low":
      return value;
    default:
      return null;
  }
}

function decodeArtifactUri(uri: string): string {
  let decoded = uri;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    // Keep the raw URI when it is not valid percent-encoding.
  }
  if (decoded.startsWith("file://")) decoded = decoded.slice("file://".length);
  return decoded.replace(/^\.\//, "");
}

function isSecurityRule(rule: Record<string, unknown>): boolean {
  const properties = isRecord(rule.properties) ? rule.properties : {};
  const categories = properties.categories;
  if (Array.isArray(categories)) {
    return categories.some((category) => typeof category === "string" && /security|ssl|crypto/i.test(category));
  }
  return false;
}

function extractCommitSha(run: Record<string, unknown>): string | null {
  for (const provenance of firstRecordArray(run.versionControlProvenance)) {
    const revision = stringOrNull(provenance.revisionId);
    if (revision && /^(?:[0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/.test(revision)) {
      return revision.toLowerCase();
    }
  }
  return null;
}

/**
 * Normalizes a SARIF 2.1.0 document into SecurityFindings.
 *
 * Results without a resolvable ruleId are skipped — they cannot be
 * fingerprinted deterministically. Security-tagged rules map to the
 * "code-security" category; everything else maps to "code-quality".
 */
export function parseSarifFindings(
  document: unknown,
  repository: string,
  options: { now?: Date } = {}
): SecurityFinding[] {
  if (!isRecord(document) || document.version !== "2.1.0" || !Array.isArray(document.runs)) {
    throw new Error("SARIF ingestion requires a SARIF 2.1.0 document with a runs array.");
  }
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const findings: SecurityFinding[] = [];

  for (const run of document.runs.filter(isRecord)) {
    const tool = isRecord(run.tool) ? run.tool : {};
    const driver = isRecord(tool.driver) ? tool.driver : {};
    const toolName = stringOrNull(driver.name) ?? "unknown-tool";
    const provider = `sarif:${toolName}`;
    const driverRules = firstRecordArray(driver.rules);
    const rules = new Map<string, Record<string, unknown>>();
    for (const rule of driverRules) {
      const ruleId = stringOrNull(rule.id);
      if (ruleId) rules.set(ruleId, rule);
    }
    const commitSha = extractCommitSha(run);

    for (const result of firstRecordArray(run.results)) {
      const ruleIndex = typeof result.ruleIndex === "number" && Number.isSafeInteger(result.ruleIndex)
        ? result.ruleIndex
        : null;
      const indexedRuleId = ruleIndex !== null ? stringOrNull(driverRules[ruleIndex]?.id) : null;
      const ruleId = stringOrNull(result.ruleId) ?? indexedRuleId;
      const rule = ruleId ? rules.get(ruleId) : undefined;
      const ruleProperties = rule && isRecord(rule.properties) ? rule.properties : {};
      const defaultConfig = rule && isRecord(rule.defaultConfiguration) ? rule.defaultConfiguration : {};
      const level = result.level ?? defaultConfig.level;
      const securitySeverity = mapSecuritySeverity(ruleProperties["security-severity"]);
      const severity = securitySeverity ?? mapSarifLevel(level);
      const category = rule && isSecurityRule(rule) ? "code-security" : "code-quality";
      const message = isRecord(result.message) ? stringOrNull(result.message.text) : stringOrNull(result.message);
      const title = rule
        ? stringOrNull(rule.name) ?? stringOrNull(rule.shortDescription && isRecord(rule.shortDescription) ? rule.shortDescription.text : null) ?? ruleId ?? "SARIF result"
        : ruleId ?? "SARIF result";
      const description =
        message ??
        (rule
          ? stringOrNull(rule.fullDescription && isRecord(rule.fullDescription) ? rule.fullDescription.text : null) ??
            stringOrNull(rule.shortDescription && isRecord(rule.shortDescription) ? rule.shortDescription.text : null)
          : null) ??
        title;

      const location = firstRecordArray(result.locations)
        .map((loc) => (isRecord(loc) ? loc : null))
        .map((loc) => (loc && isRecord(loc.physicalLocation) ? loc.physicalLocation : null))
        .map((physical) => (physical && isRecord(physical.artifactLocation) ? physical : null))
        .find((physical): physical is Record<string, unknown> => physical !== null);
      const artifactUri = location && isRecord(location.artifactLocation)
        ? stringOrNull(location.artifactLocation.uri)
        : null;
      const region = location && isRecord(location.region) ? location.region : {};
      const startLine = typeof region.startLine === "number" && Number.isSafeInteger(region.startLine) && region.startLine > 0
        ? region.startLine
        : undefined;
      const endLine = typeof region.endLine === "number" && Number.isSafeInteger(region.endLine) && region.endLine > 0
        ? region.endLine
        : undefined;
      const fingerprintPath = artifactUri ? decodeArtifactUri(artifactUri) : undefined;
      const fingerprintRule = ruleId ?? stringOrNull(result.analysisTarget?.toString());
      if (!fingerprintRule && !fingerprintPath) continue;

      const fingerprint = computeSecurityFindingFingerprint({
        repository,
        provider,
        ...(fingerprintRule ? { ruleId: fingerprintRule } : {}),
        ...(fingerprintPath ? { path: fingerprintPath } : {}),
        ...(startLine !== undefined ? { startLine } : {})
      });

      const references = [
        ...(rule && stringOrNull(rule.helpUri) ? [stringOrNull(rule.helpUri)!] : []),
        ...(stringOrNull(driver.informationUri) ? [stringOrNull(driver.informationUri)!] : [])
      ];
      const stableKey = [fingerprintRule ?? "result", fingerprintPath ?? "", startLine ?? ""].join(":");
      findings.push({
        id: `sarif:${repository}:${stableKey}`.slice(0, 200),
        fingerprint,
        repository,
        commitSha,
        category,
        source: { provider },
        severity,
        confidence: 0.8,
        title,
        description,
        ...(fingerprintPath
          ? {
              location: {
                path: fingerprintPath,
                ...(startLine !== undefined ? { startLine } : {}),
                ...(endLine !== undefined ? { endLine } : {})
              }
            }
          : {}),
        evidence: {
          ...(fingerprintRule ? { ruleId: fingerprintRule } : {}),
          references
        },
        status: "open",
        payload: result,
        createdAt: nowIso,
        updatedAt: nowIso,
        lastSeenAt: nowIso
      });
    }
  }
  return findings;
}
