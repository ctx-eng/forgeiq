import { resolveAuthMode } from "./config";
import { ForgeIQServiceError } from "./errors";

export type PlatformRole = "owner" | "admin" | "developer" | "security-reviewer" | "read-only";

export const PLATFORM_ROLES: readonly PlatformRole[] = ["owner", "admin", "developer", "security-reviewer", "read-only"];

export const PERMISSIONS = [
  "dashboard:read",
  "reviews:read",
  "security:read",
  "security:dismiss",
  "remediation:read",
  "remediation:create",
  "remediation:approve",
  "remediation:publish",
  "queue:read",
  "queue:replay",
  "audit:read",
  "ai:configure",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const READ_PERMISSIONS: readonly Permission[] = [
  "dashboard:read",
  "reviews:read",
  "security:read",
  "remediation:read",
  "queue:read",
  "audit:read",
];

const ROLE_PERMISSIONS: Record<PlatformRole, ReadonlySet<Permission>> = {
  owner: new Set<Permission>(PERMISSIONS),
  admin: new Set<Permission>(PERMISSIONS),
  developer: new Set<Permission>([...READ_PERMISSIONS, "security:dismiss", "remediation:create"]),
  "security-reviewer": new Set<Permission>([...READ_PERMISSIONS, "security:dismiss", "remediation:approve"]),
  "read-only": new Set<Permission>(READ_PERMISSIONS),
};

export type AuthMode = "local-dev" | "identity-provider";

export interface Principal {
  id: string;
  displayName: string;
  role: PlatformRole;
  authMode: AuthMode;
}

export function permissionsForRole(role: PlatformRole): ReadonlySet<Permission> {
  return ROLE_PERMISSIONS[role];
}

export function hasPermission(principal: Principal, permission: Permission): boolean {
  return permissionsForRole(principal.role).has(permission);
}

function parseRole(value: string | undefined): PlatformRole {
  const normalized = value?.trim().toLowerCase();
  return (PLATFORM_ROLES as readonly string[]).includes(normalized ?? "") ? (normalized as PlatformRole) : "read-only";
}

/**
 * Extension point for a real identity provider. ForgeIQ does not ship user
 * accounts or organization membership yet, so this returns null and the
 * boundary fails closed in production until an adapter is implemented.
 */
async function resolveIdentityProviderPrincipal(_request: Request): Promise<Principal | null> {
  return null;
}

/**
 * Resolves the acting principal for a request. Local development uses an
 * explicitly configured local operator whose role defaults to `read-only`;
 * privileged roles require `FORGEIQ_WEB_DEV_ROLE`. Production has no adapter
 * yet and therefore resolves to null (fail closed).
 */
export async function resolvePrincipal(request: Request): Promise<Principal | null> {
  const mode = resolveAuthMode();
  if (mode === "local-dev") {
    return {
      id: "local-operator",
      displayName: "Local development operator",
      role: parseRole(process.env.FORGEIQ_WEB_DEV_ROLE),
      authMode: "local-dev",
    };
  }
  return resolveIdentityProviderPrincipal(request);
}

/** Server-authoritative authorization. The UI may hide actions, but only this check gates execution. */
export async function authorize(request: Request, permission: Permission): Promise<Principal> {
  const principal = await resolvePrincipal(request);
  if (!principal) {
    if (resolveAuthMode() === "unconfigured") {
      throw new ForgeIQServiceError(
        "AUTH_NOT_CONFIGURED",
        "No production identity provider is configured. Privileged ForgeIQ operations are disabled."
      );
    }
    throw new ForgeIQServiceError("UNAUTHENTICATED", "Authentication is required.");
  }
  if (!hasPermission(principal, permission)) {
    throw new ForgeIQServiceError("FORBIDDEN", `Role '${principal.role}' is not permitted to perform '${permission}'.`, {
      details: { permission, role: principal.role },
    });
  }
  return principal;
}

/** Non-throwing read authorizer used by server components to render unavailable states instead of errors. */
export async function tryAuthorizeRead(request: Request, permission: Permission): Promise<Principal | null> {
  try {
    return await authorize(request, permission);
  } catch (error) {
    if (error instanceof ForgeIQServiceError && (error.code === "AUTH_NOT_CONFIGURED" || error.code === "FORBIDDEN")) {
      return null;
    }
    throw error;
  }
}

/**
 * Authorizes an administrator-only operation. Authenticates the caller, then
 * requires the `owner` or `admin` role. Fails closed when no production
 * identity provider is configured.
 */
export async function authorizeAdmin(request: Request): Promise<Principal> {
  const principal = await authorize(request, "dashboard:read");
  if (principal.role !== "owner" && principal.role !== "admin") {
    throw new ForgeIQServiceError("FORBIDDEN", "Administrator authorization is required.", {
      details: { role: principal.role }
    });
  }
  return principal;
}
