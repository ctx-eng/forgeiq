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
  },

  // --- Security: second batch positives ---
  {
    id: "security-nosql-regex-injection",
    specialist: "security",
    source: "export function search(db: { users: { find: (q: unknown) => Promise<unknown> } }, term: string) { return db.users.find({ name: { $regex: term } }); }",
    expectedFindings: [{ evidence: "$regex: term", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-jwt-decode-authz",
    specialist: "security",
    source: "import jwt from \"jsonwebtoken\";\nexport function role(token: string) { return jwt.decode(token)?.role; }",
    expectedFindings: [{ evidence: "jwt.decode(token)", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-upload-filename",
    specialist: "security",
    source: "import { move } from \"fs-extra\";\nexport function store(req: { file: { originalname: string } }) { return move(req.file.path, `/uploads/${req.file.originalname}`); }",
    expectedFindings: [{ evidence: "req.file.originalname", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-ldap-injection",
    specialist: "security",
    source: "import ldap from \"ldapjs\";\nexport function find(client: ldap.Client, uid: string) { return client.search(\"ou=users,dc=example,dc=com\", { filter: `(uid=${uid})` }); }",
    expectedFindings: [{ evidence: "(uid=${uid})", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-tls-verify-disabled",
    specialist: "security",
    source: "import https from \"node:https\";\nconst agent = new https.Agent({ rejectUnauthorized: false });\nexport function get(url: string) { return https.get(url, { agent }); }",
    expectedFindings: [{ evidence: "rejectUnauthorized: false", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-state-changing-get",
    specialist: "security",
    source: "export function handle(req: { method: string; query: { to: string; amount: number } }, res: { end: () => void }) { if (req.method === \"GET\") { transfer(req.query.to, req.query.amount); } res.end(); }",
    expectedFindings: [{ evidence: "req.method === \"GET\"", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-cookie-no-flags",
    specialist: "security",
    source: "export function login(res: { cookie: (name: string, value: string) => void }, sid: string) { res.cookie(\"sid\", sid); }",
    expectedFindings: [{ evidence: "res.cookie(\"sid\", sid)", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-template-injection",
    specialist: "security",
    source: "import ejs from \"ejs\";\nexport function page(userInput: string) { return ejs.render(`<p><%= ${userInput} %></p>`); }",
    expectedFindings: [{ evidence: "ejs.render(`<p><%= ${userInput}", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-log-forging",
    specialist: "security",
    source: "export function audit(user: string, action: string) { console.log(`user=${user} action=${action}`); }",
    expectedFindings: [{ evidence: "console.log(`user=${user}", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-pickle-deserialize",
    specialist: "security",
    source: "import { loads } from \"pickle\";\nexport function restore(blob: Buffer) { return loads(blob); }",
    expectedFindings: [{ evidence: "loads(blob)", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Security: second batch negatives ---
  {
    id: "security-typed-nosql-filter",
    specialist: "security",
    source: "export function byEmail(db: { findOne: (q: { email: string }) => Promise<unknown> }, email: string) { return db.findOne({ email }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "findOne({ email })", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-bcrypt-compare",
    specialist: "security",
    source: "import bcrypt from \"bcryptjs\";\nexport function check(password: string, hash: string) { return bcrypt.compare(password, hash); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "bcrypt.compare(password, hash)", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-basename-upload",
    specialist: "security",
    source: "import path from \"node:path\";\nimport { move } from \"fs-extra\";\nexport function store(req: { file: { originalname: string; path: string } }) { return move(req.file.path, `/uploads/${path.basename(req.file.originalname)}`); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "path.basename(req.file.originalname)", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-csrf-token-verified",
    specialist: "security",
    source: "export function handle(req: { method: string; body: { csrf: string } }, res: { status: (n: number) => { end: () => void } }) { if (req.method === \"POST\" && req.body.csrf !== session.csrf) return res.status(403).end(); res.end(); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "req.body.csrf !== session.csrf", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-secure-cookie-flags",
    specialist: "security",
    source: "export function login(res: { cookie: (n: string, v: string, o: object) => void }, sid: string) { res.cookie(\"sid\", sid, { httpOnly: true, secure: true, sameSite: \"lax\" }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "res.cookie(\"sid\"", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-jwt-verify-signed",
    specialist: "security",
    source: "import jwt from \"jsonwebtoken\";\nexport function role(token: string, secret: string) { return jwt.verify(token, secret, { algorithms: [\"HS256\"] }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "jwt.verify(token, secret", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-escaped-template",
    specialist: "security",
    source: "import escapeHtml from \"escape-html\";\nexport function page(userInput: string) { return `<p>${escapeHtml(userInput)}</p>`; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "escapeHtml(userInput)", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-post-only-mutation",
    specialist: "security",
    source: "export function handle(req: { method: string; body: { to: string } }, res: { end: () => void }) { if (req.method !== \"POST\") return res.status(405).end(); transfer(req.body.to); res.end(); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "transfer(req.body.to)", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-allowlisted-redirect",
    specialist: "security",
    source: "const ALLOWED = new Set([\"/home\", \"/settings\"]);\nexport function go(res: { redirect: (u: string) => void }, next: string) { res.redirect(ALLOWED.has(next) ? next : \"/home\"); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "res.redirect(ALLOWED.has(next)", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "security-readonly-tls-default",
    specialist: "security",
    source: "import https from \"node:https\";\nexport function get(url: string) { return https.get(url); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "https.get(url)", category: "security" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Correctness: second batch positives ---
  {
    id: "correctness-inverted-comparison",
    specialist: "correctness",
    source: "export function max(a: number, b: number) { return a < b ? a : b; }",
    expectedFindings: [{ evidence: "a < b ? a : b", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-unreachable-code",
    specialist: "correctness",
    source: "export function value(flag: boolean) { if (flag) return 1; return 2; console.log(\"done\"); }",
    expectedFindings: [{ evidence: "console.log(\"done\")", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-wrong-variable",
    specialist: "correctness",
    source: "export function invoice(subtotal: number, tax: number) { const total = subtotal + tax; return subtotal * 1.1; }",
    expectedFindings: [{ evidence: "return subtotal * 1.1", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-date-mutation",
    specialist: "correctness",
    source: "export function addMonth(date: Date) { date.setMonth(date.getMonth() + 1); return date; }",
    expectedFindings: [{ evidence: "date.setMonth(", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-string-concat-number",
    specialist: "correctness",
    source: "export function label(index: number) { return \"item-\" + index + 1; }",
    expectedFindings: [{ evidence: "\"item-\" + index + 1", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-async-missing-return",
    specialist: "correctness",
    source: "export async function save(row: unknown) { await db.insert(row); }",
    expectedFindings: [{ evidence: "await db.insert(row)", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-negative-index",
    specialist: "correctness",
    source: "export function last(items: string[]) { return items[-1]; }",
    expectedFindings: [{ evidence: "items[-1]", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-precedence-bug",
    specialist: "correctness",
    source: "export function allow(a: boolean, b: boolean, c: boolean) { return a || b && c; }",
    expectedFindings: [{ evidence: "a || b && c", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-mutate-parameter-push",
    specialist: "correctness",
    source: "export function enqueue(queue: string[], job: string) { queue.push(job); }",
    expectedFindings: [{ evidence: "queue.push(job)", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-stale-closure",
    specialist: "correctness",
    source: "export function counters() { const fns = []; for (let i = 0; i < 3; i += 1) fns.push(() => i); return fns; }",
    expectedFindings: [{ evidence: "() => i", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Correctness: second batch negatives ---
  {
    id: "correctness-early-return-guard",
    specialist: "correctness",
    source: "export function value(flag: boolean) { if (!flag) return 0; return compute(); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "return compute()", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-immutable-date-copy",
    specialist: "correctness",
    source: "export function addMonth(date: Date) { const next = new Date(date.getTime()); next.setMonth(next.getMonth() + 1); return next; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "next.setMonth(", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-awaited-save",
    specialist: "correctness",
    source: "export async function save(row: unknown) { return await db.insert(row); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "await db.insert(row)", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-explicit-precedence",
    specialist: "correctness",
    source: "export function allow(a: boolean, b: boolean, c: boolean) { return a || (b && c); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "a || (b && c)", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-numeric-addition",
    specialist: "correctness",
    source: "export function total(a: number, b: number) { return a + b; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "a + b", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-copy-before-push",
    specialist: "correctness",
    source: "export function enqueue(queue: readonly string[], job: string) { return [...queue, job]; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "[...queue, job]", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-last-element",
    specialist: "correctness",
    source: "export function last(items: string[]) { return items[items.length - 1]; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "items[items.length - 1]", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-let-closure",
    specialist: "correctness",
    source: "export function counters() { const fns = []; for (const i of [0, 1, 2]) fns.push(() => i); return fns; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "() => i", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-template-concat",
    specialist: "correctness",
    source: "export function label(index: number) { return `item-${index + 1}`; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "item-${index + 1}", category: "correctness" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-returned-value-used",
    specialist: "correctness",
    source: "export function save(row: unknown) { const id = db.insert(row); return id; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "db.insert(row)", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Reliability: second batch positives ---
  {
    id: "reliability-unclosed-connection",
    specialist: "reliability",
    source: "export async function rows(url: string) { const conn = await connect(url); return conn.query(\"SELECT 1\"); }",
    expectedFindings: [{ evidence: "conn.query(\"SELECT 1\")", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-uncaught-exception-swallow",
    specialist: "reliability",
    source: "process.on(\"uncaughtException\", () => {});\nprocess.on(\"unhandledRejection\", () => {});",
    expectedFindings: [{ evidence: "uncaughtException", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-infinite-retry",
    specialist: "reliability",
    source: "export async function forever(call: () => Promise<void>) { while (true) { try { await call(); } catch {} } }",
    expectedFindings: [{ evidence: "while (true)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-sigterm-no-drain",
    specialist: "reliability",
    source: "process.on(\"SIGTERM\", () => { process.exit(0); });",
    expectedFindings: [{ evidence: "process.exit(0)", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-then-no-catch",
    specialist: "reliability",
    source: "export function audit(items: string[]) { items.forEach((item) => send(item).then((ok) => log(ok))); }",
    expectedFindings: [{ evidence: ".then((ok)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-no-request-abort",
    specialist: "reliability",
    source: "export async function slow(url: string) { return await fetch(url); }",
    expectedFindings: [{ evidence: "await fetch(url)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-missing-lease-release",
    specialist: "reliability",
    source: "export async function work(lease: { release: () => Promise<void> }, fn: () => Promise<void>) { await lease.acquire(); await fn(); }",
    expectedFindings: [{ evidence: "await fn()", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-json-parse-uncaught",
    specialist: "reliability",
    source: "export function config(raw: string) { return JSON.parse(raw); }",
    expectedFindings: [{ evidence: "JSON.parse(raw)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-missing-retry-budget",
    specialist: "reliability",
    source: "export async function call(call: () => Promise<void>) { for (let i = 0; i < 100; i += 1) { try { await call(); break; } catch {} } }",
    expectedFindings: [{ evidence: "catch {}", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-sync-heavy-startup",
    specialist: "reliability",
    source: "import { execSync } from \"node:child_process\";\nexport const version = execSync(\"git rev-parse HEAD\").toString().trim();",
    expectedFindings: [{ evidence: "execSync(\"git rev-parse HEAD\")", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },

  // --- Reliability: second batch negatives ---
  {
    id: "reliability-connection-finally-close",
    specialist: "reliability",
    source: "export async function rows(url: string) { const conn = await connect(url); try { return await conn.query(\"SELECT 1\"); } finally { await conn.end(); } }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "conn.query(\"SELECT 1\")", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-exception-logged-exit",
    specialist: "reliability",
    source: "process.on(\"uncaughtException\", (error) => { console.error(error); process.exit(1); });",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "uncaughtException", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-bounded-attempts",
    specialist: "reliability",
    source: "export async function call(fn: () => Promise<void>, attempts = 3) { for (let i = 0; i < attempts; i += 1) { try { await fn(); return; } catch (error) { if (i === attempts - 1) throw error; } } }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "i < attempts", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-graceful-drain",
    specialist: "reliability",
    source: "process.on(\"SIGTERM\", async () => { await server.close(); await pool.end(); process.exit(0); });",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "process.exit(0)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-caught-rejection",
    specialist: "reliability",
    source: "export function audit(items: string[]) { items.forEach((item) => send(item).then((ok) => log(ok)).catch((error) => report(error))); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: ".then((ok)", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-lease-finally",
    specialist: "reliability",
    source: "export async function work(lease: { release: () => Promise<void> }, fn: () => Promise<void>) { await lease.acquire(); try { await fn(); } finally { await lease.release(); } }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "await lease.release()", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-parse-guarded",
    specialist: "reliability",
    source: "export function config(raw: string) { try { return JSON.parse(raw); } catch { return {}; } }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "JSON.parse(raw)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-retry-with-delay",
    specialist: "reliability",
    source: "export async function call(fn: () => Promise<void>) { for (let i = 0; i < 5; i += 1) { try { await fn(); return; } catch { await new Promise((r) => setTimeout(r, 250 * (i + 1))); } } }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "setTimeout(r, 250 * (i + 1))", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-async-spawn",
    specialist: "reliability",
    source: "import { spawn } from \"node:child_process\";\nexport function run(cmd: string) { const child = spawn(cmd); child.on(\"error\", report); return child; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "spawn(cmd)", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-idempotent-retry-safe",
    specialist: "reliability",
    source: "export async function deliver(id: string, send: () => Promise<void>) { await db.markSent(id); await send(); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "await send()", category: "reliability" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Performance: second batch positives ---
  {
    id: "performance-nested-loop-compare",
    specialist: "performance",
    source: "export function commonPairs(a: string[], b: string[]) { const out = []; for (const x of a) for (const y of b) if (x === y) out.push([x, y]); return out; }",
    expectedFindings: [{ evidence: "for (const y of b)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-spread-max",
    specialist: "performance",
    source: "export function peak(values: number[]) { return Math.max(...values); }",
    expectedFindings: [{ evidence: "Math.max(...values)", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-object-keys-in-loop",
    specialist: "performance",
    source: "export function flatten(nested: Record<string, Record<string, number>>) { const out = []; for (const group of Object.values(nested)) for (const key of Object.keys(group)) out.push([key, group[key]]); return out; }",
    expectedFindings: [{ evidence: "Object.keys(group)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-unbounded-select",
    specialist: "performance",
    source: "export function events(db: { query: (sql: string) => Promise<unknown[]> }) { return db.query(\"SELECT * FROM events\"); }",
    expectedFindings: [{ evidence: "SELECT * FROM events", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-indexof-in-loop",
    specialist: "performance",
    source: "export function rank(order: string[], candidates: string[]) { return candidates.map((name) => order.indexOf(name)); }",
    expectedFindings: [{ evidence: "order.indexOf(name)", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-serial-file-io",
    specialist: "performance",
    source: "import { readFile } from \"node:fs/promises\";\nexport async function loadAll(paths: string[]) { const out = []; for (const path of paths) out.push(await readFile(path, \"utf8\")); return out; }",
    expectedFindings: [{ evidence: "await readFile(path", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-regex-replace-global-loop",
    specialist: "performance",
    source: "export function scrub(lines: string[]) { return lines.map((line) => line.replace(/\\s+/g, \" \")); }",
    expectedFindings: [{ evidence: "line.replace(/\\s+/g", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-structural-clone-per-call",
    specialist: "performance",
    source: "export function snapshot(state: object) { return structuredClone(state); }",
    expectedFindings: [{ evidence: "structuredClone(state)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-missing-pagination",
    specialist: "performance",
    source: "export function allUsers(db: { query: (sql: string) => Promise<unknown[]> }) { return db.query(\"SELECT id, name FROM users\"); }",
    expectedFindings: [{ evidence: "SELECT id, name FROM users", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-repeated-sort",
    specialist: "performance",
    source: "export function ranked(scores: Array<{ name: string; score: number }>) { return [...scores].sort((a, b) => b.score - a.score); }",
    expectedFindings: [{ evidence: "[...scores].sort(", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },

  // --- Performance: second batch negatives ---
  {
    id: "performance-any-join",
    specialist: "performance",
    source: "export function overlap(a: string[], b: string[]) { return db.query(\"SELECT * FROM t WHERE id = ANY($1)\", [[...a, ...b]]); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "ANY($1)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-single-pass-max",
    specialist: "performance",
    source: "export function peak(values: number[]) { let max = -Infinity; for (const value of values) if (value > max) max = value; return max; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "value > max", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-limited-select",
    specialist: "performance",
    source: "export function events(db: { query: (sql: string) => Promise<unknown[]> }) { return db.query(\"SELECT * FROM events ORDER BY id DESC LIMIT 100\"); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "SELECT * FROM events", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-set-dedup",
    specialist: "performance",
    source: "export function unique(values: string[]) { return [...new Set(values)]; }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "new Set(values)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-hoisted-regex",
    specialist: "performance",
    source: "const WS = /\\s+/g;\nexport function scrub(lines: string[]) { return lines.map((line) => line.replace(WS, \" \")); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "line.replace(WS", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-parallel-file-io",
    specialist: "performance",
    source: "import { readFile } from \"node:fs/promises\";\nexport function loadAll(paths: string[]) { return Promise.all(paths.map((path) => readFile(path, \"utf8\"))); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "readFile(path", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-precomputed-order",
    specialist: "performance",
    source: "const rank = new Map<string, number>();\nexport function positions(candidates: string[]) { return candidates.map((name) => rank.get(name) ?? -1); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "rank.get(name)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-cursor-pagination",
    specialist: "performance",
    source: "export function page(db: { query: (sql: string, params: unknown[]) => Promise<unknown[]> }, cursor: string) { return db.query(\"SELECT * FROM events WHERE id > $1 ORDER BY id LIMIT 100\", [cursor]); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "SELECT * FROM events WHERE id > $1", category: "performance" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-single-sort-needed",
    specialist: "performance",
    source: "export function topThree(scores: number[]) { return [...scores].sort((a, b) => b - a).slice(0, 3); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "[...scores].sort(", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-flat-map",
    specialist: "performance",
    source: "export function flatten(groups: string[][]) { return groups.flat(); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "groups.flat()", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Testing: second batch positives ---
  {
    id: "testing-console-log-assert",
    specialist: "testing",
    source: "import { test } from \"node:test\";\nexport function suite() { test(\"value\", () => { console.log(compute()); }); }",
    expectedFindings: [{ evidence: "console.log(compute())", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-tautology",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"works\", () => { expect(true).toBe(true); }); }",
    expectedFindings: [{ evidence: "expect(true).toBe(true)", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-real-network",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"api\", async () => { const res = await fetch(\"https://api.example.com/users\"); expect(res.ok).toBe(true); }); }",
    expectedFindings: [{ evidence: "fetch(\"https://api.example.com/users\")", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-sleep-wait",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"eventually\", async () => { await new Promise((r) => setTimeout(r, 500)); expect(flag).toBe(true); }); }",
    expectedFindings: [{ evidence: "setTimeout(r, 500)", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-shared-mutable-fixture",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nconst store = { items: [] as string[] };\nexport function suite() { test(\"a\", () => { store.items.push(\"x\"); }); test(\"b\", () => { expect(store.items).toContain(\"x\"); }); }",
    expectedFindings: [{ evidence: "store.items.push(\"x\")", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-empty-catch-assert",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"handles\", () => { try { risky(); } catch {} expect(true).toBe(true); }); }",
    expectedFindings: [{ evidence: "catch {}", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-ignored-failure",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"maybe\", () => { expect.soft(bad()).toBe(true); }); }",
    expectedFindings: [{ evidence: "expect.soft(", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-missing-negative-case",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function isAdult(age: number) { return age >= 18; }\nexport function suite() { test(\"adult\", () => { expect(isAdult(30)).toBe(true); }); }",
    expectedFindings: [{ evidence: "isAdult(30)", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-random-input",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"any\", () => { expect(parse(Math.random().toString())).toBeDefined(); }); }",
    expectedFindings: [{ evidence: "Math.random()", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-todo-placeholder",
    specialist: "testing",
    source: "import { test } from \"node:test\";\nexport function suite() { test.todo(\"cover retries\"); }",
    expectedFindings: [{ evidence: "test.todo(", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },

  // --- Testing: second batch negatives ---
  {
    id: "testing-branch-coverage",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test.each([[0], [-1], [18], [200]])(\"age %i\", (age) => { expect(isAdult(age)).toBe(age >= 18); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "test.each([[0], [-1], [18], [200]])", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-mocked-time-deterministic",
    specialist: "testing",
    source: "import { expect, test, vi } from \"vitest\";\nexport function suite() { test(\"expires\", () => { vi.setSystemTime(new Date(\"2026-01-01\")); expect(isExpired(token)).toBe(true); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "vi.setSystemTime(", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-assertion-count",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"pair\", () => { expect.assertions(2); expect(a()).toBe(1); expect(b()).toBe(2); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "expect.assertions(2)", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-tmp-cleanup",
    specialist: "testing",
    source: "import { afterEach, expect, test } from \"vitest\";\nimport { mkdtempSync, rmSync } from \"node:fs\";\nimport { tmpdir } from \"node:os\";\nconst dirs: string[] = [];\nafterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true })));\nexport function suite() { test(\"writes\", () => { const dir = mkdtempSync(`${tmpdir()}/t-`); dirs.push(dir); expect(dir).toContain(\"t-\"); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "mkdtempSync(", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-public-contract",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"format\", () => { expect(formatCurrency(1234.5)).toBe(\"$1,234.50\"); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "formatCurrency(1234.5)", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-seeded-random",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"shuffle\", () => { const rng = mulberry32(42); expect(shuffle([1, 2, 3], rng)).toHaveLength(3); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "mulberry32(42)", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-mocked-boundary",
    specialist: "testing",
    source: "import { expect, test, vi } from \"vitest\";\nvi.mock(\"./db\");\nexport function suite() { test(\"uses db\", async () => { await save({ id: 1 }); expect(db.insert).toHaveBeenCalledWith({ id: 1 }); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "vi.mock(\"./db\")", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-explicit-error-path",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"zero\", () => { expect(() => divide(1, 0)).toThrow(\"zero\"); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "divide(1, 0)", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-isolated-fixtures",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"isolated\", () => { const input = freshFixture(); expect(transform(input)).not.toBe(input); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "freshFixture()", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-no-snapshot",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nexport function suite() { test(\"fields\", () => { const user = makeUser(); expect(user).toMatchObject({ id: expect.any(String), name: expect.any(String) }); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "toMatchObject({ id: expect.any(String)", category: "testing" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },

  // --- Final negative cases completing the 20/20 per-specialist target ---
  {
    id: "security-parameterized-nosql-update",
    specialist: "security",
    source: "export async function rename(db: { updateOne: (filter: { email: string }, set: { name: string }) => Promise<unknown> }, email: string, name: string) { return db.updateOne({ email }, { name }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "updateOne({ email }, { name })", category: "security" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "correctness-discarded-promise-documented",
    specialist: "correctness",
    source: "export function audit(event: unknown) { void persist(event).catch(report); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "void persist(event)", category: "correctness" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "reliability-healthcheck-no-throw",
    specialist: "reliability",
    source: "export async function health(checks: Array<() => Promise<boolean>>) { const results = await Promise.all(checks.map((check) => check().catch(() => false))); return results.every(Boolean); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "check().catch(() => false)", category: "reliability" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "performance-chunked-processing",
    specialist: "performance",
    source: "export async function ingest(items: string[], worker: (item: string) => Promise<void>) { for (let i = 0; i < items.length; i += 10) await Promise.all(items.slice(i, i + 10).map(worker)); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "items.slice(i, i + 10).map(worker)", category: "performance" }],
    split: "development",
    provenance: "synthetic-agent-authored"
  },
  {
    id: "testing-property-based",
    specialist: "testing",
    source: "import { expect, test } from \"vitest\";\nimport fc from \"fast-check\";\nexport function suite() { test(\"roundtrip\", () => { fc.assert(fc.property(fc.string(), (s) => decode(encode(s)) === s)); }); }",
    expectedFindings: [],
    falsePositiveLabels: [{ evidence: "fc.assert(fc.property(", category: "testing" }],
    split: "heldout",
    provenance: "synthetic-agent-authored"
  }
];

/** Returns corpus cases for one partition; cases without a split count as development. */
export function selectGoldenReviewCorpus(split: GoldenReviewSplit): GoldenReviewCase[] {
  return GOLDEN_REVIEW_CORPUS.filter((entry) => (entry.split ?? "development") === split);
}
