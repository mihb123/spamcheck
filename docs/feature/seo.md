# SEO, ảnh OG, sitemap, cache

## Mục tiêu

Người tìm một số trên Google thấy trang SpamCheck với tiêu đề nói ngay số đó bị báo gì, có rich result hợp lệ và ảnh xem trước khi chia sẻ.

## Phạm vi hiện tại

- Metadata luôn nằm trong `<head>` (`htmlLimitedBots: /.*/` trong `next.config.ts`).
- Canonical + hreflang `vi`, `en`, `x-default` cho mọi trang có `alternates`.
- Tiêu đề trang số dùng số viết liền như người dùng gõ khi tìm (ví dụ `02020909801 – Lừa đảo, vay tiền – 12 báo cáo`); mô tả và H1 dùng dạng có dấu cách. Dưới H1 có một câu tóm tắt chứa cả hai dạng số + loại báo cáo chính (khi đã có bình luận).
- Logo: icon khiên cảnh báo (`ShieldAlert`) cạnh chữ SpamCheck ở header/footer (`src/components/app-logo.tsx`). Favicon `/icon/192`, `/icon/512`, `/apple-icon` (180) vẽ từ `src/lib/app-icon.tsx` (màu bảng dark của `tokens.css`); `/manifest.webmanifest`; JSON-LD trang chủ có `publisher` Organization với `logo = /icon/512`.
- JSON-LD: `WebSite` (site name, không còn `SearchAction` vì Google đã bỏ sitelinks search box) ở trang chủ; `WebPage` + `Comment` + `BreadcrumbList` ở trang số.
- Ảnh OG động 1200×630 theo số; trang khác dùng ảnh chung `/og/site.png` (layout đặt `openGraph` + `twitter` mặc định, trang số/bài viết tự ghi đè).
- Worker redirect 308 mọi request `http://` sang `https://` (trừ localhost).
- `robots.txt`, sitemap index chia khối. Cloudflare (zone `mihb.site`) chèn khối Managed robots.txt chặn bot huấn luyện, trong đó có `Google-Extended`; `robots.ts` khai báo lại `Google-Extended` chung nhóm với `*` (`Allow: /`) để Google gộp nhóm và chọn luật ít hạn chế hơn → Gemini app được dùng nội dung. GPTBot/ClaudeBot vẫn chặn (không ảnh hưởng việc xuất hiện trong ChatGPT/Claude search).
- Cache edge qua header `Cache-Control`.
- Tab **SEO** trong `/admin`: số liệu SEO thật theo ngày, so với baseline admin tự chọn (mục [Quản lý SEO trong admin](#quản-lý-seo-trong-admin)).

## Code map

- `src/lib/site.ts` — `siteUrl(path)`, `localeUrl(href, locale)`, `alternates(href, locale)`.
- `src/app/[locale]/layout.tsx` — `metadataBase`, template tiêu đề `%s – SpamCheck`; tiêu đề mặc định (trang chủ) `Tra cứu số điện thoại spam, lừa đảo`. Tên thương hiệu hiển thị luôn viết `SpamCheck` (title, JSON-LD, OG, manifest, email); `spamcheck` chỉ còn trong domain, tên lệnh, khoá lưu trữ.
- `src/app/[locale]/[phone]/page.tsx` — `generateMetadata` (3 trường hợp: chưa có bình luận / chỉ an toàn / có báo cáo), JSON-LD.
- `src/components/list-page.tsx` — `listMetadata` cho trang danh sách.
- `src/components/json-ld.tsx` — chèn `<script type="application/ld+json">`.
- `src/app/{icon,apple-icon}.tsx`, `src/app/manifest.ts`, `src/lib/app-icon.tsx` — favicon, icon ứng dụng, manifest.
- `src/app/og/[file]/route.tsx` — ảnh OG theo số và `site.png` (`next/og`), màu lấy từ bảng dark của `tokens.css` qua `src/lib/palette.ts`.
- `src/app/robots.ts`, `src/app/sitemap.xml/route.ts`, `src/app/sitemaps/[file]/route.ts`, `src/lib/sitemap.ts`.
- `next.config.ts` — `headers()` gắn `Cache-Control`.
- Chuỗi SEO: namespace `Seo` trong `messages/{vi,en}.json`.
- Quản lý SEO: `worker/index.ts` (bọc handler vinext: ghi lượt bot, cron snapshot), `src/lib/seo/{crawl,audit,google,snapshot,days}.ts`, `src/app/api/v1/admin/seo/**`, `src/components/admin/seo/*` (chuỗi `Admin.seo`), bảng `seo_snapshots`, `seo_crawls`, `settings`.

## Luồng xử lý

- `noindex`: số chưa có bình luận (`follow` vẫn bật), số bị gỡ, trang danh sách rỗng, `/tim`, trang đăng nhập/đăng ký/xác thực/tài khoản, `/admin`.
- Ảnh OG: `/og/<slug>.png`, `?l=en` cho tiếng Anh. Tải font Inter từ Google Fonts chỉ với các ký tự cần vẽ (cache trong bộ nhớ isolate, tối đa ~200 bộ); lỗi thì vẽ bằng font mặc định. Header `max-age=3600, s-maxage=86400`.
- Sitemap: `/sitemap.xml` liệt kê `/sitemaps/static.xml` + `/sitemaps/phones-1..N.xml`, N = `ceil(MAX(phones.id) / 20000)`. Mỗi khối chứa số `active` có bình luận với id trong khoảng; mỗi số sinh 2 `<url>` (vi, en) kèm `xhtml:link` hreflang và `lastmod = updated_at` → tối đa 40 000 URL/file. Header `s-maxage=3600`.
- `static.xml` chỉ chứa trang index được: `/`, `/loai`, `/gioi-thieu`, `/dieu-khoan`, `/yeu-cau-go-so`; `/moi-nhat`, `/bao-nhieu-nhat` khi có số; `/dau-so` + từng `/dau-so/<đầu số>` khi có số; `/loai/<slug>` đang dùng và có số; `/bai-viet` chỉ ở ngôn ngữ đã có bài (không đủ cặp thì bỏ hreflang, cả trong `<head>`).
- `articles.xml`: bài `published` (vi, en), hreflang chỉ khi có cặp vi/en ([writer-agent.md](writer-agent.md)).

### Cache

| Đường dẫn | `Cache-Control` |
|---|---|
| Trang số `/<số>`, `/en/<số>` | `public, max-age=0, s-maxage=600, stale-while-revalidate=86400` |
| `/`, `/moi-nhat`, `/bao-nhieu-nhat`, `/loai`, `/loai/:category`, `/dau-so`, `/dau-so/:prefix` (+ `/en`) | `public, max-age=0, s-maxage=300, stale-while-revalidate=3600` |
| Sitemap | `s-maxage=3600` |
| Ảnh OG | `max-age=3600, s-maxage=86400` |
| API | `no-store` |

Cache edge do `worker/index.ts` tự làm bằng Cache API (`withEdgeCache`, `src/lib/edge-cache.ts`):

- Chỉ lưu `GET` HTML 200 có `public` + `s-maxage`, không `Set-Cookie`; bỏ qua request RSC (`RSC`, `_rsc`, `Next-Router-*`), `Authorization`, `/api/`. Chỉ bật khi `SITE_URL` là https (dev không cache).
- Còn hạn `s-maxage` → `HIT`; quá hạn nhưng trong `stale-while-revalidate` → trả bản cũ (`STALE`) và render lại nền. Header `x-spamcheck-cache: HIT|STALE|MISS`.
- Khoá = `SITE_URL` + path + query + `__v=<CF_VERSION_METADATA.id>` → deploy mới là cache mới ngay.
- `purgePhoneCache(slug)` xoá trang số, `/`, `/moi-nhat` (+ `/en`) ở colo đang xử lý; danh mục loại đổi thì xoá `/`, `/loai`. Colo khác tự cập nhật sau `s-maxage`. Cookie `NEXT_LOCALE` đã tắt (`localeCookie: false`) để trang cache được.

## Quản lý SEO trong admin

`/admin?tab=seo` — 4 tab con: Tổng quan (thẻ KPI + biểu đồ theo ngày), Kiểm tra trang, Bot crawl, Search Console. Khoảng ngày: 7/30/90 ngày, tháng này, tháng trước, 3 tháng gần nhất hoặc tự chọn (tối đa 366 ngày); giữ trên URL (`from`, `to`, `view`, `metric`, `day`, `dim`).

| Nguồn | Lấy lúc | Chỉ số |
|---|---|---|
| D1 | snapshot | trang số index được (`active` + có bình luận), URL sitemap = (số index được + trang tĩnh) × 2, số noindex, số bị khoá/gỡ, bình luận đang hiện |
| Kiểm tra trang (Worker tự `fetch` `SITE_URL`, UA `spamcheck-seo-audit/1.0`) | snapshot | ~12 URL: `/`, `/en`, 2 danh sách, `/gioi-thieu`, `robots.txt`, `sitemap.xml`, 3 số nhiều báo cáo + 3 số mới (+1 bản en). Mã HTTP, thời gian, title/mô tả (độ dài), canonical, hreflang, H1, `lang`, `og:image`, JSON-LD hợp lệ, noindex |
| PageSpeed Insights | snapshot | trang chủ mobile + desktop: điểm performance/SEO/accessibility/best-practices, LCP, CLS, TBT; CrUX p75 (LCP, INP, CLS) của origin nếu Google có. Bỏ qua khi `SITE_URL` là localhost |
| Search Console URL Inspection | snapshot | trạng thái index của từng URL trang kiểm tra (`gsc.indexed`) |
| Search Console Search Analytics | trực tiếp khi mở trang | click, hiển thị, CTR, vị trí theo ngày; top 100 truy vấn/trang. Lọc `page` bắt đầu bằng `SITE_URL` |
| Bot crawl | mỗi request | Worker đếm request có UA bot (Google, Bing, Cốc Cốc, Yandex, Baidu, DuckDuckGo, Apple, AI, mạng xã hội, công cụ SEO) theo ngày + mã HTTP vào `seo_crawls` |

- Snapshot: cron `50 16 * * *` UTC (23:50 giờ VN) qua `worker/index.ts` → `takeSnapshot("cron")`; nút "Chụp số liệu ngay" (1 lần/phút). Một dòng/ngày, chụp lại thì ghi đè.
- Baseline: một ngày + ghi chú (bảng `settings`, khoá `seo_baseline`). Kỳ baseline = cùng số ngày với kỳ đang xem, kết thúc ở ngày baseline. KPI dạng tổng (click, hiển thị, lượt bot) so tổng hai kỳ; CTR = Σclick/Σhiển thị; vị trí = trung bình theo lượt hiển thị; chỉ số còn lại lấy giá trị mới nhất trong kỳ. Xanh/đỏ theo chiều tốt của từng chỉ số.
- Biểu đồ: giá trị từng ngày của KPI đang chọn, đường đứt = baseline (KPI dạng tổng dùng trung bình/ngày của kỳ baseline).
- Không có dữ liệu thì hiện "—", không ước lượng. Trạng thái từng nguồn (OK / bỏ qua / lỗi / chưa cấu hình) hiện ở đầu tab.

Cấu hình Search Console: tạo service account trên Google Cloud, bật *Google Search Console API*, thêm email service account làm user (quyền xem) của property; đặt secret `GSC_SERVICE_ACCOUNT` (nguyên file JSON) và `GSC_PROPERTY` (`sc-domain:mihb.site` khi dùng domain property; rỗng = `SITE_URL/`). `PAGESPEED_API_KEY` tuỳ chọn (không có vẫn gọi được nhưng quota thấp). Xem [deployment_guide.md](../deployment_guide.md#2-biến-môi-trường).

## Soát SEO bằng seo-check

`make seo-check` chạy CLI `seo-check` (tool dùng chung, skill `seo-check`) lên `SITE_URL` production: crawl ~80 trang + mẫu sitemap, báo điểm và lỗi theo tài liệu Google Search Central, lưu lịch sử ở `~/.local/state/seo-check/<host>/` và so với lần trước. Bản local: `seo-check http://localhost:8788 --skip=http-https` (preview chạy với `--var SITE_URL:http://localhost:8788`). Gợi ý còn lại là cố ý: `noindex-page` (danh sách rỗng, đăng nhập), `canonical-other` (`?sort=`, `?so=`), `link-to-redirect` tới `/tai-khoan/*`.

## Dữ liệu & API

- Đọc `phones` (cột tổng hợp, `updated_at`), `comments` trang đầu cho JSON-LD.
- Endpoint: [api_specifications.md](../api_specifications.md#7-seo-và-ảnh); quản lý SEO ở [mục 8 admin](../api_specifications.md#8-admin--srcappapiv1admin).

## Quy tắc & lưu ý

- Mọi URL tuyệt đối dùng `siteUrl()`/`localeUrl()`; không ghép domain bằng tay.
- Trang mới phải có `generateMetadata` với `alternates(href, locale)`.
- vi không có prefix (`localePrefix: as-needed`); `localeUrl` lo việc thêm `/en`.
- `purgePhoneCache` có các đường dẫn `/vi/...` không tồn tại (vô hại) và không purge `/bao-nhieu-nhat`, `/loai/*`, `/dau-so/*`.

## Còn để lại

- P4: bật CDN adapter để purge thật; gửi sitemap lên Google Search Console.
- Bot crawl chỉ đếm theo UA, chưa xác minh IP (bot giả vẫn được đếm). Chưa lấy số liệu Cloudflare Analytics / Bing Webmaster.
- Chưa kiểm chứng trên production: Search Console, PageSpeed và việc Worker tự `fetch` custom domain của chính nó.
