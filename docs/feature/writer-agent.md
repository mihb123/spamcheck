# Agent viết bài SEO

## Mục tiêu

Mỗi ngày 1 bài về thủ đoạn lừa đảo để kéo người tìm trên Google về spamcheck; bài chỉ lên `/bai-viet` khi admin duyệt.

## Phạm vi hiện tại

- 6:00 agent (Claude Code trên máy local) nghiên cứu, gửi 3 chủ đề qua Telegram (có nút chọn); chủ đề admin đặt trong `/admin` được ưu tiên. 10:00 chưa ai chọn thì tự viết đề 1.
- Mỗi ngày 1 session Claude (`--session-id`); viết bài, sửa bài đều `--resume` đúng session đó.
- `/admin?tab=articles`: danh sách, xem trước, bôi đen đoạn để comment hoặc comment chung, sửa markdown, lịch sử bản, **Gửi agent**, **Duyệt đăng**, **Từ chối**, **Tạo bản en**; tab con "Chủ đề" (đặt chủ đề, 7 phiên gần nhất).
- 22:30 job tự cải thiện skill từ comment/chỉnh sửa/quyết định trong ngày, commit vào `~/dotfile`, nhắn Telegram.
- Ảnh: agent tự tìm ảnh hợp nội dung (Openverse, Wikimedia Commons, Pexels, Unsplash, Pixabay…), chỉ nhận ảnh có giấy phép dùng lại (CC0, Public domain, CC BY, CC BY-SA, CC BY-ND, giấy phép miễn phí của Pexels/Unsplash/Pixabay/Freepik/StockSnap/Burst/Kaboompics) kèm link giấy phép; tải về `~/.local/share/spamcheck-writer/work/images/` rồi upload (≤ 1,5 MB, JPEG/PNG/WebP) vào D1, phục vụ ở `/img/a/<id>.<ext>`. Ảnh bìa (`cover_image_id`) hiện đầu bài, làm `og:image` và `image` của JSON-LD; mọi ảnh có chú thích "tác giả / giấy phép" tự sinh.
- Trang công khai `/bai-viet`, `/bai-viet/<slug>` (vi), `/en/bai-viet/<slug>` khi có bản en; `BlogPosting` + `BreadcrumbList` JSON-LD; `/sitemaps/articles.xml`.

## Code map

- Site: `src/lib/articles.ts`, `src/lib/article-images.ts`, `src/app/img/a/[file]/route.ts`, `src/lib/markdown.ts` (marked, bỏ HTML thô, link ngoài `nofollow`), `src/app/api/v1/writer/**` (token agent), `src/app/api/v1/admin/{articles,writer-topics}/**`, `src/app/[locale]/bai-viet/**`, `src/components/admin/articles/*`, `migrations/0010_articles.sql`, `migrations/0011_article_images.sql`, class `.article-body` trong `src/app/globals.css`.
- Local: `scripts/writer/writer.mjs` (lệnh `spamcheck-writer`), `scripts/writer/systemd/*`, `make writer-install`, `make writer-status`.
- Skill: `~/dotfile/agents/skills/spamcheck-writer/SKILL.md` (BƯỚC 1–4 + mục "Bài học từ admin").

## Luồng xử lý

```mermaid
sequenceDiagram
  participant T as Timer local
  participant C as claude -p
  participant S as Site (Worker + D1)
  participant G as Telegram
  participant A as Admin
  participant L as writer server local
  T->>C: 6:00 daily, session mới
  C->>S: context, PUT sessions/ngày (3 chủ đề)
  C->>G: 3 chủ đề + nút
  A->>G: bấm chọn
  G->>L: getUpdates callback
  L->>C: resume, viết bài
  C->>S: POST writer/articles (review)
  A->>S: comment, Gửi agent
  S->>S: agent_jobs pending
  S->>L: POST /jobs qua Cloudflare Tunnel
  L->>C: resume, sửa theo comment
  C->>S: PUT writer/articles/id (bản mới, job done)
  A->>S: Duyệt đăng → /bai-viet/slug
  T->>C: 22:30 improve, sửa SKILL.md, commit dotfile
```

- Trạng thái bài: `review` → (Gửi agent) `revising` → (agent nộp bản mới) `review` → `published` / `rejected`. Bài đã đăng vẫn sửa/gửi agent được, giữ `published`.
- Mỗi lần agent nộp hoặc admin lưu tạo 1 dòng `article_revisions`; comment gắn số bản lúc viết. Gửi agent: comment `open` → `sent`; agent nộp → `resolved`; job lỗi → bài về `review`, comment về `open`.
- Push không tới được (tunnel/máy tắt) thì job vẫn `pending`; server local lấy job `pending` khi khởi động và mỗi 10 phút.
- Agent không nộp được (claude thoát mà job chưa `done`) → job `failed` kèm 500 ký tự cuối log, nhắn Telegram.

## Dữ liệu & API

- Bảng: [database_structure.md](../database_structure.md#bài-viết).
- Endpoint: [api_specifications.md](../api_specifications.md#9-agent-viết-bài--srcappapiv1writer) và mục 8 admin.

## Cài đặt (máy local)

1. `.env` của repo (không commit) đã có `WRITER_SITE_URL`, `WRITER_TOKEN`, `WRITER_PORT=7691`; điền `TELEGRAM_BOT_TOKEN` (tạo bot qua @BotFather), `TELEGRAM_CHAT_ID` (chat id của bạn với bot), tuỳ chọn `WRITER_MODEL`.
2. Production cần cùng `WRITER_TOKEN` và `WRITER_AGENT_URL` trong `~/.config/spamcheck/.env.deploy` (đã thêm), `make deploy`.
3. Tunnel: thêm vào `/etc/cloudflared/config.yml` (tunnel `dell`) trước dòng `http_status:404`:
   ```yaml
     - hostname: writer-agent.mihb.site
       service: http://127.0.0.1:7691
   ```
   rồi `cloudflared tunnel route dns dell writer-agent.mihb.site` và `sudo systemctl restart cloudflared`.
4. `make writer-install` (symlink `~/.local/bin/spamcheck-writer`, systemd user: server + timer 6:00 / 10:00 / 22:30), kiểm `make writer-status`.
5. Chạy tay: `spamcheck-writer image --url … --source … --license CC0 --license-url … --author … --alt …`, `spamcheck-writer daily`, `spamcheck-writer pick 2`, `spamcheck-writer improve`. Log: `~/.local/share/spamcheck-writer/logs/<ngày>.log`.

## Quy tắc & lưu ý

- Agent chỉ được: Skill, WebSearch, WebFetch, Read/Write/Edit trong `~/.local/share/spamcheck-writer/work`, `Bash(spamcheck-writer:*)`; `--permission-mode acceptEdits`.
- systemd chạy script trong thư mục repo đang checkout: giữ repo ở `main` (hoặc branch có `scripts/writer`).
- `WRITER_TOKEN` dùng cho cả agent → site và site → server local; đổi thì sửa cả `.env` và file deploy rồi `make deploy` + `systemctl --user restart spamcheck-writer`.
- Bản en dùng cùng slug với bản vi (`/en/bai-viet/<slug-tiếng-việt>`).

## Còn để lại

- Chưa chọn chủ đề được trong `/admin` (chỉ Telegram hoặc `spamcheck-writer pick`).
- Chưa purge cache edge khi duyệt bài (trang cache `s-maxage=300`).
- Giấy phép ảnh do agent khai (kèm link), site không tự xác minh; ảnh chưa được nén/đổi cỡ (agent chọn bản ~1200px).
