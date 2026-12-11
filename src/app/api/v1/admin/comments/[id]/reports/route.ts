import { listCommentReports } from "@/lib/admin";
import { authenticateAdmin } from "@/lib/auth/session";
import { invalid, ok, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  await authenticateAdmin(req);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) throw invalid("id", "Invalid comment id");
  return ok(await listCommentReports(id));
});
