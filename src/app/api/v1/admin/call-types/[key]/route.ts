import { catalogError, updateType } from "@/lib/call-types";
import { authenticateAdmin } from "@/lib/auth/session";
import { ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const PATCH = route<{ params: Promise<{ key: string }> }>(async (req, { params }) => {
  await authenticateAdmin(req);
  const body = await readBody(req);
  const result = await updateType((await params).key, {
    group_id: body.group_id,
    name_vi: body.name_vi,
    name_en: body.name_en,
    weight: body.weight,
    needs_detail: body.needs_detail,
    active: body.active,
    sort_order: body.sort_order,
  });
  if (!result.ok) throw catalogError(result.error);
  return ok(result.value);
});
