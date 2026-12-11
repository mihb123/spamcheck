import { MailWarningIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ApiKeysManager } from "@/components/account/api-keys-manager";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getCurrentUser } from "@/lib/auth/session";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Account" });
  return { title: t("apiTitle"), alternates: alternates("/tai-khoan/api", locale), robots: { index: false } };
}

export default async function ApiKeysPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) return redirect({ href: { pathname: "/dang-nhap", query: { next: "/tai-khoan/api" } }, locale });
  const t = await getTranslations("Account");
  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-12 sm:px-6 sm:py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("apiTitle")}</h1>
        <p className="text-muted-foreground">
          {t("apiDescription")}{" "}
          <Link href="/docs/api" className="font-medium text-foreground underline underline-offset-4">
            {t("docsLink")}
          </Link>
        </p>
      </header>
      {!user.emailVerified && (
        <Alert>
          <MailWarningIcon />
          <AlertDescription>
            <Link href="/xac-thuc" className="font-medium text-foreground underline underline-offset-4">
              {t("verifyFirst")}
            </Link>
          </AlertDescription>
        </Alert>
      )}
      <ApiKeysManager canCreate={user.emailVerified} />
    </section>
  );
}
