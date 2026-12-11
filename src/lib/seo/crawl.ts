import { db } from "@/lib/db";
import { vnDay } from "./days";

export const AUDIT_UA = "spamcheck-seo-audit/1.0";

const BOTS: [string, RegExp][] = [
  ["google", /Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|AdsBot-Google|Mediapartners-Google/i],
  ["bing", /bingbot|BingPreview|adidxbot/i],
  ["coccoc", /coccocbot/i],
  ["yandex", /YandexBot|YandexMobileBot/i],
  ["baidu", /Baiduspider/i],
  ["duckduckgo", /DuckDuckBot/i],
  ["apple", /Applebot/i],
  ["ai", /GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|PerplexityBot|Google-Extended|CCBot|Bytespider|Amazonbot/i],
  ["social", /facebookexternalhit|meta-externalagent|Facebot|Twitterbot|LinkedInBot|Slackbot|TelegramBot|Discordbot|WhatsApp|Zalo/i],
  ["seo_tool", /AhrefsBot|SemrushBot|MJ12bot|DotBot|SeznamBot|Screaming Frog/i],
];

export const BOT_KEYS = BOTS.map(([k]) => k);

export function detectBot(ua: string): string | null {
  if (!ua || ua.startsWith(AUDIT_UA)) return null;
  for (const [key, re] of BOTS) if (re.test(ua)) return key;
  return null;
}

export async function recordCrawl(bot: string, path: string, status: number): Promise<void> {
  try {
    await db()
      .prepare(
        `INSERT INTO seo_crawls (day, bot, status, hits, last_at, last_path) VALUES (?, ?, ?, 1, unixepoch(), ?)
         ON CONFLICT (day, bot, status) DO UPDATE SET hits = hits + 1, last_at = excluded.last_at, last_path = excluded.last_path`,
      )
      .bind(vnDay(), bot, status, path.slice(0, 300))
      .run();
  } catch (err) {
    console.error("seo crawl log", err);
  }
}
