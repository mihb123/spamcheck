import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { phoneFromSlug } from "./lib/phone";
import { getPhoneStatus } from "./lib/phones";

const intl = createMiddleware(routing);
type IntlRequest = Parameters<typeof intl>[0];

export default async function proxy(request: NextRequest) {
  const m = request.nextUrl.pathname.match(/^(\/en)?\/([+%\d][^/]*)$/);
  const phone = m ? phoneFromSlug(m[2]) : null;
  if (m && phone) {
    if (m[2] !== phone.slug) {
      const url = request.nextUrl.clone();
      url.pathname = `${m[1] ?? ""}/${phone.slug}`;
      return NextResponse.redirect(url, 301);
    }
    const status = await getPhoneStatus(phone.e164);
    if (status && status !== "active") {
      const res = intl(request as unknown as IntlRequest);
      return new NextResponse(res.body, { status: 410, headers: res.headers });
    }
  }
  return intl(request as unknown as IntlRequest);
}

export const config = {
  matcher: ["/((?!api|healthz|og|sitemaps|icon|apple-icon|_next|_vercel|.*\\..*).*)"],
};
