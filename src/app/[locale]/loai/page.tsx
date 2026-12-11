import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cache } from "react";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getCatalog } from "@/lib/call-types";
import { localName } from "@/lib/categories";
import { categoryPhoneCounts } from "@/lib/phones";
import { alternates } from "@/lib/site";

const load = cache(async () => {
  const [catalog, counts] = await Promise.all([getCatalog(), categoryPhoneCounts()]);
  const groups = catalog.groups
    .map((g) => ({ ...g, types: catalog.types.filter((c) => c.active && c.group_id === g.id) }))
    .filter((g) => g.types.length > 0);
  return { groups, counts };
});

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "List" });
  return { title: t("categoriesTitle"), description: t("categoriesDescription"), alternates: alternates("/loai", locale) };
}

export default async function CategoriesPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("List");
  const { groups, counts } = await load();
  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">{t("categoriesTitle")}</h1>
        <p className="text-muted-foreground">{t("categoriesDescription")}</p>
      </header>
      {groups.map((g) => (
        <section key={g.id} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold tracking-tight">{localName(g, locale)}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {g.types.map((c) => (
              <li key={c.key}>
                <Link
                  href={`/loai/${c.slug}`}
                  className="flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-muted"
                >
                  <span className="font-medium">{localName(c, locale)}</span>
                  <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">
                    {t("phoneCount", { count: counts.get(c.key) ?? 0 })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
