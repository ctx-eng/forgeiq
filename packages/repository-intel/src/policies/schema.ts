import { readFile } from "node:fs/promises";
import type {
  ArchitecturePolicy,
  ArchitecturePolicyDocument,
  ArchitecturePolicyExemption,
  ArchitecturePolicyRule,
  ReviewSeverity
} from "@forgeiq/contracts";

const SEVERITIES = new Set<ReviewSeverity>(["critical", "high", "medium", "low", "info"]);
const RULE_TYPES = new Set(["forbidden-file-import", "forbidden-package-dependency", "dependency-cycle"]);
const POLICY_ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(`Invalid architecture policy document: ${message}`);
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) fail(`${label} must be a non-empty string.`);
  return value;
}

function optionalString(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  return requireString(value, label);
}

function parseExemption(value: unknown, policyId: string, index: number): ArchitecturePolicyExemption {
  const label = `policies[${policyId}].exemptions[${index}]`;
  if (!isRecord(value)) fail(`${label} must be an object.`);
  const exemption: ArchitecturePolicyExemption = {
    actor: requireString(value.actor, `${label}.actor`),
    reason: requireString(value.reason, `${label}.reason`)
  };
  const edge = optionalString(value.edge, `${label}.edge`);
  const path = optionalString(value.path, `${label}.path`);
  if (edge !== undefined) exemption.edge = edge;
  if (path !== undefined) exemption.path = path;
  if (edge === undefined && path === undefined) {
    fail(`${label} must specify at least one of "edge" or "path" so the exemption scope is explicit.`);
  }
  const expires = optionalString(value.expires, `${label}.expires`);
  if (expires !== undefined) {
    if (Number.isNaN(Date.parse(expires))) fail(`${label}.expires must be a parseable ISO-8601 date or datetime.`);
    exemption.expires = expires;
  }
  return exemption;
}

function parseRule(value: unknown, policyId: string): ArchitecturePolicyRule {
  const label = `policies[${policyId}].rule`;
  if (!isRecord(value)) fail(`${label} must be an object.`);
  const type = requireString(value.type, `${label}.type`);
  if (!RULE_TYPES.has(type)) fail(`${label}.type must be one of: ${[...RULE_TYPES].join(", ")}.`);
  if (type === "forbidden-file-import" || type === "forbidden-package-dependency") {
    return {
      type,
      from: requireString(value.from, `${label}.from`),
      to: requireString(value.to, `${label}.to`)
    };
  }
  const rule: Extract<ArchitecturePolicyRule, { type: "dependency-cycle" }> = { type: "dependency-cycle" };
  const scope = optionalString(value.scope, `${label}.scope`);
  if (scope !== undefined) {
    if (scope !== "packages" && scope !== "files") fail(`${label}.scope must be "packages" or "files".`);
    rule.scope = scope;
  }
  const path = optionalString(value.path, `${label}.path`);
  if (path !== undefined) rule.path = path;
  return rule;
}

function parsePolicy(value: unknown, index: number): ArchitecturePolicy {
  const label = `policies[${index}]`;
  if (!isRecord(value)) fail(`${label} must be an object.`);
  const id = requireString(value.id, `${label}.id`);
  if (!POLICY_ID_PATTERN.test(id)) fail(`${label}.id may only contain letters, digits, dots, dashes and underscores.`);
  const severity = requireString(value.severity, `${label}.severity`) as ReviewSeverity;
  if (!SEVERITIES.has(severity)) fail(`${label}.severity must be one of: ${[...SEVERITIES].join(", ")}.`);
  const policy: ArchitecturePolicy = {
    id,
    severity,
    rule: parseRule(value.rule, id)
  };
  const title = optionalString(value.title, `${label}.title`);
  const description = optionalString(value.description, `${label}.description`);
  if (title !== undefined) policy.title = title;
  if (description !== undefined) policy.description = description;
  if (value.exemptions !== undefined) {
    if (!Array.isArray(value.exemptions)) fail(`${label}.exemptions must be an array.`);
    policy.exemptions = value.exemptions.map((exemption, exemptionIndex) => parseExemption(exemption, id, exemptionIndex));
  }
  return policy;
}

export function parseArchitecturePolicyDocument(value: unknown): ArchitecturePolicyDocument {
  if (!isRecord(value)) fail("the document must be a JSON object.");
  if (value.version !== 1) fail(`version must be 1, got ${JSON.stringify(value.version)}.`);
  if (!Array.isArray(value.policies)) fail("policies must be an array.");
  const policies = value.policies.map(parsePolicy);
  const seen = new Set<string>();
  for (const policy of policies) {
    if (seen.has(policy.id)) fail(`duplicate policy id "${policy.id}".`);
    seen.add(policy.id);
  }
  return { version: 1, policies };
}

export async function readArchitecturePolicyDocument(filePath: string): Promise<ArchitecturePolicyDocument> {
  const raw = await readFile(filePath, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Architecture policy file ${filePath} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  return parseArchitecturePolicyDocument(parsed);
}
