import { authenticateWriter, createArticle } from "@/lib/articles";
import { ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  await authenticateWriter(req);
  return ok(await createArticle(await readBody(req)), 201);
});
