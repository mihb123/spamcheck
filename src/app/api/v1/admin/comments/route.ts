import { COMMENT_FILTERS, listAdminComments, MODERATION_STATUSES, moderateComments, pageParams, pick } from "@/lib/admin";
import { authenticateAdmin } from "@/lib/auth/session";
import { invalid, ok, readBody, route, str } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateAdmin(req);
  const sp = new URL(req.url).searchParams;
  return ok(
    await listAdminComments({
      ...pageParams(sp),
      filter: pick(sp.get("status"), COMMENT_FILTERS, "queue"),
      footprint: /^[0-9a-f]{32}$/.test(sp.get("footprint") ?? "") ? (sp.get("footprint") as string) : "",
      ip: (sp.get("ip") ?? "").trim().slice(0, 64),
    }),
  );
});

export const PATCH = route(async (req) => {
  const { user } = await authenticateAdmin(req);
  const body = await readBody(req);
  const status = MODERATION_STATUSES.find((s) => s === str(body, "status"));
  if (!status) throw invalid("status", "status must be visible, hidden or deleted");
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((v): v is number => Number.isInteger(v) && v > 0))] : [];
  if (!ids.length || ids.length > 100) throw invalid("ids", "ids must contain 1-100 comment ids");
  return ok({ updated: await moderateComments(ids, status, user.id) });
});
