import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthCard } from "@/components/auth/auth-card";
import { RegisterForm } from "@/components/auth/register-form";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { googleClientId } from "@/lib/auth/google";
import { getCurrentUser } from "@/lib/auth/session";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("registerTitle"), alternates: alternates("/dang-ky", locale), robots: { index: false } };
}

export default async function RegisterPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (user) redirect({ href: user.emailVerified ? "/" : "/xac-thuc", locale });
  const t = await getTranslations("Auth");
  return (
    <AuthCard
      title={t("registerTitle")}
      description={t("registerDescription")}
      footer={
        <>
          {t("haveAccount")}
          <Link href="/dang-nhap" className="font-medium text-foreground underline-offset-4 hover:underline">
            {t("toLogin")}
          </Link>
        </>
      }
    >
      <RegisterForm googleClientId={googleClientId()} />
    </AuthCard>
  );
}
