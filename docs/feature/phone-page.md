# Trang số và điểm nguy hiểm

## Mục tiêu

Trang `/<số>` cho người vừa nhận cuộc gọi lạ biết nhanh số đó nguy hiểm tới đâu, bị báo loại gì, và đọc trải nghiệm của người khác.

## Phạm vi hiện tại

- Tiêu đề số, nhãn mức nguy hiểm, số báo cáo/bình luận.
- Ô điểm 0–100 + biểu đồ thanh theo loại (link sang `/loai/<slug>`).
- Thông tin: nhà mạng, loại đường dây, quốc gia (nước ngoài), lần báo đầu/cuối, các biến thể số.
- Danh sách bình luận 20/trang, sắp theo hữu ích (mặc định) hoặc mới nhất (`?sort=new`), phân trang `?page=`.
- Nút "Báo sai" trên mỗi bình luận ([moderation.md](moderation.md)).
- Form bình luận ở cuối (`#binh-luan`); số chưa có bình luận thì hiện "Báo cáo số này" và trang `noindex`.
- Link "chủ số" tới `/yeu-cau-go-so?so=<slug>` (không nofollow; trang đích canonical về `/yeu-cau-go-so`).
- Số bị gỡ: chỉ hiện thông báo, HTTP 410, `noindex`.
- Breadcrumb: Trang chủ → Đầu số (4 số đầu, VN) → số.

## Code map

- `src/app/[locale]/[phone]/page.tsx` — `generateMetadata` (tiêu đề/mô tả theo dữ liệu, OG), `PhonePage` (giao diện, JSON-LD).
- `src/lib/comments.ts` — `refreshPhoneStats(phoneId)`: tính lại mọi cột tổng hợp của `phones`.
- `src/lib/categories.ts` — kiểu `CallType`/`CallGroup`, `typeIndex`, `typeName`, `isSafe`, `formGroups`, `riskLevel`, `parseCategoryCounts`, `sortedCategories`; `src/lib/call-types.ts` — `getCatalog()` đọc `call_groups`/`call_types`.
- `src/lib/phones.ts` — `getPhoneRow`, `listComments`, `parsePage`, `COMMENTS_PER_PAGE = 20`.
- `src/components/risk-badge.tsx` — `RiskBadge`, `RISK_TEXT` (class màu theo mức).
- `src/components/vote-buttons.tsx`, `src/components/comment-form.tsx` — xem [comments.md](comments.md); `src/components/report-button.tsx` — xem [moderation.md](moderation.md).
- `src/components/pagination.tsx` — phân trang chung.

## Luồng xử lý

1. Proxy đã xử lý 301/410 ([phone-numbers.md](phone-numbers.md)).
2. `loadPhone` (React `cache`) đọc dòng `phones` một lần cho cả metadata và trang.
3. `page` không hợp lệ (`parsePage`: 1–9999) hoặc `page > 1` mà rỗng → 404.
4. Bình luận chỉ lấy `status = 'visible'`; sort `helpful` = `helpful_count DESC, created_at DESC`.
5. Số liệu trên trang đọc thẳng từ cột tổng hợp của `phones`, không tính lại khi render.

### Công thức điểm (`refreshPhoneStats`)

Với các bình luận `visible` của số:

- Trọng số loại `w` = `call_types.weight` (admin sửa; mặc định `scam` 1 · `debt` 0.8 · `loan` 0.7 · `real_estate`, `insurance`, `ads`, `other` 0.5 · `survey` 0.4 · `safe` 0; loại không còn trong danh mục tính 0.5).
- Hệ số vote mỗi bình luận `m = clamp((1 + 👍) / (1 + 👎), 0.25, 2)`.
- `severity = Σ(w·m) / Σm`, `n` = số bình luận.
- `risk = min(100, round(100 × severity × (0.4 + 0.6 × (1 − e^(−n/5)))))`.
- Mức (`riskLevel`): không có bình luận → `none`; ≥ 70 `high`; ≥ 40 `medium`; còn lại `low`.

Ví dụ: 1 bình luận `scam` chưa vote → 51 (`medium`).

Cũng ghi: `comment_count = n`, `report_count = n − số bình luận thuộc loại weight 0`, `top_category` (loại nhiều nhất trừ loại weight 0, hoà thì loại nặng hơn; chỉ có loại weight 0 thì lấy loại đó), `category_counts` (JSON), `first_reported_at`, `last_reported_at`.

## Dữ liệu & API

- `phones`, `comments`: [database_structure.md](../database_structure.md#số-điện-thoại-và-bình-luận).
- Cùng dữ liệu qua API key: `GET /api/v1/phones/{phone}` ([api_specifications.md](../api_specifications.md#6-api-công-khai--srcappapiv1phones)).
- Metadata, JSON-LD, ảnh OG: [seo.md](seo.md).

## Quy tắc & lưu ý

- Mọi thay đổi ảnh hưởng tới bình luận `visible` (thêm, vote, tự ẩn, admin ẩn/hiện/xoá) phải gọi `refreshPhoneStats` rồi `purgePhoneCache`; các đường hiện có đều đã làm.
- Trang số được cache edge 1 giờ (`s-maxage=3600`); bình luận mới hiện ngay với người gửi nhờ `router.refresh()`, người khác có thể thấy bản cũ tới khi cache hết hạn ([seo.md](seo.md#cache)).
- Đổi trọng số loại ở admin thì điểm cũ không tự tính lại; số được tính lại khi có bình luận/vote/kiểm duyệt mới (chưa có script tính lại hàng loạt).
- Màu mức nguy hiểm dùng token `--risk-low/medium/high` (`src/styles/tokens.css`).

## Còn để lại

- Script tính lại điểm hàng loạt khi đổi công thức.
