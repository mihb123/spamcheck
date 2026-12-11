import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PhoneSearch } from "@/components/phone-search";
import { SimplePage } from "@/components/simple-page";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { parsePhone, phonePath } from "@/lib/phone";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "SearchPage" });
  return { title: t("title"), robots: { index: false, follow: true } };
}

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 64) : "";
  const phone = query ? parsePhone(query) : null;
  if (phone) redirect({ href: phonePath(phone), locale });
  const t = await getTranslations("SearchPage");
  return (
    <SimplePage title={t("title")}>
      <div className="flex flex-col gap-4">
        <PhoneSearch size="lg" defaultValue={query} />
        <p>{query ? t("invalid", { query }) : t("empty")}</p>
      </div>
    </SimplePage>
  );
}
