import { authenticateAdmin } from "@/lib/auth/session";
import { ApiError, ok, route } from "@/lib/http";
import { GoogleError } from "@/lib/seo/google";
import { gscTable, parseRange } from "@/lib/seo/snapshot";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateAdmin(req);
  const sp = new URL(req.url).searchParams;
  const { from, to } = parseRange(sp);
  try {
    return ok(await gscTable(sp.get("dimension") === "page" ? "page" : "query", from, to));
  } catch (err) {
    if (err instanceof GoogleError) throw new ApiError(502, "gsc_error", err.message);
    throw err;
  }
});
