import { authenticateAdmin } from "@/lib/auth/session";
import { noContent, ok, readBody, route, str } from "@/lib/http";
import { clearBaseline, setBaseline } from "@/lib/seo/snapshot";

export const dynamic = "force-dynamic";

export const PUT = route(async (req) => {
  const auth = await authenticateAdmin(req);
  const body = await readBody(req);
  return ok(await setBaseline(str(body, "day"), str(body, "note"), auth.user.id));
});

export const DELETE = route(async (req) => {
  await authenticateAdmin(req);
  await clearBaseline();
  return noContent();
});
