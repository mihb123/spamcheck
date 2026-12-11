import { catalogError, createType, getCatalog } from "@/lib/call-types";
import { authenticateAdmin } from "@/lib/auth/session";
import { ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateAdmin(req);
  return ok(await getCatalog(true));
});

export const POST = route(async (req) => {
  await authenticateAdmin(req);
  const body = await readBody(req);
  const result = await createType({
    slug: body.slug,
    group_id: body.group_id,
    name_vi: body.name_vi,
    name_en: body.name_en,
    weight: body.weight,
    needs_detail: body.needs_detail,
    active: body.active,
    sort_order: body.sort_order,
  });
  if (!result.ok) throw catalogError(result.error);
  return ok(result.value, 201);
});
