import { pageParams, pick } from "@/lib/admin";
import { ARTICLE_FILTERS, listArticles } from "@/lib/articles";
import { authenticateAdmin } from "@/lib/auth/session";
import { ok, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateAdmin(req);
  const sp = new URL(req.url).searchParams;
  return ok(await listArticles({ ...pageParams(sp), filter: pick(sp.get("status"), ARTICLE_FILTERS, "active"), category: Number(sp.get("category")) || 0 }));
});
