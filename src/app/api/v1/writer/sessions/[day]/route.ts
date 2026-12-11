import { authenticateWriter, getSession, upsertSession } from "@/lib/articles";
import { ApiError, ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ day: string }> };

export const GET = route<P>(async (req, { params }) => {
  await authenticateWriter(req);
  const session = await getSession((await params).day);
  if (!session) throw new ApiError(404, "not_found", "Session not found");
  return ok(session);
});

export const PUT = route<P>(async (req, { params }) => {
  await authenticateWriter(req);
  return ok(await upsertSession((await params).day, await readBody(req)));
});
