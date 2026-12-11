import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChangePasswordForm } from "@/components/account/change-password-form";
import { AuthCard } from "@/components/auth/auth-card";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getCurrentUser } from "@/lib/auth/session";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("changePasswordTitle"), alternates: alternates("/tai-khoan/mat-khau", locale), robots: { index: false } };
}

export default async function ChangePasswordPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) return redirect({ href: { pathname: "/dang-nhap", query: { next: "/tai-khoan/mat-khau" } }, locale });
  const t = await getTranslations("Auth");
  return (
    <AuthCard
      title={t("changePasswordTitle")}
      description={t("changePasswordDescription")}
      footer={
        <Link href="/quen-mat-khau" className="font-medium text-foreground underline-offset-4 hover:underline">
          {t("forgotLink")}
        </Link>
      }
    >
      <ChangePasswordForm />
    </AuthCard>
  );
}
