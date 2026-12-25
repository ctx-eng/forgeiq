import { authorize, dismissSecurityFinding, getSecurityFinding } from "@/lib/forgeiq";
import { jsonSuccess, parseJsonBody, routeHandler } from "@/lib/forgeiq/http";
import { ForgeIQServiceError } from "@/lib/forgeiq/errors";
import { dismissFindingSchema } from "@/lib/forgeiq/schemas";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ fingerprint: string }> };

function assertFingerprint(value: string): string {
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(value)) {
    throw new ForgeIQServiceError("INVALID_REQUEST", "Finding fingerprint has an invalid format.");
  }
  return value;
}

export async function GET(request: Request, context: Context) {
  return routeHandler(async () => {
    await authorize(request, "security:read");
    const { fingerprint } = await context.params;
    const finding = await getSecurityFinding(assertFingerprint(fingerprint));
    return jsonSuccess(finding, {});
  })(request);
}

export async function POST(request: Request, context: Context) {
  return routeHandler(async () => {
    const principal = await authorize(request, "security:dismiss");
    const { fingerprint } = await context.params;
    const body = await parseJsonBody(request, dismissFindingSchema);
    const finding = await dismissSecurityFinding(assertFingerprint(fingerprint), principal, body.note);
    return jsonSuccess(finding, {});
  })(request);
}
