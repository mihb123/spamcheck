import { getTranslations } from "next-intl/server";
import { Pagination } from "@/components/pagination";
import { PhoneList } from "@/components/phone-list";
import type { Locale } from "@/i18n/routing";
import type { Paged, PhoneRow } from "@/lib/phones";
import { alternates } from "@/lib/site";

export async function listMetadata(path: string, locale: Locale, title: string, description: string, page: number, empty: boolean) {
  const t = await getTranslations({ locale, namespace: "List" });
  const href = page > 1 ? `${path}?page=${page}` : path;
  return {
    title: page > 1 ? `${title} – ${t("page", { page })}` : title,
    description,
    alternates: alternates(href, locale),
    robots: empty ? { index: false, follow: true } : undefined,
  };
}

export async function ListPage({
  title,
  description,
  pathname,
  data,
  children,
}: {
  title: string;
  description: string;
  pathname: string;
  data: Paged<PhoneRow>;
  children?: React.ReactNode;
}) {
  const t = await getTranslations("List");
  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-14">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
        {children}
      </header>
      {data.items.length ? <PhoneList rows={data.items} /> : <p className="text-muted-foreground">{t("empty")}</p>}
      <Pagination pathname={pathname} page={data.page} hasNext={data.hasNext} />
    </section>
  );
}
