"use client";

import { LanguagesIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import NextLink from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getPathname, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export function LocaleSwitcher() {
  const t = useTranslations("Locale");
  const locale = useLocale();
  const pathname = usePathname();
  const next = routing.locales.find((l) => l !== locale) ?? routing.defaultLocale;
  return (
    <NextLink
      href={getPathname({ href: pathname, locale: next })}
      hrefLang={next}
      aria-label={`${t("label")}: ${t(next)}`}
      className={buttonVariants({ variant: "ghost", size: "sm" })}
    >
      <LanguagesIcon data-icon="inline-start" />
      {next.toUpperCase()}
    </NextLink>
  );
}
