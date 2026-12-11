import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminConsole } from "@/components/admin/admin-console";
import type { Params } from "@/components/admin/shared";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getCurrentUser, requireAdmin } from "@/lib/auth/session";

const KEYS = ["tab", "status", "q", "footprint", "ip", "page", "per_page"] as const;

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Admin" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default async function AdminPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await getCurrentUser())) return redirect({ href: { pathname: "/dang-nhap", query: { next: "/admin" } }, locale });
  await requireAdmin();
  const sp = await searchParams;
  const initial: Params = {};
  for (const k of KEYS) {
    const v = sp[k];
    if (typeof v === "string" && v) initial[k] = v.slice(0, 100);
  }
  const t = await getTranslations("Admin");
  return (
    <section className="mx-auto flex w-full max-w-[1340px] flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      <AdminConsole initial={initial} />
    </section>
  );
}
