import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronLeftIcon } from "lucide-react";
import { cache } from "react";
import { ListPage, listMetadata } from "@/components/list-page";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getCatalog } from "@/lib/call-types";
import { localName } from "@/lib/categories";
import { listPhones, parsePage } from "@/lib/phones";

type Props = { params: Promise<{ locale: Locale; category: string }>; searchParams: Promise<{ page?: string }> };

const load = cache((category: string, page: number) => listPhones({ kind: "category", category }, page));

async function typeFromSlug(slug: string) {
  return (await getCatalog()).types.find((t) => t.slug === slug) ?? null;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, category: slug } = await params;
  const type = await typeFromSlug(slug);
  if (!type) return {};
  const page = parsePage((await searchParams).page) ?? 1;
  const t = await getTranslations({ locale, namespace: "List" });
  const name = localName(type, locale);
  const data = await load(type.key, page);
  return listMetadata(
    `/loai/${slug}`,
    locale,
    t("categoryTitle", { category: locale === "vi" ? name.toLowerCase() : name }),
    t("categoryDescription", { category: name.toLowerCase() }),
    page,
    !data.items.length,
  );
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { locale, category: slug } = await params;
  setRequestLocale(locale);
  const type = await typeFromSlug(slug);
  const page = parsePage((await searchParams).page);
  if (!type || !page) notFound();
  const data = await load(type.key, page);
  if (page > 1 && !data.items.length) notFound();
  const t = await getTranslations("List");
  const name = localName(type, locale);
  return (
    <ListPage
      title={t("categoryTitle", { category: locale === "vi" ? name.toLowerCase() : name })}
      description={t("categoryDescription", { category: name.toLowerCase() })}
      pathname={`/loai/${slug}`}
      data={data}
    >
      <Link href="/loai" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon aria-hidden className="size-4" />
        {t("allCategories")}
      </Link>
    </ListPage>
  );
}
