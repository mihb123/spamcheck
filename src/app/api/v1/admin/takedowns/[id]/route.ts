import { reviewTakedown } from "@/lib/admin";
import { authenticateAdmin } from "@/lib/auth/session";
import { cleanText } from "@/lib/comments";
import { ApiError, invalid, ok, readBody, route, str } from "@/lib/http";

export const dynamic = "force-dynamic";

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await authenticateAdmin(req);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) throw invalid("id", "Invalid request id");
  const body = await readBody(req);
  const action = str(body, "action");
  if (action !== "approve" && action !== "reject") throw invalid("action", "action must be approve or reject");
  const note = cleanText(body.note, 500).slice(0, 500) || null;
  const result = await reviewTakedown(id, action, note, user.id);
  if (!result.ok) {
    throw result.error === "not_found"
      ? new ApiError(404, "not_found", "Request not found")
      : new ApiError(409, "not_pending", "Request is not waiting for review");
  }
  return ok({ status: action === "approve" ? "approved" : "rejected" });
});
