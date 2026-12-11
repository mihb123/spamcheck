import { agentUpdateArticle, articleDetail, authenticateWriter } from "@/lib/articles";
import { invalid, ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string }> };

async function idOf(params: P["params"]): Promise<number> {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) throw invalid("id", "Invalid id");
  return id;
}

export const GET = route<P>(async (req, { params }) => {
  await authenticateWriter(req);
  return ok(await articleDetail(await idOf(params)));
});

export const PUT = route<P>(async (req, { params }) => {
  await authenticateWriter(req);
  return ok(await agentUpdateArticle(await idOf(params), await readBody(req)));
});
