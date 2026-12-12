import type { Metadata } from "next";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cache } from "react";
import { ArticleAdminLink } from "@/components/article-admin-link";
import { JsonLd } from "@/components/json-ld";
import { getPathname, Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { imageCredit, imageIds, imagePath, imagesMeta } from "@/lib/article-images";
import { getPublished, movedSlug } from "@/lib/articles";
import { formatDate, isoDate } from "@/lib/format";
import { readingMinutes, renderMarkdown } from "@/lib/markdown";
import { localeUrl, siteUrl } from "@/lib/site";

type Props = { params: Promise<{ locale: Locale; slug: string }> };

const load = cache(async (locale: Locale, slug: string) => {
  const data = await getPublished(locale, decodeURIComponent(slug).slice(0, 120));
  if (!data) return null;
  const images = await imagesMeta(imageIds(data.article.content_md, data.article.cover_image_id));
  const cover = data.article.cover_image_id ? (images.get(data.article.cover_image_id) ?? null) : null;
  return { ...data, images, cover };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const data = await load(locale, slug);
  if (!data) return { robots: { index: false, follow: false } };
  const { article, alternate, cover } = data;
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
      ...(cover ? { images: [{ url: siteUrl(imagePath(cover)), alt: cover.alt }] } : {}),
    },
  };
}

export default async function ArticlePage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const data = await load(locale, slug);
  if (!data) {
    const moved = await movedSlug(locale, decodeURIComponent(slug).slice(0, 120));
    if (moved) permanentRedirect(getPathname({ href: `/bai-viet/${moved}`, locale }));
    notFound();
  }
  const { article, alternate, images, cover } = data;
  const t = await getTranslations("Articles");
  const category = locale === "en" ? article.category_en : article.category_vi;
  const credits = new Map([...images].map(([id, m]) => [id, imageCredit(m)]));
  const url = localeUrl(`/bai-viet/${article.slug}`, locale);
  const html = renderMarkdown(article.content_md, siteUrl("/"), credits);
  const publisher = { "@type": "Organization", name: "SpamCheck", url: siteUrl("/") };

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
              ...(category ? { articleSection: category } : {}),
              mainEntityOfPage: url,
              datePublished: article.published_at ? isoDate(article.published_at) : undefined,
              dateModified: isoDate(article.updated_at),
              author: { "@type": "Organization", name: t("author"), url: siteUrl("/") },
              publisher,
              ...(cover ? { image: siteUrl(imagePath(cover)) } : {}),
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
          {category && <span className="font-medium text-foreground">{category}</span>}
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
          <ArticleAdminLink id={article.id} />
        </p>
      </header>
      {cover && (
        <figure className="flex flex-col gap-2">
          <Image src={imagePath(cover)} alt={cover.alt} width={1200} height={675} unoptimized priority className="h-auto w-full rounded-xl border" />
          <figcaption className="text-xs text-muted-foreground">
            <a href={cover.source_url} target="_blank" rel="nofollow noopener noreferrer" className="underline underline-offset-4 hover:text-foreground">
              {imageCredit(cover)}
            </a>
          </figcaption>
        </figure>
      )}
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
