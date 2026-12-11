import { SearchIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";

export async function PhoneSearch({ size = "sm", defaultValue }: { size?: "sm" | "lg"; defaultValue?: string }) {
  const t = await getTranslations("Search");
  const locale = (await getLocale()) as Locale;
  return (
    <form action={getPathname({ href: "/tim", locale })} method="get" role="search" className="w-full">
      <InputGroup className={cn(size === "lg" && "h-12 rounded-full px-2")}>
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          name="q"
          type="search"
          inputMode="tel"
          autoComplete="off"
          required
          defaultValue={defaultValue}
          aria-label={t("label")}
          placeholder={t("placeholder")}
          className={cn(size === "lg" && "text-base")}
        />
        {size === "lg" && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton type="submit" variant="default" size="sm" className="h-9 rounded-full px-4">
              {t("submit")}
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
    </form>
  );
}
