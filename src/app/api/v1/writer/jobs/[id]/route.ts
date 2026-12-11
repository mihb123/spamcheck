import { authenticateWriter, getJob, setJobStatus } from "@/lib/articles";
import { invalid, noContent, ok, readBody, route, str } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string }> };

async function idOf(params: P["params"]): Promise<number> {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) throw invalid("id", "Invalid id");
  return id;
}

export const GET = route<P>(async (req, { params }) => {
  await authenticateWriter(req);
  return ok(await getJob(await idOf(params)));
});

export const PATCH = route<P>(async (req, { params }) => {
  await authenticateWriter(req);
  const body = await readBody(req);
  await setJobStatus(await idOf(params), str(body, "status"), str(body, "error") || null);
  return noContent();
});
