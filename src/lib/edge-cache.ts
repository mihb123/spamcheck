import { env, waitUntil } from "cloudflare:workers";
import { siteUrl } from "@/lib/site";

const STORED_AT = "x-edge-stored-at";
const ORIGIN_CC = "x-edge-origin-cc";
const BYPASS_HEADERS = ["authorization", "rsc", "next-router-prefetch", "next-router-state-tree", "next-action"];

type Policy = { fresh: number; stale: number };

function enabled(): boolean {
  return typeof caches !== "undefined" && siteUrl().startsWith("https://");
}

function edge(): Cache {
  return (caches as unknown as { default: Cache }).default;
}

function cacheKey(pathAndSearch: string): string {
  const version = env.CF_VERSION_METADATA?.id ?? "0";
  const url = new URL(siteUrl(pathAndSearch));
  url.searchParams.set("__v", version);
  return url.toString();
}

function policyOf(response: Response): Policy | null {
  if (response.status !== 200 || response.headers.has("set-cookie")) return null;
  if (!(response.headers.get("content-type") ?? "").startsWith("text/html")) return null;
  return parsePolicy(response.headers.get("cache-control"));
}

function parsePolicy(value: string | null): Policy | null {
  const cc = (value ?? "").toLowerCase();
  if (!/\bpublic\b/.test(cc) || /\b(private|no-store|no-cache)\b/.test(cc)) return null;
  const fresh = Number(cc.match(/s-maxage=(\d+)/)?.[1] ?? 0);
  if (fresh <= 0) return null;
  return { fresh, stale: Number(cc.match(/stale-while-revalidate=(\d+)/)?.[1] ?? 0) };
}

function cacheable(request: Request, url: URL): boolean {
  if (!enabled() || request.method !== "GET") return false;
  if (url.searchParams.has("_rsc") || url.pathname.startsWith("/api/")) return false;
  return !BYPASS_HEADERS.some((h) => request.headers.has(h));
}

async function store(key: string, response: Response, policy: Policy): Promise<void> {
  const headers = new Headers(response.headers);
  headers.set(ORIGIN_CC, headers.get("cache-control") ?? "");
  headers.set("cache-control", `public, s-maxage=${policy.fresh + policy.stale}`);
  headers.set(STORED_AT, String(Date.now()));
  headers.delete("vary");
  await edge().put(key, new Response(response.body, { status: response.status, headers }));
}

function respond(cached: Response, state: string): Response {
  const headers = new Headers(cached.headers);
  headers.set("cache-control", headers.get(ORIGIN_CC) || "public, max-age=0");
  headers.delete(ORIGIN_CC);
  headers.delete(STORED_AT);
  headers.set("x-spamcheck-cache", state);
  return new Response(cached.body, { status: cached.status, headers });
}

function tagged(response: Response, state: string): Response {
  const headers = new Headers(response.headers);
  headers.set("x-spamcheck-cache", state);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function withEdgeCache(
  request: Request,
  ctx: ExecutionContext | undefined,
  render: (request: Request) => Promise<Response>,
): Promise<Response> {
  const url = new URL(request.url);
  if (!ctx || !cacheable(request, url)) return render(request);
  const key = cacheKey(url.pathname + url.search);
  const refresh = async (): Promise<Response> => {
    const response = await render(new Request(request.url, { headers: request.headers }));
    const policy = policyOf(response);
    if (!policy) return response;
    ctx.waitUntil(store(key, response.clone(), policy).catch((err) => console.error("edge cache put", err)));
    return response;
  };
  const cached = await edge().match(key).catch(() => undefined);
  if (cached) {
    const age = (Date.now() - Number(cached.headers.get(STORED_AT) ?? 0)) / 1000;
    const policy = parsePolicy(cached.headers.get(ORIGIN_CC));
    if (policy && age < policy.fresh) return respond(cached, "HIT");
    ctx.waitUntil(refresh().catch((err) => console.error("edge cache refresh", err)));
    return respond(cached, "STALE");
  }
  return tagged(await refresh(), "MISS");
}

export function purgeEdgeCache(paths: string[]): void {
  if (!enabled()) return;
  const work = Promise.all(paths.map((p) => edge().delete(cacheKey(p)))).catch((err) => console.error("edge cache purge", err));
  try {
    waitUntil(work);
  } catch {}
}
