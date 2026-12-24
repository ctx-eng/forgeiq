import { demoForgeIQApi } from "./demo/client";
import type {
  AiProviderSettings,
  AiUsageOverview,
  AssistantRequest,
  AssistantResponse,
  AuditEvent,
  DashboardData,
  EngineeringMetrics,
  GitHubIntegrationStatus,
  NotificationItem,
  OnboardingOptions,
  Organization,
  PRReviewDetail,
  PullRequest,
  Repository,
  ReviewPolicySettings,
  ReviewRunSummary,
  SearchItem,
  SecurityFindingRecord,
  SecurityOverview,
  SecurityPolicySettings,
  TeamInvitation,
  TeamMember,
  RemediationJobRecord,
} from "./types";

/**
 * Service boundary for the ForgeIQ web application.
 *
 * The UI only talks to this interface. `demoForgeIQApi` serves a typed,
 * deterministic fixture set so every screen is explorable without a backend.
 * A production adapter should implement the same methods against the ForgeIQ
 * services (see README.md in this directory for the required contracts).
 */
export interface ForgeIQApi {
  readonly mode: "demo" | "backend";
  isDemo(): boolean;

  getOrganizations(): Promise<Organization[]>;
  getRepositories(): Promise<Repository[]>;
  getRepository(id: string): Promise<Repository | null>;

  listPullRequests(): Promise<PullRequest[]>;
  getPullRequestReview(id: string): Promise<PRReviewDetail | null>;
  listReviewRuns(): Promise<ReviewRunSummary[]>;

  listSecurityFindings(): Promise<SecurityFindingRecord[]>;
  getSecurityFinding(id: string): Promise<SecurityFindingRecord | null>;
  getSecurityOverview(): Promise<SecurityOverview>;

  listRemediationJobs(): Promise<RemediationJobRecord[]>;
  getRemediationJob(id: string): Promise<RemediationJobRecord | null>;

  getDashboard(): Promise<DashboardData>;
  getEngineeringMetrics(): Promise<EngineeringMetrics>;
  getAiUsage(): Promise<AiUsageOverview>;
  listAuditEvents(): Promise<AuditEvent[]>;

  getAiProviderSettings(): Promise<AiProviderSettings>;
  getReviewPolicy(): Promise<ReviewPolicySettings>;
  getSecurityPolicy(): Promise<SecurityPolicySettings>;
  getGitHubIntegration(): Promise<GitHubIntegrationStatus>;
  getTeamMembers(): Promise<TeamMember[]>;
  listTeamInvitations(): Promise<TeamInvitation[]>;
  getNotifications(): Promise<NotificationItem[]>;
  getOnboardingOptions(): Promise<OnboardingOptions>;
  getSearchIndex(): Promise<SearchItem[]>;

  answerAssistant(request: AssistantRequest): Promise<AssistantResponse>;
}

export type ForgeIQApiMode = ForgeIQApi["mode"];

/**
 * Resolves the active API adapter. The ForgeIQ backend does not expose a
 * browser-facing API yet, so the demo adapter is the only implementation.
 * When backend endpoints are added, select a real adapter here based on
 * server-only configuration (never a client-provided flag).
 */
export function getForgeIQApi(): ForgeIQApi {
  return demoForgeIQApi;
}

export function isDemoMode(): boolean {
  return getForgeIQApi().isDemo();
}

export function getReadOnlyBackendConfig(): { apiUrl: string | null } {
  return { apiUrl: process.env.FORGEIQ_API_URL ?? null };
}
