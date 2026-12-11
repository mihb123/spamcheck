import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronLeftIcon } from "lucide-react";
import { cache } from "react";
import { ListPage, listMetadata } from "@/components/list-page";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { isVnPrefix, vnCarrier } from "@/lib/phone";
import { listPhones, parsePage } from "@/lib/phones";

type Props = { params: Promise<{ locale: Locale; prefix: string }>; searchParams: Promise<{ page?: string }> };

const load = cache((prefix: string, page: number) => listPhones({ kind: "prefix", prefix }, page));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, prefix } = await params;
  if (!isVnPrefix(prefix)) return {};
  const page = parsePage((await searchParams).page) ?? 1;
  const t = await getTranslations({ locale, namespace: "List" });
  const data = await load(prefix, page);
  return listMetadata(
    `/dau-so/${prefix}`,
    locale,
    t("prefixTitle", { prefix }),
    t("prefixDescription", { prefix }),
    page,
    !data.items.length,
  );
}

export default async function PrefixPage({ params, searchParams }: Props) {
  const { locale, prefix } = await params;
  setRequestLocale(locale);
  const page = parsePage((await searchParams).page);
  if (!isVnPrefix(prefix) || !page) notFound();
  const data = await load(prefix, page);
  if (page > 1 && !data.items.length) notFound();
  const t = await getTranslations("List");
  const carrier = vnCarrier(prefix);
  return (
    <ListPage
      title={t("prefixTitle", { prefix })}
      description={t("prefixDescription", { prefix })}
      pathname={`/dau-so/${prefix}`}
      data={data}
    >
      {carrier && <p className="text-sm text-muted-foreground">{t("prefixCarrier", { prefix, carrier })}</p>}
      <Link href="/dau-so" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon aria-hidden className="size-4" />
        {t("allPrefixes")}
      </Link>
    </ListPage>
  );
}
