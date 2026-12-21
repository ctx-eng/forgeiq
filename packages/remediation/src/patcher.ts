import type { SecurityFinding } from "@forgeiq/security";
import type { GeneratedPatch, PatchFile, RemediationPlan } from "./types.js";

/**
 * Patch generation interface. Implementations must be deterministic or
 * traceable to a recorded model invocation; AI providers plug in here and
 * their output is always treated as untrusted until validated.
 */
export interface PatchGenerator {
  readonly name: string;
  generate(input: {
    plan: RemediationPlan;
    finding: SecurityFinding;
    /** Repo-relative path → current file content for target paths. */
    files: Record<string, string>;
    baseCommitSha: string | null;
  }): Promise<GeneratedPatch>;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const DEPENDENCY_SECTIONS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const;

/**
 * Rewrites the version range of a single dependency inside package.json
 * text, preserving all other formatting. Returns null when the dependency
 * is not declared or the range cannot be located unambiguously.
 */
export function bumpDependencyRange(
  manifestText: string,
  packageName: string,
  newRange: string
): string | null {
  // Locate each dependency section and find "name": "range" within it.
  for (const section of DEPENDENCY_SECTIONS) {
    const sectionMatch = new RegExp(`"${escapeRegExp(section)}"\\s*:\\s*\\{`).exec(manifestText);
    if (!sectionMatch) continue;
    const sectionStart = sectionMatch.index + sectionMatch[0].length;
    // Find the matching closing brace of this section object.
    let depth = 1;
    let sectionEnd = sectionStart;
    while (sectionEnd < manifestText.length && depth > 0) {
      const ch = manifestText[sectionEnd];
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      sectionEnd += 1;
    }
    const body = manifestText.slice(sectionStart, sectionEnd - 1);
    const entryPattern = new RegExp(
      `("${escapeRegExp(packageName)}"\\s*:\\s*")((?:[^"\\\\]|\\\\.)*)(")`,
      "g"
    );
    const matches = [...body.matchAll(entryPattern)];
    if (matches.length !== 1) continue; // absent or ambiguous — try next section
    const match = matches[0]!;
    const oldRange = match[2]!;
    // Preserve a leading range operator (^, ~, >=, etc.) when the old range is
    // semver-like; otherwise pin the exact fixed version.
    const prefixMatch = /^([~^]|>=|<=|>|<|=)?\s*v?\d/.exec(oldRange);
    const replacement = prefixMatch ? `${prefixMatch[1] ?? ""}${newRange}` : newRange;
    const absoluteStart = sectionStart + match.index! + match[1]!.length;
    const absoluteEnd = absoluteStart + oldRange.length;
    return manifestText.slice(0, absoluteStart) + replacement + manifestText.slice(absoluteEnd);
  }
  return null;
}

/**
 * Deterministic patch generator for dependency findings: bumps the affected
 * package to the advisory fixed version inside every manifest that declares
 * it. No model calls, fully reproducible.
 */
export const deterministicDependencyBumpGenerator: PatchGenerator & {
  packageNameFor(finding: SecurityFinding): string | null;
} = {
  name: "deterministic:dependency-bump",
  packageNameFor(finding: SecurityFinding): string | null {
    // Dependabot findings carry the package name in payload.dependency.package.name;
    // fall back to parsing the title is avoided — require structured evidence.
    const payload = finding.payload;
    if (payload && typeof payload === "object") {
      const dependency = (payload as Record<string, unknown>).dependency;
      if (dependency && typeof dependency === "object") {
        const pkg = (dependency as Record<string, unknown>).package;
        if (pkg && typeof pkg === "object") {
          const name = (pkg as Record<string, unknown>).name;
          if (typeof name === "string" && name.length > 0) return name;
        }
      }
    }
    return null;
  },
  async generate(input): Promise<GeneratedPatch> {
    const { plan, finding, files, baseCommitSha } = input;
    if (plan.action !== "dependency-bump") {
      throw new Error(`dependency-bump generator cannot handle action '${plan.action}'.`);
    }
    const fixedVersion = finding.evidence.fixedVersion;
    if (!fixedVersion) {
      throw new Error("Dependency finding has no fixedVersion; cannot generate a bump patch.");
    }
    const packageName = this.packageNameFor(finding);
    if (!packageName) {
      throw new Error("Could not determine the affected package name from finding evidence.");
    }
    const patchFiles: PatchFile[] = [];
    for (const [filePath, content] of Object.entries(files)) {
      if (!filePath.endsWith("package.json")) continue;
      const updated = bumpDependencyRange(content, packageName, fixedVersion);
      if (updated !== null && updated !== content) {
        patchFiles.push({ path: filePath, content: updated });
      }
    }
    if (patchFiles.length === 0) {
      throw new Error(`Package '${packageName}' not found in any supplied manifest.`);
    }
    return {
      plan,
      files: patchFiles,
      generator: this.name,
      baseCommitSha,
      metadata: { dependencyName: packageName, toVersion: fixedVersion }
    };
  }
};
