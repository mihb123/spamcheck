import { authenticateWriter, listJobs } from "@/lib/articles";
import { ok, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateWriter(req);
  return ok(await listJobs(new URL(req.url).searchParams.get("status") ?? "pending"));
});
