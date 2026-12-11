# spamcheck

Website công khai để báo cáo và tra cứu số điện thoại spam, lừa đảo. Ai cũng bình luận được không cần tài khoản; mỗi số có một trang riêng tối ưu SEO, song ngữ vi/en.

- Chạy hoàn toàn trên Cloudflare Workers + D1, domain chỉ cấu hình qua `SITE_URL`.
- Chưa deploy production (chờ `CLOUDFLARE_API_TOKEN`).

## Tính năng chính

- **Trang số**: điểm nguy hiểm 0–100, thống kê loại, biến thể số, nhà mạng. Xem [phone-page](docs/feature/phone-page.md), [phone-numbers](docs/feature/phone-numbers.md).
- **Bình luận + vote**: ẩn danh có Turnstile, rate limit, che SĐT/email khác. Xem [comments](docs/feature/comments.md).
- **Danh sách**: mới nhất, bị báo nhiều nhất, theo loại, theo đầu số. Xem [lists](docs/feature/lists.md).
- **SEO**: metadata theo dữ liệu, hreflang, JSON-LD, ảnh OG động, sitemap. Xem [seo](docs/feature/seo.md).
- **Tài khoản**: email + mật khẩu, OTP email, phiên gắn DPoP. Xem [auth](docs/feature/auth.md).
- **API key + API công khai**: `spc_…`, tra cứu và báo số. Xem [api-keys](docs/feature/api-keys.md).
- **Kiểm duyệt**: báo sai bình luận (tự ẩn khi đủ người báo), yêu cầu gỡ số qua OTP email, trang `/admin`. Xem [moderation](docs/feature/moderation.md).

## Stack

vinext (Next.js App Router trên Vite) · React 19 · Cloudflare Workers + D1 · Tailwind v4 + shadcn/ui (base-ui) · next-intl · pnpm, Node 24. Chi tiết: [docs/techstack.md](docs/techstack.md).

## Cấu trúc

```text
src/app/[locale]/   trang (vi ở gốc, en ở /en)
src/app/api/        API form (/api/comments) và API v1 (/api/v1)
src/lib/            nghiệp vụ + D1; lib/auth xác thực; lib/client code browser
src/components/     component; ui/ là shadcn
src/proxy.ts        middleware: slug số 301, số đã gỡ 410, locale
messages/           chuỗi giao diện vi/en
migrations/         schema D1
scripts/            ship.sh (branch → PR → merge → deploy), check.sh (lint/typecheck/build)
docs/               tài liệu
```

## Chạy nhanh

```bash
make setup     # pnpm install + D1 local
make dev       # http://localhost:5173, OTP in ra log
make check     # lint + typecheck + build trước khi PR
make help      # mọi lệnh
```

## Tài liệu

- **Mục lục**: [docs/index.md](docs/index.md)
- Quy ước làm việc: [CLAUDE.md](CLAUDE.md) · [Kiến trúc](docs/architecture.md) · [DB](docs/database_structure.md) · [API](docs/api_specifications.md) · [Deploy](docs/deployment_guide.md) · [Frontend](docs/frontend/index.md) · [Kiểm thử](docs/testing.md) · [Plan](docs/plan/PLAN.md)
