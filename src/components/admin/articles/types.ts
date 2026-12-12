export type ArticleStatus = "review" | "revising" | "published" | "rejected";
export type ArticleFilter = "active" | ArticleStatus | "all";
export type ArticleLocale = "vi" | "en";

export type ArticleItem = {
  id: number;
  slug: string;
  locale: ArticleLocale;
  parent_id: number | null;
  title: string;
  topic: string;
  status: ArticleStatus;
  revision: number;
  session_day: string | null;
  published_at: number | null;
  created_at: number;
  updated_at: number;
  category_id: number | null;
  category_vi: string | null;
  category_en: string | null;
  open_comments: number;
};

export type ArticleCategory = { id: number; slug: string; name_vi: string; name_en: string; article_count: number };

export type ArticleFull = ArticleItem & {
  content_md: string;
  description: string;
  sources: { title: string; url: string }[];
  cover_image_id: number | null;
  published_by: number | null;
};
export type Revision = {
  revision: number;
  title: string;
  description: string;
  content_md: string;
  author: "agent" | "admin";
  note: string;
  created_at: number;
};
export type ArticleComment = {
  id: number;
  revision: number;
  quote: string | null;
  body: string;
  status: "open" | "sent" | "resolved";
  created_at: number;
  author: string | null;
};
export type ArticleJob = { id: number; kind: string; status: string; error: string | null; created_at: number; updated_at: number };
export type ArticleDetail = {
  article: ArticleFull;
  revisions: Revision[];
  comments: ArticleComment[];
  jobs: ArticleJob[];
  related: { id: number; locale: ArticleLocale; slug: string; status: ArticleStatus }[];
};

export type WriterTopic = { id: number; title: string; note: string; status: "queued" | "used"; created_at: number };
export type WriterSession = {
  day: string;
  topics: { title: string; angle?: string }[];
  chosen: number | string | null;
  status: string;
  article_id: number | null;
  updated_at: number;
};
