import { z } from "zod";

export const severitySchema = z.enum(["critical", "high", "medium", "low", "info"]);
export const specialistSchema = z.enum(["security", "correctness", "reliability", "performance", "testing"]);
export const providerKindSchema = z.enum(["openai", "openai-compatible", "anthropic", "gemini"]);
export const remediationActionSchema = z.enum([
  "dependency-bump",
  "code-patch",
  "remove-dependency",
  "escalate",
  "none",
]);

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

export const onboardingDisclosureSchema = z.object({
  sourceCodeDisclosure: z.literal(true, {
    error: "Acknowledge that AI review is opt-in and only sends changed source to the selected provider when enabled.",
  }),
  remediationApproval: z.literal(true, {
    error: "Acknowledge that remediation requires human approval and never auto-merges.",
  }),
  retentionPolicy: z.literal(true, {
    error: "Acknowledge the finding retention and secret-handling policy.",
  }),
});

export const providerFormSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60, "Keep the name under 60 characters"),
  kind: providerKindSchema,
  endpoint: z
    .string()
    .trim()
    .min(1, "Endpoint is required")
    .refine(isHttpsUrl, "Endpoint must be a valid https:// URL"),
  model: z.string().trim().min(2, "Enter a model identifier").max(100),
  apiKey: z
    .string()
    .optional()
    .refine((value) => !value || value.length >= 12, "API keys are at least 12 characters"),
  isDefault: z.boolean(),
  specialists: z.array(specialistSchema).min(1, "Assign at least one specialist"),
});

export type ProviderFormValues = z.infer<typeof providerFormSchema>;

export const aiRuntimeSchema = z.object({
  maxModelCalls: z.number({ error: "Enter a number" }).int("Use a whole number").min(1, "At least 1 model call").max(100, "At most 100 model calls"),
  requestTimeoutMs: z
    .number()
    .int("Use a whole number")
    .min(5000, "Minimum 5,000 ms")
    .max(600000, "Maximum 600,000 ms"),
  maxRetries: z.number({ error: "Enter a number" }).int("Use a whole number").min(0, "Minimum 0").max(5, "At most 5 retries"),
  maxOutputTokens: z.number({ error: "Enter a number" }).int("Use a whole number").min(256, "Minimum 256 tokens").max(64000, "Maximum 64,000 tokens"),
  maxInputTokens: z.number({ error: "Enter a number" }).int("Use a whole number").min(1000, "Minimum 1,000 tokens").max(1000000, "Maximum 1,000,000 tokens"),
  structuredOutput: z.boolean(),
});

export type AiRuntimeFormValues = z.infer<typeof aiRuntimeSchema>;

export const aiReviewOptInSchema = z.object({
  aiReviewOptIn: z.boolean(),
});

export const forbiddenDependencySchema = z.object({
  id: z.string(),
  package: z.string().trim().min(1, "Package name is required").max(120),
  reason: z.string().trim().min(3, "Add a short reason").max(240),
  severity: severitySchema,
});

export const forbiddenImportSchema = z.object({
  id: z.string(),
  from: z.string().trim().min(1, "From glob is required").max(160),
  to: z.string().trim().min(1, "To target is required").max(160),
  reason: z.string().trim().min(3, "Add a short reason").max(240),
  severity: severitySchema,
});

export const exemptionSchema = z.object({
  id: z.string(),
  scope: z.string().trim().min(1, "Scope is required").max(240),
  actor: z.string().trim().min(1, "Actor is required").max(80),
  reason: z.string().trim().min(3, "Add a short reason").max(240),
  expiresAt: z.string().nullable(),
});

export const reviewPolicyFormSchema = z.object({
  minimumSeverity: severitySchema,
  commentSeverityThreshold: severitySchema,
  requiredSpecialists: z.array(specialistSchema).min(1, "Select at least one required specialist"),
  securityReviewEnforced: z.boolean(),
  autoReviewOnOpen: z.boolean(),
  skipDraftPullRequests: z.boolean(),
  forbiddenDependencies: z.array(forbiddenDependencySchema),
  forbiddenFileImports: z.array(forbiddenImportSchema),
  dependencyCyclePolicy: z.object({
    enabled: z.boolean(),
    scope: z.enum(["packages", "files"]),
    severity: severitySchema,
  }),
  exemptions: z.array(exemptionSchema),
  reviewInstructions: z
    .string()
    .trim()
    .min(20, "Review instructions should be at least 20 characters")
    .max(4000, "Keep instructions under 4,000 characters"),
});

export type ReviewPolicyFormValues = z.infer<typeof reviewPolicyFormSchema>;

export const securityPolicyFormSchema = z.object({
  gateSeverity: severitySchema,
  maxPatchFiles: z.number({ error: "Enter a number" }).int().min(1, "At least 1 file").max(100, "At most 100 files"),
  maxPatchBytes: z.number({ error: "Enter a number" }).int().min(1024, "Minimum 1 KB").max(10485760, "Maximum 10 MB"),
  maxFindingsPerSweep: z.number({ error: "Enter a number" }).int().min(1, "At least 1 finding").max(200, "At most 200 findings"),
  maxSandboxRuns: z.number({ error: "Enter a number" }).int().min(0, "Minimum 0").max(50, "At most 50 runs"),
  blockedPackages: z.array(
    z.object({
      packageName: z.string().trim().min(1, "Package name is required").max(140),
      reason: z.string().trim().min(3, "Add a short reason").max(240),
    })
  ),
  retentionDays: z.number({ error: "Enter a number" }).int().min(7, "Minimum 7 days").max(3650, "Maximum 3,650 days"),
  storeProviderPayloads: z.boolean(),
  requireHumanApproval: z.literal(true, { error: "Human approval is required for every fix PR by policy." }),
});

export type SecurityPolicyFormValues = z.infer<typeof securityPolicyFormSchema>;

export const organizationFormSchema = z.object({
  name: z.string().trim().min(2, "Organization name must be at least 2 characters").max(80),
  slug: z
    .string()
    .trim()
    .min(2, "Slug must be at least 2 characters")
    .max(48, "Slug must be under 48 characters")
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and single hyphens"),
  billingEmail: z.string().trim().email("Enter a valid billing email"),
  securityContact: z.string().trim().email("Enter a valid security contact email"),
  region: z.enum(["us-east-1", "us-west-2", "eu-west-1", "ap-southeast-1"]),
  dataRetentionDays: z.number({ error: "Enter a number" }).int().min(7, "Minimum 7 days").max(3650, "Maximum 3,650 days"),
});

export type OrganizationFormValues = z.infer<typeof organizationFormSchema>;

export const inviteMemberSchema = z.object({
  email: z.string().trim().email("Enter a valid work email"),
  role: z.enum(["Admin", "Maintainer", "Member", "Auditor"]),
});

export type InviteMemberValues = z.infer<typeof inviteMemberSchema>;
