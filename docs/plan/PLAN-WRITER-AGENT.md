# Plan: Agent viết bài SEO hằng ngày (2026-12-11)

## Mục tiêu
- 6h sáng agent (Claude Code trên máy local) nghiên cứu, gửi 3 chủ đề qua Telegram; admin bấm chọn → agent viết 1 bài.
- Bài nháp hiện ở `/admin?tab=articles`: xem trước, bôi đen đoạn để comment, comment chung, sửa markdown, bấm **Gửi agent** để agent sửa tiếp đúng session của ngày, **Duyệt đăng** để lên `/bai-viet/<slug>`.
- Cuối ngày agent tự tổng hợp comment + quyết định được duyệt, sửa skill viết bài, commit dotfile, báo Telegram.

## Phạm vi
- Làm: bảng D1 bài viết, API cho agent (token riêng) + API admin, trang công khai + sitemap, tab admin, CLI + server local, Telegram, systemd timer, skill, hướng dẫn tunnel.
- Không làm: đăng khi chưa duyệt, ảnh AI, > 1 bài/ngày, chọn chủ đề trong admin (chỉ qua Telegram; 10h chưa chọn thì tự lấy đề 1).

## Quyết định đã chốt
- Agent = `claude -p` local; mỗi ngày 1 session (`--session-id <uuid>`), sửa bài = `claude -p --resume <id>`; cwd cố định `~/.local/share/spamcheck-writer` để resume được.
- Site → local: Worker POST `WRITER_AGENT_URL/jobs` qua Cloudflare Tunnel; job luôn lưu D1 trước, server local khởi động thì lấy job `pending` còn lại.
- Agent → site: `Authorization: Bearer <WRITER_TOKEN>` (secret Worker + `.env` local), không dùng phiên admin/API key `spc_`.
- Ngôn ngữ: mặc định vi `/bai-viet/<slug>`; admin bấm "Tạo bản en" → job `translate`, bản en `/en/bai-viet/<slug>` (cùng slug, `parent_id` trỏ bài vi), hreflang chỉ khi có cặp.
- Comment: gắn đoạn trích (`quote`) hoặc chung; "Gửi agent" gửi mọi comment `open` của bản hiện tại.
- Markdown render bằng `marked`, bỏ HTML thô (renderer `html` trả rỗng), link ngoài `rel="nofollow noopener"`.
- Skill `~/dotfile/agents/skills/spamcheck-writer/SKILL.md`; job cải thiện 22:30 sửa skill, `git commit` trong `~/dotfile` (user cho phép), nhắn Telegram tóm tắt.
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` để trống trong `.env` cho user điền; trống thì bỏ qua Telegram, 10h tự chọn đề 1.

## Tài liệu & code liên quan
- `CLAUDE.md`, `docs/index.md` (quy ước docs), `docs/feature/seo.md`, `docs/feature/moderation.md`
- Mẫu: `src/app/api/v1/admin/call-groups/route.ts` (route admin), `src/lib/admin.ts` (`paged`, `pageParams`), `src/components/admin/*` (`useAdminData`, `useAction`, `TextField`), `src/app/sitemaps/[file]/route.ts`, `src/lib/sitemap.ts`, `src/components/json-ld.tsx`

## Thiết kế
D1 `0010_articles.sql` (mới):
- `articles(id, slug, locale vi|en, parent_id, title, description, content_md, sources JSON, topic, status draft|review|revising|published|rejected, revision, session_day, published_at, published_by, created_at, updated_at)`; UNIQUE `(locale, slug)`.
- `article_revisions(article_id, revision, title, description, content_md, author agent|admin, note, created_at)`.
- `article_comments(id, article_id, revision, quote, body, author_id, status open|sent|resolved, created_at)`.
- `writer_sessions(day PK, session_id, topics JSON, chosen, article_id, status proposed|writing|done|failed, created_at, updated_at)`.
- `writer_topics(id, title, note, status queued|used, created_by, created_at)` — chủ đề admin đặt, ưu tiên đưa vào đề xuất.
- `agent_jobs(id, kind revise|translate, article_id, payload JSON, status pending|running|done|failed, error, created_at, updated_at)`.

API agent `/api/v1/writer/*` (Bearer `WRITER_TOKEN`): `GET context` (chủ đề chờ, 30 tiêu đề gần nhất, thống kê spamcheck 7 ngày), `PUT sessions/{day}`, `POST articles`, `PUT articles/{id}` (bản mới → `review`, comment `sent` → `resolved`, job → `done`), `GET jobs`, `PATCH jobs/{id}`, `GET feedback?day=`.
API admin `/api/v1/admin/articles*`, `/api/v1/admin/writer-topics*` (DPoP).

Local `scripts/writer/` (mới, Node `.mjs`, không phụ thuộc mới): `writer.mjs` lệnh `context | propose | submit | jobs | feedback | daily | pick | improve | server`; `systemd/*.service|*.timer`; `make writer-install`.

## Giai đoạn
### P1 — DB + API + trang công khai
- Việc: migration, `src/lib/articles.ts`, route agent + admin, `/bai-viet`, `/bai-viet/[slug]` (BlogPosting JSON-LD, breadcrumb), sitemap `articles.xml` + `/bai-viet` trong `static.xml`, secret `WRITER_TOKEN` + var `WRITER_AGENT_URL` trong `ship.sh`.
- Xong khi: script tạm gọi `POST /api/v1/writer/articles` → admin duyệt qua API → `/bai-viet/<slug>` 200, có trong sitemap; token sai → 401.
### P2 — Tab admin "Bài viết"
- Việc: danh sách lọc trạng thái, màn chi tiết (xem trước/sửa markdown, bôi đen → comment, comment chung, lịch sử bản), nút Gửi agent / Tạo bản en / Duyệt / Từ chối, quản lý chủ đề chờ.
- Xong khi: `scripts/ship.sh check` xanh; kịch bản: comment → Gửi agent tạo job `pending`.
### P3 — Agent local
- Việc: `writer.mjs`, server (POST /jobs, drain, Telegram getUpdates), systemd units, skill, `.env` keys, docs `docs/feature/writer-agent.md`.
- Xong khi: `writer.mjs daily --dry` sinh 3 đề; `submit` file mẫu lên local dev tạo bài; server nhận job từ dev và resume.
- Điểm dừng: user điền Telegram, tạo tunnel, `make writer-install`, chạy thử 1 ngày.

## Kiểm chứng
- `scripts/ship.sh check`; API thử bằng script tạm ngoài repo (như SEO).

## Câu hỏi mở
- Model cho agent — mặc định: model mặc định của `claude` CLI — nếu đổi: sửa `WRITER_MODEL` trong `.env`.
- Giờ job cải thiện — mặc định 22:30 — nếu đổi: sửa timer.

## Tiến độ
- [x] P1 — migration `0010_articles.sql`, `src/lib/articles.ts`, API writer/admin, `/bai-viet`, sitemap — kiểm: script API local (token sai 401, tạo → comment → gửi agent → stub nhận push → agent nộp → duyệt → trang 200, script bị bỏ, hreflang en, sitemap) → đạt
- [x] P2 — tab admin "Bài viết" (subagent) — kiểm: typecheck + lint sạch; chưa xem giao diện thật
- [x] P3 — `scripts/writer/writer.mjs`, systemd, skill `spamcheck-writer`, docs — kiểm: claude giả: daily → propose → autopick → submit; server nhận push job → resume đúng session → bản 2, comment resolved → đạt
- [x] Bổ sung ảnh — agent tìm ảnh có giấy phép dùng lại (mọi nguồn, kèm link giấy phép), `spamcheck-writer image` tải về + upload, ảnh bìa/og:image, chú thích ghi công — kiểm: local ảnh CC0 Flickr → 200, bìa + figcaption + og:image; giấy phép không hợp lệ bị chặn
- [ ] Điểm dừng: user điền Telegram trong `.env`, thêm hostname tunnel (cần sudo), chạy thử 1 ngày thật
