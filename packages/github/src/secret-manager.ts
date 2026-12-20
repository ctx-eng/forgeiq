import { readFile } from "node:fs/promises";

export interface SecretManager {
  getSecret(name: string): Promise<string>;
}

export type SecretAccessOperation = "read" | "missing" | "error";

export interface SecretAccessAudit {
  (name: string, operation: SecretAccessOperation): void;
}

export interface EnvironmentSecretManagerOptions {
  environment?: NodeJS.ProcessEnv;
  readTextFile?: (path: string, encoding: "utf8") => Promise<string>;
  audit?: SecretAccessAudit;
}

export const GITHUB_APP_SECRET_NAMES = {
  appId: "FORGEIQ_GITHUB_APP_ID",
  privateKey: "FORGEIQ_GITHUB_APP_PRIVATE_KEY",
  webhookSecret: "FORGEIQ_GITHUB_WEBHOOK_SECRET"
} as const;

export interface GitHubAppCredentials {
  appId: string;
  privateKey: string;
  webhookSecret: string;
}

export class SecretManagerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecretManagerError";
  }
}

function trimSecret(value: string, name: string): string {
  const secret = value.trim();
  if (!secret) throw new SecretManagerError(`Secret ${name} is missing or empty.`);
  return secret;
}

/**
 * Reads injected host secrets from environment variables or mounted secret files.
 * Values are returned to the host process only and are never written to queue payloads.
 */
export class EnvironmentSecretManager implements SecretManager {
  readonly #environment: NodeJS.ProcessEnv;
  readonly #readTextFile: (path: string, encoding: "utf8") => Promise<string>;
  readonly #audit: SecretAccessAudit | undefined;

  constructor(options: EnvironmentSecretManagerOptions = {}) {
    this.#environment = options.environment ?? process.env;
    this.#readTextFile = options.readTextFile ?? readFile;
    this.#audit = options.audit;
  }

  async getSecret(name: string): Promise<string> {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
      throw new SecretManagerError("Secret names must be valid environment-variable names.");
    }

    const fileName = `${name}_FILE`;
    const filePath = this.#environment[fileName]?.trim();
    if (filePath) {
      try {
        const value = await this.#readTextFile(filePath, "utf8");
        const secret = trimSecret(value, name);
        this.#audit?.(name, "read");
        return secret;
      } catch (error) {
        this.#audit?.(name, "error");
        if (error instanceof SecretManagerError) throw error;
        throw new SecretManagerError(`Unable to read secret ${name} from its mounted file.`);
      }
    }

    const value = this.#environment[name];
    if (typeof value === "string" && value.trim()) {
      const secret = trimSecret(value, name);
      this.#audit?.(name, "read");
      return secret;
    }

    this.#audit?.(name, "missing");
    throw new SecretManagerError(`Secret ${name} is not configured.`);
  }
}

export async function loadGitHubAppCredentials(
  secretManager: SecretManager,
  names: typeof GITHUB_APP_SECRET_NAMES = GITHUB_APP_SECRET_NAMES
): Promise<GitHubAppCredentials> {
  const [appId, privateKey, webhookSecret] = await Promise.all([
    secretManager.getSecret(names.appId),
    secretManager.getSecret(names.privateKey),
    secretManager.getSecret(names.webhookSecret)
  ]);

  return {
    appId: appId.trim(),
    privateKey: privateKey.trim(),
    webhookSecret: webhookSecret.trim()
  };
}
