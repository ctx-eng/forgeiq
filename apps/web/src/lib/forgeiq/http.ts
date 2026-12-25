import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ForgeIQServiceError, toErrorBody } from "./errors";

export interface ApiMeta {
  requestId: string;
  pagination?: { page: number; limit: number; total: number; totalPages: number };
}

export type ApiSuccess<T> = { data: T; meta: ApiMeta };

export function jsonSuccess<T>(data: T, meta: Omit<ApiMeta, "requestId"> & { requestId?: string }, status = 200): Response {
  const body: ApiSuccess<T> = { data, meta: { requestId: meta.requestId ?? randomUUID(), ...(meta.pagination ? { pagination: meta.pagination } : {}) } };
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export interface RequestContext {
  request: Request;
  requestId: string;
  url: URL;
  signal: AbortSignal;
}

/**
 * Wraps a route handler with a request id, structured server log and the typed
 * error envelope. Unexpected errors are logged server-side and returned as a
 * generic 500 so internals never reach the browser.
 * Usage: `export const GET = routeHandler(async (ctx) => ...)`.
 */
export function routeHandler(handler: (context: RequestContext) => Promise<Response>) {
  return async function handle(request: Request): Promise<Response> {
    const requestId = randomUUID();
    const startedAt = Date.now();
    const url = new URL(request.url);
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    request.signal.addEventListener("abort", onAbort, { once: true });
    let status = 500;
    try {
      // Mutations require same-origin enforcement unless the caller is a trusted
      // server-to-server client authenticated with a configured internal secret.
      // A user-controlled header must never bypass this check.
      if (request.method !== "GET" && request.method !== "HEAD" && !isTrustedInternal(request)) {
        const origin = request.headers.get("origin");
        if (!origin || !isSameOrigin(origin, url.host)) {
          throw new ForgeIQServiceError("FORBIDDEN", "Same-origin or trusted internal authentication is required for this endpoint.");
        }
      }
      const response = await handler({ request, requestId, url, signal: controller.signal });
      status = response.status;
      return response;
    } catch (error) {
      const mapped = toErrorBody(error, requestId);
      status = mapped.status;
      if (status >= 500) {
        // Only error class/code are logged; raw messages may contain driver details or credentials.
        console.error(
          JSON.stringify({
            level: "error",
            component: "forgeiq.api",
            requestId,
            method: request.method,
            path: url.pathname,
            code: mapped.body.error.code,
            errorName: error instanceof Error ? error.name : typeof error,
          })
        );
      }
      return Response.json(mapped.body, { status, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } });
    } finally {
      request.signal.removeEventListener("abort", onAbort);
      console.log(
        JSON.stringify({
          level: status >= 500 ? "error" : "info",
          component: "forgeiq.api",
          requestId,
          method: request.method,
          path: url.pathname,
          status,
          durationMs: Date.now() - startedAt,
        })
      );
    }
  };
}

export interface Pagination {
  page: number;
  limit: number;
  offset: number;
  totalPages: (total: number) => number;
}

export function parsePagination(params: URLSearchParams, options: { defaultLimit?: number; maxLimit?: number } = {}): Pagination {
  const defaultLimit = options.defaultLimit ?? 25;
  const maxLimit = options.maxLimit ?? 100;
  const rawPage = Number(params.get("page") ?? "1");
  const rawLimit = Number(params.get("limit") ?? String(defaultLimit));
  if (!Number.isSafeInteger(rawPage) || rawPage < 1) {
    throw new ForgeIQServiceError("INVALID_REQUEST", "`page` must be a positive integer.");
  }
  if (!Number.isSafeInteger(rawLimit) || rawLimit < 1 || rawLimit > maxLimit) {
    throw new ForgeIQServiceError("INVALID_REQUEST", `\`limit\` must be an integer between 1 and ${maxLimit}.`);
  }
  const offset = (rawPage - 1) * rawLimit;
  return {
    page: rawPage,
    limit: rawLimit,
    offset,
    totalPages: (total: number) => Math.max(1, Math.ceil(total / rawLimit)),
  };
}

export async function parseJsonBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new ForgeIQServiceError("INVALID_REQUEST", "Request body must be JSON.");
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ForgeIQServiceError("INVALID_REQUEST", "Request body is not valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ForgeIQServiceError("INVALID_REQUEST", "Request body failed validation.", {
      details: { issues: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) },
    });
  }
  return parsed.data;
}

export function parseQuery<T>(url: URL, schema: z.ZodType<T>): T {
  const record: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    record[key] = value;
  });
  const parsed = schema.safeParse(record);
  if (!parsed.success) {
    throw new ForgeIQServiceError("INVALID_REQUEST", "Query parameters failed validation.", {
      details: { issues: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) },
    });
  }
  return parsed.data;
}

/**
 * Returns the configured internal server-to-server secret, if any. When unset,
 * no caller is trusted as internal and all mutations must be same-origin.
 */
function internalSecret(): string | null {
  return process.env.FORGEIQ_INTERNAL_SECRET ?? null;
}

/**
 * Authenticates a trusted server-to-server caller with a configured secret
 * using constant-time comparison. Presence of a header alone is never enough.
 */
function isTrustedInternal(request: Request): boolean {
  const secret = internalSecret();
  if (!secret) return false;
  const authorization = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!authorization.startsWith(prefix)) return false;
  const provided = authorization.slice(prefix.length);
  try {
    const providedBytes = Buffer.from(provided, "utf8");
    const secretBytes = Buffer.from(secret, "utf8");
    if (providedBytes.length !== secretBytes.length) return false;
    return timingSafeEqual(providedBytes, secretBytes);
  } catch {
    return false;
  }
}

/**
 * Returns true when the `Origin` header value targets the same host (and port)
 * as the request URL. Malformed origins are rejected.
 */
function isSameOrigin(origin: string, host: string): boolean {
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
