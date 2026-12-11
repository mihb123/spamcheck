import { authenticateWriter, writerFeedback } from "@/lib/articles";
import { ok, route } from "@/lib/http";
import { vnDay } from "@/lib/seo/days";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await authenticateWriter(req);
  return ok(await writerFeedback(new URL(req.url).searchParams.get("day") ?? vnDay()));
});
