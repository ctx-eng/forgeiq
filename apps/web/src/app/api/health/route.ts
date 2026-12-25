import { jsonSuccess, routeHandler } from "@/lib/forgeiq/http";

export const dynamic = "force-dynamic";

export const GET = routeHandler(async () => {
  // Minimal operational response. No authentication, no database, no internal
  // configuration or version details are exposed here.
  return jsonSuccess({ status: "ok" }, {});
});
