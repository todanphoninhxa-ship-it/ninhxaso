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
11. `20261220000000_push_retry_after.sql` — bổ sung lịch retry tôn trọng `Retry-After` từ push provider, vẫn giữ exponential backoff và lease fencing.
12. `20261221000000_push_fair_chunking.sql` — chia lát fan-out, yield/resume có lease fencing, lịch claim công bằng và tách failure attempts khỏi lease expirations.
13. `20261222000000_push_fair_queue_indexes.sql` — thêm chỉ mục cho lịch claim công bằng, lease hết hạn và cursor delivery pending.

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
- Năm endpoint trình duyệt đọc NX_ALLOWED_ORIGIN để giới hạn CORS theo đúng origin của từng môi trường; nếu không đặt biến, dùng origin production đã duyệt. Không dùng wildcard. Staging và production phải cấu hình riêng.
- Dispatcher xác minh secret nội bộ; admin endpoints tự xác minh Bearer JWT và UID trong handler.

**Lưu ý:** `verify_jwt = false` trong Supabase config là chủ ý hiện tại; do đó các kiểm tra bên trong từng handler là bắt buộc. Không được bỏ hoặc làm yếu chúng.

## 4. Rà soát worker và giới hạn gửi

Dispatcher lấy danh sách subscription theo từng trang 500 bản ghi, dùng cursor theo `id` tăng dần; lỗi truy vấn làm sự kiện thất bại để retry, không được âm thầm coi danh sách nhận là đầy đủ. Delivery ledger cũng được đọc theo từng trang 500 bằng cursor ID ổn định, tránh phụ thuộc giới hạn mặc định của PostgREST.

CI run 346 trên commit `f957b5de91fba670edcf29c0384143e913d7587f` đã thành công toàn bộ: kiểm tra JavaScript; static SQL/security; áp dụng đủ 14 migration lên PostgreSQL 16 sạch; integration tests gồm 3.003 recipient qua các lát 25 thiết bị, fairness/yield fencing, dead-letter recovery, concurrency, RLS và kiểm tra ba index mới; chạy read-only EXPLAIN ANALYZE cho cả ba đường truy vấn; dispatcher validators; Deno type-check 6 Edge Functions. Đây là kiểm thử PostgreSQL mô phỏng Supabase, không thay thế kiểm thử trên project Supabase staging.

Cơ chế outbox là at-least-once, không phải exactly-once. Lease token ngẫu nhiên bảo đảm chỉ worker giữ đúng token mới được gia hạn, yield hoặc hoàn tất sự kiện. Lease có thời hạn 15 phút; dispatcher gia hạn trong quá trình xử lý. Migration 21 tách `attempts` (số lần xử lý/gửi thất bại) khỏi `lease_expirations` (số lần worker crash hoặc bỏ lease quá hạn); yield có chủ đích không tiêu hao failure budget. Khi một trong hai bộ đếm chạm ngưỡng 12, sự kiện được dead-letter. Phục hồi dead-letter chỉ qua RPC service-role, bắt buộc nêu lý do và ghi cả hai bộ đếm trước phục hồi vào `push_outbox_recovery_log`.

Migration `20261223000000_push_snapshot_in_database.sql` bổ sung RPC `nx_snapshot_push_recipients_from_db`: PostgreSQL tự chọn đúng nhóm người nhận theo event type và ghi snapshot trực tiếp vào delivery ledger. Edge Function không còn tải toàn bộ danh sách subscription và mảng UUID tối đa 10.000 phần tử vào RAM; giới hạn 10.000 được kiểm tra nguyên tử trong cùng giao dịch INSERT. Nhánh thông báo chưa publish vẫn dùng snapshot rỗng để không tạo người nhận.

Migration `20261219000000_outbox_delivery_ledger.sql` tạo snapshot người nhận bất biến theo sự kiện và bảng `push_outbox_deliveries`; mọi thay đổi trạng thái delivery đi qua RPC `nx_record_push_delivery`, kiểm tra lease token và cập nhật lease trong cùng transaction. Khi một thiết bị đã được ghi nhận `delivered`, lần retry sau chỉ gửi lại các thiết bị còn `pending`; thiết bị hết hạn được ghi `expired`, thiết bị đã hủy đăng ký được ghi `skipped`. Điều này giảm đáng kể việc gửi lại cho thiết bị đã nhận thành công khi một thiết bị khác lỗi.

Nếu một thiết bị lỗi tạm thời, sự kiện được retry nhưng chỉ các delivery còn `pending` được gửi lại; thiết bị đã ghi nhận `delivered` không bị gửi lại chỉ vì thiết bị khác lỗi. Notification tag ổn định vẫn là lớp giảm trùng ở giao diện. Tuy nhiên, nếu nhà cung cấp đã nhận push nhưng worker chết trước khi ghi trạng thái `delivered`, một thiết bị đó vẫn có thể nhận trùng; không thể cam kết exactly-once.

Thiết bị trả 404/410 được vô hiệu hóa và ghi `expired`; nếu vô hiệu hóa thất bại, delivery vẫn `pending` để retry. HTTP 429 giữ subscription hoạt động và lấy `Retry-After` (delta seconds hoặc HTTP-date) nếu provider gửi; thời gian chờ này được chuyển vào completion RPC và không ngắn hơn exponential backoff thông thường. Vì backoff được áp dụng ở cấp event, các recipient còn pending trong cùng event sẽ cùng chờ; đây là lựa chọn thận trọng để không tiếp tục gây áp lực lên push provider. Giá trị Retry-After được giới hạn ở 30 ngày để tránh dữ liệu bất thường làm treo hàng đợi vô hạn. HTTP 5xx và lỗi mạng tiếp tục dùng exponential backoff. Mỗi lần gọi provider có timeout 10 giây; timeout không làm subscription bị vô hiệu hóa. Tối đa 12 lần xử lý/gửi thất bại hoặc 12 lần lease hết hạn độc lập đưa sự kiện vào dead-letter; sự kiện quá ngưỡng ngừng tự động claim và cần quy trình xem xét thủ công.

### Chia lát và điều phối công bằng — CI run 381 đã đạt; staging còn chờ

Migration `20261221000000_push_fair_chunking.sql` và dispatcher hiện triển khai cơ chế:

Migration 22 bổ sung ba index: expression index cho scheduling ticket `coalesce(last_yielded_at, created_at)`, partial index cho lease hết hạn và partial index `(event_id, id)` chỉ gồm delivery `pending`. CI xác nhận ba index tồn tại; hiệu năng thật vẫn cần chạy script chỉ đọc `supabase/diagnostics/20261222_fair_queue_explain.sql` bằng `EXPLAIN (ANALYZE, BUFFERS)` ở staging với dữ liệu gần quy mô dự kiến.
- Mỗi event xử lý tối đa 25 recipient hoặc 45 giây trong một lát; toàn invocation đặt ngân sách tối đa 90 giây để chừa headroom trước idle timeout.
- Khi còn recipient pending, worker gọi `nx_yield_push_outbox` với lease token hiện hành. RPC nhả lease có fencing; không tăng số lần lỗi gửi.
- Worker claim tiếp event khác trong cùng invocation; danh sách `p_exclude_ids` ngăn claim lại event vừa yield. Nếu không còn event khác sẵn sàng, worker được phép resume event đã yield lâu nhất ngay trong invocation hiện tại, tránh phải chờ scheduler tick kế tiếp.
- Claim sắp xếp theo `coalesce(last_yielded_at, created_at)`: mỗi lần yield, event được đưa về cuối nhóm công việc đang chờ; event nhỏ và event mới đều có cơ hội chạy, tránh ưu tiên tuyệt đối khiến nhóm event cũ bị đói.
- `attempts` chỉ tăng khi xử lý/gửi thất bại; `lease_expirations` theo dõi riêng worker crash hoặc bỏ lease quá hạn. Cả hai đều có ngưỡng dead-letter riêng.
- HTTP 429 dừng fan-out ngay tại recipient lỗi và lên lịch lại theo Retry-After; không tiếp tục gửi phần còn lại trong cùng event.
- Nhánh thông báo đã bị gỡ cũng chia lát khi chuyển các delivery pending sang skipped.

CI PostgreSQL run 381 là mốc lịch sử với 14 migration. Regression suite mới nhất run 439 đã thành công trên commit `4effd5f`: 15 migration, idempotency postflight fail-closed, integration tests, fairness/yield fencing, kiểm tra giới hạn snapshot 10.001 recipient, ACL/security validators, provider/lease fault injection, Retry-After và Deno type-check. Kết quả vẫn là CI mô phỏng, chưa thay thế staging hoặc push provider thật.

Kiểm thử PostgreSQL mô phỏng 3.003 recipient qua các lát 25 thiết bị và các kiểm tra snapshot overflow đã đạt trong các lượt CI; run 381 xác nhận lại suite ở thời điểm đó; run 431 tiếp tục xác nhận suite hiện tại sau khi bổ sung migration idempotency và các kiểm tra staging. Vẫn cần staging đo thời gian thực, worker crash giữa lát và kiểm chứng provider thật.

## 5. RLS — điều kiện bắt buộc phải xác minh

Migration `20261215000000_secure_rls_admin_uid.sql` giả định các tên policy hiện hữu là chính xác. RLS policies kiểu PERMISSIVE được kết hợp theo OR; vì vậy chỉ sửa một policy chưa đủ nếu còn policy rộng khác cho phép truy cập.

Trước khi chạy migration, phải dùng truy vấn chỉ đọc tại:

`supabase/diagnostics/20261210_push_security_preflight.sql`

Sau khi áp dụng migration 18–22, dùng báo cáo vận hành chỉ đọc `supabase/diagnostics/20261219_outbox_runtime_audit.sql` để kiểm tra dead-letter, delivery pending, lease hết hạn và lịch sử phục hồi.

Đối chiếu toàn bộ policy trên `feedbacks`, `announcements`, `audit_logs`, `public_info`, `tasks`; kiểm tra quyền anon/authenticated/service_role, RLS flags, owner/ACL/search_path của security-definer functions và trigger. Không chạy migration nếu kết quả khác giả định hoặc còn policy công khai có thể đọc phản ánh. Không tự ý sửa/xóa policy chưa xác định chức năng.

## 6. Các cổng kiểm thử bắt buộc ở staging

1. Chụp backup và xác nhận schema/policy hiện tại.
2. Chạy preflight chỉ đọc; lưu kết quả làm bằng chứng trước thay đổi.
3. Áp dụng migration 1–7; sau mỗi migration xác minh schema, constraint, trigger và quyền.
4. Deploy các Edge Function cần cho đăng ký/hủy và `feedback-create`; chưa deploy hoặc gọi `push-dispatch` ở bước này.
5. Test anon, admin UID đúng, authenticated UID khác, JWT giả/thiếu và forged device token.
6. Test `feedback-create`: thành công/thất bại, rate limit, IP header, liên kết đúng thiết bị và rollback nguyên tử.
7. Chỉ sau khi `feedback-create` đạt end-to-end mới áp dụng migration 8 (`feedback_edge_only`) để gỡ INSERT công khai trực tiếp. Kiểm tra lại anon không thể SELECT/INSERT trực tiếp phản ánh.
8. Áp dụng migration 9–13 (lease/recovery, delivery ledger, Retry-After, fair chunking, queue indexes); xác minh RPC, RLS, grants và migration history.
9. Chạy `EXPLAIN (ANALYZE, BUFFERS)` cho fair claim, expired lease recovery và pending delivery cursor; lưu kết quả với dataset staging có quy mô gần thực tế.
10. Deploy bản `push-dispatch` mới; chỉ gọi thủ công bằng secret staging sau khi xác nhận toàn bộ migration 9–13 đã thành công.
11. Test worker chạy đồng thời: worker cũ không được complete hoặc ghi ledger sau khi lease bị thay/yield; worker đang chạy được gia hạn; 12 lần lease hết hạn phải dead-letter độc lập với 12 lần delivery failure; requeue phải yêu cầu lý do, lưu cả hai bộ đếm cũ và reset cả hai.
12. Test delivery ledger, database-side recipient snapshot và fairness: snapshot không đổi khi retry; thiết bị đã delivered không bị gửi lại khi thiết bị khác lỗi; 404/410 thành expired; unsubscribe thành skipped; worker chết giữa provider accept và ledger update được ghi nhận là tình huống at-least-once có thể trùng. Test 3.000–5.000 recipient, chia lát tối đa 25 recipient/45 giây, invocation tối đa 90 giây; event nhỏ phải được xử lý giữa các lát event lớn; nếu không còn event khác sẵn sàng, worker resume event đã yield trong cùng invocation.
13. Test announcement publish/unpublish/republish; feedback reply/resolved; không có recipient; lỗi HTTP 429 có `Retry-After` dạng số giây và HTTP-date; lỗi HTTP 5xx; timeout 10 giây; xác nhận 429/5xx/timeout không vô hiệu hóa subscription; retry/backoff; dead-letter và requeue.
14. Client đã có nút bật/tắt và luồng subscribe/unsubscribe cho người dân/quản trị, nhưng feature flag vẫn tắt (`PUSH_CLIENT_ENABLED = false`, chưa có VAPID public key). Chỉ bật flag sau khi backend staging và secrets đã được xác minh; sau đó kiểm thử iPhone Home Screen: xin quyền trực tiếp từ thao tác người dùng, đăng ký/hủy, nhận khi foreground/background và chạm mở đúng màn hình.
15. Kiểm tra log không chứa token, endpoint, private key, nội dung phản ánh hoặc IP thô.

## 7. Secrets và vận hành chưa cấu hình

Các secrets cần thiết: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `NX_PUSH_DISPATCH_SECRET`, `NX_RATE_LIMIT_SALT`. Cấu hình bổ sung không phải bí mật: `NX_ALLOWED_ORIGIN` — origin HTTPS chính xác của ứng dụng trong môi trường tương ứng.

Chưa có key pair hoặc secret nào được tạo/cấu hình trong Supabase. Chưa có Cron/Queue gọi dispatcher. Chưa xác minh runtime compatibility của `web-push` trong Supabase Edge Runtime, bao gồm timeout 10 giây và cách thư viện chuyển tiếp header `Retry-After` ở response lỗi. Không tạo secrets trong repository hoặc gửi chúng qua chat.

## 8. Trạng thái được xác minh — cập nhật 10/12/2026

- Mã nguồn vẫn nằm trên feature branch `feature/audit-push-notifications-2026-12-10`; production branch `main` chưa thay đổi.
- GitHub Actions run 381 tại commit `a1d05dd63fdef85e90611e3da7c13283dcd63f4c` đã **success**: kiểm tra JavaScript inline, 14 migration trên PostgreSQL fixture, integration SQL tests, dispatcher validators, sáu Edge Function security invariants và Deno type-check. Đây vẫn là CI fixture, không phải staging.
- PostgreSQL fixture tests hiện bao gồm: 3.003 recipients xử lý qua lát 25 thiết bị; yield/resume và fairness giữa event lớn/nhỏ; stale-worker fencing sau yield/lease expiry; failure attempts tách khỏi lease expirations; dead-letter/requeue có audit cả hai bộ đếm; retry delivery; non-admin authenticated RLS; hai kết nối PostgreSQL cạnh tranh; recipient isolation cho feedback-created, feedback-replied và announcement-published; schema từ chối admin UID không được phê duyệt.
- Bài kiểm thử PostgreSQL fixture mô phỏng schema và vai trò Supabase; đây không phải kiểm thử trên dự án Supabase thật, không xác minh policy/runtime đang tồn tại trên production và không gửi Web Push đến nhà cung cấp.
- Đã làm rõ: giá trị `PushSubscriptionOptions.applicationServerKey` do client gửi chỉ là assertion để phát hiện cấu hình sai, không phải bằng chứng mật mã về VAPID binding. Phản hồi của push service trong staging mới là xác minh thực tế.
- Rate limit chỉ lấy phần tử đầu tiên của `X-Forwarded-For` theo hướng dẫn Supabase, từ chối nếu thiếu/không hợp lệ và không dùng `X-Real-IP` fallback. Vẫn phải xác minh gateway staging thực sự cung cấp IP client ở phần tử đầu tiên trước khi coi IP rate-limit là an toàn cho production.
- Client đã nối nút bật/tắt và luồng gọi Edge Functions subscribe/unsubscribe cho người dân và quản trị; tuy nhiên bị khóa an toàn bằng `PUSH_CLIENT_ENABLED = false` và VAPID public key để trống. Không thể xin quyền hoặc tạo subscription cho đến khi được mở khóa sau nghiệm thu staging. CI có kiểm tra fail-closed riêng cho client. Chưa có Supabase staging runtime test, chưa chạy migration lên Supabase, chưa deploy Edge Functions, chưa tạo/cấu hình secrets, chưa cấu hình scheduler và chưa kiểm thử iPhone.
- Chưa merge hoặc deploy production.

**Kết luận:** bộ mã và kiểm thử tự động trên nhánh phát triển đã tiến bộ và đạt CI PostgreSQL fixture; vẫn chưa đủ điều kiện nghiệm thu hoặc vận hành Push thật.


## Cập nhật CORS theo môi trường — 10/12/2026

Năm Edge Functions có browser origin check (feedback-create, citizen/admin register và citizen/admin unregister) đã chuyển từ origin cố định sang biến môi trường `NX_ALLOWED_ORIGIN`, với fallback là origin production GitHub Pages đã duyệt. Điều này cho phép staging chạy từ origin riêng mà không phải nới CORS thành wildcard hoặc dùng production origin để gọi staging backend.

- Staging: đặt `NX_ALLOWED_ORIGIN` đúng origin HTTPS của ứng dụng staging.
- Production: đặt `NX_ALLOWED_ORIGIN=https://todanphoninhxa-ship-it.github.io`.
- Không thêm dấu `/` cuối; không dùng `*`; không trỏ ứng dụng production vào staging backend.
- CI có bước kiểm tra tất cả năm handler đều dùng biến cấu hình, giữ fallback production và không khai báo wildcard.
