import { deleteComment } from "@/lib/articles";
import { authenticateAdmin } from "@/lib/auth/session";
import { invalid, noContent, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const DELETE = route<{ params: Promise<{ id: string; cid: string }> }>(async (req, { params }) => {
  await authenticateAdmin(req);
  const p = await params;
  const id = Number(p.id);
  const cid = Number(p.cid);
  if (!Number.isInteger(id) || !Number.isInteger(cid) || id <= 0 || cid <= 0) throw invalid("id", "Invalid id");
  await deleteComment(id, cid);
  return noContent();
});
