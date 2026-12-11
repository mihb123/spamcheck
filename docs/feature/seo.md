# SEO, ảnh OG, sitemap, cache

## Mục tiêu

Người tìm một số trên Google thấy trang spamcheck với tiêu đề nói ngay số đó bị báo gì, có rich result hợp lệ và ảnh xem trước khi chia sẻ.

## Phạm vi hiện tại

- Metadata luôn nằm trong `<head>` (`htmlLimitedBots: /.*/` trong `next.config.ts`).
- Canonical + hreflang `vi`, `en`, `x-default` cho mọi trang có `alternates`.
- Tiêu đề/mô tả trang số theo dữ liệu (ví dụ `0202 090 9801 – Lừa đảo, vay tiền – 12 báo cáo`).
- JSON-LD: `WebSite` + `SearchAction` ở trang chủ; `WebPage` + `Comment` + `BreadcrumbList` ở trang số.
- Ảnh OG động 1200×630 theo số.
- `robots.txt`, sitemap index chia khối.
- Cache edge qua header `Cache-Control`.

## Code map

- `src/lib/site.ts` — `siteUrl(path)`, `localeUrl(href, locale)`, `alternates(href, locale)`.
- `src/app/[locale]/layout.tsx` — `metadataBase`, template tiêu đề `%s – spamcheck`.
- `src/app/[locale]/[phone]/page.tsx` — `generateMetadata` (3 trường hợp: chưa có bình luận / chỉ an toàn / có báo cáo), JSON-LD.
- `src/components/list-page.tsx` — `listMetadata` cho trang danh sách.
- `src/components/json-ld.tsx` — chèn `<script type="application/ld+json">`.
- `src/app/og/[file]/route.tsx` — ảnh OG (`next/og`), màu lấy từ bảng dark của `tokens.css` qua `src/lib/palette.ts`.
- `src/app/robots.ts`, `src/app/sitemap.xml/route.ts`, `src/app/sitemaps/[file]/route.ts`, `src/lib/sitemap.ts`.
- `next.config.ts` — `headers()` gắn `Cache-Control`.
- Chuỗi SEO: namespace `Seo` trong `messages/{vi,en}.json`.

## Luồng xử lý

- `noindex`: số chưa có bình luận (`follow` vẫn bật), số bị gỡ, trang danh sách rỗng, `/tim`, trang đăng nhập/đăng ký/xác thực/tài khoản, `/admin`.
- Ảnh OG: `/og/<slug>.png`, `?l=en` cho tiếng Anh. Tải font Inter từ Google Fonts chỉ với các ký tự cần vẽ (cache trong bộ nhớ isolate, tối đa ~200 bộ); lỗi thì vẽ bằng font mặc định. Header `max-age=3600, s-maxage=86400`.
- Sitemap: `/sitemap.xml` liệt kê `/sitemaps/static.xml` + `/sitemaps/phones-1..N.xml`, N = `ceil(MAX(phones.id) / 20000)`. Mỗi khối chứa số `active` có bình luận với id trong khoảng; mỗi số sinh 2 `<url>` (vi, en) kèm `xhtml:link` hreflang và `lastmod = updated_at` → tối đa 40 000 URL/file. Header `s-maxage=3600`.
- `static.xml`: `/`, `/moi-nhat`, `/bao-nhieu-nhat`, `/gioi-thieu`, `/dieu-khoan`, `/yeu-cau-go-so`, 9 trang `/loai/*`.

### Cache

| Đường dẫn | `Cache-Control` |
|---|---|
| Trang số `/<số>`, `/en/<số>` | `public, max-age=0, s-maxage=3600, stale-while-revalidate=86400` |
| `/`, `/moi-nhat`, `/bao-nhieu-nhat`, `/loai/:category`, `/dau-so/:prefix` (+ `/en`) | `public, max-age=0, s-maxage=300, stale-while-revalidate=3600` |
| Sitemap | `s-maxage=3600` |
| Ảnh OG | `max-age=3600, s-maxage=86400` |
| API | `no-store` |

`purgePhoneCache(slug)` gọi `revalidatePath` cho trang số, ảnh OG, trang chủ, `/moi-nhat`. Lệnh này chỉ xoá cache edge khi bật CDN adapter của vinext (`workersCacheCdnAdapter`, việc P4); hiện tại cache tự hết hạn theo `s-maxage`.

## Dữ liệu & API

- Đọc `phones` (cột tổng hợp, `updated_at`), `comments` trang đầu cho JSON-LD.
- Endpoint: [api_specifications.md](../api_specifications.md#7-seo-và-ảnh).

## Quy tắc & lưu ý

- Mọi URL tuyệt đối dùng `siteUrl()`/`localeUrl()`; không ghép domain bằng tay.
- Trang mới phải có `generateMetadata` với `alternates(href, locale)`.
- vi không có prefix (`localePrefix: as-needed`); `localeUrl` lo việc thêm `/en`.
- `purgePhoneCache` có các đường dẫn `/vi/...` không tồn tại (vô hại) và không purge `/bao-nhieu-nhat`, `/loai/*`, `/dau-so/*`.

## Còn để lại

- P4: bật CDN adapter để purge thật; gửi sitemap lên Google Search Console.
- Sitemap cho trang đầu số.
