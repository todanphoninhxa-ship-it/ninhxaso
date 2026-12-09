# NINH XÁ SỐ V1 — Thiết kế và trạng thái Web Push

**Trạng thái:** mã nguồn dự thảo trên nhánh feature; chưa chạy migration, chưa deploy Edge Functions, chưa cấu hình secrets, chưa có kiểm thử runtime hoặc thiết bị thật. Không được coi là sẵn sàng production.

**Nhánh:** `feature/audit-push-notifications-2026-12-10`

## 1. Mục tiêu và nguyên tắc

- Người dân chỉ nhận thông báo khi chủ động bật trên thiết bị.
- Phản ánh mới gửi thông báo chung đến thiết bị quản trị đã đăng ký.
- Phản hồi hoặc đánh dấu đã xử lý chỉ gửi đến thiết bị đã liên kết với phản ánh đó.
- Thông báo mới đã công khai gửi đến thiết bị người dân đã opt-in.
- Payload không chứa nội dung phản ánh; không gửi tên, số điện thoại hoặc dữ liệu nhạy cảm.
- Service-role key, VAPID private key, dispatch secret và rate-limit salt chỉ được lưu phía server.
- Không bật thông báo tự động, không thay đổi production khi chưa qua staging và được phê duyệt.

## 2. Thành phần mã nguồn hiện có

### Migration — đúng thứ tự triển khai

1. `20261210000000_web_push_tables.sql`
2. `20261211000000_feedback_push_atomic_rpc.sql`
3. `20261212000000_announcement_push_events.sql`
4. `20261213000000_web_push_worker_rpc.sql`
5. `20261214000000_push_rate_limits.sql`
6. `20261215000000_secure_rls_admin_uid.sql`
7. `20261216000000_feedback_resolution_push.sql`
8. `20261217000000_feedback_edge_only.sql` — chỉ áp dụng sau khi `feedback-create` đã chạy tốt ở staging.
9. `20261218000000_outbox_lease_recovery.sql` — thay hợp đồng claim/complete bằng lease token, gia hạn khóa và phục hồi dead-letter có nhật ký.
10. `20261219000000_outbox_delivery_ledger.sql` — chụp danh sách người nhận bất biến và theo dõi trạng thái gửi riêng từng thiết bị.

### Edge Functions

- `push-register-citizen`: đăng ký thiết bị người dân, trả token ngẫu nhiên một lần; server chỉ lưu hash.
- `push-register-admin`: đăng ký thiết bị quản trị, xác minh JWT và UID quản trị ở server.
- `feedback-create`: tạo phản ánh qua RPC nguyên tử, có thể liên kết với thiết bị gửi.
- `push-unregister-citizen` và `push-unregister-admin`: hủy đăng ký.
- `push-dispatch`: claim outbox và gửi thông báo theo loại sự kiện.

### Giao diện và Service Worker

Giao diện nhánh thử nghiệm mới hiển thị trạng thái chuẩn bị/chưa kết nối. Các nút này chưa xin quyền Notification, chưa tạo PushSubscription và chưa gọi API đăng ký. Service Worker đã có listener nhận và xử lý thao tác chạm thông báo. Client gửi phản ánh trên nhánh thử nghiệm đã gọi Edge Function `feedback-create`; đường đi này vẫn cần kiểm thử end-to-end ở staging.

## 3. Các kiểm soát bảo mật được thiết kế

- Các bảng push bật RLS, thu hồi quyền trực tiếp của `anon` và `authenticated`, chỉ cấp quyền bảng cho `service_role`.
- RPC đặc quyền dùng `SECURITY DEFINER`, `search_path = ''`, kiểm tra `auth.role() = service_role`, thu hồi quyền execute công khai.
- Admin được đối chiếu UID cố định ở handler và policy RLS.
- Phản ánh không được SELECT công khai; policy gửi công khai chỉ bị gỡ ở migration cuối, sau khi Edge Function đã được kiểm thử.
- Giới hạn tần suất dự thảo: phản ánh 5 lần/10 phút/IP; đăng ký citizen 6 lần/giờ/IP; đăng ký admin 10 lần/giờ/IP; hủy citizen 10 lần/giờ/IP.
- IP được HMAC-SHA256 trước khi lưu; không lưu IP thô. Cần xác minh nguồn IP do Supabase gateway cung cấp, không tin header do client tự đặt.
- Request body giới hạn 16 KiB; endpoint push chỉ cho HTTPS và hostname nhà cung cấp đã allow-list.
- Dispatcher xác minh secret nội bộ; admin endpoints tự xác minh Bearer JWT và UID trong handler.

**Lưu ý:** `verify_jwt = false` trong Supabase config là chủ ý hiện tại; do đó các kiểm tra bên trong từng handler là bắt buộc. Không được bỏ hoặc làm yếu chúng.

## 4. Rà soát worker và giới hạn gửi

Dispatcher lấy danh sách subscription theo từng trang 500 bản ghi, dùng cursor theo `id` tăng dần; lỗi truy vấn làm sự kiện thất bại để retry, không được âm thầm coi danh sách nhận là đầy đủ. Delivery ledger cũng được đọc theo từng trang 500 bằng cursor ID ổn định, tránh phụ thuộc giới hạn mặc định của PostgREST.

CI run `48428775283` trên commit `62d00b27736775a5190999bc1fe5965f67fc7798` đã: kiểm tra JavaScript; kiểm tra tĩnh migration; áp dụng lần lượt cả 10 migration lên PostgreSQL 16 sạch; chạy integration test cho trigger, rate limit, recipient snapshot, lease, completion guard và RLS anon/admin; sau đó Deno type-check 6 Edge Functions. Đây là kiểm thử PostgreSQL mô phỏng Supabase, không thay thế kiểm thử trên project Supabase staging.

Cơ chế outbox là at-least-once, không phải exactly-once. Migration `20261218000000_outbox_lease_recovery.sql` bổ sung lease token ngẫu nhiên cho từng lượt claim; chỉ worker giữ đúng token mới được gia hạn hoặc hoàn tất sự kiện. Lease có thời hạn 15 phút; dispatcher gia hạn trước mỗi lần gửi và mỗi lần ghi trạng thái recipient. Khi worker chết ở lần thử cuối, lần claim tiếp theo sẽ đánh dấu dead-letter sau khi lease hết hạn. Phục hồi dead-letter chỉ qua RPC service-role, bắt buộc nêu lý do và ghi vào `push_outbox_recovery_log` (bao gồm lỗi cũ) trước khi đặt lại bộ đếm thử.

Migration `20261219000000_outbox_delivery_ledger.sql` tạo snapshot người nhận bất biến theo sự kiện và bảng `push_outbox_deliveries`; mọi thay đổi trạng thái delivery đi qua RPC `nx_record_push_delivery`, kiểm tra lease token và cập nhật lease trong cùng transaction. Khi một thiết bị đã được ghi nhận `delivered`, lần retry sau chỉ gửi lại các thiết bị còn `pending`; thiết bị hết hạn được ghi `expired`, thiết bị đã hủy đăng ký được ghi `skipped`. Điều này giảm đáng kể việc gửi lại cho thiết bị đã nhận thành công khi một thiết bị khác lỗi.

Nếu một thiết bị lỗi tạm thời, sự kiện được retry nhưng chỉ các delivery còn `pending` được gửi lại; thiết bị đã ghi nhận `delivered` không bị gửi lại chỉ vì thiết bị khác lỗi. Notification tag ổn định vẫn là lớp giảm trùng ở giao diện. Tuy nhiên, nếu nhà cung cấp đã nhận push nhưng worker chết trước khi ghi trạng thái `delivered`, một thiết bị đó vẫn có thể nhận trùng; không thể cam kết exactly-once.

Thiết bị trả 404/410 được vô hiệu hóa và ghi `expired`; nếu vô hiệu hóa thất bại, delivery vẫn `pending` để retry. Sự kiện có tối đa 12 lần thử; sự kiện quá ngưỡng ngừng tự động claim và cần quy trình xem xét thủ công. ## 5. RLS — điều kiện bắt buộc phải xác minh

Migration `20261215000000_secure_rls_admin_uid.sql` giả định các tên policy hiện hữu là chính xác. RLS policies kiểu PERMISSIVE được kết hợp theo OR; vì vậy chỉ sửa một policy chưa đủ nếu còn policy rộng khác cho phép truy cập.

Trước khi chạy migration, phải dùng truy vấn chỉ đọc tại:

`supabase/diagnostics/20261210_push_security_preflight.sql`

Sau khi áp dụng migration 18–19, dùng báo cáo vận hành chỉ đọc `supabase/diagnostics/20261219_outbox_runtime_audit.sql` để kiểm tra dead-letter, delivery pending, lease hết hạn và lịch sử phục hồi.

Đối chiếu toàn bộ policy trên `feedbacks`, `announcements`, `audit_logs`, `public_info`, `tasks`; kiểm tra quyền anon/authenticated/service_role, RLS flags, owner/ACL/search_path của security-definer functions và trigger. Không chạy migration nếu kết quả khác giả định hoặc còn policy công khai có thể đọc phản ánh. Không tự ý sửa/xóa policy chưa xác định chức năng.

## 6. Các cổng kiểm thử bắt buộc ở staging

1. Chụp backup và xác nhận schema/policy hiện tại.
2. Chạy preflight chỉ đọc; lưu kết quả làm bằng chứng trước thay đổi.
3. Áp dụng migration 1–7; sau mỗi migration xác minh schema, constraint, trigger và quyền.
4. Deploy các Edge Function cần cho đăng ký/hủy và `feedback-create`; chưa deploy hoặc gọi `push-dispatch` ở bước này.
5. Test anon, admin UID đúng, authenticated UID khác, JWT giả/thiếu và forged device token.
6. Test `feedback-create`: thành công/thất bại, rate limit, IP header, liên kết đúng thiết bị và rollback nguyên tử.
7. Chỉ sau khi `feedback-create` đạt end-to-end mới áp dụng migration 8 (`feedback_edge_only`) để gỡ INSERT công khai trực tiếp. Kiểm tra lại anon không thể SELECT/INSERT trực tiếp phản ánh.
8. Áp dụng migration 9 và 10 (lease/recovery, delivery ledger); xác minh RPC, RLS, grants và migration history.
9. Deploy bản `push-dispatch` mới; chỉ gọi thủ công bằng secret staging sau khi xác nhận cả hai migration trên đã thành công.
10. Test worker chạy đồng thời: worker cũ không được complete hoặc ghi ledger sau khi lease bị thay; worker đang chạy được gia hạn; crash ở lần thử 12 phải thành dead-letter sau khi lease hết hạn; requeue phải yêu cầu lý do và tạo recovery log có lỗi cũ.
11. Test delivery ledger: snapshot không đổi khi retry; thiết bị đã delivered không bị gửi lại khi thiết bị khác lỗi; 404/410 thành expired; unsubscribe thành skipped; worker chết giữa provider accept và ledger update được ghi nhận là tình huống at-least-once có thể trùng. Test số lượng recipient trên 500, worker đọc delivery theo lô 500 bằng cursor ID ổn định đến hết, và giới hạn snapshot 10.000 thiết bị.
12. Test announcement publish/unpublish/republish; feedback reply/resolved; không có recipient; lỗi tạm thời; retry/backoff; dead-letter và requeue.
13. Chỉ sau khi hoàn thiện nút bật/tắt Push ở client mới kiểm thử iPhone Home Screen: xin quyền sau thao tác người dùng, nhận khi foreground/background, chạm mở đúng màn hình và unsubscribe.
14. Kiểm tra log không chứa token, endpoint, private key, nội dung phản ánh hoặc IP thô.

## 7. Secrets và vận hành chưa cấu hình

Các secrets cần thiết: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `NX_PUSH_DISPATCH_SECRET`, `NX_RATE_LIMIT_SALT`.

Chưa có key pair hoặc secret nào được tạo/cấu hình trong Supabase. Chưa có Cron/Queue gọi dispatcher. Chưa xác minh runtime compatibility của `web-push` trong Supabase Edge Runtime. Không tạo secrets trong repository hoặc gửi chúng qua chat.

## 8. Trạng thái được xác minh

- Mã nguồn nằm trên feature branch, không phải production.
- JavaScript, static SQL checks và Deno type-check cho 6 Edge Functions đã qua GitHub Actions ở commit `dfe3d32e4419f6fcf2f7f9e858143fc82bb40083`.
- CI chỉ xác nhận cú pháp JavaScript/TypeScript và các kiểm tra văn bản SQL; không thực thi PostgreSQL, không xác minh RLS runtime và không gửi Web Push thật.
- Kiểm tra tĩnh không phải SQL parser, không thực thi migration và không chứng minh RLS runtime.
- Chưa có Supabase staging access/runtime test, chưa chạy migration, chưa deploy function, chưa tạo secrets, chưa cấu hình scheduler, chưa kiểm thử iPhone.
- Chưa merge hoặc deploy production.

**Kết luận:** đây là bản chuẩn bị kỹ thuật để tiếp tục audit/staging, không phải hệ thống Push đã hoạt động hoặc được nghiệm thu.
