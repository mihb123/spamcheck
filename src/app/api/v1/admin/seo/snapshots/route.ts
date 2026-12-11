import { authenticateAdmin } from "@/lib/auth/session";
import { ok, route } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import { takeSnapshot } from "@/lib/seo/snapshot";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  await authenticateAdmin(req);
  await enforceRateLimit("seo:snapshot", 1, 60);
  return ok(await takeSnapshot("manual"), 201);
});
