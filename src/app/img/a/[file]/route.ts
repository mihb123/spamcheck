import { getImageBytes } from "@/lib/article-images";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const m = (await params).file.match(/^([1-9]\d{0,9})\.(jpg|png|webp)$/);
  const img = m ? await getImageBytes(Number(m[1]), m[2]) : null;
  if (!img) return new Response("not found", { status: 404 });
  return new Response(img.data, {
    headers: {
      "content-type": img.mime,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
