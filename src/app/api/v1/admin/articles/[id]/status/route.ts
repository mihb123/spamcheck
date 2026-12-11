import { setArticleStatus } from "@/lib/articles";
import { authenticateAdmin } from "@/lib/auth/session";
import { invalid, ok, readBody, route, str } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string }> };

async function idOf(params: P["params"]): Promise<number> {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) throw invalid("id", "Invalid id");
  return id;
}

export const POST = route<P>(async (req, { params }) => {
  const { user } = await authenticateAdmin(req);
  const status = str(await readBody(req), "status");
  if (status !== "published" && status !== "rejected") throw invalid("status", "status must be published or rejected");
  return ok(await setArticleStatus(await idOf(params), status, user.id));
});
