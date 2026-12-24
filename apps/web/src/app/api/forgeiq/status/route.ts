import { getPlatformStatus } from "@/lib/forgeiq";
import { jsonSuccess, routeHandler } from "@/lib/forgeiq/http";

export const dynamic = "force-dynamic";

export const GET = routeHandler(async () => {
  const status = await getPlatformStatus();
  return jsonSuccess(status, {});
});
