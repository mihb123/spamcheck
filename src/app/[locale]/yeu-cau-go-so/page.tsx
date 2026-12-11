import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SimplePage } from "@/components/simple-page";
import type { Locale } from "@/i18n/routing";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Takedown" });
  return { title: t("title"), alternates: alternates("/yeu-cau-go-so", locale) };
}

export default async function TakedownPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Takedown");
  return (
    <SimplePage title={t("title")}>
      <p>{t("body")}</p>
    </SimplePage>
  );
}
