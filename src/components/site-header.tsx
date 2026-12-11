import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AppLogo } from "@/components/app-logo";
import { AccountMenu } from "@/components/account/account-menu";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { PhoneSearch } from "@/components/phone-search";
import { ThemeToggle } from "@/components/theme-toggle";

export async function SiteHeader() {
  const t = await getTranslations("Header");
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" aria-label={t("home")} className="shrink-0 text-lg">
          <AppLogo />
        </Link>
        <div className="ml-auto flex w-full max-w-sm items-center">
          <PhoneSearch />
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <LocaleSwitcher />
          <ThemeToggle />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
