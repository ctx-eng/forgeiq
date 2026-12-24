import { authorize, getRemediationJob } from "@/lib/forgeiq";
import { jsonSuccess, routeHandler } from "@/lib/forgeiq/http";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  return routeHandler(async () => {
    await authorize(request, "remediation:read");
    const { id } = await context.params;
    const job = await getRemediationJob(id);
    return jsonSuccess(job, {});
  })(request);
}
