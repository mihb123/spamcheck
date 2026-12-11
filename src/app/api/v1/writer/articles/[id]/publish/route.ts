import { authenticateWriter, autoPublishArticle } from "@/lib/articles";
import { invalid, ok, route } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string }> };

export const POST = route<P>(async (req, { params }) => {
  await authenticateWriter(req);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) throw invalid("id", "Invalid id");
  return ok(await autoPublishArticle(id));
});
