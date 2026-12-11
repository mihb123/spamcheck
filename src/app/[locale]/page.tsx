import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { JsonLd } from "@/components/json-ld";
import { PhoneList } from "@/components/phone-list";
import { PhoneSearch } from "@/components/phone-search";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { CATEGORIES, CATEGORY_SLUGS } from "@/lib/categories";
import { listPhones } from "@/lib/phones";
import { alternates, localeUrl } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: alternates("/", locale) };
}

export default async function HomePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Home");
  const tc = await getTranslations("Category");
  const tm = await getTranslations("Metadata");
  const [latest, most] = await Promise.all([listPhones({ kind: "latest" }, 1, 10), listPhones({ kind: "most" }, 1, 10)]);
  const home = localeUrl("/", locale);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "spamcheck",
    url: home,
    description: tm("description"),
    inLanguage: locale,
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${localeUrl("/tim", locale)}?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
  const lists = [
    { title: t("latest"), href: "/moi-nhat", rows: latest.items },
    { title: t("most"), href: "/bao-nhieu-nhat", rows: most.items },
  ];
  return (
    <>
      <JsonLd data={jsonLd} />
      <section className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 pt-16 pb-12 text-center sm:pt-24">
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">{t("title")}</h1>
        <p className="max-w-xl text-lg text-pretty text-muted-foreground">{t("subtitle")}</p>
        <div className="w-full max-w-xl pt-4">
          <PhoneSearch size="lg" />
        </div>
      </section>
      <div className="mx-auto flex max-w-3xl flex-col gap-12 px-4 pb-20 sm:px-6">
        {lists.map((l) => (
          <section key={l.href} className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-xl font-semibold tracking-tight">{l.title}</h2>
              {l.rows.length > 0 && (
                <Link href={l.href} className="text-sm text-muted-foreground hover:text-foreground">
                  {t("viewAll")} →
                </Link>
              )}
            </div>
            {l.rows.length ? <PhoneList rows={l.rows} /> : <p className="text-muted-foreground">{t("empty")}</p>}
          </section>
        ))}
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold tracking-tight">{t("categories")}</h2>
          <ul className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => (
              <li key={c}>
                <Link
                  href={`/loai/${CATEGORY_SLUGS[c]}`}
                  className="inline-flex h-9 items-center rounded-full border px-3.5 text-sm transition-colors hover:bg-muted"
                >
                  {tc(c)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
