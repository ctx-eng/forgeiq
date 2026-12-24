import type { DiffLine } from "../types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Anchor used for every demo fixture timestamp so the snapshot always looks current. */
export const DEMO_NOW = new Date();

export function minutesAgo(minutes: number): string {
  return new Date(DEMO_NOW.getTime() - minutes * MINUTE).toISOString();
}

export function hoursAgo(hours: number): string {
  return new Date(DEMO_NOW.getTime() - hours * HOUR).toISOString();
}

export function daysAgo(days: number): string {
  return new Date(DEMO_NOW.getTime() - days * DAY).toISOString();
}

export function hoursAhead(hours: number): string {
  return new Date(DEMO_NOW.getTime() + hours * HOUR).toISOString();
}

export function daysAhead(days: number): string {
  return new Date(DEMO_NOW.getTime() + days * DAY).toISOString();
}

export function addMs(iso: string, ms: number): string {
  return new Date(new Date(iso).getTime() + ms).toISOString();
}

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Ascending list of `count` UTC day keys ending with today. */
export function lastDays(count: number): string[] {
  const today = startOfUtcDay(DEMO_NOW);
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    keys.push(new Date(today.getTime() - i * DAY).toISOString().slice(0, 10));
  }
  return keys;
}

export function isoOnDay(dayKey: string, hourUtc = 9, minuteUtc = 0): string {
  return `${dayKey}T${String(hourUtc).padStart(2, "0")}:${String(minuteUtc).padStart(2, "0")}:00.000Z`;
}

/** Deterministic hex digest for demo fingerprints (not cryptographic). */
export function stableHex(input: string, length = 40): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  let out = "";
  let state = (h1 ^ (h2 >>> 3)) >>> 0;
  const second = (h2 ^ (h1 >>> 5)) >>> 0;
  for (let i = 0; i < length; i += 1) {
    state = Math.imul(state ^ (state >>> 13), 1274126177) >>> 0;
    out += ((state ^ (second >>> (i % 24))) & 0xf).toString(16);
  }
  return out;
}

export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}

/**
 * Parses a compact unified diff (as produced by the backend review engine)
 * into renderable diff lines with old/new file line numbers.
 */
export function parseUnifiedDiff(patch: string): DiffLine[] {
  const lines: DiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;

  for (const raw of patch.replace(/\r\n/g, "\n").split("\n")) {
    if (raw.startsWith("@@")) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
      if (match) {
        oldLine = Number(match[1]);
        newLine = Number(match[2]);
        lines.push({ kind: "hunk", oldLine: null, newLine: null, content: raw });
      }
      continue;
    }
    if (raw.startsWith("\\") || raw === "") continue;
    if (raw.startsWith("+")) {
      lines.push({ kind: "add", oldLine: null, newLine, content: raw.slice(1) });
      newLine += 1;
    } else if (raw.startsWith("-")) {
      lines.push({ kind: "del", oldLine, newLine: null, content: raw.slice(1) });
      oldLine += 1;
    } else {
      lines.push({
        kind: "context",
        oldLine,
        newLine,
        content: raw.startsWith(" ") ? raw.slice(1) : raw,
      });
      oldLine += 1;
      newLine += 1;
    }
  }

  return lines;
}

export function findLineByAnchor(lines: DiffLine[], anchor: string): number | null {
  for (const line of lines) {
    if (line.kind === "hunk") continue;
    if (line.content.includes(anchor)) {
      if (line.newLine !== null) return line.newLine;
      let cursor = lines.indexOf(line) + 1;
      while (cursor < lines.length) {
        const next = lines[cursor];
        if (next && next.newLine !== null) return next.newLine;
        cursor += 1;
      }
    }
  }
  return null;
}

export function countDiffStats(lines: DiffLine[]): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const line of lines) {
    if (line.kind === "add") additions += 1;
    if (line.kind === "del") deletions += 1;
  }
  return { additions, deletions };
}

export function languageFromPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    ts: "TypeScript",
    tsx: "TSX",
    js: "JavaScript",
    jsx: "JSX",
    json: "JSON",
    md: "Markdown",
    rs: "Rust",
    go: "Go",
    py: "Python",
    tf: "Terraform",
    yml: "YAML",
    yaml: "YAML",
    css: "CSS",
  };
  return map[ext] ?? "Text";
}
