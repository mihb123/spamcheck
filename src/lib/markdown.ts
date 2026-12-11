import { Marked, type Tokens } from "marked";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^https?:\/\//i.test(h) || h.startsWith("/") || h.startsWith("#")) return h;
  return null;
}

export function renderMarkdown(md: string, origin: string, credits: Map<number, string> = new Map()): string {
  const marked = new Marked({
    gfm: true,
    renderer: {
      html: () => "",
      image: ({ href, text, title }: Tokens.Image) => {
        const src = safeHref(href);
        if (!src) return "";
        const id = Number(src.match(/^\/img\/a\/(\d+)\./)?.[1]);
        const caption = [title, credits.get(id)].filter(Boolean).join(" · ");
        const img = `<img src="${esc(src)}" alt="${esc(text)}" loading="lazy">`;
        return caption ? `<figure>${img}<figcaption>${esc(caption)}</figcaption></figure>` : img;
      },
      link(token: Tokens.Link) {
        const inner = this.parser.parseInline(token.tokens);
        const href = safeHref(token.href);
        if (!href) return inner;
        const external = /^https?:\/\//i.test(href) && !href.startsWith(origin);
        const title = token.title ? ` title="${esc(token.title)}"` : "";
        const rel = external ? ' target="_blank" rel="nofollow noopener noreferrer"' : "";
        return `<a href="${esc(href)}"${title}${rel}>${inner}</a>`;
      },
    },
  });
  return marked.parse(md, { async: false });
}

export function readingMinutes(md: string): number {
  return Math.max(1, Math.round(md.split(/\s+/).filter(Boolean).length / 220));
}
