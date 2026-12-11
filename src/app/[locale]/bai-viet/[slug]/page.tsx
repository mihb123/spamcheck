import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cache } from "react";
import { JsonLd } from "@/components/json-ld";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getPublished } from "@/lib/articles";
import { formatDate, isoDate } from "@/lib/format";
import { readingMinutes, renderMarkdown } from "@/lib/markdown";
import { localeUrl, siteUrl } from "@/lib/site";

type Props = { params: Promise<{ locale: Locale; slug: string }> };

const load = cache((locale: Locale, slug: string) => getPublished(locale, decodeURIComponent(slug).slice(0, 120)));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const data = await load(locale, slug);
  if (!data) return { robots: { index: false, follow: false } };
  const { article, alternate } = data;
  const href = `/bai-viet/${article.slug}`;
  const languages: Record<string, string> = { [locale]: localeUrl(href, locale) };
  if (alternate) {
    languages[alternate.locale] = localeUrl(`/bai-viet/${alternate.slug}`, alternate.locale);
    languages["x-default"] = languages.vi;
  }
  return {
    title: article.title,
    description: article.description || undefined,
    alternates: { canonical: localeUrl(href, locale), languages },
    openGraph: {
      type: "article",
      title: article.title,
      description: article.description || undefined,
      url: localeUrl(href, locale),
      publishedTime: article.published_at ? isoDate(article.published_at) : undefined,
      modifiedTime: isoDate(article.updated_at),
    },
  };
}

export default async function ArticlePage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const data = await load(locale, slug);
  if (!data) notFound();
  const { article, alternate } = data;
  const t = await getTranslations("Articles");
  const url = localeUrl(`/bai-viet/${article.slug}`, locale);
  const html = renderMarkdown(article.content_md, siteUrl("/"));
  const publisher = { "@type": "Organization", name: "spamcheck", url: siteUrl("/") };

  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-14">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "BlogPosting",
              "@id": `${url}#article`,
              headline: article.title,
              description: article.description,
              inLanguage: locale,
              mainEntityOfPage: url,
              datePublished: article.published_at ? isoDate(article.published_at) : undefined,
              dateModified: isoDate(article.updated_at),
              author: { "@type": "Organization", name: t("author"), url: siteUrl("/") },
              publisher,
              citation: article.sources.map((s) => ({ "@type": "CreativeWork", name: s.title, url: s.url })),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: t("home"), item: localeUrl("/", locale) },
                { "@type": "ListItem", position: 2, name: t("title"), item: localeUrl("/bai-viet", locale) },
                { "@type": "ListItem", position: 3, name: article.title, item: url },
              ],
            },
          ],
        }}
      />
      <nav aria-label={t("breadcrumb")} className="text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          {t("home")}
        </Link>
        {" / "}
        <Link href="/bai-viet" className="hover:text-foreground">
          {t("title")}
        </Link>
      </nav>
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{article.title}</h1>
        {article.description && <p className="text-lg text-muted-foreground">{article.description}</p>}
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span>{t("author")}</span>
          {article.published_at && (
            <time dateTime={isoDate(article.published_at)}>{t("published", { date: formatDate(article.published_at, locale) })}</time>
          )}
          <span>{t("readTime", { minutes: readingMinutes(article.content_md) })}</span>
          {alternate && (
            <Link href={`/bai-viet/${alternate.slug}`} locale={alternate.locale} className="underline underline-offset-4 hover:text-foreground">
              {t("otherLanguage")}
            </Link>
          )}
        </p>
      </header>
      <div className="article-body" dangerouslySetInnerHTML={{ __html: html }} />
      {article.sources.length > 0 && (
        <section className="flex flex-col gap-2 border-t pt-6">
          <h2 className="text-base font-semibold">{t("sources")}</h2>
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground">
            {article.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="nofollow noopener noreferrer" className="break-words underline underline-offset-4 hover:text-foreground">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
