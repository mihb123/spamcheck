export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return null;
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public headers?: Record<string, string>,
  ) {
    super(message);
  }
}

const noStore = { "cache-control": "no-store" };

export function ok(data: unknown, status = 200, headers?: HeadersInit): Response {
  const h = new Headers(headers);
  for (const [k, v] of Object.entries(noStore)) h.set(k, v);
  return Response.json({ data }, { status, headers: h });
}

export function noContent(headers?: HeadersInit): Response {
  const h = new Headers(headers);
  for (const [k, v] of Object.entries(noStore)) h.set(k, v);
  return new Response(null, { status: 204, headers: h });
}

function errorResponse(err: unknown): Response {
  if (err instanceof ApiError) {
    return Response.json(
      { error: { code: err.code, message: err.message } },
      { status: err.status, headers: { ...noStore, ...err.headers } },
    );
  }
  console.error(err);
  return Response.json({ error: { code: "internal", message: "Internal server error" } }, { status: 500, headers: noStore });
}

export function route<C>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const body = await readJson(req);
  if (body) return body;
  throw new ApiError(400, "invalid_body", "Request body must be a JSON object");
}

export function str(body: Record<string, unknown>, key: string): string {
  const v = body[key];
  return typeof v === "string" ? v.trim() : "";
}

export function invalid(field: string, message: string): ApiError {
  return new ApiError(400, `invalid_${field}`, message);
}

export function userAgent(req: Request): string {
  return (req.headers.get("user-agent") ?? "").slice(0, 512);
}
