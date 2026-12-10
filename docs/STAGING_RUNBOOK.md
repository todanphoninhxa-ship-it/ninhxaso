# NINH XÁ SỐ V1 — Runbook cấu hình Supabase staging

Ngày lập: 10/12/2026  
Phạm vi: một TDP Ninh Xá; môi trường thử nghiệm tách biệt hoàn toàn production.  
Trạng thái: hướng dẫn chuẩn bị; chưa có migration hoặc Edge Function nào được triển khai lên Supabase staging.

## 1. Nguyên tắc an toàn

- Tạo/chọn một Supabase project riêng cho staging; không dùng project production.
- Dùng dữ liệu giả lập, không nhập danh sách dân cư hoặc phản ánh thật.
- Chỉ dùng app staging có HTTPS và origin riêng.
- Không dùng service-role key trong trình duyệt.
- Không chạy migration production, không thay đổi GitHub Pages `main`, không bật cờ push trong bước chuẩn bị.
- Sao lưu database staging trước khi chạy migration; lưu kết quả preflight để đối chiếu.

## 2. Cấu hình ứng dụng staging

1. Tạo bản preview của app từ feature branch, không trỏ app production vào staging.
2. Ghi lại origin HTTPS chính xác, ví dụ dạng `https://<staging-host>` (không có dấu `/` cuối).
3. Kiểm tra app preview sử dụng đúng Supabase URL và anon key của staging.
4. Không đưa service-role key, VAPID private key, dispatch secret hoặc rate-limit salt vào file HTML, JavaScript hay biến môi trường public.

## 3. Secrets cho Supabase Edge Functions

Trong Supabase Dashboard của project staging, mở phần Edge Functions / Secrets và cấu hình các biến sau. Tạo secret bằng trình tạo mật khẩu an toàn; không gửi giá trị secret vào hội thoại, GitHub hoặc tài liệu:

| Tên biến | Mục đích |
|---|---|
| `SUPABASE_URL` | URL project staging |
| `SUPABASE_ANON_KEY` | Public anon key của staging; dùng cho xác thực JWT admin |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key cho thao tác backend |
| `NX_ALLOWED_ORIGIN` | Origin HTTPS chính xác của app staging |
| `NX_RATE_LIMIT_SALT` | Secret ngẫu nhiên tối thiểu 32 ký tự |
| `VAPID_PUBLIC_KEY` | Public key của cặp VAPID staging |
| `VAPID_PRIVATE_KEY` | Private key VAPID; chỉ lưu ở server |
| `VAPID_SUBJECT` | Địa chỉ liên hệ thật dạng `mailto:` |
| `NX_PUSH_DISPATCH_SECRET` | Secret ngẫu nhiên entropy cao, tối thiểu 32 ký tự |

Không tái sử dụng VAPID private key hoặc dispatch secret production. Ghi nhận ai được quyền xem/thay đổi secrets và thời điểm tạo; không ghi giá trị.

## 4. Kiểm tra trước migration

1. Chạy file chỉ đọc `supabase/diagnostics/20261210_push_security_preflight.sql` trên staging.
2. Lưu kết quả đầy đủ: policies, RLS flags, table grants, effective privileges, function owner/search_path/ACL, triggers, migration history, schema/sequence privileges và EXECUTE privileges.
3. Đối chiếu tên policy và schema thực tế với migration; nếu tên policy khác hoặc quyền hiện tại khác giả định, dừng để chỉnh migration, không chạy cưỡng ép.
4. Xác nhận các bảng phản ánh hiện tại không bị công khai SELECT; đây là cổng riêng tư bắt buộc.
5. Các Edge Function lấy IP từ phần tử đầu tiên của `X-Forwarded-For`, theo hướng dẫn chính thức Supabase về request IP (`Securing your API`). Nếu header thiếu hoặc rỗng, endpoint từ chối theo nguyên tắc fail-closed; không dùng `X-Real-IP` làm fallback. Khi tạo staging, vẫn phải đối chiếu header thực tế qua gateway và log request của project để xác nhận đường đi mạng đúng với tài liệu.

## 5. Thứ tự migration và deploy

Thực hiện từng bước, kiểm tra kết quả sau mỗi bước:

1. `20261210000000_web_push_tables.sql`
2. `20261211000000_feedback_push_atomic_rpc.sql`
3. `20261212000000_announcement_push_events.sql`
4. `20261213000000_web_push_worker_rpc.sql`
5. `20261214000000_push_rate_limits.sql`
6. `20261215000000_secure_rls_admin_uid.sql` — chỉ chạy sau khi preflight xác nhận đúng policy.
7. `20261216000000_feedback_resolution_push.sql`.
8. `20261216010000_feedback_idempotency.sql` — bắt buộc áp dụng trước khi deploy `feedback-create`: thêm idempotency key duy nhất và RPC 5 tham số; cùng mã yêu cầu/cùng nội dung trả lại ID cũ, cùng mã nhưng khác nội dung bị từ chối.
   Sau khi áp dụng, chạy `supabase/diagnostics/20261210_feedback_idempotency_postflight.sql`; cả bốn cột kết quả phải `true`; script tự `RAISE EXCEPTION` và dừng nếu bất kỳ điều kiện nào sai (cột UUID, unique partial index, RPC 5 tham số đúng quyền, và không còn overload 4 tham số). Chỉ deploy `feedback-create` khi đạt.
9. Deploy `push-register-citizen`, `push-register-admin`, `push-unregister-citizen`, `push-unregister-admin`, `feedback-create`; kiểm thử từng function. Chưa deploy/invoke dispatcher.
10. Chỉ sau khi gửi phản ánh end-to-end thành công, mới chạy `20261217000000_feedback_edge_only.sql` để gỡ INSERT công khai trực tiếp.
11. `20261218000000_outbox_lease_recovery.sql`
12. `20261219000000_outbox_delivery_ledger.sql`
13. `20261220000000_push_retry_after.sql` — cập nhật completion RPC để nhận thời gian chờ do provider yêu cầu.
14. `20261221000000_push_fair_chunking.sql` — thêm yield lease, lịch claim công bằng và tách failure attempts khỏi lease expirations.
15. `20261222000000_push_fair_queue_indexes.sql` — thêm index cho fair claim, expired lease recovery và pending delivery cursor.
16. `20261223000000_push_snapshot_in_database.sql` — chuyển việc chọn và ghi snapshot người nhận vào PostgreSQL; giới hạn 10.000 thiết bị được kiểm tra nguyên tử, vượt ngưỡng thì rollback toàn bộ snapshot.
17. Chạy script chỉ đọc `supabase/diagnostics/20261222_fair_queue_explain.sql` (`EXPLAIN (ANALYZE, BUFFERS)`) cho fair claim, expired lease recovery và pending delivery cursor; lưu kết quả với dữ liệu staging có quy mô gần thực tế.
18. Deploy `push-dispatch` sau khi đã áp dụng các migration version `20261218000000` đến `20261223000000` (các bước 11–16) và xác minh đầy đủ RPC/tables; chỉ gọi bằng secret staging qua scheduler/webhook thử nghiệm.

Không chạy đồng thời các migration. Xác minh schema_migrations sau mỗi lần chạy; thứ tự migration phải theo version tăng dần. Migration idempotency 20261216010000 nằm sau migration 16 và trước migration 17 để feedback-create hiện hành có RPC tương thích trước khi kiểm thử end-to-end. Nếu có lỗi, dừng, lưu lỗi và đối chiếu trạng thái database trước khi thử lại.

## 6. Kiểm thử quyền và phản ánh

- Gửi phản ánh khi chưa đăng ký push: phải thành công.
- Gửi phản ánh với device token hợp lệ: chỉ liên kết đúng subscription sở hữu token.
- Token sai, token bị thu hồi, JSON sai, body vượt giới hạn, Origin sai: phải bị từ chối an toàn.
- Anon và tài khoản authenticated không phải admin không được đọc danh sách phản ánh.
- Chỉ UID admin đã duyệt được đọc/xử lý phản ánh.
- JWT giả, JWT hết hạn, JWT user khác phải bị từ chối ở hai function admin.
- Đăng ký/hủy đăng ký lặp lại phải có kết quả xác định; không được chuyển subscription giữa citizen/admin âm thầm.

## 7. Kiểm thử CORS

Từ app staging HTTPS:
- OPTIONS từ đúng origin phải trả CORS cho đúng origin.
- POST từ đúng origin phải đi qua.
- Origin khác và request thiếu Origin phải bị từ chối.
- Không được có `Access-Control-Allow-Origin: *`.
- Không coi CORS là biện pháp thay thế JWT, device token, rate limit hoặc RLS.

## 8. Kiểm thử phục hồi hàng đợi

Sau khi deploy dispatcher trên staging:


**Cách lấy lease hiện hành:** dispatcher claim từng event ngay trước khi xử lý, tối đa 20 event trong một invocation. Không claim trước một lô 20 lease rồi mới xử lý tuần tự; cách cũ có thể làm lease của các event chờ hết hạn. Trong staging cần đo thời gian thực tế của một event nhiều thiết bị, thời gian invocation và độ trễ hàng đợi trước khi quyết định lịch gọi worker.

**Cơ chế fairness và database-side snapshot đã có trên nhánh, CI run 437 đã đạt, nhưng chưa được staging nghiệm thu:** dispatcher giới hạn 25 recipient hoặc 45 giây mỗi lát, tối đa 90 giây mỗi invocation; mọi yêu cầu Supabase dùng fetch timeout 8 giây; lỗi mạng/timeout có kết quả không chắc chắn được yield hoặc chờ lease recovery thay vì tính thành lỗi gửi; yield lease có fencing, chuyển event vừa yield về cuối hàng đợi và không tiêu hao failure attempts. Migration 21 tách số lần lỗi thực tế khỏi số lần lease hết hạn; migration 22 thêm ba index cho queue/ledger; migration 23 chuyển snapshot người nhận vào PostgreSQL và giới hạn 10.000 thiết bị theo cách nguyên tử. CI run 437 xác nhận 15 migration, idempotency postflight fail-closed, bài kiểm thử PostgreSQL, static validators, kiểm tra bảo mật sáu Edge Function, Retry-After, provider/lease fault injection và Deno type-check; fixture 3.003 recipient cùng EXPLAIN nhỏ không phải benchmark dữ liệu thật. Staging vẫn phải xác minh worker runtime, scheduler cadence, độ trễ thực tế và provider response.

1. Tạo event thử nghiệm và xác nhận event được claim kèm lease token.
2. Chạy hai worker cạnh tranh; chỉ worker sở hữu lease hiện tại được ghi ledger/complete.
3. Làm worker dừng giữa chừng; sau lease hết hạn, worker khác phải claim lại được.
4. Mô phỏng 12 lease hết hạn do worker crash; event phải dead-letter và không nhầm với bộ đếm delivery failure. Test riêng 12 lần complete thất bại.
5. Event dead-letter không tự chạy lại; chỉ requeue sau khi điều tra và ghi lý do hợp lệ 10–500 ký tự.
6. Mô phỏng một phần thiết bị nhận thành công, một phần lỗi: lần chạy sau chỉ xử lý recipient còn pending.
7. Tạo một event lớn và ít nhất hai event nhỏ; xác nhận mỗi lát của event lớn yield lease, hai event nhỏ được xử lý trước khi event lớn resume, và `attempts` không tăng do yield. Nếu không còn event khác sẵn sàng, worker phải tiếp tục resume event đã yield trong cùng invocation.
8. Dừng worker giữa một lát; sau lease hết hạn, worker khác phải tiếp tục từ delivery còn pending, không ghi được ledger bằng lease token cũ; `lease_expirations` tăng đúng một lần.
9. Mô phỏng endpoint push trả 404/410: subscription phải bị vô hiệu hóa và delivery thành expired; nếu thao tác vô hiệu hóa thất bại, event phải còn retryable.
10. Mô phỏng HTTP 429 với `Retry-After: 120`: event phải được lên lịch không sớm hơn 120 giây (và không ngắn hơn exponential backoff); subscription vẫn active. Test thêm `Retry-After` dạng HTTP-date.
11. Mô phỏng HTTP 500/503 và timeout provider: event phải retry theo exponential backoff; subscription vẫn active; mỗi request provider phải bị giới hạn thời gian chờ 10 giây.
12. Chạy báo cáo chỉ đọc `supabase/diagnostics/20261219_outbox_runtime_audit.sql`. Hai kiểm tra consistency phải trả về 0 hàng.
13. Xác nhận không có nội dung phản ánh, tên người gửi, số điện thoại hoặc secrets trong payload/log.
14. Chạy kiểm thử đồng thời 20 phiên gửi phản ánh độc lập; mỗi phản ánh phải có đúng một event `feedback_created` trong outbox. Đồng thời xác nhận worker thứ hai không lấy được event đang bị khóa hoặc còn lease hợp lệ. Chạy thêm 20 yêu cầu đồng thời trên cùng một khóa rate-limit thử nghiệm; với giới hạn 5, phải có đúng 5 yêu cầu được cho phép.
15. Đối chiếu các chỉ số trong runtime audit:
   - `open_events`, `ready_unlocked_events`, `backoff_events`, `actively_leased_events` và tuổi event chờ lâu nhất.
   - `pending_deliveries`, `pending_after_retry`, `pending_older_than_15m`, tuổi delivery pending lâu nhất và nhóm lỗi provider.
   - p50/p95/p99 thời gian hoàn tất ledger của các event đã xử lý. Đây là thời gian quan sát trong database, không phải xác nhận provider đã hiển thị push trên thiết bị.
16. Ghi lại thời điểm lấy mẫu, số event/recipient, lịch gọi worker và cấu hình staging để so sánh các lần chạy. Điều tra ngay khi có dead-letter, delivery pending kéo dài, queue age tăng liên tục hoặc retry/provider error tăng bất thường. Chưa đặt ngưỡng SLA cuối cùng cho tới khi đo staging và thống nhất mục tiêu vận hành.

Lưu ý: hệ thống hiện theo semantics at-least-once. Nếu provider nhận push nhưng worker chết trước khi ghi delivery thành công, một thiết bị có thể nhận trùng. Không tuyên bố exactly-once.

## 9. Kiểm thử thiết bị thật

Chỉ sau khi các bước staging backend đạt yêu cầu:

- Dùng iPhone đã cài app từ Add to Home Screen, mở app từ biểu tượng màn hình chính.
- Dùng VAPID staging public key và bật quyền thông báo bằng thao tác người dùng chủ động.
- Kiểm tra đăng ký, gửi phản ánh, nhận thông báo quản trị, trả lời/đánh dấu đã xử lý, thông báo tin mới.
- Kiểm tra foreground, background, khóa màn hình, chạm thông báo để mở đúng khu vực.
- Kiểm tra tắt thông báo, hủy đăng ký, đăng ký lại và khôi phục sau khi mở lại app.
- Kiểm tra một thiết bị không bị gán đồng thời citizen/admin ngoài thiết kế hiện tại.

## 10. Cổng cho phép mở tính năng

Chỉ đề xuất mở `PUSH_CLIENT_ENABLED` khi:
- [ ] CI xanh.
- [ ] Preflight/RLS và kiểm thử quyền đạt.
- [ ] Secrets staging đúng, không lộ.
- [ ] CORS và IP gateway được xác minh.
- [ ] 5 function phía client chạy đúng end-to-end.
- [ ] Dispatcher, scheduler, retry, lease, dead-letter và recovery đạt.
- [ ] iPhone thật nhận và mở thông báo đúng.
- [ ] Có log/giám sát và người chịu trách nhiệm vận hành.

Qua staging không tự động đồng nghĩa được triển khai production. Cần một quyết định phê duyệt riêng trước khi bật cờ, deploy production hoặc thay đổi `main`.


Tài liệu tham chiếu: https://supabase.com/docs/guides/api/securing-your-api (mục Request information; Supabase chỉ định phần tử đầu tiên của `X-Forwarded-For` là client IP).
