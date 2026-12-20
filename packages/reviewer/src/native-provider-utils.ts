export function parseProviderBaseUrl(value: string, defaultUrl: string): URL {
  let url: URL;
  try { url = new URL(value || defaultUrl); } catch { throw new Error("The model API base URL must be a valid absolute URL."); }
  const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localHosts.has(url.hostname))) {
    throw new Error("The model API base URL must use HTTPS (HTTP is allowed only for localhost). ");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("The model API base URL must not contain credentials, a query string, or a fragment.");
  }
  return url;
}

export function safeTokenCount(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function retryAfterMs(value: string | null, attempt: number): number {
  if (value) {
    const seconds = Number(value);
    if (Number.isFinite(seconds)) return Math.max(0, Math.min(seconds * 1_000, 10_000));
    const date = Date.parse(value);
    if (Number.isFinite(date)) return Math.max(0, Math.min(date - Date.now(), 10_000));
  }
  return Math.min(500 * (2 ** attempt), 4_000);
}

export function validateProviderOptions(apiKey: string, model: string, timeoutMs: number | undefined, maxRetries: number | undefined, maxOutputTokens: number | undefined): {
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxRetries: number;
  maxOutputTokens: number;
} {
  if (!apiKey.trim()) throw new Error("A non-empty model API key is required.");
  if (!model.trim()) throw new Error("A model name is required.");
  return {
    apiKey: apiKey.trim(),
    model: model.trim(),
    timeoutMs: Math.max(1_000, Math.min(timeoutMs ?? 45_000, 180_000)),
    maxRetries: Math.max(0, Math.min(maxRetries ?? 2, 5)),
    maxOutputTokens: Math.max(128, Math.min(maxOutputTokens ?? 2_500, 16_000))
  };
}

export function validatePricing(pricing: { inputUsdPerMillion: number; outputUsdPerMillion: number } | undefined): void {
  if (!pricing) return;
  if (!Number.isFinite(pricing.inputUsdPerMillion) || pricing.inputUsdPerMillion < 0 ||
      !Number.isFinite(pricing.outputUsdPerMillion) || pricing.outputUsdPerMillion < 0) {
    throw new Error("Token pricing values must be finite non-negative USD-per-million-token rates.");
  }
}
