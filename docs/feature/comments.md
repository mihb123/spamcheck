# Bình luận và vote

## Mục tiêu

Ai cũng báo được một số spam mà không cần tài khoản, nhưng vẫn đủ dấu vết để chống spam và kiểm duyệt sau này.

## Phạm vi hiện tại

- Đăng ẩn danh với username (nhớ ở localStorage) hoặc bằng tài khoản (tên khoá theo `display_name`, kèm avatar Google nếu có).
- Người đã đăng nhập tick "Báo cáo ẩn danh": công khai hiện "Ẩn danh #<mã>" (mã riêng mỗi tài khoản, cố định, `users.anon_name`, tạo bởi `ensureAnonName`), không avatar; admin vẫn thấy email tài khoản + nhãn "Ẩn danh" (`comments.is_anonymous`).
- Chọn 1 loại cuộc gọi trong dropdown có ô tìm kiếm (không dấu vẫn khớp, gom theo nhóm, admin cấu hình); loại có `needs_detail` (mặc định "Khác") hiện thêm ô "Chi tiết loại cuộc gọi" bắt buộc 2–80 ký tự, hiện cạnh tên loại: "Khác: <chi tiết>". Nội dung 5–2000 ký tự, qua Turnstile.
- Tự che số điện thoại/email khác trong nội dung và username.
- Vote 👍/👎 mỗi bình luận, bấm lại để bỏ; một phiếu mỗi footprint.
- Đăng qua API key: [api-keys.md](api-keys.md).
- Báo sai, tự ẩn, admin ẩn/xoá: [moderation.md](moderation.md).
- Chưa có: sửa/xoá bình luận bởi chính người đăng.

## Code map

Backend:
- `src/app/api/comments/route.ts` — `POST /api/comments`: rate limit IP, Turnstile, lấy user từ cookie, gọi `createComment`.
- `src/app/api/comments/[id]/vote/route.ts` — `POST /api/comments/{id}/vote`.
- `src/lib/comments.ts` — `createComment`, `ensureAnonName`, `voteComment`, `maskContacts`, `refreshPhoneStats`, `purgePhoneCache`.
- `src/lib/client-info.ts` — `clientInfo` (footprint + IP + UA + trình duyệt/OS + quốc gia), `parseUserAgent`, `clientIp`.
- `src/lib/turnstile.ts` — `verifyTurnstile`.
- `src/lib/rate-limit.ts` — `rateLimit`, `enforceRateLimit`.

Frontend:
- `src/components/comment-form.tsx` — form; chỉ gắn widget Turnstile (`useTurnstile`, `src/lib/client/turnstile.ts`) khi người dùng focus vào form lần đầu.
- `src/components/vote-buttons.tsx` — nút vote, nhớ phiếu ở `spamcheck:votes`.
- `src/lib/device.ts` — `deviceId()` (UUID ở `spamcheck:device-id`), `readStored`, `writeStored`.

## Luồng xử lý

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant R as POST /api/comments
  participant T as Turnstile
  participant L as createComment
  participant D as D1
  B->>B: focus form → nạp Turnstile, lấy token
  B->>R: phone, username, category, categoryDetail, content, deviceId, turnstileToken
  R->>D: rateLimit comment:10m và comment:1d theo IP
  R->>T: siteverify(token, ip)
  R->>R: clientInfo, getCurrentUser (cookie sc_rt)
  R->>L: input + client
  L->>L: cleanText, maskContacts, kiểm độ dài, loại
  L->>D: upsert phones (status khác active → phone_locked)
  L->>D: insert comments
  L->>D: refreshPhoneStats
  L->>L: purgePhoneCache
  R-->>B: 201 id, slug
  B->>B: lưu username, router.refresh()
```

Vote: kiểm `value ∈ {1, -1, 0}` → bình luận phải `visible` và số `active` → upsert/xoá `comment_votes` theo `(comment_id, footprint)` + đếm lại `helpful_count`/`unhelpful_count` trong một `batch` → `refreshPhoneStats` → `purgePhoneCache`.

## Dữ liệu & API

- Bảng `comments`, `comment_votes`, `phones`: [database_structure.md](../database_structure.md#số-điện-thoại-và-bình-luận).
- Endpoint, mã lỗi: [api_specifications.md](../api_specifications.md#3-bình-luận-từ-form-web--srcappapicomments).

## Quy tắc & lưu ý

- Giới hạn: bình luận 5/10 phút và 30/ngày mỗi IP; vote 60/10 phút mỗi IP. Rate limit đếm cả lần gửi trượt Turnstile.
- `cleanText`: chuẩn hoá xuống dòng, bỏ ký tự điều khiển (trừ `\n`, `\t`), gộp ≥ 3 dòng trống, cắt ở max + 1 để phát hiện quá dài.
- `maskContacts`: email → `***@***`; chuỗi giống số 8–15 chữ số → giữ 3 số đầu, còn lại `*`. Không che chính số của trang; chuỗi không parse được mà không bắt đầu bằng `0`/`84` thì giữ nguyên (tránh che số tiền, mã đơn).
- Footprint = sha256(`deviceId|ip|userAgent`) cắt 32 hex. `deviceId` do client gửi (UUID hợp lệ, không thì rỗng), nên một người có thể tạo footprint mới bằng cách đổi `deviceId`; chặn thực tế chỉ là rate limit IP.
- Turnstile: thiếu `TURNSTILE_SECRET_KEY` mà site key là test key thì dùng test secret (luôn qua); site key thật mà thiếu secret thì mọi bình luận bị `captcha_failed`.
- Username người đăng nhập lấy từ `getCurrentUser()` (cookie refresh), không từ body.
- Route vote chưa truyền `userId` nên `comment_votes.user_id` luôn NULL.

## Còn để lại

- Vote chỉ chặn bằng footprint + rate limit IP, nên một người đổi `deviceId` vẫn vote được nhiều lần (ngưỡng báo sai đã tính tới điểm này, vote thì chưa).
- Envelope lỗi của `/api/comments*` khác `/api/v1` (`{ error: "code" }`).
