import { createHash } from "node:crypto";
import type {
  ArchitecturePolicy,
  ArchitecturePolicyDocument,
  ArchitecturePolicyEvaluation,
  ArchitecturePolicyExemption,
  PolicySuppression,
  PolicyViolation,
  RepositoryIndex,
  ReviewSeverity
} from "@forgeiq/contracts";
import { globMatch } from "./glob.js";
import { PostgresFindingsStore, JsonlFindingsStore, type FindingsStore, type StoredFinding } from "../findings-store.js";

const SEVERITY_ORDER: ReviewSeverity[] = ["info", "low", "medium", "high", "critical"];

function fingerprintFor(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16);
}

interface EdgeViolation {
  policyId: string;
  ruleType: PolicyViolation["ruleType"];
  severity: ReviewSeverity;
  title: string;
  message: string;
  recommendation: string;
  path: string;
  counterparty: string;
  edgeKey: string;
  fingerprintParts: string[];
}

function violationFromEdge(candidate: EdgeViolation): PolicyViolation {
  const fingerprint = fingerprintFor(candidate.fingerprintParts);
  return {
    id: `policy_${fingerprint}`,
    fingerprint,
    policyId: candidate.policyId,
    ruleType: candidate.ruleType,
    title: candidate.title,
    message: candidate.message,
    severity: candidate.severity,
    path: candidate.path,
    evidence: candidate.edgeKey,
    recommendation: candidate.recommendation
  };
}

function exemptionMatches(
  exemption: ArchitecturePolicyExemption,
  violation: { path: string; counterparty: string; edgeKey: string }
): boolean {
  if (exemption.edge !== undefined && exemption.edge !== violation.edgeKey) return false;
  if (exemption.path !== undefined
    && !globMatch(exemption.path, violation.path)
    && !globMatch(exemption.path, violation.counterparty)) return false;
  return true;
}

function collectEdgeViolations(
  index: RepositoryIndex,
  policy: ArchitecturePolicy,
  edges: Array<{ from: string; to: string }>,
  ruleType: "forbidden-file-import" | "forbidden-package-dependency",
  fromPattern: string,
  toPattern: string
): EdgeViolation[] {
  const violations: EdgeViolation[] = [];
  for (const edge of edges) {
    if (!globMatch(fromPattern, edge.from) || !globMatch(toPattern, edge.to)) continue;
    violations.push({
      policyId: policy.id,
      ruleType,
      severity: policy.severity,
      title: policy.title ?? `${ruleType === "forbidden-file-import" ? "Forbidden import" : "Forbidden package dependency"} in "${policy.id}"`,
      message: policy.description
        ?? `${edge.from} -> ${edge.to} matches the forbidden ${ruleType === "forbidden-file-import" ? "import" : "dependency"} pattern of policy "${policy.id}".`,
      recommendation: "Remove the dependency edge or narrow the policy pattern. If the edge is intentional, add an exemption with actor, reason and optional expiry.",
      path: edge.from,
      counterparty: edge.to,
      edgeKey: `${edge.from}->${edge.to}`,
      fingerprintParts: [ruleType, policy.id, edge.from, edge.to]
    });
  }
  return violations;
}

/** Tarjan's algorithm; returns strongly connected components in deterministic order. */
function stronglyConnectedComponents(nodes: string[], edges: Map<string, string[]>): string[][] {
  const indexByNode = new Map<string, number>();
  const lowLink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const components: string[][] = [];
  let nextIndex = 0;

  function strongConnect(node: string): void {
    indexByNode.set(node, nextIndex);
    lowLink.set(node, nextIndex);
    nextIndex += 1;
    stack.push(node);
    onStack.add(node);

    for (const target of edges.get(node) ?? []) {
      if (!indexByNode.has(target)) {
        strongConnect(target);
        lowLink.set(node, Math.min(lowLink.get(node) ?? 0, lowLink.get(target) ?? 0));
      } else if (onStack.has(target)) {
        lowLink.set(node, Math.min(lowLink.get(node) ?? 0, indexByNode.get(target) ?? 0));
      }
    }

    if (lowLink.get(node) === indexByNode.get(node)) {
      const component: string[] = [];
      let member: string | undefined;
      do {
        member = stack.pop();
        if (member === undefined) break;
        onStack.delete(member);
        component.push(member);
      } while (member !== node);
      components.push(component.sort());
    }
  }

  for (const node of [...nodes].sort()) {
    if (!indexByNode.has(node)) strongConnect(node);
  }
  return components.sort((a, b) => a.join(",").localeCompare(b.join(",")));
}

/** Finds one concrete cycle inside an SCC for readable evidence. */
function findCycleInComponent(component: string[], edges: Map<string, string[]>): string[] | null {
  const members = new Set(component);
  const sorted = [...component].sort();
  for (const start of sorted) {
    const path: string[] = [];
    const visited = new Set<string>();
    let current: string | undefined = start;
    while (current !== undefined && members.has(current) && !visited.has(current)) {
      visited.add(current);
      path.push(current);
      current = (edges.get(current) ?? []).filter((target) => members.has(target)).sort()[0];
    }
    if (current !== undefined && members.has(current) && path.includes(current)) {
      return [...path.slice(path.indexOf(current)), current];
    }
  }
  return null;
}

function cycleViolations(
  policy: ArchitecturePolicy,
  nodes: string[],
  edges: Map<string, string[]>
): EdgeViolation[] {
  const components = stronglyConnectedComponents(nodes, edges);
  const violations: EdgeViolation[] = [];
  for (const component of components) {
    const selfLoop = component.length === 1 && (edges.get(component[0] ?? "") ?? []).includes(component[0] ?? "");
    if (component.length < 2 && !selfLoop) continue;
    const cycle = findCycleInComponent(component, edges) ?? [...component, component[0] ?? ""];
    const edgeKey = cycle.join(" -> ");
    violations.push({
      policyId: policy.id,
      ruleType: "dependency-cycle",
      severity: policy.severity,
      title: policy.title ?? `Dependency cycle in "${policy.id}"`,
      message: policy.description
        ?? `A dependency cycle was detected involving: ${component.join(", ")}.`,
      recommendation: "Break the cycle by extracting shared code or inverting the dependency direction. If the cycle is intentional, add an exemption with actor, reason and optional expiry.",
      path: component[0] ?? "",
      counterparty: "",
      edgeKey,
      fingerprintParts: ["dependency-cycle", policy.id, ...component]
    });
  }
  return violations;
}

function evaluatePolicy(index: RepositoryIndex, policy: ArchitecturePolicy, now: number): {
  violations: PolicyViolation[];
  suppressed: PolicySuppression[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const candidates: EdgeViolation[] = [];
  const rule = policy.rule;

  if (rule.type === "forbidden-file-import") {
    candidates.push(...collectEdgeViolations(index, policy, index.dependencyEdges, "forbidden-file-import", rule.from, rule.to));
  } else if (rule.type === "forbidden-package-dependency") {
    candidates.push(...collectEdgeViolations(index, policy, index.packageEdges, "forbidden-package-dependency", rule.from, rule.to));
  } else {
    const scope = rule.scope ?? "packages";
    if (scope === "packages") {
      const nodes = new Set<string>();
      const edges = new Map<string, string[]>();
      for (const edge of index.packageEdges) {
        nodes.add(edge.from);
        nodes.add(edge.to);
        edges.set(edge.from, [...(edges.get(edge.from) ?? []), edge.to]);
      }
      candidates.push(...cycleViolations(policy, [...nodes], edges));
    } else {
      const allowed = rule.path ? (value: string) => globMatch(rule.path ?? "", value) : () => true;
      const nodes = new Set(index.files.map((file) => file.path).filter(allowed));
      const edges = new Map<string, string[]>();
      for (const edge of index.dependencyEdges) {
        if (!nodes.has(edge.from) || !nodes.has(edge.to)) continue;
        edges.set(edge.from, [...(edges.get(edge.from) ?? []), edge.to]);
      }
      candidates.push(...cycleViolations(policy, [...nodes], edges));
    }
  }

  const violations: PolicyViolation[] = [];
  const suppressed: PolicySuppression[] = [];
  const seenFingerprints = new Set<string>();

  for (const candidate of candidates) {
    const violation = violationFromEdge(candidate);
    if (seenFingerprints.has(violation.fingerprint)) continue;
    seenFingerprints.add(violation.fingerprint);

    const exemption = (policy.exemptions ?? []).find((item) => {
      const expiresAt = item.expires === undefined ? null : Date.parse(item.expires);
      if (expiresAt !== null && expiresAt <= now) {
        warnings.push(`Exemption on policy "${policy.id}" for ${candidate.edgeKey} expired at ${item.expires}; the violation is reported again.`);
        return false;
      }
      return exemptionMatches(item, { path: candidate.path, counterparty: candidate.counterparty, edgeKey: candidate.edgeKey });
    });

    if (exemption) {
      suppressed.push({
        policyId: policy.id,
        fingerprint: violation.fingerprint,
        actor: exemption.actor,
        reason: exemption.reason,
        expires: exemption.expires ?? null
      });
      continue;
    }
    violations.push(violation);
  }

  violations.sort((a, b) => a.policyId.localeCompare(b.policyId)
    || SEVERITY_ORDER.indexOf(b.severity) - SEVERITY_ORDER.indexOf(a.severity)
    || a.evidence.localeCompare(b.evidence));
  return { violations, suppressed, warnings };
}

export interface EvaluatePoliciesOptions {
  /** Optional findings store for persisting lifecycle states. If omitted, persistence is skipped. */
  store?: FindingsStore;
  /** Epoch ms snapshot for "now". Defaults to Date.now(). */
  now?: number;
  /** Paths that were scanned in this evaluation. Used to distinguish "fixed" from "unscanned". */
  scannedPaths?: string[];
}

/** Accepts either EvaluatePoliciesOptions or a raw now number for backward compatibility. */
type EvaluatePoliciesArg = EvaluatePoliciesOptions | number;

export async function evaluateArchitecturePolicies(
  index: RepositoryIndex,
  document: ArchitecturePolicyDocument,
  arg: EvaluatePoliciesArg = {}
): Promise<ArchitecturePolicyEvaluation> {
  let store: FindingsStore | undefined;
  let now: number;
  let scannedPaths: string[] | undefined;

  if (typeof arg === "number") {
    now = arg;
  } else {
    store = arg.store;
    now = arg.now ?? Date.now();
    scannedPaths = arg.scannedPaths;
  }
  const violations: PolicyViolation[] = [];
  const suppressed: PolicySuppression[] = [];
  const warnings: string[] = [];

  for (const policy of document.policies) {
    const result = evaluatePolicy(index, policy, now);
    violations.push(...result.violations);
    suppressed.push(...result.suppressed);
    warnings.push(...result.warnings);

    // Persist findings if a store is provided
    if (store) {
      for (const violation of result.violations) {
        await store.insert({
          id: `finding_${violation.fingerprint}`,
          fingerprint: violation.fingerprint,
          policyId: violation.policyId,
          ruleType: violation.ruleType,
          severity: violation.severity,
          status: "open",
          evidence: violation.evidence,
          path: violation.path,
        });
      }
      for (const sup of result.suppressed) {
        const suppressionRecord: Omit<StoredFinding, "lastSeen" | "createdAt"> = {
          id: `suppression_${sup.fingerprint}`,
          fingerprint: sup.fingerprint,
          policyId: sup.policyId,
          ruleType: "suppressed",
          severity: "info",
          status: "open",
          evidence: sup.fingerprint,
        };
        if (sup.expires) suppressionRecord.expires = sup.expires;
        await store.insert(suppressionRecord);
      }
    }
  }

  // Reconcile stored findings against current evaluation results.
  // This distinguishes "fixed" (scanned, no longer violating) from
  // "unscanned" (not scanned, can't determine if fixed).
  if (store && scannedPaths) {
    const scannedPathSet = new Set(scannedPaths);
    const currentViolationFingerprints = new Set(violations.map((v) => v.fingerprint));

    // Find previously open findings across all policies.
    const allOpenFindings: StoredFinding[] = [];
    for (const policy of document.policies) {
      const policyFindings = await store.findByPolicyAndStatus(policy.id, "open");
      allOpenFindings.push(...policyFindings);
    }

    for (const finding of allOpenFindings) {
      if (currentViolationFingerprints.has(finding.fingerprint)) continue; // still violating

      // The violation is no longer present. Determine if it's truly fixed
      // or just unscanned based on coverage signal.
      if (finding.path && scannedPathSet.has(finding.path)) {
        await store.updateStatus(finding.fingerprint, {
          status: "fixed",
          actor: "system",
          resolvedAt: now,
        });
      }
      // If path is not in scannedPaths, leave as "open" — we can't distinguish
      // fixed from unscanned without coverage evidence.
    }

    // Findings that were fixed/regressed but now reappear → regressed
    for (const policy of document.policies) {
      const regressedCandidates = await store.findByPolicyAndStatus(policy.id, "fixed");
      const regressedCandidates2 = await store.findByPolicyAndStatus(policy.id, "regressed");
      const candidates = [...regressedCandidates, ...regressedCandidates2];
      for (const finding of candidates) {
        if (currentViolationFingerprints.has(finding.fingerprint)) {
          await store.updateStatus(finding.fingerprint, {
            status: "regressed",
            actor: "system",
          });
        }
      }
    }
  }

  return {
    evaluatedPolicies: document.policies.length,
    violations,
    suppressed,
    warnings: [...new Set(warnings)]
  };
}
