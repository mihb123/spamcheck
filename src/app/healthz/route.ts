import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" };
  try {
    await db().prepare("SELECT 1 FROM d1_migrations LIMIT 1").first();
    return new Response("ok", { headers });
  } catch {
    return new Response("db error", { status: 503, headers });
  }
}
