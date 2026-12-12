"use client";

import { useTranslations } from "next-intl";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PanelProps } from "../shared";
import { ArticleDetailView } from "./article-detail";
import { ArticleList } from "./article-list";
import { CategoriesPanel } from "./categories";
import { TopicsPanel } from "./topics-panel";

const VIEWS = ["list", "categories", "topics"] as const;

export function ArticlesPanel({ params, update }: PanelProps) {
  const t = useTranslations("Admin.articles.tabs");
  const view = VIEWS.find((v) => v === params.view) ?? "list";
  const id = Number(params.id);

  if (view === "list" && Number.isInteger(id) && id > 0) {
    return (
      <ArticleDetailView
        id={id}
        autoEdit={params.edit === "1"}
        onBack={() => update({ id: undefined, edit: undefined }, true)}
        onOpen={(next) => update({ id: String(next), edit: undefined }, true)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Tabs value={view} onValueChange={(v) => update({ view: v === "list" ? undefined : String(v), id: undefined })}>
        <TabsList variant="line">
          {VIEWS.map((v) => (
            <TabsTrigger key={v} value={v}>
              {t(v)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {view === "list" && <ArticleList params={params} update={update} />}
      {view === "categories" && <CategoriesPanel onOpen={(next) => update({ view: undefined, status: "all", q: undefined, category: String(next) })} />}
      {view === "topics" && <TopicsPanel onOpen={(next) => update({ view: undefined, id: String(next) })} />}
    </div>
  );
}
