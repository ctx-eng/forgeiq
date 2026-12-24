import { z } from "zod";

// These literals mirror the backend contract unions; the compiler checks the
// service filter types against them at the call sites.
const severityEnum = z.enum(["critical", "high", "medium", "low", "info"]);
const findingStatusEnum = z.enum(["open", "triaged", "fix-proposed", "fix-validated", "pr-open", "resolved", "dismissed"]);
const findingCategoryEnum = z.enum(["malware", "dependency", "code-security", "secret", "code-quality"]);
const remediationStateEnum = z.enum([
  "planned",
  "patch-generated",
  "validating",
  "validated",
  "approved",
  "published",
  "failed",
  "rejected",
  "escalated",
]);

const csv = <T extends string>(values: readonly T[]) =>
  z
    .string()
    .optional()
    .transform((raw) =>
      (raw ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
    )
    .pipe(z.array(z.enum(values as [T, ...T[]])));

const optionalText = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

const isoDate = z
  .string()
  .trim()
  .optional()
  .refine((value) => !value || !Number.isNaN(Date.parse(value)), "must be an ISO date")
  .transform((value) => (value ? new Date(value).toISOString() : undefined));

export const securityFindingsQuerySchema = z.object({
  severity: csv(severityEnum.options),
  status: csv(findingStatusEnum.options),
  category: csv(findingCategoryEnum.options),
  provider: optionalText,
  repository: optionalText,
  q: optionalText,
  from: isoDate,
  to: isoDate,
  sort: z.enum(["first-detected", "last-seen", "severity"]).optional().default("last-seen"),
  direction: z.enum(["asc", "desc"]).optional().default("desc"),
});

export const remediationJobsQuerySchema = z.object({
  state: csv(remediationStateEnum.options),
  repository: optionalText,
  action: z.enum(["dependency-bump", "code-patch", "remove-dependency", "escalate", "none"]).optional(),
  q: optionalText,
});

export const queueQuerySchema = z.object({
  state: z.enum(["queued", "leased", "completed", "dead_letter"]).optional(),
  repository: optionalText,
  q: optionalText,
});

export const auditQuerySchema = z.object({
  repository: optionalText,
  action: optionalText,
});

export const dismissFindingSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export const remediationDecisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve"), note: z.string().trim().max(500).optional() }),
  z.object({ decision: z.literal("reject"), reason: z.string().trim().min(3).max(500) }),
]);

export const publishRemediationSchema = z.object({
  draft: z.boolean().optional().default(true),
  baseRef: z
    .string()
    .trim()
    .max(200)
    .regex(/^[A-Za-z0-9._/-]+$/, "baseRef contains unsupported characters")
    .optional(),
});

export const replayJobSchema = z.object({
  confirm: z.literal(true, { error: "Replay must be explicitly confirmed." }),
  note: z.string().trim().max(500).optional(),
});
