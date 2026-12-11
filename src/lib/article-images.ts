import { db } from "@/lib/db";
import { ApiError, invalid } from "@/lib/http";

export const IMAGE_LICENSES = [
  "CC0",
  "Public domain",
  "CC BY",
  "CC BY-SA",
  "CC BY-ND",
  "Pexels",
  "Unsplash",
  "Pixabay",
  "Freepik",
  "StockSnap",
  "Burst",
  "Kaboompics",
] as const;
export const MAX_IMAGE_BYTES = 1_500_000;

const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
type Mime = keyof typeof EXT;

export type ImageMeta = { id: number; mime: Mime; alt: string; author: string; license: string; source_url: string };

function httpUrl(url: string): boolean {
  return /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url);
}

function sniff(bytes: Uint8Array): Mime | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

function str(body: Record<string, unknown>, key: string, max: number): string {
  return typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "";
}

export function imagePath(img: { id: number; mime: string }): string {
  return `/img/a/${img.id}.${EXT[img.mime as Mime] ?? "jpg"}`;
}

export function imageCredit(img: Pick<ImageMeta, "author" | "license">): string {
  return [img.author, img.license].filter(Boolean).join(" / ");
}

export async function uploadImage(body: Record<string, unknown>) {
  const alt = str(body, "alt", 300);
  const sourceUrl = str(body, "source_url", 2000);
  const imageUrl = str(body, "image_url", 2000);
  const license = str(body, "license", 40);
  const licenseUrl = str(body, "license_url", 2000);
  const author = str(body, "author", 200);
  if (alt.length < 5) throw invalid("alt", "alt must describe the image (5-300 characters)");
  if (!IMAGE_LICENSES.includes(license as (typeof IMAGE_LICENSES)[number])) {
    throw invalid("license", `license must be one of: ${IMAGE_LICENSES.join(", ")}`);
  }
  if (!httpUrl(sourceUrl) || !httpUrl(imageUrl) || !httpUrl(licenseUrl)) {
    throw invalid("source", "source_url, image_url and license_url must be http(s) URLs");
  }
  const b64 = typeof body.data_base64 === "string" ? body.data_base64 : "";
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    throw invalid("data", "data_base64 is not valid base64");
  }
  if (bytes.byteLength < 1000) throw invalid("data", "Image is empty or too small");
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw invalid("data", `Image must be at most ${MAX_IMAGE_BYTES} bytes`);
  const mime = sniff(bytes);
  if (!mime) throw invalid("data", "Only JPEG, PNG or WebP images are accepted");
  const width = Number.isInteger(body.width) ? (body.width as number) : null;
  const height = Number.isInteger(body.height) ? (body.height as number) : null;
  const row = await db()
    .prepare(
      `INSERT INTO article_images (mime, data, bytes, width, height, alt, source_url, image_url, author, license, license_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id, mime`,
    )
    .bind(mime, bytes, bytes.byteLength, width, height, alt, sourceUrl, imageUrl, author, license, licenseUrl)
    .first<{ id: number; mime: Mime }>();
  if (!row) throw new ApiError(500, "internal", "Insert failed");
  return { id: row.id, path: imagePath(row), markdown: `![${alt}](${imagePath(row)})` };
}

export async function getImageBytes(id: number, ext: string) {
  const row = await db().prepare("SELECT mime, data FROM article_images WHERE id = ?").bind(id).first<{ mime: Mime; data: number[] | ArrayBuffer }>();
  if (!row || !ext) return null;
  return { mime: row.mime, data: row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data) };
}

export function imageIds(content: string, coverId: number | null): number[] {
  const ids = new Set<number>();
  for (const m of content.matchAll(/\/img\/a\/(\d+)\.(?:jpg|png|webp)/g)) ids.add(Number(m[1]));
  if (coverId) ids.add(coverId);
  return [...ids].slice(0, 50);
}

export async function imagesMeta(ids: number[]): Promise<Map<number, ImageMeta>> {
  if (!ids.length) return new Map();
  const { results } = await db()
    .prepare(`SELECT id, mime, alt, author, license, source_url FROM article_images WHERE id IN (${ids.map(() => "?").join(",")})`)
    .bind(...ids)
    .all<ImageMeta>();
  return new Map(results.map((r) => [r.id, r]));
}

export async function linkImages(articleId: number, content: string, coverId: number | null): Promise<void> {
  const ids = imageIds(content, coverId);
  if (!ids.length) return;
  await db()
    .prepare(`UPDATE article_images SET article_id = ? WHERE id IN (${ids.map(() => "?").join(",")}) AND (article_id IS NULL OR article_id = ?)`)
    .bind(articleId, ...ids, articleId)
    .run();
}
