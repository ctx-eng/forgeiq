import { approveRemediationJob, authorize, rejectRemediationJob } from "@/lib/forgeiq";
import { jsonSuccess, parseJsonBody, routeHandler } from "@/lib/forgeiq/http";
import { remediationDecisionSchema } from "@/lib/forgeiq/schemas";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return routeHandler(async () => {
    const principal = await authorize(request, "remediation:approve");
    const { id } = await context.params;
    const body = await parseJsonBody(request, remediationDecisionSchema);
    if (body.decision === "approve") {
      const job = await approveRemediationJob(id, principal, body.note);
      return jsonSuccess(job, {});
    }
    const job = await rejectRemediationJob(id, principal, body.reason);
    return jsonSuccess(job, {});
  })(request);
}
