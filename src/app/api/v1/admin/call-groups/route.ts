import { catalogError, createGroup } from "@/lib/call-types";
import { authenticateAdmin } from "@/lib/auth/session";
import { ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  await authenticateAdmin(req);
  const body = await readBody(req);
  const result = await createGroup({ name_vi: body.name_vi, name_en: body.name_en, sort_order: body.sort_order });
  if (!result.ok) throw catalogError(result.error);
  return ok(result.value, 201);
});
