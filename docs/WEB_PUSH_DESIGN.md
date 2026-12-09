# NINH XÁ SỐ V1 — Thiết kế Web Push và định danh phản ánh (bản rà soát)

Trạng thái: thiết kế kỹ thuật, chưa triển khai gửi push và chưa chạy trên Supabase.
Nhánh: `feature/audit-push-notifications-2026-12-10`

## 1. Hiện trạng đã xác minh từ mã nguồn

- Ứng dụng đang dùng Supabase Auth cho tài khoản quản trị.
- Tài khoản quản trị được xác định bằng UID đã được chủ dự án cung cấp.
- Người dân gửi phản ánh ẩn danh qua bảng `feedbacks`; hiện chỉ gửi `type`, `author`, `content`.
- Bảng `feedbacks` có `admin_reply`, nhưng chưa có định danh thiết bị/người gửi.
- `sw.js` trên nhánh thử nghiệm đã có listener `push` và `notificationclick`; `index.html` đăng ký Service Worker khi khởi động.
- Các Edge Function và migration lưu subscription/outbox đã được soạn trên nhánh thử nghiệm, chưa triển khai.
- Giao diện chưa có nút bật/tắt thông báo; client chưa tạo PushSubscription hoặc gọi các Edge Function.

## 2. Quyết định kiến trúc an toàn

Không gắn phản ánh với tên hiển thị `author`, vì tên có thể trùng hoặc thay đổi.
Không coi UUID lưu trong localStorage là bằng chứng danh tính.
Không gửi thông báo riêng tư dựa trên tên người gửi.

Đề xuất luồng đăng ký tự nguyện:
1. Người dân cài ứng dụng ra màn hình chính và chủ động bấm “Bật thông báo”.
2. Ứng dụng đăng ký service worker, xin quyền Notification sau thao tác bấm.
3. Trình duyệt tạo PushSubscription.
4. Gửi subscription đến endpoint backend đã xác thực/kiểm soát; private VAPID key chỉ nằm ở Supabase Edge Function secrets.
5. Thiết bị nhận một mã liên kết ngẫu nhiên dùng một lần/hoặc mã tra cứu phản ánh. Máy chủ chỉ lưu hash của mã liên kết.
6. Khi gửi phản ánh, ứng dụng gửi mã liên kết cùng nội dung qua RPC/Edge Function; backend lưu quan hệ phản ánh–thiết bị một cách nguyên tử.
7. Khi Ban điều hành trả lời, backend chỉ gửi push đến subscription liên kết với phản ánh đó.
8. Người dân có thể hủy đăng ký; endpoint phải xóa/đánh dấu subscription.

## 3. Backend cần có trước khi bật giao diện Push

- Supabase Edge Function để đăng ký/hủy subscription.
- Supabase Edge Function hoặc trigger an toàn để gửi thông báo khi có phản ánh mới và khi có phản hồi.
- VAPID public key cấu hình phía client; VAPID private key chỉ lưu trong Supabase secrets.
- Bảng lưu subscription và bảng liên kết phản ánh với subscription/token; RLS không cho anon đọc trực tiếp.
- RPC/Edge Function kiểm tra dữ liệu, giới hạn tần suất, chống gửi trùng và không tiết lộ endpoint/subscription.
- Payload push không chứa nội dung phản ánh nhạy cảm; chỉ ghi “Ban điều hành đã phản hồi phản ánh của bạn” và mở đúng màn hình sau khi người dùng chạm thông báo.

## 4. Những điều kiện chưa được xác minh

- Chưa có quyền truy cập Supabase project để tạo Edge Functions, secrets, migration hoặc kiểm thử RLS.
- Chưa xác minh khả năng dùng Edge Functions và cấu hình VAPID trong project hiện tại.
- Chưa có VAPID key pair. Không tạo hoặc đưa private key vào repository.
- Chưa có thiết bị iPhone thực tế để kiểm thử quyền thông báo, nhận push khi app nền/đóng.
- Chưa áp dụng migration RLS đang ở dạng dự thảo. Cần kiểm tra kỹ policy hiện hữu, nhất là PERMISSIVE policy và quyền anon/authenticated trước khi chạy.

## 5. Tiêu chí nghiệm thu

- Người dân không đăng nhập vẫn gửi phản ánh được.
- Người dân không thể SELECT phản ánh của người khác.
- Chỉ UID quản trị được xem và xử lý phản ánh, công việc, nhật ký và nội dung quản trị.
- Người dân chỉ nhận push nếu đã tự nguyện đăng ký.
- Push trả lời chỉ đến đúng thiết bị liên kết với phản ánh.
- Hủy đăng ký có hiệu lực; subscription hết hạn được xử lý.
- Không có private VAPID key trong HTML, JavaScript công khai, Git hoặc log.
- Kiểm thử anon, tài khoản quản trị, người dùng authenticated khác và iOS Home Screen trước khi production.

## 6. Trạng thái triển khai

Chỉ có các thay đổi UI/RLS draft trước đó trên nhánh thử nghiệm. Tài liệu này là đặc tả bước tiếp theo, không phải xác nhận chức năng push đã hoạt động.

## 7. Lược đồ lưu trữ thử nghiệm đã bổ sung

Migration nháp `supabase/migrations/20261210_web_push_tables.sql` tạo:
- `push_subscriptions`: endpoint, khóa public của subscription, nhóm thiết bị citizen/admin, UID quản trị (nếu là admin), trạng thái hoạt động và hash mã liên kết thiết bị.
- `feedback_push_links`: liên kết một phản ánh với subscription của thiết bị gửi.
- Bật RLS và không cấp policy cho anon/authenticated; chỉ Edge Functions dùng service_role mới thao tác. Không đưa service_role key ra client.

Migration chưa chạy. Cần xác nhận schema Supabase thực tế, backup và chạy ở staging trước. Endpoint push là dữ liệu nhạy cảm; không hiển thị trong log, không trả về cho client khác.

## 8. Hợp đồng backend bắt buộc trước khi bật nút đăng ký

Các Edge Functions dự kiến:

### `push-register-citizen`
- Chỉ nhận subscription hợp lệ qua HTTPS.
- Tạo token ngẫu nhiên có entropy cao ở server; chỉ lưu SHA-256 hash.
- Trả token thô cho đúng thiết bị một lần; client chỉ lưu token cục bộ và gửi token kèm phản ánh.
- Giới hạn tần suất và kiểm tra kích thước/định dạng endpoint, p256dh, auth.

### `push-register-admin`
- Bắt buộc JWT Supabase hợp lệ và kiểm tra `auth.uid() = ADMIN_UID` ở server.
- Không tin cậy UID do client tự gửi.
- Lưu subscription với audience admin.

### `push-feedback-create`
- Thay cho insert trực tiếp từ client khi cần liên kết thiết bị.
- Xác thực mã token bằng hash, kiểm tra độ dài và giới hạn tần suất.
- Ghi feedback và feedback_push_links trong cùng transaction/RPC để tránh tạo phản ánh mà mất liên kết.
- Không trả danh sách phản ánh hoặc subscription cho người gửi.

### `push-send` (nội bộ)
- Chỉ nhận lời gọi có secret nội bộ từ database webhook/Edge Function tin cậy.
- Khi có phản ánh mới, gửi thông báo chung đến subscription admin đang hoạt động.
- Khi có admin_reply mới hoặc trạng thái đổi, chỉ gửi đến subscription được liên kết trong feedback_push_links.
- Không cho client gọi tùy ý để gửi push; xử lý idempotency, lỗi 404/410 bằng cách vô hiệu hóa subscription hết hạn.

### `push-unregister`
- Cho phép thiết bị hủy đăng ký bằng token sở hữu; không cần cung cấp endpoint của thiết bị khác.
- Vô hiệu hóa subscription và xóa liên kết tương ứng theo chính sách lưu trữ.

## 9. Điều chỉnh giao diện còn chờ backend

Chưa thêm nút “Bật thông báo” vào giao diện vì chưa có public VAPID key, endpoint đăng ký, token liên kết hoặc backend gửi. Hiện chỉ đăng ký service worker; điều này không đồng nghĩa đã đăng ký nhận push.


## 10. Cập nhật rà soát migration (10/12/2026)

Bản migration `20261210_web_push_tables.sql` đã được chỉnh lại:
- Tạo đủ ba bảng trước khi gắn trigger.
- Định nghĩa các hàm trigger trước khi tạo trigger.
- Sửa cú pháp delimiter hàm PL/pgSQL sang `$function$`.
- Bật RLS và thu hồi quyền trực tiếp của `anon`/`authenticated`; chỉ cấp quyền bảng cho `service_role`.
- Có outbox cho hai sự kiện `feedback_created` và `feedback_replied`.

Đã rà soát tĩnh thứ tự tạo bảng/hàm/trigger, các lệnh RLS, revoke/grant và việc không đưa VAPID private key vào mã nguồn. Đây không phải kiểm thử thực thi SQL: chưa kết nối database, chưa chạy migration, chưa kiểm tra chính sách RLS thực tế.

**Lưu ý kỹ thuật cần xử lý trước staging:** hàm trigger `nx_validate_feedback_push_link` là `SECURITY DEFINER`, do đó phải kiểm tra owner của function, quyền truy cập schema và hành vi với subscription đã bị vô hiệu hóa; đồng thời cần thiết kế RPC/Edge Function giao dịch để insert feedback và liên kết thiết bị nguyên tử. Outbox cần worker có khóa/claim chống xử lý trùng và chính sách retry/backoff; chưa có worker gửi push trong repository.


## 11. Thành phần mã nguồn đã chuẩn bị trên nhánh thử nghiệm

### Migration theo thứ tự
1. `20261210_web_push_tables.sql`: bảng subscription, liên kết phản ánh, outbox và trigger phản ánh.
2. `20261211_feedback_push_atomic_rpc.sql`: RPC tạo phản ánh và liên kết thiết bị trong một transaction.
3. `20261212_announcement_push_events.sql`: outbox cho thông báo được xuất bản; chỉ tạo sự kiện khi chuyển sang công khai.
4. `20261213_web_push_worker_rpc.sql`: claim/complete outbox, khóa xử lý, retry có backoff và giới hạn 12 lần.

### Edge Functions đã phác thảo
- `feedback-create`: tiếp nhận phản ánh và mã thiết bị tùy chọn.
- `push-register-citizen` / `push-unregister-citizen`: đăng ký/hủy trên thiết bị người dân.
- `push-register-admin` / `push-unregister-admin`: đăng ký/hủy thiết bị quản trị; kiểm tra Supabase JWT và UID quản trị trong handler.
- `push-dispatch`: đọc outbox, gửi phản ánh mới cho admin, gửi trả lời đúng thiết bị, và gửi thông báo mới tới các thiết bị người dân đã opt-in.

### Gateway
`supabase/config.toml` đặt `verify_jwt = false` cho các function; các endpoint quản trị tự kiểm tra JWT bằng `auth.getUser()`, dispatcher tự kiểm tra shared secret. Các endpoint công khai hiện **chưa có rate limit / CAPTCHA / chống spam**, vì vậy tuyệt đối chưa bật public traffic trên production.

## 12. Việc còn chặn trước triển khai

1. **Rate limiting:** thêm giới hạn theo IP/device và chống spam cho `feedback-create`, `push-register-citizen`, `push-unregister-citizen`. Không tin header IP do client tự gửi; chọn nguồn IP tin cậy hoặc dịch vụ rate-limit.
2. **VAPID key pair:** tạo key pair; public key được dùng ở trình duyệt, private key và dispatch secret chỉ lưu trong Supabase secrets. Không commit secrets.
3. **Client integration:** thêm nút bật/tắt thông báo, xin quyền sau thao tác người dùng, gọi subscribe/register, lưu device token cục bộ, và thay luồng gửi phản ánh sang Edge Function. Chưa thêm vào UI hiện hành vì chưa có VAPID public key và backend staging.
4. **Scheduled dispatch:** cấu hình Cron/Queue gọi `push-dispatch` với shared secret; chưa có lịch chạy/worker thật.
5. **Runtime test:** kiểm tra Deno/npm package compatibility, deploy staging, SQL execution, RLS, anon/admin, iOS Home Screen, app foreground/background/closed, hủy đăng ký và subscription 404/410.
6. **RLS feedback:** sửa policy SELECT công khai hiện tại trước khi production; migration RLS admin UID hiện có vẫn là draft riêng và cần review end-to-end.

## 13. Lưu ý bảo đảm gửi

Web Push là cơ chế best-effort. Hàng đợi retry tối đa 12 lần với backoff; thiết bị không có subscription hợp lệ hoặc người dùng từ chối quyền sẽ không nhận. Nếu một sự kiện không có người nhận ở thời điểm dispatch, worker đóng sự kiện để tránh lặp vô hạn. Không nên tuyên bố “đảm bảo mọi người đều nhận thông báo”.

## 14. Trạng thái chính xác

Mã SQL/Edge Function mới chỉ được commit trên nhánh feature. Chưa có xác nhận compile, chưa deploy, chưa chạy migration, chưa tạo VAPID secrets, chưa cấu hình Cron và chưa sửa luồng client gửi phản ánh. Không được merge/deploy production dựa trên tài liệu này khi chưa qua checklist ở mục 12.

## 11. Phạm vi mã nguồn hiện có trên nhánh thử nghiệm

- Migration theo thứ tự: `20261210_web_push_tables.sql`, `20261211_feedback_push_atomic_rpc.sql`, `20261212_announcement_push_events.sql`, `20261213_web_push_worker_rpc.sql`.
- Edge Functions: `push-register-citizen`, `push-register-admin`, `feedback-create`, `push-unregister-citizen`, `push-unregister-admin`, `push-dispatch`.
- Có cấu hình `supabase/config.toml` tắt JWT verification riêng cho `push-dispatch`; function này tự kiểm tra secret nội bộ mạnh. Các endpoint còn lại giữ xác thực JWT mặc định của Supabase.
- Tạo thông báo mới trong app thử nghiệm đã được chỉnh để ghi `is_published: true`, làm điều kiện phát sự kiện thông báo.
- Đã bổ sung tài liệu `docs/WEB_PUSH_DEPLOYMENT_CHECKLIST.md`.

Những phần chưa xong: tích hợp nút bật/tắt trong client, gọi `feedback-create` thay cho insert trực tiếp, giới hạn tốc độ endpoint công khai, kiểm tra tương thích runtime của `web-push`, và kiểm thử staging/iOS. Không được coi đây là bản sẵn sàng production.


## 15. Các gia cố bổ sung

- Đăng ký citizen/admin kiểm tra subscription endpoint đã tồn tại; không cho ghi đè subscription thuộc vai trò khác hoặc thay đổi nếu cặp khóa subscription không trùng. Điều này giảm nguy cơ chiếm quyền đăng ký khi endpoint bị lộ.
- Migration worker có `dead_lettered_at`; sự kiện quá 12 lần thử sẽ dừng tự động claim, tránh lặp vô hạn. Cần quy trình quản trị xem xét dead-letter trước khi thử lại thủ công.
- Dispatcher đã có nhánh xử lý `announcement_published`, gửi thông báo chung đến các subscription citizen đang hoạt động; không đưa nội dung phản ánh vào payload.
- Đây vẫn là rà soát mã tĩnh. Chưa có kiểm thử runtime, SQL engine hoặc môi trường staging.


## 16. Cập nhật triển khai sau rà soát bảo mật

Nội dung dưới đây là trạng thái mới nhất và thay thế các mô tả tiến độ cũ ở các mục trước:
- Client nhánh thử nghiệm đã gọi Edge Function `feedback-create` thay cho insert trực tiếp. Việc này chỉ hoạt động sau khi function và các migration liên quan được triển khai staging.
- Đã thêm migration nháp `20261214_push_rate_limits.sql` với giới hạn theo IP đã HMAC: feedback 5 lần/10 phút, citizen registration 6 lần/giờ, admin registration 10 lần/giờ. Secret `NX_RATE_LIMIT_SALT` phải được cấu hình server-side; IP thô không được lưu.
- Đã thêm giới hạn payload 16 KiB, xác thực JSON object, và allow-list host dịch vụ Push (Google FCM, Apple Web Push, Mozilla Push, Windows Push).
- Migration `20261215_feedback_edge_only.sql` gỡ quyền INSERT công khai trực tiếp; chỉ chạy sau khi Edge Function đã được deploy/test ở staging.
- Dispatcher gắn đường dẫn tab Tin tức hoặc Phản ánh vào payload; app xử lý query `?tab=` sau khi đồng bộ dữ liệu. Service Worker cache đã tăng lên v1.4.
- `verify_jwt = false` được cấu hình cho sáu Edge Function. Các handler admin phải tự kiểm tra Bearer JWT và UID cố định; dispatcher tự kiểm tra shared secret; endpoint citizen/feedback tự kiểm tra Origin, payload và rate limit. Không được bỏ các kiểm tra này.
- Đây vẫn là thay đổi mã nguồn dự thảo trên feature branch. Chưa chạy SQL, chưa deploy functions, chưa cấu hình secrets, chưa xác minh header IP của Supabase gateway, chưa compile/type-check hoặc runtime test. Không đưa lên production.


## 17. Phát thông báo khi phản ánh được giải quyết

Ngoài sự kiện trả lời bằng văn bản, migration `20261216_feedback_resolution_push.sql` bổ sung sự kiện `feedback_resolved` khi trạng thái phản ánh chuyển sang `Đã xử lý`. Dispatcher gửi thông báo chung tới đúng thiết bị đã liên kết, không đưa nội dung phản ánh vào push payload. Khi người dân chạm thông báo, app mở tab Phản ánh.
