import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { safeNext } from "@/lib/auth/input";
import { googleClientId } from "@/lib/auth/google";
import { getCurrentUser } from "@/lib/auth/session";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("loginTitle"), alternates: alternates("/dang-nhap", locale), robots: { index: false } };
}

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect({ href: user.emailVerified ? safeNext(next) : "/xac-thuc", locale });
  const t = await getTranslations("Auth");
  return (
    <AuthCard
      title={t("loginTitle")}
      description={t("loginDescription")}
      footer={
        <>
          {t("noAccount")}
          <Link href="/dang-ky" className="font-medium text-foreground underline-offset-4 hover:underline">
            {t("toRegister")}
          </Link>
        </>
      }
    >
      <LoginForm next={next} googleClientId={googleClientId()} />
    </AuthCard>
  );
}
