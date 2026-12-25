export type PlatformAuthMode = "local-dev" | "unconfigured";

export interface PlatformConfig {
  /** PostgreSQL connection string is present (server-only value is never returned). */
  databaseConfigured: boolean;
  /** True only for non-production previews/local development with the explicit local-dev auth adapter. */
  authMode: PlatformAuthMode;
  /** AI review is opt-in; enabling it must never happen implicitly by connecting GitHub. */
  aiReviewOptIn: boolean;
  aiProviderConfigured: boolean;
  aiProvider: string | null;
  aiModel: string | null;
  githubAppConfigured: boolean;
  githubPublishTokenConfigured: boolean;
  apiBaseUrl: string | null;
}

function hasEnv(name: string): boolean {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0;
}

export function getPostgresUrl(): string | null {
  const url = process.env.FORGEIQ_POSTGRES_URL || process.env.DATABASE_URL;
  return url && url.trim().length > 0 ? url.trim() : null;
}

export function isDatabaseConfigured(): boolean {
  return getPostgresUrl() !== null;
}

/**
 * Identity provider integration is not part of the ForgeIQ engine yet, so the
 * only available adapter is an explicit local-development identity. Production
 * deployments fail closed until a real identity provider is wired in
 * (`resolveIdentityProviderPrincipal` in auth.ts).
 */
export function resolveAuthMode(): PlatformAuthMode {
  if (process.env.NODE_ENV === "production") return "unconfigured";
  return (process.env.FORGEIQ_WEB_AUTH_MODE ?? "local-dev") === "local-dev" ? "local-dev" : "unconfigured";
}

export function getPlatformConfig(): PlatformConfig {
  const aiProvider = process.env.FORGEIQ_AI_PROVIDER?.trim() || null;
  const aiModel = process.env.FORGEIQ_AI_MODEL?.trim() || null;
  return {
    databaseConfigured: isDatabaseConfigured(),
    authMode: resolveAuthMode(),
    aiReviewOptIn: process.env.FORGEIQ_AI_REVIEW_OPT_IN === "true",
    aiProviderConfigured: hasEnv("OPENAI_API_KEY") || hasEnv("ANTHROPIC_API_KEY") || hasEnv("GEMINI_API_KEY") || hasEnv("FORGEIQ_AI_API_KEY"),
    aiProvider,
    aiModel,
    githubAppConfigured:
      hasEnv("FORGEIQ_GITHUB_APP_ID") && (hasEnv("FORGEIQ_GITHUB_APP_PRIVATE_KEY") || hasEnv("FORGEIQ_GITHUB_APP_PRIVATE_KEY_FILE")),
    githubPublishTokenConfigured: hasEnv("FORGEIQ_GITHUB_PUBLISH_TOKEN"),
    apiBaseUrl: process.env.FORGEIQ_API_URL?.trim() || null,
  };
}
