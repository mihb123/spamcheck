import { addComment } from "@/lib/articles";
import { authenticateAdmin } from "@/lib/auth/session";
import { invalid, ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string }> };

async function idOf(params: P["params"]): Promise<number> {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) throw invalid("id", "Invalid id");
  return id;
}

export const POST = route<P>(async (req, { params }) => {
  const { user } = await authenticateAdmin(req);
  return ok(await addComment(await idOf(params), await readBody(req), user.id), 201);
});
