import { ApiError, ok, route } from "@/lib/http";
import { phoneParam } from "@/lib/api-phone";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authenticate } from "@/lib/auth/session";
import { parseCategoryCounts } from "@/lib/categories";
import { phonePath } from "@/lib/phone";
import { getPhoneRow, listComments, parsePage } from "@/lib/phones";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export const GET = route<{ params: Promise<{ phone: string }> }>(async (req, { params }) => {
  const { apiKeyId } = await authenticate(req, { apiKey: "only" });
  await enforceRateLimit(`api:read:key:${apiKeyId}`, 120, 60);
  const phone = phoneParam((await params).phone);
  const q = new URL(req.url).searchParams;
  const page = parsePage(q.get("page") ?? undefined);
  if (page === null) throw new ApiError(400, "invalid_page", "page must be 1-9999");
  const sort = q.get("sort") === "new" ? "new" : "helpful";
  const row = await getPhoneRow(phone.e164);
  if (row && row.status !== "active") throw new ApiError(410, "phone_removed", "This number was removed at its owner's request");
  const comments = row ? await listComments(row.id, sort, page) : { items: [], page, hasNext: false };
  return ok({
    phone: {
      e164: phone.e164,
      national: phone.national,
      display: phone.display,
      country: phone.country,
      carrier: phone.carrier,
      status: row?.status ?? "active",
      url: siteUrl(phonePath(phone)),
      report_count: row?.report_count ?? 0,
      comment_count: row?.comment_count ?? 0,
      risk_score: row?.risk_score ?? 0,
      top_category: row?.top_category ?? null,
      category_counts: parseCategoryCounts(row?.category_counts),
      first_reported_at: row?.first_reported_at ?? null,
      last_reported_at: row?.last_reported_at ?? null,
    },
    comments: comments.items.map(({ avatar_url: _avatar, is_anonymous, ...c }) => ({ ...c, is_anonymous: !!is_anonymous })),
    page: comments.page,
    has_next: comments.hasNext,
  });
});
