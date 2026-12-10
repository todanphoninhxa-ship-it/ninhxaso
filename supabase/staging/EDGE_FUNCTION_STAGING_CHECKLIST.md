# NINH XÁ SỐ V1 — CHECKLIST EDGE FUNCTIONS TRÊN STAGING

Cập nhật: 10/12/2026  
Môi trường: Supabase staging `myxzhantovuukuxqldah`  
Trạng thái: rà soát mã nguồn đã hoàn tất; chưa deploy function, chưa cấu hình secrets, chưa bật gửi Push.

## 1. Biến môi trường theo chức năng

| Biến | feedback-create | push-register-admin | push-register-citizen | push-unregister-admin | push-unregister-citizen | push-dispatch |
|---|---:|---:|---:|---:|---:|---:|
| `SUPABASE_URL` | Có | Có | Có | Có | Có | Có |
| `SUPABASE_SERVICE_ROLE_KEY` | Có | Có | Có | Có | Có | Có |
| `SUPABASE_ANON_KEY` | — | Có | — | Có | — | — |
| `NX_ALLOWED_ORIGIN` | Có | Có | Có | Có | Có | — |
| `NX_RATE_LIMIT_SALT` | Có | Có | Có | — | Có | — |
| `VAPID_PUBLIC_KEY` | — | Có | Có | — | — | Có |
| `VAPID_PRIVATE_KEY` | — | — | — | — | — | Có |
| `VAPID_SUBJECT` | — | — | — | — | — | Có |
| `NX_PUSH_DISPATCH_SECRET` | — | — | — | — | — | Có |

Các biến Supabase tiêu chuẩn được liệt kê vì mã nguồn có đọc chúng. Khi cấu hình phải đối chiếu mục Edge Function Secrets của đúng dự án staging; không sao chép service-role key vào GitHub, frontend hoặc cuộc trò chuyện.

**Lưu ý về biến tiêu chuẩn:** Supabase tự cung cấp `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` và `SUPABASE_ANON_KEY` cho Edge Functions trong môi trường hosted. Không cần tự tạo/copy lại các biến chuẩn này trong Dashboard nếu chúng hiện diện trong runtime. Chỉ thêm các biến tùy chỉnh dưới đây. Đối chiếu tại trang Secrets của đúng dự án staging.

## 2. Biến cần giữ đúng

- `NX_ALLOWED_ORIGIN`: origin chính xác của frontend staging, chỉ gồm scheme + host + port nếu có; không đưa path. Không dùng origin production thay cho origin staging.
- `NX_RATE_LIMIT_SALT`: mã nguồn yêu cầu tối thiểu 32 ký tự. Tạo giá trị ngẫu nhiên riêng cho staging.
- `NX_PUSH_DISPATCH_SECRET`: mã nguồn yêu cầu tối thiểu 32 ký tự; dispatcher nhận qua header `x-nx-push-secret`. Chỉ worker/scheduler được giữ khóa này.
- `VAPID_PUBLIC_KEY` và `VAPID_PRIVATE_KEY`: phải là một cặp được tạo cùng lần; public key được dùng ở frontend staging, private key chỉ lưu ở Supabase Secrets.
- `VAPID_SUBJECT`: phải bắt đầu bằng `mailto:` và dùng địa chỉ liên hệ thật do đơn vị quản lý xác nhận; không tự đặt địa chỉ giả.

## 3. Frontend staging đã tạo

- Vercel project: `ninhxaso-staging` (ID `prj_YXIbjFO5LjwnTdst0YMU5Diz0LX4`).
- URL: `https://ninhxaso-staging.vercel.app/` (được bảo vệ bằng Vercel SSO; cần đăng nhập tài khoản thuộc team).
- Nhánh nguồn đã chuẩn bị: `staging/vercel-preview-2026-12-10`; commit `e5ceeac8985c46b90a265cd6d579344adfd21afe`.
- Deployment hiện tại: `READY`; trang chủ và bốn tài nguyên PWA đều trả HTTP 200.
- Frontend dùng Supabase staging; Push vẫn tắt. Deployment hiện tải inline, chưa tự động liên kết Git.

## 4. Cấu hình secrets trên Supabase staging

Dashboard trực tiếp: `https://supabase.com/dashboard/project/myxzhantovuukuxqldah/functions/secrets`.

Thêm đúng 6 biến tùy chỉnh sau (giá trị do người quản lý tạo và giữ bí mật):
- `NX_ALLOWED_ORIGIN` = `https://ninhxaso-staging.vercel.app`
- `NX_RATE_LIMIT_SALT` = chuỗi ngẫu nhiên riêng staging, tối thiểu 32 ký tự
- `NX_PUSH_DISPATCH_SECRET` = chuỗi ngẫu nhiên riêng staging, tối thiểu 32 ký tự
- `VAPID_PUBLIC_KEY` = khóa công khai trong cặp VAPID
- `VAPID_PRIVATE_KEY` = khóa riêng tương ứng, chỉ lưu tại Supabase Secrets
- `VAPID_SUBJECT` = `mailto:` + email liên hệ thật do anh xác nhận

Không đưa giá trị khóa vào GitHub, frontend trừ VAPID public key, hoặc cuộc trò chuyện. Không gửi `VAPID_PRIVATE_KEY`, dispatch secret, rate-limit salt hoặc service-role key cho em qua chat. Sau khi lưu secrets, chúng có hiệu lực với Edge Functions mà không cần deploy lại.

## 5. Điểm chặn ở frontend production hiện tại

Tại thời điểm rà soát, `index.html`:
- đang trỏ tới Supabase production `pvjailftlbtmwbtkxovg`;
- `PUSH_CLIENT_ENABLED` đang là `false`;
- `PUSH_VAPID_PUBLIC_KEY` đang để trống.

Không thay đổi các giá trị trên để thử staging. Cần có một bản frontend staging riêng với:
1. Supabase URL và publishable key của staging;
2. origin staging riêng để đặt `NX_ALLOWED_ORIGIN`;
3. VAPID public key tương ứng;
4. cờ đăng ký thiết bị bật trong bản staging, nhưng không cấu hình scheduler và không gọi `push-dispatch`.

## 6. Trình tự triển khai/kiểm thử an toàn

1. Chốt URL/origin của frontend staging và địa chỉ liên hệ VAPID.
2. Tạo cặp VAPID; tạo salt và dispatch secret ngẫu nhiên riêng cho staging.
3. Đặt custom secrets trong Supabase Dashboard của staging; kiểm tra các biến tiêu chuẩn tại cùng nơi. Không ghi giá trị bí mật vào repo.
4. Deploy 6 Edge Functions vào staging với `verify_jwt=false` theo cấu hình hiện tại; các handler tự kiểm tra origin, JWT admin hoặc dispatch secret tùy endpoint. Với `push-dispatch`, phải upload cả `index.ts`, `retry-after.ts`, `send-and-record.ts`.
5. Kiểm tra phản ánh: gọi `feedback-create`, xác nhận bản ghi feedback và outbox event; thử phản hồi/đánh dấu xử lý từ admin và xác nhận event tương ứng.
6. Kiểm tra đăng ký/hủy thiết bị trên frontend staging; xác nhận chỉ hash token được lưu phía máy chủ và quyền sở hữu đúng audience.
7. Kiểm tra hàng đợi bằng truy vấn read-only và RPC an toàn; chưa gọi dispatcher, chưa tạo scheduler/cron, chưa gửi Push tới người dân.
8. Chỉ sau khi anh duyệt riêng mới thử gửi Push tới thiết bị thử nghiệm được chỉ định; chưa mở cho người dân.

## 7. Trạng thái hiện tại

- Mã nguồn 6 Edge Functions: đã rà soát; CI security invariants và Deno type-check đạt.
- Edge Functions trên Supabase staging: chưa deploy.
- Secrets/VAPID: chưa cấu hình; chỉ 6 custom secrets nêu tại mục 4 cần thêm. Các biến Supabase chuẩn được runtime cung cấp sẵn.
- Frontend staging/origin: đã có URL riêng; `NX_ALLOWED_ORIGIN` chưa được cấu hình.
- Scheduler/cron: chưa tạo.
- Gửi Push thực tế: chưa bật.
- Production: không thay đổi.
