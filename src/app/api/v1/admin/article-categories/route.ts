import { createCategory, listCategories } from "@/lib/article-categories";
import { authenticateAdmin } from "@/lib/auth/session";
import { ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateAdmin(req);
  return ok({ items: await listCategories() });
});

export const POST = route(async (req) => {
  await authenticateAdmin(req);
  return ok(await createCategory(await readBody(req)), 201);
});
