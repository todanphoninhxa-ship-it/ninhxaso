# NINH XA SO V1 - Web Push deployment checklist

Status: implementation draft on feature branch only. Nothing in this folder has been deployed to Supabase or GitHub Pages production.

## Migration order

Apply only to a staging Supabase project after taking a backup and reviewing current schema/policies:

1. `20261210_web_push_tables.sql`
2. `20261211_feedback_push_atomic_rpc.sql`
3. `20261212_announcement_push_events.sql`
4. `20261213_web_push_worker_rpc.sql`

These migrations are additive. They create private subscription, feedback-link and outbox storage; add an atomic feedback insert RPC; enqueue events for published announcements; and provide claim/complete RPCs with retry backoff.

The existing RLS policy issue on `feedbacks` (public SELECT using true) is separate and remains unresolved until a dedicated reviewed RLS migration is applied. Do not treat the new push tables as fixing the existing feedback privacy policy.

## Edge Functions in this branch

- `push-register-citizen`: stores an opted-in citizen browser subscription and returns a one-time random device token; server stores only its SHA-256 hash.
- `push-register-admin`: requires a valid Supabase JWT and checks the one approved admin UID on the server.
- `feedback-create`: inserts feedback through the atomic RPC and optionally links the feedback to the sending device token.
- `push-unregister-citizen`: disables the citizen subscription using the device token.
- `push-unregister-admin`: disables an admin subscription after server-side JWT/UID validation.
- `push-dispatch`: claims outbox jobs and sends announcement, new-feedback and feedback-reply notifications.

## Required Supabase secrets

Set these in Supabase Edge Function secrets; never commit their values:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT` (a real `mailto:` contact controlled by the project)
- `NX_PUSH_DISPATCH_SECRET` (random high-entropy secret, at least 32 characters)

The VAPID public key must be passed by the browser when creating the PushSubscription and included as `applicationServerKey` when calling the registration functions. The private key must remain server-side.

## Required app integration still outstanding

- Add an explicit “Bật thông báo” action; request permission only after a user tap.
- Register/refresh the PushSubscription with the matching VAPID public key.
- Store the returned citizen device token locally and submit it through `feedback-create`.
- Replace the current direct feedback insert with the Edge Function call after staging validation.
- Add an opt-out action calling `push-unregister-citizen` and unsubscribe the browser PushSubscription.
- Add an admin notification settings action using `push-register-admin` / `push-unregister-admin`.
- Do not silently enable notifications for existing users.

## Operational and security gates before production

- Add and test rate limiting for public registration and feedback submission endpoints.
- Verify endpoint allow-listing / SSRF protections for push subscription endpoints and test malformed payloads.
- Confirm the `web-push` npm package works in Supabase Edge Runtime; run lint/type-check and integration tests.
- Confirm outbox retry and duplicate behavior, including partial delivery and provider 404/410 responses.
- Test that anon cannot SELECT feedback, push subscriptions, feedback links or outbox.
- Test admin JWT, non-admin authenticated JWT, anon requests and forged device tokens.
- Confirm the Edge Function dispatcher is invoked only by a trusted scheduler/webhook with the secret; `verify_jwt=false` is set only for that function.
- Test iOS Home Screen installation, permission prompt, push while app is backgrounded, tap-through and unsubscribe on a real device.
- Review retention/deletion policy for subscription endpoints and device links.

## Known limitations

- No Edge Function has been deployed.
- No SQL migration has been executed.
- No VAPID keys or dispatch secret have been generated or configured.
- The current client does not yet call these functions or show notification settings.
- The public feedback endpoint does not yet have rate limiting; it must not be exposed as production-ready.
- Push delivery is best-effort; OS settings, network state and push-provider behavior can prevent delivery.


## Cập nhật rà soát tiếp theo

- Đã sửa lỗi ký tự xuống dòng bị escape sai trong migration `20261213_web_push_worker_rpc.sql`; đây là lỗi có thể làm SQL không thực thi được. Bản đã sửa vẫn chưa chạy trên database.
- Đã sửa thẻ mở CSS trùng trong `index.html` trên nhánh thử nghiệm.
- Đã bổ sung hàm `isAdmin()` / `requireAdmin()` và chặn thêm các thao tác mở khu vực quản trị, đăng thông báo, thêm/sửa/xóa công việc, cập nhật thông tin công khai, xử lý/trả lời phản ánh và xuất backup nếu UID phiên không trùng UID quản trị đã duyệt.
- Việc kiểm tra UID ở trình duyệt chỉ là lớp bảo vệ giao diện; không thay thế RLS. Các policy hiện tại vẫn phải được sửa/kiểm thử ở Supabase trước khi đưa bản mới vào production.
- Luồng gửi phản ánh hiện hành vẫn dùng insert trực tiếp từ client; chưa chuyển sang Edge Function vì Edge Function và migration chưa được triển khai. Không bật tính năng push riêng cho người gửi trước khi hoàn thành staging.

- Đã bổ sung đồng bộ trạng thái phiên đăng nhập: khi Supabase báo đăng xuất từ tab/thiết bị khác hoặc xuất hiện phiên không thuộc UID quản trị, giao diện xóa dữ liệu phản ánh/công việc khỏi bộ nhớ và chuyển về chế độ người dân. Đây là bảo vệ trạng thái phía client; quyền dữ liệu vẫn phụ thuộc RLS.


## Giao diện trạng thái thông báo (chưa kích hoạt)

- Khu vực Cá nhân của người dân đã có mục “Thông báo trên điện thoại”, trạng thái “Đang chuẩn bị”.
- Khu vực quản trị đã có thẻ “Thông báo quản trị”, trạng thái “Chưa kết nối”.
- Hai vị trí chỉ mở hộp thông tin giải thích các điều kiện còn thiếu; không gọi `Notification.requestPermission()`, không tạo `PushSubscription`, không gọi Edge Function và không gửi thông báo.
- Khi backend staging, VAPID, rate limit và kiểm thử iPhone đạt yêu cầu, mới thay nút thông tin bằng thao tác bật/tắt thật.
- Rà soát thêm đã phát hiện và sửa ký tự xuống dòng sai trong `push-register-admin/index.ts` có thể làm lỗi cú pháp TypeScript.
