import { authenticateAdmin } from "@/lib/auth/session";
import { ok, route } from "@/lib/http";
import { isDay } from "@/lib/seo/days";
import { auditDetail } from "@/lib/seo/snapshot";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateAdmin(req);
  const day = new URL(req.url).searchParams.get("day");
  return ok(await auditDetail(isDay(day) ? day : null));
});
