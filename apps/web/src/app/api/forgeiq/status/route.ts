import { authorizeAdmin, getPlatformStatus } from "@/lib/forgeiq";
import { jsonSuccess, routeHandler } from "@/lib/forgeiq/http";

export const dynamic = "force-dynamic";

export const GET = routeHandler(async ({ request }) => {
  // Platform status reports internal configuration and database state, so it
  // requires authentication and administrator authorization (fail closed).
  await authorizeAdmin(request);
  const status = await getPlatformStatus();
  return jsonSuccess(status, {});
});
