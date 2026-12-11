"use client";

import { CircleUserIcon, KeyRoundIcon, LockKeyholeIcon, LogInIcon, LogOutIcon, MailCheckIcon, ShieldCheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link, useRouter } from "@/i18n/navigation";
import { logout } from "@/lib/client/api";
import { useMe } from "@/lib/client/use-me";

export function AccountMenu() {
  const t = useTranslations("Account");
  const th = useTranslations("Header");
  const router = useRouter();
  const me = useMe();

  if (me.status === "loading") return <div className="size-8" aria-hidden />;
  if (me.status === "anon") {
    return (
      <Link href="/dang-nhap" aria-label={th("signIn")} className={buttonVariants({ variant: "ghost", size: "sm" })}>
        <LogInIcon data-icon="inline-start" />
        <span className="hidden sm:inline">{th("signIn")}</span>
      </Link>
    );
  }
  const { user } = me;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" aria-label={t("menu")} />}>
        {user.avatar_url ? (
          <Avatar size="sm" data-icon="inline-start">
            <AvatarImage src={user.avatar_url} alt="" referrerPolicy="no-referrer" />
            <AvatarFallback>
              <CircleUserIcon className="size-4" />
            </AvatarFallback>
          </Avatar>
        ) : (
          <CircleUserIcon data-icon="inline-start" />
        )}
        <span className="hidden max-w-28 truncate sm:inline">{user.display_name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span className="truncate font-medium text-foreground">{user.display_name}</span>
            <span className="truncate text-xs">{user.email}</span>
            {!user.email_verified && (
              <Badge variant="outline" className="mt-1">
                {t("unverified")}
              </Badge>
            )}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {!user.email_verified && (
            <DropdownMenuItem render={<Link href="/xac-thuc" />}>
              <MailCheckIcon />
              {t("verifyEmail")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem render={<Link href="/tai-khoan/api" />}>
            <KeyRoundIcon />
            {t("apiKeys")}
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/tai-khoan/mat-khau" />}>
            <LockKeyholeIcon />
            {t("changePassword")}
          </DropdownMenuItem>
          {user.is_admin && (
            <DropdownMenuItem render={<Link href="/admin" />}>
              <ShieldCheckIcon />
              {t("admin")}
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={async () => {
            await logout();
            router.replace("/");
            router.refresh();
          }}
        >
          <LogOutIcon />
          {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
