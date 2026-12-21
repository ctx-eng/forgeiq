/** GitHub App Manifest flow — https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest */

export interface AppManifestOptions {
  /** Suggested app name prefix; GitHub requires global uniqueness. */
  namePrefix?: string;
  /** Public URL of this setup server (used for redirect + webhook defaults). */
  publicUrl: string;
  /** Webhook endpoint the app should call. Defaults to <publicUrl>/webhooks/github. */
  webhookUrl?: string;
  /** Human-readable description shown on the GitHub App page. */
  description?: string;
}

export interface GitHubAppManifest {
  name: string;
  url: string;
  hook_attributes: { url: string; active: boolean };
  redirect_url: string;
  public: boolean;
  default_permissions: Record<string, "read" | "write">;
  default_events: string[];
  description?: string;
}

/** ForgeIQ's default permission set: review + security sync + fix-PR publishing. */
export const FORGEIQ_DEFAULT_PERMISSIONS: Record<string, "read" | "write"> = {
  contents: "write",
  pull_requests: "write",
  checks: "write",
  metadata: "read",
  // GitHub App permission slugs (verified against docs.github.com permissions list):
  // vulnerability_alerts covers Dependabot alerts; security_events is NOT a
  // valid app permission — code scanning uses code_scanning_alerts.
  vulnerability_alerts: "read",
  code_scanning_alerts: "read",
  secret_scanning_alerts: "read"
};

export const FORGEIQ_DEFAULT_EVENTS = ["pull_request", "push"];

export function buildAppManifest(options: AppManifestOptions): GitHubAppManifest {
  const publicUrl = options.publicUrl.replace(/\/+$/, "");
  const manifest: GitHubAppManifest = {
    name: `${options.namePrefix ?? "forgeiq-app"}-${Date.now().toString(36)}`,
    url: publicUrl,
    hook_attributes: {
      url: options.webhookUrl ?? `${publicUrl}/webhooks/github`,
      active: true
    },
    redirect_url: `${publicUrl}/callback`,
    public: false,
    default_permissions: { ...FORGEIQ_DEFAULT_PERMISSIONS },
    default_events: [...FORGEIQ_DEFAULT_EVENTS],
    ...(options.description ? { description: options.description } : {})
  };
  return manifest;
}

export interface ManifestConversionResult {
  id: number;
  slug: string;
  name: string;
  client_id: string;
  client_secret: string;
  pem: string;
  webhook_secret: string;
  html_url?: string;
}

export interface ExchangeManifestCodeOptions {
  code: string;
  /** Client credentials of the "wizard" GitHub App hosting this flow. */
  clientId: string;
  clientSecret: string;
  apiBaseUrl?: string;
  fetch?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`GitHub manifest conversion response is missing ${field}.`);
  }
  return value;
}

/**
 * Exchanges the temporary `code` from the manifest redirect for the new app's
 * credentials. Authenticated with HTTP Basic client_id:client_secret of the
 * GitHub App hosting this wizard (same model as Probot's setup flow).
 */
export async function exchangeManifestCode(
  options: ExchangeManifestCodeOptions
): Promise<ManifestConversionResult> {
  if (!options.code.trim()) throw new Error("Missing manifest conversion code.");
  if (!options.clientId.trim() || !options.clientSecret.trim()) {
    throw new Error(
      "SETUP_GITHUB_CLIENT_ID and SETUP_GITHUB_CLIENT_SECRET are required — create a GitHub App for this wizard first (see docs/GITHUB-APP-SETUP.md §1)."
    );
  }
  const apiBase = (options.apiBaseUrl ?? "https://api.github.com").replace(/\/+$/, "");
  const fetchImpl = options.fetch ?? fetch;
  const credentials = Buffer.from(`${options.clientId}:${options.clientSecret}`).toString("base64");
  const response = await fetchImpl(`${apiBase}/app-manifests/${encodeURIComponent(options.code)}/conversions`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Basic ${credentials}`,
      "X-GitHub-Api-Version": "2022-11-28"
    }
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`GitHub manifest conversion failed (${response.status})${detail ? `: ${detail.slice(0, 300)}` : ""}`);
  }
  const data: unknown = await response.json();
  if (!isRecord(data)) throw new Error("GitHub manifest conversion returned an invalid response.");
  return {
    id: typeof data.id === "number" ? data.id : Number(requiredString(data.id, "id")),
    slug: requiredString(data.slug, "slug"),
    name: requiredString(data.name, "name"),
    client_id: requiredString(data.client_id, "client_id"),
    client_secret: requiredString(data.client_secret, "client_secret"),
    pem: requiredString(data.pem, "pem"),
    webhook_secret: requiredString(data.webhook_secret, "webhook_secret"),
    ...(typeof data.html_url === "string" ? { html_url: data.html_url } : {})
  };
}

/** Renders the .env block for the freshly created app. */
export function renderEnvFile(app: ManifestConversionResult, publicUrl: string): string {
  return [
    `# ForgeIQ GitHub App — generated by the setup wizard`,
    `FORGEIQ_GITHUB_APP_ID="${app.id}"`,
    `FORGEIQ_GITHUB_APP_SLUG="${app.slug}"`,
    `FORGEIQ_GITHUB_APP_CLIENT_ID="${app.client_id}"`,
    `FORGEIQ_GITHUB_APP_CLIENT_SECRET="${app.client_secret}"`,
    `FORGEIQ_GITHUB_WEBHOOK_SECRET="${app.webhook_secret}"`,
    `FORGEIQ_GITHUB_APP_PRIVATE_KEY="${app.pem.replace(/\n/g, "\\n")}"`,
    `FORGEIQ_SETUP_PUBLIC_URL="${publicUrl}"`,
    ""
  ].join("\n");
}
