import { authorize, publishRemediationFix } from "@/lib/forgeiq";
import { jsonSuccess, parseJsonBody, routeHandler } from "@/lib/forgeiq/http";
import { publishRemediationSchema } from "@/lib/forgeiq/schemas";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return routeHandler(async () => {
    const principal = await authorize(request, "remediation:publish");
    const { id } = await context.params;
    const body = await parseJsonBody(request, publishRemediationSchema);
    const job = await publishRemediationFix(id, principal, {
      draft: body.draft,
      ...(body.baseRef ? { baseRef: body.baseRef } : {}),
    });
    return jsonSuccess(job, {});
  })(request);
}
