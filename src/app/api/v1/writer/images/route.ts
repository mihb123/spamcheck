import { uploadImage } from "@/lib/article-images";
import { authenticateWriter } from "@/lib/articles";
import { ok, readBody, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  await authenticateWriter(req);
  return ok(await uploadImage(await readBody(req)), 201);
});
