# Kiểm duyệt: báo sai, yêu cầu gỡ số, trang admin

## Mục tiêu

Cộng đồng tự ẩn được bình luận sai/xúc phạm mà không cần admin trực, chủ số yêu cầu gỡ trang của mình được, và admin có một chỗ để xử lý cả hai.

## Phạm vi hiện tại

- Nút "Báo sai" (cờ) trên mỗi bình luận: lý do tuỳ chọn, Turnstile; đủ ngưỡng thì bình luận tự chuyển `hidden_pending`.
- `/yeu-cau-go-so` (`?so=<số>` điền sẵn, link "Bạn là chủ số này?" ở trang số): số + email + lý do + Turnstile → OTP email → yêu cầu chờ duyệt.
- `/admin` (chỉ admin) 6 tab (màn hẹp chỉ hiện icon):
  - **Bình luận**: hàng chờ (bị ẩn chờ duyệt + đang hiện có báo cáo), lọc theo trạng thái/footprint/IP, tìm theo số hoặc nội dung; xem footprint, số bình luận cùng footprint/IP, danh sách báo cáo; hiện/ẩn/xoá hàng loạt (≤ 100).
  - **Yêu cầu gỡ**: lọc trạng thái, tìm theo số/email; duyệt (số → `takedown`) hoặc từ chối, kèm ghi chú.
  - **Số**: lọc số bị khoá/gỡ, tìm số; đổi trạng thái `active` / `locked` / `takedown`.
  - **Bài viết**: duyệt bài agent viết, comment, gửi agent sửa, đặt chủ đề — xem [writer-agent.md](writer-agent.md).
  - **SEO**: số liệu SEO theo thời gian so với baseline, xem [seo.md](seo.md#quản-lý-seo-trong-admin).
  - **Loại cuộc gọi**: một bảng gom theo nhóm; thêm/sửa/xoá nhóm (chỉ xoá nhóm rỗng), thêm/sửa loại (tên vi/en, nhóm, slug, mức nguy hiểm 0–1, bắt buộc chi tiết, đang dùng, thứ tự). Loại không xoá, chỉ tắt "Đang dùng".
- Số `locked`/`takedown` → trang 410, bỏ khỏi danh sách/sitemap, không nhận bình luận ([phone-numbers.md](phone-numbers.md)).

## Code map

Backend:
- `src/lib/moderation.ts` — `reportComment`, `reachesThreshold`, `REPORT_THRESHOLD = 3`, `requestTakedown`, `confirmTakedownEmail`.
- `src/lib/admin.ts` — `listAdminComments`, `listCommentReports`, `moderateComments`, `listTakedowns`, `reviewTakedown`, `listAdminPhones`, `setPhoneStatus`, `pageParams` (25/50/100 mỗi trang).
- `src/app/api/comments/[id]/report/route.ts` — báo sai (form web).
- `src/app/api/takedown/route.ts`, `src/app/api/takedown/verify/route.ts` — gửi yêu cầu, xác nhận OTP.
- `src/app/api/v1/admin/{comments,comments/[id]/reports,takedowns,takedowns/[id],phones,phones/[phone],call-types,call-types/[key],call-groups,call-groups/[id]}/route.ts` — API admin, `authenticateAdmin`.
- `src/lib/call-types.ts` — `getCatalog`, `createGroup`/`updateGroup`/`deleteGroup`, `createType`/`updateType`, `catalogError`.
- `src/lib/email.ts` — `sendOtpEmail(..., "takedown")`, email HTML + text, chuỗi riêng `Email.takedown{Subject,Title,Intro,Ignore}`.
- `migrations/0003_moderation.sql` — index cho hàng chờ, báo cáo theo IP, yêu cầu theo email.

Frontend:
- `src/components/report-button.tsx` (nạp lười `report-dialog.tsx`) — nhớ bình luận đã báo ở localStorage `spamcheck:reports`.
- `src/components/takedown-form.tsx` — 3 bước `form` → `otp` → `done`.
- `src/app/[locale]/admin/page.tsx` — chưa đăng nhập → `/dang-nhap?next=/admin`; không phải admin → 404 (`requireAdmin`).
- `src/components/admin/admin-console.tsx` (tab, giữ bộ lọc trên URL bằng `history.replaceState`), `comments-panel.tsx`, `takedowns-panel.tsx`, `phones-panel.tsx`, `call-types-panel.tsx` (bảng + dialog nhóm/loại), `shared.tsx` (hook tải trang, `useAction` gọi PATCH/POST/DELETE qua `api()` DPoP).
- `src/lib/client/turnstile.ts` — hook `useTurnstile` dùng chung cho bình luận, báo sai, gỡ số.
- Menu tài khoản hiện mục "Quản trị" khi `is_admin`.

## Luồng xử lý

Báo sai (`reportComment`):

1. Route: rate limit 10/10 phút + 50/ngày mỗi IP → Turnstile → `clientInfo` → user từ cookie (nếu có).
2. Bình luận phải `visible` và số `active`, không thì 404.
3. Trong một `batch`: insert `comment_reports` (trùng `(comment_id, footprint)` thì bỏ qua) → đếm lại `comments.report_count` → thống kê báo cáo **sau lần admin xử lý gần nhất** (`created_at > moderated_at`).
4. Ẩn khi `reachesThreshold`: ≥ 3 footprint khác nhau **và** (≥ 3 IP khác nhau **hoặc** ≥ 3 tài khoản đã xác thực email khác nhau).
5. Ẩn → `status = 'hidden_pending'` → `refreshPhoneStats` → `purgePhoneCache`.

Yêu cầu gỡ số:

```mermaid
sequenceDiagram
  participant U as Chủ số
  participant A as /api/takedown
  participant V as /api/takedown/verify
  participant D as D1
  participant M as Admin
  U->>A: phone, email, reason, turnstileToken
  A->>D: insert takedown_requests pending_email (hoặc cập nhật lý do yêu cầu đang chờ)
  A-->>U: 202, gửi OTP email (purpose takedown)
  U->>V: email, otp
  V->>D: mọi yêu cầu pending_email của email → pending
  M->>D: PATCH /api/v1/admin/takedowns/id approve
  D->>D: phones.status = takedown, takedown_at, các yêu cầu pending cùng số → approved
```

Admin xử lý bình luận (`moderateComments`): đặt `status`, `moderated_by`, `moderated_at`; về `visible` thì `report_count = 0` (báo cáo cũ không còn tính vào ngưỡng) → `refreshPhoneStats` + `purgePhoneCache` cho từng số liên quan.

## Dữ liệu & API

- Bảng `comment_reports`, `takedown_requests`, cột `comments.status/report_count/moderated_*`, `phones.status/takedown_at`: [database_structure.md](../database_structure.md#comment_reports-takedown_requests).
- Endpoint: [api_specifications.md](../api_specifications.md#3-bình-luận-từ-form-web--srcappapicomments), [mục 4b gỡ số](../api_specifications.md#4b-yêu-cầu-gỡ-số--srcappapitakedown), [mục 8 admin](../api_specifications.md#8-admin--srcappapiv1admin).

## Quy tắc & lưu ý

- Ngưỡng đòi nhiều IP hoặc nhiều tài khoản đã xác thực vì footprint phụ thuộc `deviceId` do client gửi (đổi được tuỳ ý).
- Admin = `ADMIN_EMAILS` + đã xác thực email; API admin chỉ nhận phiên DPoP (API key → 403), người không phải admin nhận 404 để không lộ endpoint.
- Duyệt gỡ dùng `setPhoneStatus`: số chưa có trong DB vẫn được tạo dòng với `status = 'takedown'`, nên không ai bình luận lại được. Đưa số về `active` thì `takedown_at` về NULL.
- Chỉ duyệt được yêu cầu `pending` (đã xác thực email); khác → 409 `not_pending`.
- Gỡ/khoá số không xoá bình luận; mở lại (`active`) thì bình luận `visible` hiện lại.
- Gửi yêu cầu gỡ: rate limit IP 5/giờ + 20/ngày, email 1/phút + 5/giờ; lý do 10–1000 ký tự. OTP dùng chung bảng `email_otps` với `purpose = 'takedown'`.

## Còn để lại

- Chưa gửi email báo kết quả duyệt cho chủ số.
- Chưa có nhật ký thao tác admin riêng (chỉ có `moderated_by`, `reviewed_by` trên dòng).
- Vote vẫn chỉ chặn theo footprint + rate limit IP ([comments.md](comments.md#quy-tắc--lưu-ý)).
