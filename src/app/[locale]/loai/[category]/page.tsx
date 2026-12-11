import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cache } from "react";
import { ListPage, listMetadata } from "@/components/list-page";
import type { Locale } from "@/i18n/routing";
import { categoryFromSlug, type Category } from "@/lib/categories";
import { listPhones, parsePage } from "@/lib/phones";

type Props = { params: Promise<{ locale: Locale; category: string }>; searchParams: Promise<{ page?: string }> };

const load = cache((category: Category, page: number) => listPhones({ kind: "category", category }, page));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, category: slug } = await params;
  const category = categoryFromSlug(slug);
  if (!category) return {};
  const page = parsePage((await searchParams).page) ?? 1;
  const t = await getTranslations({ locale, namespace: "List" });
  const tc = await getTranslations({ locale, namespace: "Category" });
  const name = tc(category);
  const data = await load(category, page);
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
  const category = categoryFromSlug(slug);
  const page = parsePage((await searchParams).page);
  if (!category || !page) notFound();
  const data = await load(category, page);
  if (page > 1 && !data.items.length) notFound();
  const t = await getTranslations("List");
  const tc = await getTranslations("Category");
  const name = tc(category);
  return (
    <ListPage
      title={t("categoryTitle", { category: locale === "vi" ? name.toLowerCase() : name })}
      description={t("categoryDescription", { category: name.toLowerCase() })}
      pathname={`/loai/${slug}`}
      data={data}
    />
  );
}
