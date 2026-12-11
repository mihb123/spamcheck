import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PhoneSearch } from "@/components/phone-search";
import type { Locale } from "@/i18n/routing";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: alternates("/", locale) };
}

export default async function HomePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Home");
  return (
    <section className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 py-20 text-center sm:py-28">
      <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">{t("title")}</h1>
      <p className="max-w-xl text-lg text-pretty text-muted-foreground">{t("subtitle")}</p>
      <div className="w-full max-w-xl pt-4">
        <PhoneSearch size="lg" />
      </div>
    </section>
  );
}
