# Kiến trúc spamcheck

## 1. Bức tranh tổng thể

```mermaid
flowchart LR
  user["Trình duyệt / Googlebot"] --> worker
  client["Client API (Bearer spc_…)"] --> worker
  subgraph worker["Cloudflare Worker (vinext)"]
    proxy["src/proxy.ts<br/>301 slug, 410 số đã gỡ, locale"]
    pages["src/app/[locale]/*<br/>RSC + client component"]
    api["src/app/api/*<br/>route handler"]
    seo["robots, sitemap, og"]
    lib["src/lib/*"]
    proxy --> pages
    pages --> lib
    api --> lib
    seo --> lib
  end
  lib --> d1[("D1: DB")]
  lib --> email["Email Service (EMAIL)"]
  lib --> ts["Turnstile siteverify"]
  seo --> fonts["Google Fonts"]
```

- Một Worker phục vụ cả trang (SSR bằng React Server Components) lẫn API; static asset `/_next/static/*` đi thẳng từ `dist/client` (`wrangler.jsonc` → `assets.run_worker_first`).
- Entry của Worker là `worker/index.ts`: redirect 308 `http://` → `https://`, chuyển request cho handler của vinext, sau đó ghi lượt bot (`waitUntil`) và chạy cron `scheduled` chụp snapshot SEO hằng ngày ([feature/seo.md](feature/seo.md#quản-lý-seo-trong-admin)). Ngoài cron này, mọi việc chạy trong request; không có server riêng hay queue.
- Toàn bộ dữ liệu ở D1; không có KV/R2. Khoá ký access token cũng nằm trong D1 (`app_secrets`).
- Domain chỉ có ở biến `SITE_URL`; mọi URL tuyệt đối (canonical, hreflang, sitemap, OG, email, DPoP `htu`) đi qua `siteUrl()` (`src/lib/site.ts`).

## 2. Thư mục và ranh giới

```text
src/
  proxy.ts            middleware: chuẩn hoá slug số, 410, next-intl
  app/[locale]/       trang (vi ở gốc, en ở /en)
  app/api/            API form nội bộ (/api/comments…, /api/takedown…) và API v1 (/api/v1/…, gồm /api/v1/admin)
  app/og, sitemap.xml, sitemaps, robots.ts, healthz
  components/         component trang; admin/ là trang quản trị; ui/ là shadcn (không sửa tay, thêm bằng shadcn CLI)
  lib/                nghiệp vụ + truy cập D1 (chỉ server, trừ lib/client và lib/device)
  lib/auth/           mật khẩu, OTP, phiên, DPoP, API key
  lib/client/         chạy trong browser: gọi API có DPoP, hook useMe
  i18n/               routing, navigation, request config của next-intl
  styles/tokens.css   nguồn màu duy nhất (light + dark)
messages/{vi,en}.json chuỗi giao diện
migrations/           schema D1
```

| Quy tắc ranh giới | Lý do |
|---|---|
| Chỉ `src/lib/*` gọi `db()`; trang/route gọi hàm lib | gom SQL một chỗ, `db()` dùng `cloudflare:workers` chỉ có ở server |
| `src/lib/client/*`, `src/lib/device.ts` chỉ import từ client component | dùng `window`, `localStorage`, IndexedDB |
| Component không dùng mã màu cứng, chỉ class theme | đổi màu ở `tokens.css` là đủ |
| Không ghi domain trong `src/` hay `wrangler.jsonc` | đổi domain = đổi `SITE_URL` |

## 3. Đường đi của request

| Đường dẫn | Qua `src/proxy.ts` | Đích |
|---|---|---|
| `/<số>`, `/en/<số>` | có: slug không chuẩn → 301; số `locked`/`takedown` → 410 | `app/[locale]/[phone]/page.tsx` |
| Trang khác (`/moi-nhat`, `/en/…`) | có: next-intl gắn locale | `app/[locale]/<slug>/page.tsx` |
| `/api/*` | không | route handler, xem [api_specifications.md](api_specifications.md) |
| `/healthz`, `/og/*`, `/sitemaps/*`, `/sitemap.xml`, `/robots.txt` | không | route tương ứng trong `src/app` |

Matcher của proxy: `/((?!api|healthz|og|sitemaps|_next|_vercel|.*\..*).*)`.

Cache: `next.config.ts` đặt `Cache-Control` `s-maxage=600` cho trang số và `s-maxage=300` cho trang chủ/danh sách; API luôn `no-store`; worker lưu HTML vào Cache API theo header này. Chi tiết: [feature/seo.md](feature/seo.md).

## 4. Luồng ghi dữ liệu

| Luồng | Hàm chính | Chi tiết |
|---|---|---|
| Thêm bình luận (web hoặc API key) | `createComment` → upsert `phones` → insert `comments` → `refreshPhoneStats` | [feature/comments.md](feature/comments.md) |
| Vote bình luận | `voteComment` → `comment_votes` → đếm lại → `refreshPhoneStats` | [feature/comments.md](feature/comments.md) |
| Tính điểm nguy hiểm | `refreshPhoneStats` ghi `phones.risk_score`, `report_count`… | [feature/phone-page.md](feature/phone-page.md) |
| Đăng ký / đăng nhập / làm mới token | `createSession`, `rotateSession` | [feature/auth.md](feature/auth.md) |
| Tạo / thu hồi API key | `createApiKey`, `revokeApiKey` | [feature/api-keys.md](feature/api-keys.md) |
| Báo sai bình luận, tự ẩn | `reportComment` (`src/lib/moderation.ts`) | [feature/moderation.md](feature/moderation.md) |
| Yêu cầu gỡ số, admin duyệt/khoá số, ẩn/xoá bình luận | `requestTakedown`, `reviewTakedown`, `setPhoneStatus`, `moderateComments` (`src/lib/admin.ts`) | [feature/moderation.md](feature/moderation.md) |

Số điện thoại chỉ được tạo trong DB khi có bình luận đầu tiên; trang của số chưa có dòng vẫn hiển thị (form "báo cáo số này", `noindex`).

## 5. Việc dọn dữ liệu (chạy kèm request)

| Việc | Khi nào | Ở đâu |
|---|---|---|
| Xoá `rate_limits` hết hạn | ~1% lần gọi `rateLimit` | `src/lib/rate-limit.ts` |
| Xoá `dpop_jtis` hết hạn | ~1% lần kiểm DPoP proof | `src/lib/auth/dpop.ts` |
| Xoá `email_otps` hết hạn quá 1 ngày | mỗi lần tạo OTP | `src/lib/auth/otp.ts` |

`sessions` hết hạn/thu hồi chưa có việc dọn.

## 6. Bảo mật

- Bình luận/báo sai/yêu cầu gỡ ẩn danh: Turnstile + rate limit theo IP; lưu footprint (IP, UA, trình duyệt, OS, device id, quốc gia) chỉ admin xem; tự che SĐT/email khác trong nội dung.
- Tài khoản: mật khẩu PBKDF2-SHA256 100 000 vòng; access token 15 phút gắn khoá DPoP của trình duyệt; refresh token 30 ngày trong cookie HttpOnly `sc_rt`, xoay vòng mỗi lần dùng. Chi tiết: [feature/auth.md](feature/auth.md).
- API key: chỉ lưu SHA-256; key không gọi được endpoint quản lý tài khoản/key.
- Admin: email nằm trong `ADMIN_EMAILS` **và** đã xác thực (`isAdmin`); trang `/admin` và `/api/v1/admin/*` trả 404 cho người khác.
- Mọi phản hồi API đặt `cache-control: no-store`; lỗi 500 không lộ chi tiết (`route()` trong `src/lib/http.ts`).

## 7. Môi trường chạy

| Chế độ | Lệnh | D1 | Email / Turnstile |
|---|---|---|---|
| Dev | `make dev` (Vite, :5173) | local `.wrangler/state` | OTP in console, Turnstile test key |
| Preview | `make preview` (workerd, :8787) | cùng D1 local | như dev |
| Production | `make deploy` | D1 remote `spamcheck` | Email Service thật, Turnstile theo `TURNSTILE_SITE_KEY` + secret |

Cách deploy và biến môi trường: [deployment_guide.md](deployment_guide.md).
