import { randomUUID } from "node:crypto";
import { createServer, type Server, type ServerResponse } from "node:http";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  buildAppManifest,
  exchangeManifestCode,
  renderEnvFile,
  type ManifestConversionResult
} from "./manifest.js";
import {
  renderErrorPage,
  renderIndexPage,
  renderManifestPostPage,
  renderSuccessPage
} from "./wizard.js";

export interface SetupServerOptions {
  /** Public base URL of this server (e.g. http://localhost:3000). */
  publicUrl: string;
  /** Client credentials of the GitHub App hosting this wizard. */
  wizardClientId?: string;
  wizardClientSecret?: string;
  /** Suggested app name prefix for the manifest. */
  namePrefix?: string;
  /** Webhook URL override for the created app. */
  webhookUrl?: string;
  /** Where to write the generated .env (default ./.env.setup). */
  envOutputPath?: string;
  /** Called after a successful manifest conversion (e.g. to persist to a secret manager). */
  onAppCreated?: (app: ManifestConversionResult, env: string) => void | Promise<void>;
  fetch?: typeof fetch;
}

interface PendingState {
  manifestJson: string;
  expiresAt: number;
}

function send(res: ServerResponse, status: number, body: string, contentType = "text/html; charset=utf-8"): void {
  res.writeHead(status, { "Content-Type": contentType });
  res.end(body);
}

/**
 * Creates the ForgeIQ GitHub App setup wizard server (Probot-style manifest flow):
 *   GET /          → wizard UI
 *   GET /manifest  → auto-submitting form that POSTs the app manifest to GitHub
 *   GET /callback  → exchanges the manifest code and writes .env.setup
 */
export function createSetupServer(options: SetupServerOptions): Server {
  const publicUrl = options.publicUrl.replace(/\/+$/, "");
  const pendingStates = new Map<string, PendingState>();

  function issueState(manifestJson: string): string {
    // Sweep expired states opportunistically.
    const now = Date.now();
    for (const [key, value] of pendingStates) {
      if (value.expiresAt < now) pendingStates.delete(key);
    }
    const state = randomUUID();
    pendingStates.set(state, { manifestJson, expiresAt: now + 15 * 60 * 1000 });
    return state;
  }

  function consumeState(state: string | null): PendingState | null {
    if (!state) return null;
    const pending = pendingStates.get(state);
    pendingStates.delete(state);
    if (!pending || pending.expiresAt < Date.now()) return null;
    return pending;
  }

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", publicUrl);
      if (req.method === "GET" && url.pathname === "/healthz") {
        return send(res, 200, "ok", "text/plain");
      }
      if (req.method === "GET" && url.pathname === "/") {
        return send(res, 200, renderIndexPage());
      }
      if (req.method === "GET" && url.pathname === "/manifest") {
        const manifest = buildAppManifest({
          publicUrl,
          ...(options.namePrefix ? { namePrefix: options.namePrefix } : {}),
          ...(options.webhookUrl ? { webhookUrl: options.webhookUrl } : {}),
          description: "ForgeIQ — AI security intelligence and automated fix PRs"
        });
        const state = issueState(JSON.stringify(manifest));
        return send(res, 200, renderManifestPostPage(state, JSON.stringify(manifest)));
      }
      if (req.method === "GET" && url.pathname === "/callback") {
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        const pending = consumeState(state);
        if (!pending) {
          return send(res, 400, renderErrorPage("Invalid or expired setup state. Restart the wizard from /."));
        }
        if (!code) {
          return send(res, 400, renderErrorPage("GitHub did not return a manifest code. Did you cancel the app creation?"));
        }
        const app = await exchangeManifestCode({
          code,
          clientId: options.wizardClientId ?? process.env.SETUP_GITHUB_CLIENT_ID ?? "",
          clientSecret: options.wizardClientSecret ?? process.env.SETUP_GITHUB_CLIENT_SECRET ?? "",
          ...(options.fetch ? { fetch: options.fetch } : {})
        });
        const env = renderEnvFile(app, publicUrl);
        const envPath = options.envOutputPath ?? join(process.cwd(), ".env.setup");
        await writeFile(envPath, env, { mode: 0o600 });
        if (options.onAppCreated) await options.onAppCreated(app, env);
        const installUrl = `https://github.com/apps/${app.slug}/installations/new`;
        return send(res, 200, renderSuccessPage(env, installUrl));
      }
      return send(res, 404, renderErrorPage(`No route for ${req.method} ${url.pathname}`));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return send(res, 500, renderErrorPage(message));
    }
  });
}

