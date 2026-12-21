import type { RemediationPolicy } from "./policy.js";
import { DEFAULT_REMEDIATION_POLICY } from "./policy.js";
import { LOCKFILE_PATHS, type GeneratedPatch, type PatchFile, type ValidationCheck, type ValidationReport } from "./types.js";

const LOCKFILE_SET = new Set<string>(LOCKFILE_PATHS);

/** Minimal glob matcher supporting "**", "*", and literal segments. */
export function pathMatchesPattern(filePath: string, pattern: string): boolean {
  const regex = new RegExp(
    "^" +
      pattern
        .split("/")
        .map((segment) =>
          segment === "**"
            ? ".*"
            : segment.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*")
        )
        .join("/") +
      "$"
  );
  return regex.test(filePath) || regex.test(filePath.replace(/^\.\//, ""));
}

export interface PatchValidationContext {
  policy?: RemediationPolicy;
  /** Repo-relative path → original file content (for change-scope checks). */
  baseFiles?: Record<string, string>;
  now?: Date;
}

function check(name: string, passed: boolean, detail: string): ValidationCheck {
  return { name, passed, detail };
}

/**
 * Deterministic patch validation. Runs without executing repository code:
 * path allowlists, size limits, manifest parseability, and (when base
 * content is supplied) dependency-scope verification.
 */
export function validatePatch(
  patch: GeneratedPatch,
  context: PatchValidationContext = {}
): ValidationReport {
  const policy = context.policy ?? DEFAULT_REMEDIATION_POLICY;
  const checks: ValidationCheck[] = [];
  const files = patch.files;

  checks.push(check(
    "non-empty",
    files.length > 0,
    files.length > 0 ? `${files.length} file(s) changed` : "patch contains no files"
  ));

  // Lockfiles are exempt from the per-file byte cap (they are legitimately
  // large) but still count toward the file-count limit.
  const oversized = files.filter(
    (f) => !LOCKFILE_SET.has(f.path) && f.content.length > policy.maxPatchBytes
  );
  checks.push(check(
    "size-limit",
    oversized.length === 0 && files.length <= policy.maxPatchFiles,
    `${files.length} files, max ${policy.maxPatchFiles}; largest ${Math.max(0, ...files.map((f) => f.content.length))} bytes`
  ));

  const disallowed = files.filter(
    (f) => !policy.allowedPathPatterns.some((pattern) => pathMatchesPattern(f.path, pattern))
  );
  checks.push(check(
    "path-allowlist",
    disallowed.length === 0,
    disallowed.length === 0
      ? "all paths within allowed patterns"
      : `disallowed paths: ${disallowed.map((f) => f.path).join(", ")}`
  ));

  const unparseable = files.filter((f) => {
    if (!f.path.endsWith("package.json")) return false;
    try {
      JSON.parse(f.content);
      return false;
    } catch {
      return true;
    }
  });
  checks.push(check(
    "manifest-parseable",
    unparseable.length === 0,
    unparseable.length === 0 ? "all package.json files parse" : `invalid JSON: ${unparseable.map((f) => f.path).join(", ")}`
  ));

  if (context.baseFiles && patch.plan.action === "dependency-bump") {
    const scopeViolations = verifyDependencyScope(patch, context.baseFiles);
    checks.push(check(
      "dependency-scope",
      scopeViolations.length === 0,
      scopeViolations.length === 0
        ? "only the target dependency range changed"
        : `unexpected manifest changes: ${scopeViolations.join("; ")}`
    ));
  }

  const passed = checks.every((c) => c.passed);
  return {
    passed,
    checks,
    ranAt: (context.now ?? new Date()).toISOString()
  };
}

const DEP_SECTIONS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const;

function dependencyMap(manifest: Record<string, unknown>): Map<string, string> {
  const map = new Map<string, string>();
  for (const section of DEP_SECTIONS) {
    const deps = manifest[section];
    if (deps && typeof deps === "object" && !Array.isArray(deps)) {
      for (const [name, range] of Object.entries(deps)) {
        if (typeof range === "string") map.set(name, range);
      }
    }
  }
  return map;
}

/** True when a manifest range resolves to exactly the expected version,
 * allowing a preserved range operator prefix (^, ~, >=, ...) as produced by
 * the dependency-bump generator. */
function rangeMatchesVersion(range: string, version: string): boolean {
  if (range === version) return true;
  const prefixMatch = /^([~^]|>=|<=|>|<|=)?\s*v?\d/.exec(range);
  return prefixMatch !== null && range === `${prefixMatch[1] ?? ""}${version}`;
}

function verifyDependencyScope(patch: GeneratedPatch, baseFiles: Record<string, string>): string[] {
  const violations: string[] = [];
  const expectedName = patch.metadata?.dependencyName;
  const expectedVersion = patch.metadata?.toVersion;
  if (!expectedName || !expectedVersion) {
    return ["dependency-bump patch is missing dependencyName/toVersion metadata"];
  }
  for (const file of patch.files as PatchFile[]) {
    // Only manifests participate in dependency-scope verification; lockfiles
    // and other regenerated files are covered by the path allowlist instead.
    if (!file.path.endsWith("package.json")) continue;
    const base = baseFiles[file.path];
    if (base === undefined) {
      violations.push(`${file.path}: new file not present in base`);
      continue;
    }
    let before: Record<string, unknown>;
    let after: Record<string, unknown>;
    try {
      before = JSON.parse(base) as Record<string, unknown>;
      after = JSON.parse(file.content) as Record<string, unknown>;
    } catch {
      violations.push(`${file.path}: unparseable manifest`);
      continue;
    }
    const beforeDeps = dependencyMap(before);
    const afterDeps = dependencyMap(after);
    for (const [name, range] of afterDeps) {
      if (beforeDeps.get(name) === range) continue;
      if (name !== expectedName) {
        violations.push(`${file.path}: unexpected dependency '${name}' changed`);
      } else if (!rangeMatchesVersion(range, expectedVersion)) {
        violations.push(`${file.path}: '${name}' bumped to '${range}', expected '${expectedVersion}'`);
      }
    }
    for (const name of beforeDeps.keys()) {
      if (!afterDeps.has(name)) violations.push(`${file.path}: dependency '${name}' removed`);
    }
  }
  return violations;
}
