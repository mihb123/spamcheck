import { getTranslations } from "next-intl/server";
import { AppLogo } from "@/components/app-logo";
import { Separator } from "@/components/ui/separator";
import { Link } from "@/i18n/navigation";

export async function SiteFooter() {
  const t = await getTranslations("Footer");
  const links = [
    { href: "/bai-viet", label: t("articles") },
    { href: "/loai", label: t("categories") },
    { href: "/dau-so", label: t("prefixes") },
    { href: "/gioi-thieu", label: t("about") },
    { href: "/yeu-cau-go-so", label: t("takedown") },
    { href: "/dieu-khoan", label: t("terms") },
    { href: "/docs/api", label: t("api") },
  ];
  return (
    <footer className="mt-auto">
      <Separator />
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          <AppLogo /> · {t("tagline")}
        </p>
        <nav className="flex flex-wrap gap-x-6 gap-y-2">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="hover:text-foreground">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
