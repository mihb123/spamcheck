import { listTakedowns, pageParams, pick, TAKEDOWN_FILTERS } from "@/lib/admin";
import { authenticateAdmin } from "@/lib/auth/session";
import { ok, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateAdmin(req);
  const sp = new URL(req.url).searchParams;
  return ok(await listTakedowns({ ...pageParams(sp), filter: pick(sp.get("status"), TAKEDOWN_FILTERS, "pending") }));
});
