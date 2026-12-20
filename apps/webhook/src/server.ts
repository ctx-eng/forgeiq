import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import {
  acceptGitHubPullRequestWebhook,
  GitHubWebhookIntakeError,
  type GitHubPullRequestReviewJob
} from "@forgeiq/github";

export interface WebhookQueue {
  enqueue(job: GitHubPullRequestReviewJob): Promise<{ accepted: boolean }>;
}

export interface CreateWebhookServerOptions {
  webhookSecret: string;
  queue: WebhookQueue;
  maxBodyBytes?: number;
}

function header(request: IncomingMessage, name: string): string | null {
  const value = request.headers[name];
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? null;
  return null;
}

function sendJson(response: ServerResponse, status: number, body: unknown, extraHeaders: Record<string, string> = {}): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...extraHeaders
  });
  response.end(payload);
}

async function readRawBody(request: IncomingMessage, maxBodyBytes: number): Promise<Buffer | null> {
  const contentLength = request.headers["content-length"];
  if (typeof contentLength === "string" && Number.isSafeInteger(Number(contentLength)) && Number(contentLength) > maxBodyBytes) {
    return null;
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBodyBytes) return null;
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, size);
}

export function createWebhookRequestHandler(options: CreateWebhookServerOptions): (request: IncomingMessage, response: ServerResponse) => void {
  const maxBodyBytes = options.maxBodyBytes ?? 1_048_576;

  return (request, response) => {
    void (async () => {
      if (request.method === "GET" && (request.url === "/healthz" || request.url === "/")) {
        sendJson(response, 200, { status: "ok" });
        return;
      }

      if (request.method !== "POST" || (request.url !== "/webhooks/github" && request.url !== "/")) {
        sendJson(response, 404, { error: "Not found." });
        return;
      }

      let rawBody: Buffer;
      try {
        const body = await readRawBody(request, maxBodyBytes);
        if (body === null) {
          sendJson(response, 413, { error: "Request body exceeds the configured size limit." });
          return;
        }
        rawBody = body;
      } catch {
        sendJson(response, 400, { error: "Unable to read the request body." });
        return;
      }

      try {
        const result = await acceptGitHubPullRequestWebhook({
          rawBody,
          signatureHeader: header(request, "x-hub-signature-256"),
          eventName: header(request, "x-github-event") ?? "",
          deliveryId: header(request, "x-github-delivery"),
          webhookSecret: options.webhookSecret,
          enqueue: (job) => options.queue.enqueue(job)
        });

        if (result.status === "queued") {
          sendJson(response, 202, { status: "queued", deliveryId: result.deliveryId });
        } else if (result.status === "duplicate") {
          sendJson(response, 202, { status: "duplicate", deliveryId: result.deliveryId, duplicate: true });
        } else {
          sendJson(response, 202, {
            status: "ignored",
            reason: result.reason,
            action: result.action
          });
        }
      } catch (error) {
        if (error instanceof GitHubWebhookIntakeError) {
          const invalidSignature = error.message === "Invalid GitHub webhook signature.";
          sendJson(response, invalidSignature ? 401 : 400, { error: error.message });
          return;
        }
        sendJson(response, 503, { error: "Durable webhook persistence is temporarily unavailable." }, { "retry-after": "5" });
      }
    })();
  };
}

export function createWebhookServer(options: CreateWebhookServerOptions): Server {
  return createServer(createWebhookRequestHandler(options));
}
