"use client";

import { useMemo } from "react";
import { renderMarkdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";

export function MarkdownView({ md, className }: { md: string; className?: string }) {
  const html = useMemo(() => renderMarkdown(md, window.location.origin), [md]);
  return <div className={cn("article-body", className)} dangerouslySetInnerHTML={{ __html: html }} />;
}
