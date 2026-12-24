export type NavIconName =
  | "dashboard"
  | "pull-request"
  | "reviews"
  | "repositories"
  | "intelligence"
  | "security"
  | "findings"
  | "dependencies"
  | "secrets"
  | "fix-queue"
  | "history"
  | "fix-prs"
  | "operations"
  | "metrics"
  | "ai-usage"
  | "audit"
  | "github"
  | "providers"
  | "review-policy"
  | "security-policy"
  | "organization"
  | "members";

export type NavCountKey = "openPullRequests" | "openFindings" | "pendingApprovals" | "pendingJobs";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconName;
  countKey?: NavCountKey;
  exact?: boolean;
}

export interface NavSection {
  id: string;
  label: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "overview",
    label: "Overview",
    items: [{ label: "Dashboard", href: "/app", icon: "dashboard", exact: true }],
  },
  {
    id: "code",
    label: "Code",
    items: [
      { label: "Pull Requests", href: "/app/pull-requests", icon: "pull-request", countKey: "openPullRequests" },
      { label: "Reviews", href: "/app/reviews", icon: "reviews" },
      { label: "Repositories", href: "/app/repositories", icon: "repositories" },
      { label: "Repository Intelligence", href: "/app/intelligence", icon: "intelligence" },
    ],
  },
  {
    id: "security",
    label: "Security",
    items: [
      { label: "Security Overview", href: "/app/security", icon: "security", exact: true, countKey: "openFindings" },
      { label: "Findings", href: "/app/security/findings", icon: "findings" },
      { label: "Dependencies", href: "/app/security/dependencies", icon: "dependencies" },
      { label: "Secrets", href: "/app/security/secrets", icon: "secrets" },
    ],
  },
  {
    id: "remediation",
    label: "Remediation",
    items: [
      { label: "Fix Queue", href: "/app/remediation", icon: "fix-queue", exact: true, countKey: "pendingJobs" },
      { label: "Remediation History", href: "/app/remediation/history", icon: "history" },
      { label: "Pull Requests", href: "/app/remediation/pull-requests", icon: "fix-prs" },
    ],
  },
  {
    id: "operations",
    label: "Operations",
    items: [{ label: "Operations Center", href: "/app/operations", icon: "operations" }],
  },
  {
    id: "analytics",
    label: "Analytics",
    items: [
      { label: "Engineering Metrics", href: "/app/analytics/metrics", icon: "metrics" },
      { label: "AI Usage", href: "/app/analytics/ai-usage", icon: "ai-usage" },
      { label: "Activity & Audit Logs", href: "/app/analytics/audit", icon: "audit" },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    items: [
      { label: "GitHub Integration", href: "/app/settings/github", icon: "github" },
      { label: "AI Providers", href: "/app/settings/ai", icon: "providers" },
      { label: "Review Policies", href: "/app/settings/policies/review", icon: "review-policy" },
      { label: "Security Policies", href: "/app/settings/policies/security", icon: "security-policy" },
      { label: "Organization Settings", href: "/app/settings/organization", icon: "organization" },
      { label: "Team & Members", href: "/app/settings/members", icon: "members" },
    ],
  },
];

interface RouteMeta {
  label: string;
  section: string;
}

const ROUTE_LABELS: { pattern: RegExp; meta: RouteMeta }[] = [
  { pattern: /^\/app$/, meta: { label: "Dashboard", section: "Overview" } },
  { pattern: /^\/app\/pull-requests$/, meta: { label: "Pull Requests", section: "Code" } },
  { pattern: /^\/app\/pull-requests\/[^/]+$/, meta: { label: "Review workspace", section: "Code" } },
  { pattern: /^\/app\/reviews$/, meta: { label: "Reviews", section: "Code" } },
  { pattern: /^\/app\/repositories$/, meta: { label: "Repositories", section: "Code" } },
  { pattern: /^\/app\/repositories\/[^/]+$/, meta: { label: "Repository", section: "Code" } },
  { pattern: /^\/app\/intelligence$/, meta: { label: "Repository Intelligence", section: "Code" } },
  { pattern: /^\/app\/security$/, meta: { label: "Security Overview", section: "Security" } },
  { pattern: /^\/app\/security\/findings$/, meta: { label: "Findings", section: "Security" } },
  { pattern: /^\/app\/security\/dependencies$/, meta: { label: "Dependencies", section: "Security" } },
  { pattern: /^\/app\/security\/secrets$/, meta: { label: "Secrets", section: "Security" } },
  { pattern: /^\/app\/remediation$/, meta: { label: "Fix Queue", section: "Remediation" } },
  { pattern: /^\/app\/remediation\/history$/, meta: { label: "Remediation History", section: "Remediation" } },
  { pattern: /^\/app\/remediation\/pull-requests$/, meta: { label: "Fix Pull Requests", section: "Remediation" } },
  { pattern: /^\/app\/remediation\/[^/]+$/, meta: { label: "Remediation job", section: "Remediation" } },
  { pattern: /^\/app\/analytics\/metrics$/, meta: { label: "Engineering Metrics", section: "Analytics" } },
  { pattern: /^\/app\/operations$/, meta: { label: "Operations Center", section: "Operations" } },
  { pattern: /^\/app\/analytics\/ai-usage$/, meta: { label: "AI Usage", section: "Analytics" } },
  { pattern: /^\/app\/analytics\/audit$/, meta: { label: "Activity & Audit Logs", section: "Analytics" } },
  { pattern: /^\/app\/settings$/, meta: { label: "Settings", section: "Settings" } },
  { pattern: /^\/app\/settings\/github$/, meta: { label: "GitHub Integration", section: "Settings" } },
  { pattern: /^\/app\/settings\/ai$/, meta: { label: "AI Providers", section: "Settings" } },
  { pattern: /^\/app\/settings\/policies\/review$/, meta: { label: "Review Policies", section: "Settings" } },
  { pattern: /^\/app\/settings\/policies\/review\/boundaries$/, meta: { label: "Review Policies · Boundaries", section: "Settings" } },
  { pattern: /^\/app\/settings\/policies\/security$/, meta: { label: "Security Policies", section: "Settings" } },
  { pattern: /^\/app\/settings\/organization$/, meta: { label: "Organization Settings", section: "Settings" } },
  { pattern: /^\/app\/settings\/members$/, meta: { label: "Team & Members", section: "Settings" } },
];

export function getRouteMeta(pathname: string): { section: string; label: string; isDetail: boolean } {
  for (const entry of ROUTE_LABELS) {
    if (entry.pattern.test(pathname)) {
      const isDetail = /^\/app\/(pull-requests|repositories|remediation)\/[^/]+$/.test(pathname) && !pathname.endsWith("/history") && !pathname.endsWith("/pull-requests");
      return { ...entry.meta, isDetail };
    }
  }
  return { section: "ForgeIQ", label: "Workspace", isDetail: false };
}

export const PAGE_SEARCH_ITEMS = NAV_SECTIONS.flatMap((section) =>
  section.items.map((item) => ({
    id: `page-${item.href}`,
    label: item.label,
    description: section.label,
    href: item.href,
    group: "Pages" as const,
    keywords: `${item.label} ${section.label} ${item.href}`,
  }))
);

export const ONBOARDING_HREF = "/onboarding";
