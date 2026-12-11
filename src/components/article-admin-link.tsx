"use client";

import { PencilIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/client/use-me";

export function ArticleAdminLink({ id }: { id: number }) {
  const t = useTranslations("Articles");
  const me = useMe();
  if (me.status !== "user" || !me.user.is_admin) return null;
  return (
    <Link
      href={{ pathname: "/admin", query: { tab: "articles", id: String(id), edit: "1" } }}
      className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-foreground"
    >
      <PencilIcon className="size-3.5" />
      {t("edit")}
    </Link>
  );
}
