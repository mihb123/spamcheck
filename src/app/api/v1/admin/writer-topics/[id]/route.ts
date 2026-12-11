import { deleteTopic } from "@/lib/articles";
import { authenticateAdmin } from "@/lib/auth/session";
import { invalid, noContent, route } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string }> };

async function idOf(params: P["params"]): Promise<number> {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) throw invalid("id", "Invalid id");
  return id;
}

export const DELETE = route<P>(async (req, { params }) => {
  await authenticateAdmin(req);
  await deleteTopic(await idOf(params));
  return noContent();
});
