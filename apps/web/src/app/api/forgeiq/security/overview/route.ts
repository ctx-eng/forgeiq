import { authorize, getSecurityOverview } from "@/lib/forgeiq";
import { jsonSuccess, routeHandler } from "@/lib/forgeiq/http";

export const dynamic = "force-dynamic";

export const GET = routeHandler(async ({ request }) => {
  await authorize(request, "security:read");
  const overview = await getSecurityOverview();
  return jsonSuccess(overview, {});
});
