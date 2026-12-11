import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthCard } from "@/components/auth/auth-card";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";
import { buttonVariants } from "@/components/ui/button";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getCurrentUser } from "@/lib/auth/session";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("verifyTitle"), alternates: alternates("/xac-thuc", locale), robots: { index: false } };
}

export default async function VerifyEmailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ sent?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { sent } = await searchParams;
  const user = await getCurrentUser();
  if (!user) return redirect({ href: { pathname: "/dang-nhap", query: { next: "/xac-thuc" } }, locale });
  const t = await getTranslations("Auth");
  if (user.emailVerified) {
    return (
      <AuthCard title={t("verifyTitle")} description={t("alreadyVerified", { email: user.email })}>
        <Link href="/tai-khoan/api" className={buttonVariants({ size: "lg", className: "w-full" })}>
          {t("continue")}
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t("verifyTitle")} description={t("verifyDescription", { email: user.email })}>
      <VerifyEmailForm justSent={sent === "1"} />
    </AuthCard>
  );
}
