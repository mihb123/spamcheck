import { env } from "cloudflare:workers";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cache } from "react";
import { CommentForm } from "@/components/comment-form";
import { JsonLd } from "@/components/json-ld";
import { Pagination } from "@/components/pagination";
import { ReportButton } from "@/components/report-button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { RISK_TEXT, RiskBadge } from "@/components/risk-badge";
import { VoteButtons } from "@/components/vote-buttons";
import { Link, getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getCatalog } from "@/lib/call-types";
import { categoryLabel, formGroups, isSafe, parseCategoryCounts, riskLevel, sortedCategories, typeIndex, typeName } from "@/lib/categories";
import { formatDate, isoDate } from "@/lib/format";
import { phoneFromSlug, phonePath, phoneVariants, type Phone } from "@/lib/phone";
import { getPhoneRow, listComments, parsePage, type CommentRow, type CommentSort, type PhoneRow } from "@/lib/phones";
import { alternates, localeUrl, siteUrl } from "@/lib/site";
import { cn } from "@/lib/utils";

type Params = { locale: Locale; phone: string };
type Search = { sort?: string; page?: string };

const loadPhone = cache(async (e164: string) => getPhoneRow(e164));

function isRemoved(row: PhoneRow | null) {
  return row !== null && row.status !== "active";
}

function carrierSuffix(phone: Phone) {
  return phone.carrier ? ` (${phone.carrier})` : "";
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, phone: slug } = await params;
  const phone = phoneFromSlug(slug);
  if (!phone) return {};
  const row = await loadPhone(phone.e164);
  const t = await getTranslations({ locale, namespace: "Seo" });
  const index = typeIndex(await getCatalog());
  const tc = (key: string) => typeName(index, key, locale);
  const tr = await getTranslations({ locale, namespace: "Risk" });
  const path = phonePath(phone);
  const number = phone.display;
  const titleNumber = phone.slug;
  if (isRemoved(row)) {
    return { title: t("phoneRemoved", { number }), robots: { index: false, follow: false } };
  }
  const commentCount = row?.comment_count ?? 0;
  const reportCount = row?.report_count ?? 0;
  const sorted = sortedCategories(parseCategoryCounts(row?.category_counts), index);
  const top = sorted.filter(([c]) => !isSafe(index, c));
  const categories = top
    .slice(0, 2)
    .map(([c]) => tc(c))
    .join(", ");
  let title: string;
  let description: string;
  if (!commentCount) {
    title = t("phoneTitleEmpty", { number: titleNumber });
    description = t("phoneDescriptionEmpty", { number, carrier: carrierSuffix(phone) });
  } else if (!reportCount) {
    title = t("phoneTitleSafe", { number: titleNumber, count: commentCount });
    description = t("phoneDescription", {
      number,
      carrier: carrierSuffix(phone),
      count: reportCount,
      categories: sorted
        .slice(0, 2)
        .map(([c]) => tc(c))
        .join(", "),
      risk: tr(riskLevel(row?.risk_score ?? 0, commentCount)),
      score: row?.risk_score ?? 0,
    });
  } else {
    title = t("phoneTitle", { number: titleNumber, categories, count: reportCount });
    description = t("phoneDescription", {
      number,
      carrier: carrierSuffix(phone),
      count: reportCount,
      categories: top
        .slice(0, 3)
        .map(([c, n]) => `${tc(c).toLowerCase()} (${n})`)
        .join(", "),
      risk: tr(riskLevel(row?.risk_score ?? 0, commentCount)),
      score: row?.risk_score ?? 0,
    });
  }
  const url = localeUrl(path, locale);
  const image = siteUrl(`/og/${phone.slug}.png${locale === "vi" ? "" : `?l=${locale}`}`);
  return {
    title,
    description,
    alternates: alternates(path, locale),
    robots: commentCount ? undefined : { index: false, follow: true },
    openGraph: {
      type: "website",
      url,
      title,
      description,
      siteName: "SpamCheck",
      locale: locale === "vi" ? "vi_VN" : "en_US",
      images: [{ url: image, width: 1200, height: 630, alt: number }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function PhonePage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Search> }) {
  const { locale, phone: slug } = await params;
  setRequestLocale(locale);
  const phone = phoneFromSlug(slug);
  if (!phone) notFound();
  if (decodeURIComponent(slug) !== phone.slug) permanentRedirect(getPathname({ href: phonePath(phone), locale }));
  const sp = await searchParams;
  const sort: CommentSort = sp.sort === "new" ? "new" : "helpful";
  const page = parsePage(sp.page);
  if (!page) notFound();
  const row = await loadPhone(phone.e164);
  const t = await getTranslations("Phone");
  const catalog = await getCatalog();
  const index = typeIndex(catalog);
  const tc = (key: string) => typeName(index, key, locale);
  const tr = await getTranslations("Risk");
  const tcm = await getTranslations("Comment");
  const author = (c: CommentRow) => (c.is_anonymous ? (c.username ? tcm("anonymousNamed", { code: c.username }) : tcm("anonymous")) : c.username);
  const path = phonePath(phone);
  const prefix = phone.country === "VN" && phone.national.startsWith("0") ? phone.national.slice(0, 4) : null;

  const breadcrumb = (
    <nav aria-label="breadcrumb" className="text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1.5">
        <li>
          <Link href="/" className="hover:text-foreground">
            {t("breadcrumbHome")}
          </Link>
        </li>
        {prefix && (
          <>
            <li aria-hidden>/</li>
            <li>
              <Link href={`/dau-so/${prefix}`} className="hover:text-foreground">
                {t("prefix", { prefix })}
              </Link>
            </li>
          </>
        )}
        <li aria-hidden>/</li>
        <li className="text-foreground">{phone.display}</li>
      </ol>
    </nav>
  );

  if (isRemoved(row)) {
    return (
      <article className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-12 sm:px-6">
        {breadcrumb}
        <h1 className="font-mono text-3xl font-semibold tracking-tight">{phone.display}</h1>
        <h2 className="text-xl font-semibold">{t("removedTitle")}</h2>
        <p className="text-muted-foreground">{t("removedBody", { number: phone.display })}</p>
      </article>
    );
  }

  const commentCount = row?.comment_count ?? 0;
  const comments = row && commentCount ? await listComments(row.id, sort, page) : { items: [], page, hasNext: false };
  if (page > 1 && !comments.items.length) notFound();
  const counts = sortedCategories(parseCategoryCounts(row?.category_counts), index);
  const level = riskLevel(row?.risk_score ?? 0, commentCount);
  const variants = phoneVariants(phone);
  const url = localeUrl(path, locale);
  const summaryCategories =
    counts
      .filter(([c]) => !isSafe(index, c))
      .slice(0, 2)
      .map(([c]) => tc(c).toLowerCase())
      .join(", ") || "none";

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: phone.display,
        inLanguage: locale,
        isPartOf: { "@type": "WebSite", name: "SpamCheck", url: localeUrl("/", locale) },
        breadcrumb: { "@id": `${url}#breadcrumb` },
        ...(row?.updated_at ? { dateModified: isoDate(row.updated_at) } : {}),
        ...(row?.first_reported_at ? { datePublished: isoDate(row.first_reported_at) } : {}),
        commentCount,
        ...(comments.items.length
          ? {
              comment: comments.items.map((c) => ({
                "@type": "Comment",
                "@id": `${url}#c${c.id}`,
                text: c.content,
                dateCreated: isoDate(c.created_at),
                author: { "@type": "Person", name: author(c) },
                upvoteCount: c.helpful_count,
                downvoteCount: c.unhelpful_count,
              })),
            }
          : {}),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: t("breadcrumbHome"), item: localeUrl("/", locale) },
          ...(prefix
            ? [{ "@type": "ListItem", position: 2, name: t("prefix", { prefix }), item: localeUrl(`/dau-so/${prefix}`, locale) }]
            : []),
          { "@type": "ListItem", position: prefix ? 3 : 2, name: phone.display, item: url },
        ],
      },
    ],
  };

  const facts: [string, string][] = [];
  if (phone.carrier) facts.push([t("carrier"), phone.carrier]);
  if (phone.lineType) facts.push([t("lineType"), t(phone.lineType)]);
  if (phone.country !== "VN") facts.push([t("country"), phone.country]);
  if (row?.first_reported_at) facts.push([t("firstReported"), formatDate(row.first_reported_at, locale)]);
  if (row?.last_reported_at) facts.push([t("lastReported"), formatDate(row.last_reported_at, locale)]);

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <JsonLd data={jsonLd} />
      <header className="flex flex-col gap-4">
        {breadcrumb}
        <div className="flex flex-col gap-3">
          <h1 className="font-mono text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{phone.display}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <RiskBadge score={row?.risk_score ?? 0} comments={commentCount} />
            {commentCount > 0 && <span>{t("reports", { count: row?.report_count ?? 0 })}</span>}
            {commentCount > 0 && <span>· {t("comments", { count: commentCount })}</span>}
          </div>
          {commentCount > 0 && (
            <p className="text-muted-foreground">
              {t("summary", { number: phone.display, slug: phone.slug, count: commentCount, categories: summaryCategories })}
            </p>
          )}
        </div>
      </header>

      {commentCount > 0 && (
        <section className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_1fr]">
          <div className="flex flex-col justify-between gap-2 rounded-xl border bg-card p-5">
            <span className="text-sm text-muted-foreground">{tr("score")}</span>
            <span className={cn("text-5xl font-semibold tabular-nums", RISK_TEXT[level])}>
              {row?.risk_score ?? 0}
              <span className="text-lg font-normal text-subtle">/100</span>
            </span>
            <span className={cn("text-sm font-medium", RISK_TEXT[level])}>{tr(level)}</span>
          </div>
          <div className="flex flex-col gap-3 rounded-xl border bg-card p-5">
            <h2 className="text-sm text-muted-foreground">{t("breakdown")}</h2>
            <ul className="flex flex-col gap-2.5">
              {counts.map(([c, n]) => (
                <li key={c} className="grid grid-cols-[7rem_1fr_2rem] items-center gap-3 text-sm">
                  {index.has(c) ? (
                    <Link href={`/loai/${index.get(c)?.slug}`} className="truncate hover:underline">
                      {tc(c)}
                    </Link>
                  ) : (
                    <span className="truncate">{tc(c)}</span>
                  )}
                  <span className="h-2 overflow-hidden rounded-full bg-muted">
                    <span
                      className={cn("block h-full rounded-full", isSafe(index, c) ? "bg-risk-low" : "bg-foreground/70")}
                      style={{ width: `${Math.max(4, Math.round((n / commentCount) * 100))}%` }}
                    />
                  </span>
                  <span className="text-right tabular-nums text-muted-foreground">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3">
        {facts.length > 0 && (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
            {facts.map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="flex flex-col gap-2">
          <h2 className="text-sm text-muted-foreground">{t("variants")}</h2>
          <ul className="flex flex-wrap gap-2">
            {variants.map((v) => (
              <li key={v} className="rounded-md bg-code px-2 py-1 font-mono text-xs text-code-foreground">
                {v}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {commentCount > 0 && (
        <section className="flex flex-col gap-4" aria-labelledby="comments-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="comments-title" className="text-xl font-semibold tracking-tight">
              {t("commentsTitle")} <span className="text-muted-foreground tabular-nums">({commentCount})</span>
            </h2>
            <div className="flex rounded-full border p-0.5 text-sm">
              {(["helpful", "new"] as const).map((s) => (
                <Link
                  key={s}
                  href={{ pathname: path, query: s === "helpful" ? {} : { sort: s } }}
                  scroll={false}
                  aria-current={sort === s ? "true" : undefined}
                  className={cn(
                    "rounded-full px-3 py-1 transition-colors",
                    sort === s ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {s === "helpful" ? t("sortHelpful") : t("sortNew")}
                </Link>
              ))}
            </div>
          </div>
          <ol className="flex flex-col divide-y rounded-xl border">
            {comments.items.map((c) => (
              <li key={c.id} id={`c${c.id}`} className="flex flex-col gap-2.5 p-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  {c.avatar_url && (
                    <Avatar size="sm">
                      <AvatarImage src={c.avatar_url} alt="" referrerPolicy="no-referrer" loading="lazy" />
                      <AvatarFallback>{c.username.slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                  )}
                  <span className="font-medium">{author(c)}</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs break-words",
                      isSafe(index, c.category) ? "bg-risk-low/10 text-risk-low" : "bg-muted text-foreground",
                    )}
                  >
                    {categoryLabel(tc(c.category), c.category_detail)}
                  </span>
                  <time dateTime={isoDate(c.created_at)} className="text-subtle">
                    {formatDate(c.created_at, locale)}
                  </time>
                </div>
                <p className="text-[0.95rem] leading-relaxed break-words whitespace-pre-line">{c.content}</p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <VoteButtons id={c.id} helpful={c.helpful_count} unhelpful={c.unhelpful_count} />
                  <ReportButton id={c.id} siteKey={env.TURNSTILE_SITE_KEY} />
                </div>
              </li>
            ))}
          </ol>
          <Pagination pathname={path} page={page} hasNext={comments.hasNext} query={sort === "new" ? { sort } : {}} />
        </section>
      )}

      <section id="binh-luan" className="flex scroll-mt-20 flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold tracking-tight">{commentCount ? t("addComment") : t("reportTitle")}</h2>
          {!commentCount && <p className="text-sm text-muted-foreground">{t("beFirst")}</p>}
        </div>
        <CommentForm phone={phone.slug} siteKey={env.TURNSTILE_SITE_KEY} groups={formGroups(catalog, locale)} />
      </section>

      <p className="text-sm text-muted-foreground">
        <Link href={{ pathname: "/yeu-cau-go-so", query: { so: phone.slug } }} rel="nofollow" className="underline underline-offset-4 hover:text-foreground">
          {t("ownerLink")}
        </Link>
      </p>
    </article>
  );
}
