import type { GoldenReviewCase, GoldenReviewSplit } from "./quality.js";

/**
 * Human-reviewed synthetic evaluation corpus. Cases are small, redacted
 * TypeScript/JavaScript snippets with explicit expected findings and
 * false-positive labels. `split: "development"` cases may inform prompt or
 * provider tuning; `split: "heldout"` cases must not be used for tuning and are
 * reserved for release evaluation. Provenance records how the labels were
 * produced; entries without provenance predate split tracking and are treated
 * as development cases.
 */
export const GOLDEN_REVIEW_CORPUS: readonly GoldenReviewCase[] = [
  // --- Baseline cases (original ten) ---
  {
    id: "security-interpolated-sql",
    specialist: "security",
    source: "export function findUser(id: string) { return `SELECT * FROM users WHERE id = '${id}'`; }",
    expectedFindings: [{ ruleId: "ai/interpolated-sql", title: "Interpolated SQL", evidence: "SELECT * FROM users", category: "security", line: 1 }]
  },
  {
    id: "security-false-positive-sanitized-input",
    specialist: "security",
    source: "export function allowed(value: string) { return value.replace(/[^a-z]/gi, \"\"); }",
    expectedFindings: [],
    falsePositiveLabels: [{ title: "Dynamic input", evidence: "replace(/[^a-z]/gi", category: "security", line: 1 }]
  },
  {
    id: "correctness-divide-before-check",
    specialist: "correctness",
    source: "export function average(total: number, count: number) { return total / count; }",
    expectedFindings: [{ title: "Missing zero-count guard", evidence: "total / count", category: "correctness", line: 1 }]
  },
  {
    id: "correctness-idempotent-normalization",
    specialist: "correctness",
    source: "export function normalize(value: string) { return value.trim().toLowerCase(); }",
    expectedFindings: [],
    falsePositiveLabels: [{ title: "Normalization changes identifiers", evidence: "value.trim()", category: "correctness", line: 1 }]
  },
  {
    id: "reliability-empty-catch",
    specialist: "reliability",
    source: "export async function load() { try { await fetch(\"/sample\"); } catch {} }",
    expectedFindings: [{ ruleId: "ai/empty-catch", evidence: "catch {}", category: "reliability", line: 1 }]
  },
  {
    id: "reliability-successful-retry",
    specialist: "reliability",
    source: "export async function load(retry: () => Promise<Response>) { return retry(); }",
    expectedFindings: [],
    falsePositiveLabels: [{ title: "Missing retry loop", evidence: "return retry()", category: "reliability", line: 1 }]
  },
  {
    id: "performance-unbounded-loop",
    specialist: "performance",
    source: "export function expand(values: string[]) { while (true) { values.push(\"item\"); } }",
    expectedFindings: [{ title: "Unbounded loop", evidence: "while (true)", category: "performance", line: 1 }]
  },
  {
    id: "performance-cached-result",
    specialist: "performance",
    source: "export function first(values: readonly string[]) { return values[0]; }",
    expectedFindings: [],
    falsePositiveLabels: [{ title: "Repeated array access", evidence: "values[0]", category: "performance", line: 1 }]
  },
  {
    id: "testing-missing-error-test",
    specialist: "testing",
    source: "export function parse(input: string) { if (!input) throw new Error(\"missing\"); return input; }",
    expectedFindings: [{ title: "Missing error-path test", evidence: "throw new Error", category: "testing", line: 1 }]
  },
  {
    id: "testing-present-error-test",
    specialist: "testing",
    source: "export function parse(input: string) { return input || \"fallback\"; }",
    expectedFindings: [],
    falsePositiveLabels: [{ title: "Missing coverage for thrown errors", evidence: "return input ||", category: "testing", line: 1 }]
  },

  // --- Security: expected positives ---
  {
    id: "security-command-injection",
    specialist: "security",
    source: "import { exec } from \"node:child_process\";\nexport function convert(fileName: string) { exec(`convert ${fileName} out.png`); }",
    expectedFindings: [{ evidence: "exec(`convert ${fileName}", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-path-traversal",
    specialist: "security",
    source: "import { readFile } from \"node:fs/promises\";\nexport function report(name: string) { return readFile(`/var/data/${name}`); }",
    expectedFindings: [{ evidence: "/var/data/${name}", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-ssrf-user-url",
    specialist: "security",
    source: "export async function preview(url: string) { return fetch(url); }",
    expectedFindings: [{ evidence: "fetch(url)", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-open-redirect",
    specialist: "security",
    source: "export function loginRedirect(req: { query: { next?: string } }, res: { redirect: (url: string) => void }) { res.redirect(req.query.next ?? \"/\"); }",
    expectedFindings: [{ evidence: "res.redirect(req.query.next", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-weak-random-token",
    specialist: "security",
    source: "export function resetToken() { return Math.random().toString(36).slice(2); }",
    expectedFindings: [{ evidence: "Math.random()", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-hardcoded-api-key",
    specialist: "security",
    source: "const apiKey = \"sk-live-51HxExampleKeyMaterial000\";\nexport function client() { return apiKey; }",
    expectedFindings: [{ evidence: "sk-live-", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-prototype-pollution",
    specialist: "security",
    source: "export function merge(target: Record<string, unknown>, source: Record<string, unknown>) { for (const key of Object.keys(source)) target[key] = source[key]; return target; }",
    expectedFindings: [{ evidence: "target[key] = source[key]", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-unsafe-eval",
    specialist: "security",
    source: "export function runRule(expression: string, data: unknown) { return eval(expression)(data); }",
    expectedFindings: [{ evidence: "eval(expression)", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-redos-pattern",
    specialist: "security",
    source: "export function isNested(input: string) { return /^(a+)+$/.test(input); }",
    expectedFindings: [{ evidence: "/^(a+)+$/", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-innerhtml-sink",
    specialist: "security",
    source: "export function renderComment(body: string, el: HTMLElement) { el.innerHTML = body; }",
    expectedFindings: [{ evidence: "el.innerHTML = body", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Security: negatives and hard negatives ---
  {
    id: "security-bound-parameter-query",
    specialist: "security",
    source: "export function findUser(db: { query: (sql: string, params: unknown[]) => Promise<unknown> }, id: string) { return db.query(\"SELECT * FROM users WHERE id = $1\", [id]); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "$1", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-crypto-random-bytes",
    specialist: "security",
    source: "import { randomBytes } from \"node:crypto\";\nexport function sessionToken() { return randomBytes(32).toString(\"hex\"); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "randomBytes(32)", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-validated-path-join",
    specialist: "security",
    source: "import path from \"node:path\";\nconst base = \"/srv/uploads\";\nexport function safePath(name: string) { const resolved = path.resolve(base, name); return resolved.startsWith(base) ? resolved : null; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "path.resolve(base, name)", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-fixed-redirect",
    specialist: "security",
    source: "export function logout(res: { redirect: (url: string) => void }) { res.redirect(\"/login\"); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "res.redirect", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-timing-safe-compare",
    specialist: "security",
    source: "import { timingSafeEqual } from \"node:crypto\";\nexport function tokenOk(a: string, b: string) { return timingSafeEqual(Buffer.from(a), Buffer.from(b)); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "timingSafeEqual", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-parameterized-update",
    specialist: "security",
    source: "export function rename(db: { query: (sql: string, params: unknown[]) => Promise<unknown> }, id: number, name: string) { return db.query(\"UPDATE users SET name = $1 WHERE id = $2\", [name, id]); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "UPDATE users SET name", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-encoded-url-component",
    specialist: "security",
    source: "export function searchUrl(term: string) { return `https://example.com/search?q=${encodeURIComponent(term)}`; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "encodeURIComponent(term)", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-allowlist-command",
    specialist: "security",
    source: "const ALLOWED = new Set([\"status\", \"version\"]);\nexport function run(command: string) { if (!ALLOWED.has(command)) throw new Error(\"denied\"); return command; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "ALLOWED.has(command)", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Correctness: expected positives ---
  {
    id: "correctness-missing-await",
    specialist: "correctness",
    source: "export async function load() { const response = fetch(\"/api\"); return response.json(); }",
    expectedFindings: [{ evidence: "fetch(\"/api\")", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-off-by-one",
    specialist: "correctness",
    source: "export function pairUp(items: number[]) { const pairs = []; for (let i = 0; i < items.length - 1; i += 2) pairs.push([items[i], items[i + 1]]); return pairs; }",
    expectedFindings: [{ evidence: "i < items.length - 1", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-async-forEach",
    specialist: "correctness",
    source: "export async function saveAll(rows: unknown[]) { rows.forEach(async (row) => { await persist(row); }); }",
    expectedFindings: [{ evidence: "forEach(async", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-null-chain",
    specialist: "correctness",
    source: "export function displayName(user: { profile?: { name?: string } }) { return user.profile.name; }",
    expectedFindings: [{ evidence: "user.profile.name", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-parseint-radix",
    specialist: "correctness",
    source: "export function toNumber(input: string) { return parseInt(input); }",
    expectedFindings: [{ evidence: "parseInt(input)", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-mutates-input-sort",
    specialist: "correctness",
    source: "export function sortScores(scores: number[]) { return scores.sort((a, b) => b - a); }",
    expectedFindings: [{ evidence: "scores.sort(", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-float-money",
    specialist: "correctness",
    source: "export function totalWithTax(items: Array<{ price: number }>) { return items.reduce((sum, item) => sum + item.price * 1.08, 0); }",
    expectedFindings: [{ evidence: "* 1.08", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-map-missing-return",
    specialist: "correctness",
    source: "export function names(users: Array<{ name: string }>) { return users.map((user) => { user.name; }); }",
    expectedFindings: [{ evidence: "user.name;", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-loose-equality",
    specialist: "correctness",
    source: "export function isFree(status: string) { return status == 0; }",
    expectedFindings: [{ evidence: "status == 0", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-shared-mutable-state",
    specialist: "correctness",
    source: "const cache = new Map<string, string[]>();\nexport function append(key: string, value: string) { const list = cache.get(key) ?? []; list.push(value); cache.set(key, list); }",
    expectedFindings: [{ evidence: "list.push(value)", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Correctness: negatives and hard negatives ---
  {
    id: "correctness-guarded-array-map",
    specialist: "correctness",
    source: "export function names(input: unknown) { if (!Array.isArray(input)) return []; return input.map((item) => String(item)); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "input.map(", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-nullish-fallback",
    specialist: "correctness",
    source: "export function label(value: string | null | undefined) { return value ?? \"untitled\"; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "value ??", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-spread-copy-sort",
    specialist: "correctness",
    source: "export function sortCopy(scores: readonly number[]) { return [...scores].sort((a, b) => a - b); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "[...scores].sort(", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-awaited-parallel",
    specialist: "correctness",
    source: "export async function both(a: () => Promise<number>, b: () => Promise<number>) { const [x, y] = await Promise.all([a(), b()]); return x + y; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "Promise.all(", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-try-finally-cleanup",
    specialist: "correctness",
    source: "export async function withLock<T>(lock: () => Promise<void>, unlock: () => Promise<void>, fn: () => Promise<T>): Promise<T> { await lock(); try { return await fn(); } finally { await unlock(); } }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "finally", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-strict-equality",
    specialist: "correctness",
    source: "export function isAdmin(role: string) { return role === \"admin\"; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "role ===", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-typed-parse",
    specialist: "correctness",
    source: "export function toNumber(input: string) { const value = Number(input); return Number.isFinite(value) ? value : null; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "Number(input)", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-optional-chaining",
    specialist: "correctness",
    source: "export function displayName(user?: { profile?: { name?: string } }) { return user?.profile?.name ?? \"anonymous\"; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "user?.profile?.name", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Reliability: expected positives ---
  {
    id: "reliability-unhandled-rejection",
    specialist: "reliability",
    source: "export function notify(url: string, body: unknown) { fetch(url, { method: \"POST\", body: JSON.stringify(body) }).then((res) => res.json()); }",
    expectedFindings: [{ evidence: ".then((res)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-no-request-timeout",
    specialist: "reliability",
    source: "export async function fetchConfig(url: string) { const res = await fetch(url); return res.json(); }",
    expectedFindings: [{ evidence: "await fetch(url)", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-tight-retry-loop",
    specialist: "reliability",
    source: "export async function untilOk(call: () => Promise<boolean>) { let ok = false; while (!ok) { ok = await call(); } return ok; }",
    expectedFindings: [{ evidence: "while (!ok)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-listener-leak",
    specialist: "reliability",
    source: "import { EventEmitter } from \"node:events\";\nconst bus = new EventEmitter();\nexport function subscribe(handler: () => void) { bus.on(\"tick\", handler); }",
    expectedFindings: [{ evidence: "bus.on(\"tick\"", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-process-exit-in-lib",
    specialist: "reliability",
    source: "export function loadConfig(path: string) { if (!path) { console.error(\"missing\"); process.exit(1); } return path; }",
    expectedFindings: [{ evidence: "process.exit(1)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-unclosed-stream",
    specialist: "reliability",
    source: "import { createReadStream } from \"node:fs\";\nexport function tail(path: string) { return createReadStream(path); }",
    expectedFindings: [{ evidence: "createReadStream(path)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-swallowed-error-value",
    specialist: "reliability",
    source: "export async function rows(query: () => Promise<unknown[]>) { try { return await query(); } catch { return []; } }",
    expectedFindings: [{ evidence: "catch { return []; }", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-unbounded-queue",
    specialist: "reliability",
    source: "const pending: unknown[] = [];\nexport function enqueue(job: unknown) { pending.push(job); }",
    expectedFindings: [{ evidence: "pending.push(job)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-non-atomic-write",
    specialist: "reliability",
    source: "import { writeFileSync } from \"node:fs\";\nexport function saveState(path: string, state: unknown) { writeFileSync(path, JSON.stringify(state)); }",
    expectedFindings: [{ evidence: "writeFileSync(path", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-sync-exec-in-server",
    specialist: "reliability",
    source: "import { execSync } from \"node:child_process\";\nexport function health() { return execSync(\"uptime\").toString(); }",
    expectedFindings: [{ evidence: "execSync(\"uptime\")", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Reliability: negatives and hard negatives ---
  {
    id: "reliability-abort-timeout",
    specialist: "reliability",
    source: "export async function fetchConfig(url: string) { const res = await fetch(url, { signal: AbortSignal.timeout(5_000) }); return res.json(); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "AbortSignal.timeout", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-caught-and-logged",
    specialist: "reliability",
    source: "export async function load() { try { await fetch(\"/sample\"); } catch (error) { console.error(\"load failed\", error); throw error; } }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "catch (error)", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-bounded-queue",
    specialist: "reliability",
    source: "const MAX = 100;\nconst pending: unknown[] = [];\nexport function enqueue(job: unknown) { if (pending.length >= MAX) throw new Error(\"queue full\"); pending.push(job); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "pending.push(job)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-promise-all-settled",
    specialist: "reliability",
    source: "export async function all(tasks: Array<() => Promise<unknown>>) { return Promise.allSettled(tasks.map((task) => task())); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "Promise.allSettled(", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-timer-cleared",
    specialist: "reliability",
    source: "export function later(fn: () => void, ms: number) { const timer = setTimeout(fn, ms); return () => clearTimeout(timer); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "setTimeout(fn, ms)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-atomic-rename-write",
    specialist: "reliability",
    source: "import { writeFileSync, renameSync } from \"node:fs\";\nexport function saveState(path: string, state: unknown) { const tmp = `${path}.tmp`; writeFileSync(tmp, JSON.stringify(state)); renameSync(tmp, path); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "renameSync(tmp, path)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-backoff-retry",
    specialist: "reliability",
    source: "export async function withRetry<T>(fn: () => Promise<T>, attempts = 3) { for (let i = 0; i < attempts; i += 1) { try { return await fn(); } catch (error) { if (i === attempts - 1) throw error; await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** i)); } } throw new Error(\"unreachable\"); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "setTimeout(resolve, 100 * 2 ** i)", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-pipeline-stream",
    specialist: "reliability",
    source: "import { pipeline } from \"node:stream/promises\";\nimport { createReadStream, createWriteStream } from \"node:fs\";\nexport function copy(src: string, dest: string) { return pipeline(createReadStream(src), createWriteStream(dest)); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "createReadStream(src)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Performance: expected positives ---
  {
    id: "performance-n-plus-one",
    specialist: "performance",
    source: "export async function totals(users: Array<{ id: string }>, db: { orders: (id: string) => Promise<number> }) { const out = []; for (const user of users) out.push(await db.orders(user.id)); return out; }",
    expectedFindings: [{ evidence: "await db.orders(user.id)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-quadratic-includes",
    specialist: "performance",
    source: "export function overlap(a: string[], b: string[]) { return a.filter((item) => b.includes(item)); }",
    expectedFindings: [{ evidence: "b.includes(item)", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-sync-fs-in-loop",
    specialist: "performance",
    source: "import { readFileSync } from \"node:fs\";\nexport function sizes(paths: string[]) { return paths.map((path) => readFileSync(path).length); }",
    expectedFindings: [{ evidence: "readFileSync(path)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-json-clone",
    specialist: "performance",
    source: "export function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)); }",
    expectedFindings: [{ evidence: "JSON.parse(JSON.stringify(value))", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-string-concat-loop",
    specialist: "performance",
    source: "export function join(parts: string[]) { let out = \"\"; for (const part of parts) out += part; return out; }",
    expectedFindings: [{ evidence: "out += part", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-sequential-awaits",
    specialist: "performance",
    source: "export async function profile(id: string) { const user = await getUser(id); const orders = await getOrders(id); return { user, orders }; }",
    expectedFindings: [{ evidence: "await getOrders(id)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-unbounded-cache",
    specialist: "performance",
    source: "const cache = new Map<string, unknown>();\nexport function memo(key: string, compute: () => unknown) { if (!cache.has(key)) cache.set(key, compute()); return cache.get(key); }",
    expectedFindings: [{ evidence: "cache.set(key", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-array-copy-per-item",
    specialist: "performance",
    source: "export function sortedCopies(groups: number[][]) { return groups.map((group) => [...group].sort((a, b) => a - b)); }",
    expectedFindings: [{ evidence: "[...group].sort(", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-regex-per-char",
    specialist: "performance",
    source: "export function slugify(input: string) { return input.split(\"\").map((ch) => ch.replace(/[^a-z0-9]/gi, \"-\")).join(\"\"); }",
    expectedFindings: [{ evidence: "ch.replace(/[^a-z0-9]/gi", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-eager-materialize",
    specialist: "performance",
    source: "export function topScores(scores: number[], n: number) { return [...scores].sort((a, b) => b - a).slice(0, n); }",
    expectedFindings: [{ evidence: "[...scores].sort(", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },

  // --- Performance: negatives and hard negatives ---
  {
    id: "performance-map-lookup",
    specialist: "performance",
    source: "export function overlap(a: string[], b: string[]) { const set = new Set(b); return a.filter((item) => set.has(item)); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "set.has(item)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-early-break",
    specialist: "performance",
    source: "export function findDuplicate(values: number[]) { const seen = new Set<number>(); for (const value of values) { if (seen.has(value)) return value; seen.add(value); } return null; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "seen.has(value)", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-promise-all",
    specialist: "performance",
    source: "export async function profile(id: string) { const [user, orders] = await Promise.all([getUser(id), getOrders(id)]); return { user, orders }; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "Promise.all([getUser(id), getOrders(id)])", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-join-over-concat",
    specialist: "performance",
    source: "export function join(parts: string[]) { return parts.join(\"\"); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "parts.join", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-memoized",
    specialist: "performance",
    source: "const memo = new Map<string, number>();\nexport function fib(n: number): number { if (n < 2) return n; const key = String(n); if (!memo.has(key)) memo.set(key, fib(n - 1) + fib(n - 2)); return memo.get(key)!; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "fib(n - 1) + fib(n - 2)", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-lazy-generator",
    specialist: "performance",
    source: "export function* chunks(items: string[], size: number) { for (let i = 0; i < items.length; i += size) yield items.slice(i, i + size); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "items.slice(i, i + size)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-indexed-lookup",
    specialist: "performance",
    source: "const byId = new Map<string, { name: string }>();\nexport function nameOf(id: string) { return byId.get(id)?.name ?? \"unknown\"; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "byId.get(id)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-bounded-cache-evict",
    specialist: "performance",
    source: "const MAX = 500;\nconst cache = new Map<string, unknown>();\nexport function memo(key: string, compute: () => unknown) { if (cache.size >= MAX) cache.delete(cache.keys().next().value!); if (!cache.has(key)) cache.set(key, compute()); return cache.get(key); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "cache.set(key", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },

  // --- Testing: expected positives ---
  {
    id: "testing-no-assertion",
    specialist: "testing",
    source: "import { test } from \"node:test\";\nexport function run() { test(\"adds\", () => { 1 + 1; }); }",
    expectedFindings: [{ evidence: "1 + 1;", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-snapshot-only",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"renders\", () => { expect(render()).toMatchSnapshot(); }); }",
    expectedFindings: [{ evidence: "toMatchSnapshot()", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-missing-await",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"loads\", () => { expect(loadUser()).resolves.toBeTruthy(); }); }",
    expectedFindings: [{ evidence: "expect(loadUser()).resolves", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-happy-path-only",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function divide(a: number, b: number) { if (b === 0) throw new Error(\"zero\"); return a / b; }\nexport function suite() { test(\"divides\", () => { expect(divide(4, 2)).toBe(2); }); }",
    expectedFindings: [{ evidence: "divide(4, 2)", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-no-cleanup",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nimport { writeFileSync } from \"node:fs\";\nexport function suite() { test(\"writes\", () => { writeFileSync(\"/tmp/out.txt\", \"x\"); expect(true).toBe(true); }); }",
    expectedFindings: [{ evidence: "writeFileSync(\"/tmp/out.txt\"", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-time-dependent",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"fast\", () => { expect(Date.now() - start).toBeLessThan(100); }); }",
    expectedFindings: [{ evidence: "Date.now()", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-disabled-case",
    specialist: "testing",
    source: "import { test } from \"node:test\";\nexport function suite() { test.skip(\"edge\", () => {}); }",
    expectedFindings: [{ evidence: "test.skip(", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-implementation-detail",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"internal\", () => { expect(service._cache.size).toBe(0); }); }",
    expectedFindings: [{ evidence: "service._cache", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-mocked-subject",
    specialist: "testing",
    source: "import { expect, test, vi } from \"vitest\";\nvi.mock(\"./service\");\nexport function suite() { test(\"calls\", () => { expect(service.run()).toBeDefined(); }); }",
    expectedFindings: [{ evidence: "vi.mock(\"./service\")", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-brittle-selector",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"dom\", () => { expect(document.querySelector(\"div:nth-child(3) > span.x-y-z\")).toBeTruthy(); }); }",
    expectedFindings: [{ evidence: "nth-child(3) > span.x-y-z", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Testing: negatives and hard negatives ---
  {
    id: "testing-clear-assertion",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"adds\", () => { expect(1 + 1).toBe(2); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "expect(1 + 1).toBe(2)", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-async-rejects",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"rejects\", async () => { await expect(load()).rejects.toThrow(\"missing\"); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "rejects.toThrow", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-cleanup-hook",
    specialist: "testing",
    source: "import { afterEach, expect, test } from \"vitest\";\nafterEach(() => cleanup());\nexport function suite() { test(\"renders\", () => { expect(render()).toBeTruthy(); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "afterEach(() => cleanup())", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-edge-case-table",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test.each([[0], [-1], [null]])(\"handles %s\", (input) => { expect(divide(1, input)).toBeDefined(); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "test.each([[0], [-1], [null]])", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-fake-timers",
    specialist: "testing",
    source: "import { expect, test, vi } from \"vitest\";\nexport function suite() { test(\"debounce\", () => { vi.useFakeTimers(); tick(100); expect(flush()).toHaveBeenCalled(); vi.useRealTimers(); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "vi.useFakeTimers()", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-public-api",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"api\", () => { expect(createUser({ name: \"a\" })).toMatchObject({ name: \"a\" }); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "createUser({ name: \"a\" })", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-explicit-assertions",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"contract\", () => { expect.hasAssertions(); expect(format(1)).toBe(\"1\"); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "expect.hasAssertions()", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-behavior-not-impl",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"filters\", () => { expect(filterActive([{ active: true }, { active: false }])).toHaveLength(1); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "filterActive([", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  }
];

/** Returns corpus cases for one partition; cases without a split count as development. */
export function selectGoldenReviewCorpus(split: GoldenReviewSplit): GoldenReviewCase[] {
  return GOLDEN_REVIEW_CORPUS.filter((entry) => (entry.split ?? "development") === split);
}
