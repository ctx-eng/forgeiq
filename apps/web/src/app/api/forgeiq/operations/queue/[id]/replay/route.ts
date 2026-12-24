import { authorize, replayDeadLetterJob } from "@/lib/forgeiq";
import { jsonSuccess, parseJsonBody, routeHandler } from "@/lib/forgeiq/http";
import { replayJobSchema } from "@/lib/forgeiq/schemas";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return routeHandler(async () => {
    const principal = await authorize(request, "queue:replay");
    const { id } = await context.params;
    const body = await parseJsonBody(request, replayJobSchema);
    const job = await replayDeadLetterJob(id, principal, body.note);
    return jsonSuccess(job, {});
  })(request);
}
