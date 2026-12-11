import { listAdminPhones, pageParams, pick, PHONE_FILTERS } from "@/lib/admin";
import { authenticateAdmin } from "@/lib/auth/session";
import { ok, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateAdmin(req);
  const sp = new URL(req.url).searchParams;
  return ok(await listAdminPhones({ ...pageParams(sp), filter: pick(sp.get("status"), PHONE_FILTERS, "blocked") }));
});
