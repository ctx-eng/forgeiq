export type {
  GeneratedPatch,
  PatchFile,
  RemediationAction,
  RemediationContext,
  RemediationJob,
  RemediationPlan,
  RemediationPublication,
  RemediationState,
  ReviewReport,
  StateTransition,
  ValidationCheck,
  ValidationReport
} from "./types.js";
export { type SecurityFinding } from "./types.js";

export { canTransition, createRemediationJob, RemediationStateError, transition } from "./state-machine.js";

export { DEFAULT_REMEDIATION_POLICY, evaluateRemediationPolicy } from "./policy.js";
export type { PolicyDecision, RemediationPolicy } from "./policy.js";

export { planRemediation } from "./planner.js";
export type { PlanRemediationOptions } from "./planner.js";

export { bumpDependencyRange, deterministicDependencyBumpGenerator } from "./patcher.js";
export type { PatchGenerator } from "./patcher.js";

export { pathMatchesPattern, validatePatch } from "./validator.js";
export type { PatchValidationContext } from "./validator.js";

export { reviewRemediationPatch } from "./review.js";
export type { IndependentReviewContext } from "./review.js";

export { runRemediationPipeline, LOCKFILE_PATHS } from "./pipeline.js";
export type { RemediationExecutionCheck, RemediationLockfileRegeneration, RemediationPipelineResult, RunRemediationOptions } from "./pipeline.js";

export { loadRemediationWorkspaceFiles, runRemediationSweep } from "./sweep.js";
export type { RemediationSweepOptions, RemediationSweepResult } from "./sweep.js";

export {
  InMemoryRemediationAuditLog,
  JsonlRemediationAuditLog,
  PostgresRemediationAuditLog
} from "./audit.js";
export type { PgPoolLike as RemediationAuditPgPoolLike, RemediationAuditEvent, RemediationAuditEventInput, RemediationAuditLog } from "./audit.js";

export { buildRemediationBatchReport, jobToJson, renderRemediationBatchMarkdown } from "./report.js";
export type { RemediationBatchReport } from "./report.js";

export {
  InMemoryRemediationJobStore,
  JsonlRemediationJobStore,
  PostgresRemediationJobStore
} from "./job-store.js";
export type { RemediationJobStore, PgPoolLike } from "./job-store.js";

export { publishRemediationJob, RemediationPublishError } from "./publish.js";
export type { PublishRemediationJobOptions, PublishRemediationJobResult } from "./publish.js";

export { createAiPatchGenerator } from "./ai-patch.js";
export type { AiPatchGeneratorOptions } from "./ai-patch.js";

export { DockerSandboxExecutor, dockerAvailable } from "./sandbox.js";
export type {
  DockerSandboxOptions,
  SandboxExecutionRequest,
  SandboxExecutionResult,
  SandboxExecutor
} from "./sandbox.js";
