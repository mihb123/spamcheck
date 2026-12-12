import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cache } from "react";
import { Pagination } from "@/components/pagination";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { listPublished } from "@/lib/articles";
import { formatDate } from "@/lib/format";
import { parsePage } from "@/lib/phones";
import { alternates, localeUrl } from "@/lib/site";

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ page?: string }> };

const PER_PAGE = 20;
const load = cache((locale: Locale, page: number) => listPublished(locale, page, PER_PAGE));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const page = parsePage((await searchParams).page) ?? 1;
  const t = await getTranslations({ locale, namespace: "Articles" });
  const data = await load(locale, page);
  const href = page > 1 ? `/bai-viet?page=${page}` : "/bai-viet";
  const others = await Promise.all(routing.locales.filter((l) => l !== locale).map((l) => load(l, 1)));
  const paired = others.every((d) => d.total > (page - 1) * PER_PAGE);
  return {
    title: page > 1 ? `${t("title")} – ${t("page", { page })}` : t("title"),
    description: t("description"),
    alternates: paired ? alternates(href, locale) : { canonical: localeUrl(href, locale) },
    robots: data.items.length ? undefined : { index: false, follow: true },
  };
}

export default async function ArticlesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const page = parsePage((await searchParams).page);
  if (!page) notFound();
  const data = await load(locale, page);
  if (page > 1 && !data.items.length) notFound();
  const t = await getTranslations("Articles");
  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-14">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">{t("title")}</h1>
        <p className="text-muted-foreground">{t("description")}</p>
      </header>
      {data.items.length ? (
        <ul className="flex flex-col divide-y">
          {data.items.map((a) => (
            <li key={a.id} className="flex flex-col gap-1 py-4">
              <Link href={`/bai-viet/${a.slug}`} className="text-lg font-medium text-balance underline-offset-4 hover:underline">
                {a.title}
              </Link>
              {a.description && <p className="text-sm text-muted-foreground">{a.description}</p>}
              <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                {a.category_vi && <span className="font-medium text-foreground">{locale === "en" ? a.category_en : a.category_vi}</span>}
                <time dateTime={new Date(a.published_at * 1000).toISOString()}>{formatDate(a.published_at, locale)}</time>
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("empty")}</p>
      )}
      <Pagination pathname="/bai-viet" page={page} hasNext={page * PER_PAGE < data.total} />
    </section>
  );
}
