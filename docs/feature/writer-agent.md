# Agent viết bài SEO

## Mục tiêu

Mỗi ngày 1 bài về thủ đoạn lừa đảo để kéo người tìm trên Google về spamcheck; admin duyệt trước, admin vắng thì agent tự chọn chủ đề và tự soát lỗi rồi đăng.

## Phạm vi hiện tại

- 6:00 agent (Claude Code trên máy local) nghiên cứu, gửi 3 chủ đề qua Telegram (có nút chọn); chủ đề admin đặt trong `/admin` được ưu tiên. Admin có thể nhắn chủ đề khác vào chat Telegram (≥ 5 ký tự; nhắn `1`–`5` = chọn đề) → agent viết ngay.
- 10:00 chưa có bài: có chủ đề admin thêm trong `/admin` sau 6h thì viết chủ đề đó; không thì agent tự chọn 1 chủ đề tốt nhất (trong đề xuất hoặc tin mới hơn, lý do ghi trong note bài). 6h đề xuất lỗi thì 10h tự nghiên cứu + chọn + viết trong phiên mới.
- 15:00 bài hôm nay vẫn `review`, không có comment, không có bản admin sửa, không có job chạy → agent soát lỗi (session Claude mới, độc lập với người viết, skill BƯỚC 5) sửa và nộp bản mới, in `PUBLISH` thì CLI gọi `POST writer/articles/{id}/publish`; `HOLD: lý do` thì giữ bài, nhắn Telegram. Bài tự đăng có `published_by = NULL`, admin thấy nhãn "Agent tự đăng".
- Model: Claude Sonnet 5.5 (`claude-sonnet-5-5`); Claude không ra được kết quả (hết hạn mức, quá 25 phút, lỗi khác) thì `agy` Gemini 4 Hydrogen High (`gemini-4-hydrogen-high`) làm lại bước đó, kèm 1 tin Telegram nêu lý do. Áp dụng cho mọi bước: đề xuất, viết, sửa/dịch, soát lỗi, tự cải thiện skill.
- Mỗi ngày 1 session; viết bài, sửa bài đều nối tiếp session đó. Đổi engine giữa chừng thì mở phiên mới kèm danh sách chủ đề trong ngày (`~/.local/share/spamcheck-writer/sessions.json` ghi engine + id đang giữ ngữ cảnh).
- `/admin?tab=articles`: danh sách, xem trước, bôi đen đoạn để comment hoặc comment chung, sửa markdown (cả bài đã đăng; xem trước giống trang công khai song song trên màn rộng, tab Soạn/Xem trước trên màn hẹp, đếm ký tự tiêu đề 45–65 và mô tả 120–160, Ctrl+S lưu, cảnh báo rời trang khi chưa lưu), lịch sử bản, **Gửi agent**, **Duyệt đăng**, **Từ chối**, **Tạo bản en**; tab con "Nhóm" (thêm/sửa/xoá nhóm bài viết), "Chủ đề" (đặt chủ đề, 7 phiên gần nhất).
- Nhóm: mọi bài phải thuộc 1 nhóm (`article_categories`) mới lưu/đăng được; admin chọn hoặc thêm nhóm ngay trong trình soạn, agent ghi `category:` (slug có sẵn hoặc `Tên | English name` để tạo). Tên nhóm hiện ở `/bai-viet`, trang bài và `articleSection` của JSON-LD.
- Slug sinh từ tiêu đề, admin/agent đổi tiêu đề thì slug đổi theo (trùng thì thêm `-2`…); bài từng đăng có slug cũ chuyển hướng 308 sang slug mới. Slug hiện ở danh sách, chi tiết và trình soạn (xem trước slug mới).
- 22:30 job tự cải thiện skill từ comment/chỉnh sửa/quyết định trong ngày, commit vào `~/dotfile`, nhắn Telegram.
- Ảnh: agent tự tìm ảnh hợp nội dung (Openverse, Wikimedia Commons, Pexels, Unsplash, Pixabay…), chỉ nhận ảnh có giấy phép dùng lại (CC0, Public domain, CC BY, CC BY-SA, CC BY-ND, giấy phép miễn phí của Pexels/Unsplash/Pixabay/Freepik/StockSnap/Burst/Kaboompics) kèm link giấy phép; tải về `~/.local/share/spamcheck-writer/work/images/` rồi upload (≤ 1,5 MB, JPEG/PNG/WebP) vào D1, phục vụ ở `/img/a/<id>.<ext>`. Ảnh bìa (`cover_image_id`) hiện đầu bài, làm `og:image` và `image` của JSON-LD; mọi ảnh có chú thích "tác giả / giấy phép" tự sinh.
- Trang bài công khai hiện link "Sửa bài" cho admin → `/admin?tab=articles&id=<id>&edit=1` mở thẳng trình soạn.
- Trang công khai `/bai-viet`, `/bai-viet/<slug>` (vi), `/en/bai-viet/<slug>` khi có bản en; `BlogPosting` + `BreadcrumbList` JSON-LD; `/sitemaps/articles.xml`.

## Code map

- Site: `src/lib/articles.ts` (`autoPublishArticle`, `uniqueSlug`, `movedSlug`), `src/lib/article-categories.ts`, `articleSlug` trong `src/lib/categories.ts`, `src/components/admin/articles/article-editor.tsx`, `src/components/article-admin-link.tsx`, `src/lib/article-images.ts`, `src/app/img/a/[file]/route.ts`, `src/lib/markdown.ts` (marked, bỏ HTML thô, link ngoài `nofollow`), `src/app/api/v1/writer/**` (token agent), `src/app/api/v1/admin/{articles,article-categories,writer-topics}/**`, `src/app/[locale]/bai-viet/**`, `src/components/admin/articles/*`, `migrations/0010_articles.sql`, `migrations/0011_article_images.sql`, `migrations/0012_article_categories.sql`, class `.article-body` trong `src/app/globals.css`.
- Local: `scripts/writer/writer.mjs` (lệnh `spamcheck-writer`; `runAgent` = Claude rồi agy, `mcp` = MCP server cho agy), `scripts/writer/systemd/*`, `make writer-install`, `make writer-status`.
- Skill: `~/dotfile/agents/skills/spamcheck-writer/SKILL.md` (BƯỚC 1–5 + mục "Bài học từ admin").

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
  T->>C: 10:00 chưa chọn: chủ đề admin gợi ý hoặc agent tự chọn, viết bài
  C->>S: POST writer/articles (review)
  A->>S: comment, Gửi agent
  S->>S: agent_jobs pending
  S->>L: POST /jobs qua Cloudflare Tunnel
  L->>C: resume, sửa theo comment
  C->>S: PUT writer/articles/id (bản mới, job done)
  A->>S: Duyệt đăng → /bai-viet/slug
  T->>C: 15:00 admin chưa đụng tới: agent soát lỗi (session mới), nộp bản sửa
  C->>S: POST writer/articles/id/publish (published_by NULL)
  T->>C: 22:30 improve, sửa SKILL.md, commit dotfile
```

- Trạng thái bài: `review` → (Gửi agent) `revising` → (agent nộp bản mới) `review` → `published` / `rejected`. Bài đã đăng vẫn sửa/gửi agent được, giữ `published`.
- Tự đăng chỉ khi bài `review`, chưa có comment nào (kể cả đã xử lý), chưa có bản admin, không có job đang chạy; kiểm lại ở site lúc đăng (admin comment trong lúc agent soát → 409 `admin_reviewed`, không đăng).
- Job 22:30 bỏ bài tự đăng khỏi `decisions` (không phải quyết định của admin).
- Mỗi lần agent nộp hoặc admin lưu tạo 1 dòng `article_revisions`; comment gắn số bản lúc viết. Gửi agent: comment `open` → `sent`; agent nộp → `resolved`; job lỗi → bài về `review`, comment về `open`.
- Push không tới được (tunnel/máy tắt) thì job vẫn `pending`; server local lấy job `pending` khi khởi động và mỗi 10 phút.
- Agent không nộp được (claude thoát mà job chưa `done`) → job `failed` kèm 500 ký tự cuối log, nhắn Telegram.

## Dữ liệu & API

- Bảng: [database_structure.md](../database_structure.md#bài-viết).
- Endpoint: [api_specifications.md](../api_specifications.md#9-agent-viết-bài--srcappapiv1writer) và mục 8 admin.

## Cài đặt (máy local)

1. `.env` của repo (không commit) đã có `WRITER_SITE_URL`, `WRITER_TOKEN`, `WRITER_PORT=7691`; điền `TELEGRAM_BOT_TOKEN` (tạo bot qua @BotFather), `TELEGRAM_CHAT_ID` (chat id của bạn với bot), tuỳ chọn `WRITER_MODEL` (mặc định `claude-sonnet-5-5`), `WRITER_FALLBACK_MODEL` (mặc định `gemini-4-hydrogen-high`). `agy` phải đăng nhập sẵn (`agy login`).
2. Production cần cùng `WRITER_TOKEN` và `WRITER_AGENT_URL` trong `~/.config/spamcheck/.env.deploy` (đã thêm), `make deploy`.
3. Tunnel: thêm vào `/etc/cloudflared/config.yml` (tunnel `dell`) trước dòng `http_status:404`:
   ```yaml
     - hostname: writer-agent.mihb.site
       service: http://127.0.0.1:7691
   ```
   rồi `cloudflared tunnel route dns dell writer-agent.mihb.site` và `sudo systemctl restart cloudflared`.
4. `make writer-install` (symlink `~/.local/bin/spamcheck-writer`, systemd user: server + timer 6:00 / 10:00 / 15:00 / 22:30), kiểm `make writer-status`.
5. Chạy tay: `spamcheck-writer image --url … --source … --license CC0 --license-url … --author … --alt …`, `spamcheck-writer daily`, `spamcheck-writer pick 2`, `spamcheck-writer suggest <ngày> "<chủ đề>"`, `spamcheck-writer autopick`, `spamcheck-writer autopublish`, `spamcheck-writer improve`. Log: `~/.local/share/spamcheck-writer/logs/<ngày>.log`.

## Quy tắc & lưu ý

- Claude chỉ được: Skill, WebSearch, WebFetch, Read/Write/Edit trong `~/.local/share/spamcheck-writer/work`, `Bash(spamcheck-writer:*)`; `--permission-mode acceptEdits`, không nạp MCP.
- agy bị cấm shell (`deny command(*)`; `--sandbox` của agy không chặn shell ghi ra ngoài thư mục làm việc). Nó gọi site qua MCP `spamcheck-writer mcp` (tự ghi `work/.agents/mcp_config.json`): tool `spamcheck_writer` (context, propose, submit, image, article, feedback) và `fetch_url` (chặn địa chỉ nội bộ).
- Gọi site lỗi mạng thì thử lại tối đa 4 lần với `GET` và `/sessions/*`; `submit` không tự thử lại để khỏi tạo trùng bài.
- `TELEGRAM_BOT_TOKEN` phải là bot riêng: bot khác cùng token cũng gọi `getUpdates` thì Telegram báo `Conflict`, nút chọn chủ đề và tin nhắn chủ đề không tới được.
- systemd chạy script trong thư mục repo đang checkout: giữ repo ở `main` (hoặc branch có `scripts/writer`).
- `WRITER_TOKEN` dùng cho cả agent → site và site → server local; đổi thì sửa cả `.env` và file deploy rồi `make deploy` + `systemctl --user restart spamcheck-writer`.
- Bản en có slug theo tiêu đề tiếng Anh; `/en/bai-viet/<slug bản vi>` (nút đổi ngôn ngữ) chuyển hướng sang slug bản en nếu đã đăng.

## Còn để lại

- Chưa chọn chủ đề được trong `/admin` (chỉ Telegram hoặc `spamcheck-writer pick`); chủ đề thêm trong `/admin` sau 6h được viết lúc 10h.
- Tự đăng chỉ bản vi, chưa tự tạo bản en.
- Chưa purge cache edge khi duyệt bài (sửa bài đã đăng thì có, ở colo đang xử lý) (trang cache `s-maxage=300`).
- Giấy phép ảnh do agent khai (kèm link), site không tự xác minh; ảnh chưa được nén/đổi cỡ (agent chọn bản ~1200px).
