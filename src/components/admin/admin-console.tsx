"use client";

import { LineChartIcon, MessageSquareTextIcon, NewspaperIcon, PhoneIcon, ShieldOffIcon, TagsIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArticlesPanel } from "./articles/articles-panel";
import { CallTypesPanel } from "./call-types-panel";
import { CommentsPanel } from "./comments-panel";
import { PhonesPanel } from "./phones-panel";
import { SeoPanel } from "./seo/seo-panel";
import type { Params } from "./shared";
import { TakedownsPanel } from "./takedowns-panel";

const TABS = ["comments", "takedowns", "phones", "call-types", "seo", "articles"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABELS = { comments: "tabComments", takedowns: "tabTakedowns", phones: "tabPhones", "call-types": "tabCallTypes", seo: "tabSeo", articles: "tabArticles" } as const;
const TAB_ICONS = { comments: MessageSquareTextIcon, takedowns: ShieldOffIcon, phones: PhoneIcon, "call-types": TagsIcon, seo: LineChartIcon, articles: NewspaperIcon } as const;

export function AdminConsole({ initial }: { initial: Params }) {
  const t = useTranslations("Admin");
  const [params, setParams] = useState<Params>(initial);
  const tab: Tab = TABS.find((x) => x === params.tab) ?? "comments";

  const update = useCallback((patch: Params, keepPage = false) => {
    setParams((prev) => {
      const next: Params = { ...prev, ...(keepPage ? {} : { page: undefined }), ...patch };
      return Object.fromEntries(Object.entries(next).filter(([, v]) => v)) as Params;
    });
  }, []);

  useEffect(() => {
    const qs = new URLSearchParams(params as Record<string, string>).toString();
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", url);
  }, [params]);

  const switchTab = (v: Tab, extra: Params = {}) => setParams({ tab: v === "comments" ? undefined : v, ...extra });

  return (
    <Tabs value={tab} onValueChange={(v) => switchTab(v as Tab)} className="gap-4">
      <TabsList className="w-full sm:w-fit">
        {TABS.map((v) => {
          const Icon = TAB_ICONS[v];
          return (
            <TabsTrigger key={v} value={v} aria-label={t(TAB_LABELS[v])} title={t(TAB_LABELS[v])}>
              <Icon />
              <span className="hidden sm:inline">{t(TAB_LABELS[v])}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
      {tab === "comments" && <CommentsPanel key={params.q ?? ""} params={params} update={update} />}
      {tab === "takedowns" && <TakedownsPanel params={params} update={update} />}
      {tab === "phones" && (
        <PhonesPanel params={params} update={update} viewComments={(e164) => switchTab("comments", { status: "all", q: e164 })} />
      )}
      {tab === "call-types" && <CallTypesPanel />}
      {tab === "seo" && <SeoPanel params={params} update={update} />}
      {tab === "articles" && <ArticlesPanel params={params} update={update} />}
    </Tabs>
  );
}
