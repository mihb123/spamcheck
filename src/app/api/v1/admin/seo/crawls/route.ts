import { authenticateAdmin } from "@/lib/auth/session";
import { ok, route } from "@/lib/http";
import { crawlTable, parseRange } from "@/lib/seo/snapshot";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateAdmin(req);
  const { from, to } = parseRange(new URL(req.url).searchParams);
  return ok(await crawlTable(from, to));
});
