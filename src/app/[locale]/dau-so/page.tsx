import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cache } from "react";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { vnCarrier } from "@/lib/phone";
import { prefixPhoneCounts } from "@/lib/phones";
import { alternates } from "@/lib/site";

const GROUPS = [
  { key: "mobilePrefixes", test: (p: string) => /^0[35789]/.test(p) },
  { key: "fixedPrefixes", test: (p: string) => p.startsWith("02") },
  { key: "otherPrefixes", test: (p: string) => !/^0[235789]/.test(p) },
] as const;

const load = cache(prefixPhoneCounts);

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "List" });
  const rows = await load();
  return {
    title: t("prefixesTitle"),
    description: t("prefixesDescription"),
    alternates: alternates("/dau-so", locale),
    robots: rows.length ? undefined : { index: false, follow: true },
  };
}

export default async function PrefixesPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("List");
  const rows = await load();
  const sections = GROUPS.map((g) => ({ key: g.key, rows: rows.filter((r) => g.test(r.prefix)) })).filter((g) => g.rows.length);
  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">{t("prefixesTitle")}</h1>
        <p className="text-muted-foreground">{t("prefixesDescription")}</p>
      </header>
      {sections.length === 0 && <p className="text-muted-foreground">{t("empty")}</p>}
      {sections.map((s) => (
        <section key={s.key} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold tracking-tight">{t(s.key)}</h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {s.rows.map((r) => {
              const carrier = vnCarrier(r.prefix);
              return (
                <li key={r.prefix}>
                  <Link
                    href={`/dau-so/${r.prefix}`}
                    className="flex flex-col gap-0.5 rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-muted"
                  >
                    <span className="font-mono font-medium tabular-nums">{r.prefix}</span>
                    <span className="truncate text-sm text-muted-foreground">
                      {carrier ? `${carrier} · ` : ""}
                      {t("phoneCount", { count: r.count })}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </section>
  );
}
