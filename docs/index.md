# Tài liệu spamcheck

SpamCheck là website công khai để báo cáo và tra cứu số điện thoại spam/lừa đảo, song ngữ vi/en, tối ưu cho người tìm số trên Google. Chạy hoàn toàn trên Cloudflare Workers + D1, code kiểu Next.js App Router build bằng vinext.

## Bắt đầu từ đâu

| Bạn cần | Đọc |
|---|---|
| Quy tắc bắt buộc khi sửa code, quy trình ship | [CLAUDE.md](../CLAUDE.md) (AGENTS.md là symlink) |
| Hiểu hệ thống trong 10 phút | [architecture.md](architecture.md) |
| Chạy local, biến môi trường, deploy, đổi domain | [deployment_guide.md](deployment_guide.md) |
| Sửa một tính năng cụ thể | [feature/](#tính-năng) (mỗi file có Code map) |
| Sửa giao diện, thêm trang | [frontend/index.md](frontend/index.md), [frontend/screens.md](frontend/screens.md) |
| Đổi schema / thêm endpoint | [database_structure.md](database_structure.md) / [api_specifications.md](api_specifications.md) |
| Kiểm trước khi PR | [testing.md](testing.md) |
| Việc tiếp theo | [plan/PLAN.md](plan/PLAN.md) |

## Sơ đồ tài liệu

### Nền tảng

1. **[techstack.md](techstack.md)** — công nghệ và phiên bản.
2. **[architecture.md](architecture.md)** — tổng thể, ranh giới thư mục, đường đi request, luồng ghi, bảo mật.
3. **[database_structure.md](database_structure.md)** — migration, từng bảng D1, dữ liệu phía client.
4. **[api_specifications.md](api_specifications.md)** — envelope, xác thực, mọi endpoint + giới hạn.
5. **[deployment_guide.md](deployment_guide.md)** — dev, biến môi trường, CI, deploy, đổi domain.
6. **[testing.md](testing.md)** — lint/typecheck/build, kịch bản kiểm tay.

### Tính năng

| File | Nội dung |
|---|---|
| [feature/phone-numbers.md](feature/phone-numbers.md) | chuẩn hoá số, slug URL, 301/410, nhà mạng, tìm kiếm |
| [feature/phone-page.md](feature/phone-page.md) | trang số, công thức điểm nguy hiểm |
| [feature/comments.md](feature/comments.md) | bình luận ẩn danh/tài khoản, Turnstile, footprint, che liên hệ, vote |
| [feature/lists.md](feature/lists.md) | trang chủ, mới nhất, nhiều nhất, theo loại, theo đầu số |
| [feature/seo.md](feature/seo.md) | metadata, hreflang, JSON-LD, ảnh OG, sitemap, cache, tab SEO trong admin |
| [feature/auth.md](feature/auth.md) | đăng ký, OTP email, phiên DPoP, admin |
| [feature/api-keys.md](feature/api-keys.md) | API key `spc_`, API công khai, `/docs/api` |
| [feature/writer-agent.md](feature/writer-agent.md) | agent viết bài hằng ngày, `/bai-viet`, tab admin "Bài viết", Telegram, tunnel |
| [feature/moderation.md](feature/moderation.md) | báo sai bình luận, yêu cầu gỡ số, trang `/admin` |

### Frontend

- [frontend/index.md](frontend/index.md) — thư mục, quy ước màu/UI/i18n, bẫy.
- [frontend/architecture.md](frontend/architecture.md) — server/client component, data, state, auth client.
- [frontend/screens.md](frontend/screens.md) — URL → file trang → component.

### Kế hoạch

- [plan/PLAN.md](plan/PLAN.md) — quyết định đã chốt, checklist P0–P4, tiến độ.

### Lệnh

`Makefile` ở gốc repo: `make help` liệt kê lệnh (`setup`, `dev`, `check`, `migrate`, `sql`, `deploy`, `health`…).

## Trạng thái tính năng (2026-12-11)

| Nhóm | Trạng thái |
|---|---|
| P0 khung repo (vinext, shadcn, i18n, theme, D1, CI, ship.sh) | Xong |
| P1 trang số, bình luận, vote, danh sách, SEO | Xong |
| P2 tài khoản OTP + DPoP, API key, API công khai | Xong |
| P3 báo sai bình luận, yêu cầu gỡ số, trang admin | Xong |
| P4 lên production (token Cloudflare, Turnstile thật, Email Service, Search Console) | Chờ user cấp `CLOUDFLARE_API_TOKEN` |
| Cache edge HTML + purge khi có bình luận (Cache API trong worker) | Xong (colo hiện tại) |
| Tab SEO trong admin (snapshot hằng ngày, baseline, bot crawl, Search Console, PageSpeed) | Xong; Search Console/PageSpeed chờ cấu hình production |
| Agent viết bài SEO (`/bai-viet`, tab admin, CLI + timer local) | Xong; chờ user điền Telegram + thêm hostname tunnel |
| Soát SEO theo tài liệu Google (`make seo-check`, chỉ có trên máy có CLI `seo-check`) | Xong |
| Test tự động | Chưa có (theo quy ước) |

## Quy ước viết tài liệu

- Tiếng Việt, ngắn, bảng và gạch đầu dòng; code là nguồn đúng, con số (giới hạn, TTL, ngưỡng) phải khớp code.
- Mỗi điều nằm ở một file, chỗ khác link sang. Link luôn tương đối.
- File `feature/*.md` theo khung: Mục tiêu → Phạm vi hiện tại → Code map → Luồng xử lý → Dữ liệu & API → Quy tắc & lưu ý → Còn để lại.
- Đổi schema thì sửa [database_structure.md](database_structure.md); đổi endpoint thì sửa [api_specifications.md](api_specifications.md) (và `/docs/api` nếu là API công khai); thêm trang thì sửa [frontend/screens.md](frontend/screens.md).
- Sơ đồ mermaid phải render được; cập nhật bảng trạng thái và [plan/PLAN.md](plan/PLAN.md) khi xong một nhóm việc.
