# spamcheck — quy ước cho agent

Mục lục tài liệu: `docs/index.md` (kiến trúc, DB, API, từng tính năng trong `docs/feature/`). Plan + tiến độ: `docs/plan/PLAN.md`. Chạy local / biến môi trường / deploy: `docs/deployment_guide.md`. Lệnh thường dùng: `make help`.

## Quy trình mỗi yêu cầu (bắt buộc, tự làm không cần hỏi)

```bash
scripts/ship.sh new feat/<tên-ngắn>   # branch mới từ origin/main; đang ở branch khác main thì làm tiếp trên đó
scripts/ship.sh check                  # lint (oxlint) + typecheck (tsc) + build (vite build)
scripts/ship.sh pr "feat(phone): ..." "type:feature,area:phone" "Closes #12 ..." <file của mình…>
scripts/ship.sh merge                  # chờ CI xanh, squash merge, deploy (chưa có CLOUDFLARE_API_TOKEN thì tự bỏ qua)
```

- Không tạo worktree riêng cho từng yêu cầu; hai session cùng làm thì sửa chung branch, ai xong trước ship phần mình trước (chỉ đưa file của mình vào `ship.sh pr`). Không commit/revert/stash thay đổi của session khác.
- CI đỏ thì sửa trên branch đó rồi `ship.sh merge` lại; không merge khi đỏ.
- CI chạy GitHub-hosted `ubuntu-latest` (repo public), cùng `scripts/check.sh` với local.
- Đổi schema/endpoint/trang thì cập nhật tài liệu tương ứng trong `docs/` (quy ước ở cuối `docs/index.md`).

## Quy ước code

- Không thêm comment/docstring trong code (ngoại lệ: một dòng chú thích vai trò mỗi nhóm màu trong `src/styles/tokens.css`).
- Commit, PR, docs viết tiếng Việt. Không commit secret (`.env*`, `.dev.vars`). Không viết file test trừ khi user yêu cầu.
- Màu: chỉ dùng token trong `src/styles/tokens.css` qua class theme (`bg-background`, `text-muted-foreground`, `text-risk-high`…); không mã màu cứng trong component.
- UI: shadcn/ui (base-ui) trong `src/components/ui`, thêm bằng `pnpm dlx shadcn@latest add <tên>`; icon `lucide-react`.
- Chuỗi giao diện: `messages/{vi,en}.json` (next-intl). Thêm trang = `src/app/[locale]/<slug>/page.tsx` với `setRequestLocale`, `generateMetadata` dùng `alternates(href, locale)` từ `@/lib/site`.
- Domain chỉ ở `SITE_URL`; code lấy origin qua `siteUrl()` (`@/lib/site`). Không ghi domain cứng trong `src/` hay `wrangler.jsonc`. Email gửi từ `noreply@<EMAIL_DOMAIN>` (production: `mihb.site`, đã đăng ký Email Service), rỗng thì dùng host của `SITE_URL`.
- DB: D1 binding `DB`, gọi `db()` từ `@/lib/db` (chỉ ở server). Đổi schema = thêm file `migrations/NNNN_<tên>.sql`, không sửa migration đã merge.

## Production và DB backup

- Production: `SITE_URL` trong `~/.config/spamcheck/.env.deploy` (dòng đầu nạp credential Cloudflare dùng chung `~/.config/cloudflare-credentials/credentials.env`). `make deploy` / `ship.sh merge` tự deploy.
- App chỉ dùng D1. Postgres local chỉ để backup: thông tin kết nối ở `.env` (`PGHOST=127.0.0.1`, `PGPORT=5433`, user `spamcheck`, `DATABASE_URL`, `DEV_DATABASE_URL`).
- `spamcheck` = bản backup D1 production; `spamcheck_dev` = bản sao của nó để dev/thử truy vấn, bị ghi đè mỗi lần backup.
- `make backup` (`scripts/db-backup.sh`): export D1 prod → `$BACKUP_DIR/d1-prod-*.sql.gz` (giữ 30 ngày) → nạp `spamcheck` → chép sang `spamcheck_dev`.
- Khôi phục D1 từ file `.sql.gz` (giải nén rồi `npx wrangler d1 execute DB --remote --file <file.sql>` vào D1 trống); sự cố trong 30 ngày thì ưu tiên `wrangler d1 time-travel restore`.

## Issue và label

Phát hiện lỗi ngoài phạm vi thì tạo issue, không sửa lan man:

```bash
scripts/ship.sh issue "[bug] <mô tả ngắn>" "type:bug,area:<feature>,P2" "<tái hiện, mong đợi, thực tế, file:dòng>"
```

- Luôn gắn 1 `type:*` (bug, feature, enhancement, perf, refactor, docs, test, chore) + ≥1 `area:*` (phone, comment, moderation, seo, i18n, ui, auth, api, admin, infra) + `P0`/`P1`/`P2` nếu là bug.
- Chọn việc theo `P0` → `P1` → `P2`. Issue có `status:needs-user` hoặc `status:blocked`: không tự làm.
- PR gắn label như issue và ghi `Closes #<n>`.
