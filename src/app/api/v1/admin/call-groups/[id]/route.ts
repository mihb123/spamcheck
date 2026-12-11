import { catalogError, deleteGroup, updateGroup } from "@/lib/call-types";
import { authenticateAdmin } from "@/lib/auth/session";
import { invalid, ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function groupId(params: Ctx["params"]): Promise<number> {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) throw invalid("id", "Invalid group id");
  return id;
}

export const PATCH = route<Ctx>(async (req, { params }) => {
  await authenticateAdmin(req);
  const id = await groupId(params);
  const body = await readBody(req);
  const result = await updateGroup(id, { name_vi: body.name_vi, name_en: body.name_en, sort_order: body.sort_order });
  if (!result.ok) throw catalogError(result.error);
  return ok(result.value);
});

export const DELETE = route<Ctx>(async (req, { params }) => {
  await authenticateAdmin(req);
  const result = await deleteGroup(await groupId(params));
  if (!result.ok) throw catalogError(result.error);
  return ok(result.value);
});
