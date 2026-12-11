import { adminEditArticle, articleDetail } from "@/lib/articles";
import { authenticateAdmin } from "@/lib/auth/session";
import { invalid, ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string }> };

async function idOf(params: P["params"]): Promise<number> {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) throw invalid("id", "Invalid id");
  return id;
}

export const GET = route<P>(async (req, { params }) => {
  await authenticateAdmin(req);
  return ok(await articleDetail(await idOf(params)));
});

export const PATCH = route<P>(async (req, { params }) => {
  const { user } = await authenticateAdmin(req);
  return ok(await adminEditArticle(await idOf(params), await readBody(req), user.id));
});
