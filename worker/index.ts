import handler from "vinext/server/fetch-handler";
import { detectBot, recordCrawl } from "../src/lib/seo/crawl";
import { withEdgeCache } from "../src/lib/edge-cache";
import { takeSnapshot } from "../src/lib/seo/snapshot";

type Handler = typeof handler;
type FetchArgs = Parameters<Handler["fetch"]>;

export default {
  ...handler,
  async fetch(request: Request, env: FetchArgs[1], ctx: FetchArgs[2]) {
    const url = new URL(request.url);
    if (url.protocol === "http:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      url.protocol = "https:";
      return Response.redirect(url.href, 308);
    }
    const response = await withEdgeCache(request, ctx, (req) => handler.fetch(req, env, ctx));
    const bot = detectBot(request.headers.get("user-agent") ?? "");
    if (bot && ctx) ctx.waitUntil(recordCrawl(bot, new URL(request.url).pathname, response.status));
    return response;
  },
  async scheduled(_controller: ScheduledController, _env: unknown, ctx: ExecutionContext) {
    ctx.waitUntil(
      takeSnapshot("cron").catch((err) => {
        console.error("seo snapshot", err);
      }),
    );
  },
};
