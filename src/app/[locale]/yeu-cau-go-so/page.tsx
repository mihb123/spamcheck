import { env } from "cloudflare:workers";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TakedownForm } from "@/components/takedown-form";
import type { Locale } from "@/i18n/routing";
import { parsePhone } from "@/lib/phone";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Takedown" });
  return { title: t("title"), description: t("description"), alternates: alternates("/yeu-cau-go-so", locale) };
}

export default async function TakedownPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ so?: string | string[] }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Takedown");
  const so = (await searchParams).so;
  const phone = typeof so === "string" ? parsePhone(so) : null;
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-12 sm:px-6 sm:py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("description")}</p>
        <p className="text-sm text-muted-foreground">{t("body")}</p>
      </header>
      <div className="rounded-xl border bg-card p-4 sm:p-6">
        <TakedownForm siteKey={env.TURNSTILE_SITE_KEY} defaultPhone={phone?.display ?? ""} />
      </div>
    </section>
  );
}
