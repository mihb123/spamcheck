# Kiểm thử

Dự án chưa có test tự động (quy ước: không viết file test trừ khi được yêu cầu). Cổng chất lượng là kiểm tĩnh + build, chạy giống nhau ở local, CI và deploy qua `scripts/check.sh`.

| Lớp | Lệnh | Khi nào |
|---|---|---|
| Lint | `make lint` (oxlint `--deny-warnings`, cấu hình `.oxlintrc.json`) | trước mỗi PR (trong `make check`) |
| Typecheck | `make typecheck` (`wrangler types` + `tsc --noEmit`) | trong `make check` |
| Build | `make build` (`vite build`) | trong `make check`; deploy build lại từ `origin/main` |
| Tất cả | `make check` = `scripts/ship.sh check` | bắt buộc trước `ship.sh pr`; CI chạy lại trên PR |
| Trước khi push | `.husky/pre-push` (tự cài khi `pnpm install`) | mọi `git push`: `check.sh lint typecheck` cho file trong commit đang push; build để CI lo |
| Sức khoẻ | `make health` / `make health URL=https://<domain>` | sau `make dev`, sau deploy |

`check.sh` bỏ qua bước khi không đổi file app (`src/`, `messages/`, `migrations/`, `scripts/writer/`, file cấu hình gốc) và khi cùng nội dung code đã xanh trước đó (dấu ở `~/.cache/spamcheck-check`). Ép chạy lại: `CHECK_FORCE=1 make check`. Chỉ sửa docs/Makefile thì mọi bước đều được bỏ qua.

## Kiểm tay sau khi sửa

Chạy `make dev` (hoặc `make preview` để giống production) rồi đi theo tính năng vừa đổi:

| Tính năng | Kịch bản tối thiểu | Tài liệu |
|---|---|---|
| Số điện thoại, tìm kiếm | `/tim?q=0202.090.9801` → về `/02020909801`; `/+842020909801` → 301 về `/02020909801` | [feature/phone-numbers.md](feature/phone-numbers.md) |
| Bình luận, vote | gửi bình luận có số/email khác trong nội dung → bị che; vote 👍 hai lần → bỏ phiếu | [feature/comments.md](feature/comments.md) |
| Trang số, điểm nguy hiểm | sau bình luận, điểm và biểu đồ loại cập nhật | [feature/phone-page.md](feature/phone-page.md) |
| Danh sách | `/moi-nhat`, `/loai/lua-dao`, `/dau-so/0202`, `?page=2` khi rỗng → 404 | [feature/lists.md](feature/lists.md) |
| SEO | xem `<head>` trang số (canonical, hreflang, JSON-LD), `/og/02020909801.png`, `/sitemap.xml`; soát cả site bằng `seo-check` (sau deploy: `make seo-check`) | [feature/seo.md](feature/seo.md) |
| Tài khoản | `/dang-ky` → OTP trong log → `/xac-thuc`; đăng xuất/đăng nhập lại | [feature/auth.md](feature/auth.md) |
| API key, API công khai | tạo key ở `/tai-khoan/api`, gọi `curl -H "Authorization: Bearer spc_…" localhost:5173/api/v1/phones/02020909801` | [feature/api-keys.md](feature/api-keys.md) |
| Kiểm duyệt | báo sai một bình luận (local mọi lần cùng IP nên không đủ ngưỡng tự ẩn); `/yeu-cau-go-so` → OTP `[otp:takedown]` trong log; đăng nhập admin (`ADMIN_EMAILS` trong `.dev.vars`) → `/admin` duyệt → trang số 410 | [feature/moderation.md](feature/moderation.md) |

Kiểm số 410: `make sql Q="update phones set status='locked' where e164='+842020909801'"` rồi mở trang số.

Đổi schema: `make migrate` trên D1 local trước; nếu cần làm lại từ đầu thì xoá `.wrangler/state` rồi `make migrate`.
