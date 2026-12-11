import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cache } from "react";
import { ListPage, listMetadata } from "@/components/list-page";
import type { Locale } from "@/i18n/routing";
import { listPhones, parsePage } from "@/lib/phones";

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ page?: string }> };

const load = cache((page: number) => listPhones({ kind: "latest" }, page));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const page = parsePage((await searchParams).page) ?? 1;
  const t = await getTranslations({ locale, namespace: "List" });
  const data = await load(page);
  return listMetadata("/moi-nhat", locale, t("latestTitle"), t("latestDescription"), page, !data.items.length);
}

export default async function LatestPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const page = parsePage((await searchParams).page);
  if (!page) notFound();
  const data = await load(page);
  if (page > 1 && !data.items.length) notFound();
  const t = await getTranslations("List");
  return <ListPage title={t("latestTitle")} description={t("latestDescription")} pathname="/moi-nhat" data={data} />;
}
