import { addTopic, listTopics } from "@/lib/articles";
import { authenticateAdmin } from "@/lib/auth/session";
import { ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateAdmin(req);
  return ok(await listTopics());
});

export const POST = route(async (req) => {
  const { user } = await authenticateAdmin(req);
  return ok(await addTopic(await readBody(req), user.id), 201);
});
