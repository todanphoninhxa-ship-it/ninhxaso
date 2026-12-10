# NINH XÁ SỐ V1 — Đánh giá khả năng mở rộng 3.000–5.000 nhân khẩu

Ngày rà soát: 10/12/2026  
Nhánh: `feature/audit-push-notifications-2026-12-10`  
Trạng thái: **Đánh giá kỹ thuật sơ bộ — chưa phải xác nhận đạt tải**  
CI mới nhất: run 437 thành công trên commit `84ffbbd`; xác nhận 15 migration, idempotency postflight fail-closed và toàn bộ bộ kiểm thử mã nguồn/PostgreSQL fixture, không phải kiểm thử tải Supabase thật.

## 1. Kết luận điều hành

- Quy mô tổng cộng 3.000–5.000 nhân khẩu tự nó không phải tải dữ liệu lớn đối với PostgreSQL/Supabase nếu schema, chỉ mục, truy vấn và phân trang được thiết kế đúng.
- Không thể suy ra 5.000 nhân khẩu = 5.000 người dùng đồng thời. Phải đo riêng số tài khoản, số thiết bị đăng ký push, số phiên đồng thời, lưu lượng đọc/ghi và đỉnh gửi phản ánh/thông báo.
- Bộ gửi push hiện có outbox, phân trang 500, lease, retry và delivery ledger. Fan-out tuần tự từng thiết bị, chia lát tối đa 25 recipient/45 giây, invocation tối đa 90 giây; vẫn có nhiều round-trip tới database cho từng thiết bị. Chưa có kiểm thử tải Supabase thật.
- Quan trọng hơn: nhánh hiện tại có dấu hiệu được thiết kế cho **một TDP / một đơn vị quản trị** (UID quản trị cố định; chưa có bằng chứng tenant_id xuyên suốt dữ liệu và chính sách RLS). Không được triển khai cho nhiều TDP độc lập chỉ bằng cách tăng giới hạn người nhận. Cần hoàn thiện mô hình đa TDP và kiểm thử cách ly dữ liệu trước.
- Giới hạn snapshot người nhận hiện tại là 10.000 subscription/sự kiện. RPC `nx_snapshot_push_recipients_from_db` tạo snapshot trực tiếp trong PostgreSQL, không truyền mảng UUID/danh sách endpoint qua Edge Function. Đây là giới hạn kỹ thuật, không phải cam kết hiệu năng; cần đo thời gian transaction và dung lượng ledger ở staging.

## 2. Phân biệt các chỉ số tải

Báo cáo vận hành phải theo dõi riêng:
1. Tổng nhân khẩu được phục vụ.
2. Tài khoản đã đăng ký và tài khoản hoạt động trong 30 ngày.
3. Số thiết bị push đang hoạt động.
4. Số người dùng đồng thời và số request/giây ở giờ cao điểm.
5. Số phản ánh tạo mới/phút và số thao tác quản trị/phút.
6. Số thông báo được phát hành/giờ, số người nhận/sự kiện, thời gian hoàn tất fan-out.
7. Kích thước bảng, độ trễ truy vấn, tỷ lệ lỗi API, độ sâu hàng đợi và tuổi của job chờ lâu nhất.

Không dùng tổng nhân khẩu làm đại diện cho concurrency hoặc số thiết bị.

- Migration 22 bổ sung expression index cho lịch claim công bằng, partial index cho lease hết hạn và partial index `(event_id, id)` cho delivery pending cursor. CI run 336 đã áp dụng migration và EXPLAIN ANALYZE trên fixture cho thấy fair claim dùng `push_outbox_fair_claim_idx`, expired lease dùng `push_outbox_expired_lease_idx`, pending cursor dùng `push_outbox_deliveries_pending_cursor_idx`; đây chưa phải benchmark với dữ liệu thật. Hiệu quả thực tế vẫn phải đo bằng script chỉ đọc `supabase/diagnostics/20261222_fair_queue_explain.sql` (`EXPLAIN (ANALYZE, BUFFERS)`) trên staging.

## 3. Quan sát mã hiện tại

### Đã có
- Push event được đưa vào outbox thay vì gửi đồng bộ trong thao tác nghiệp vụ.
- RPC claim hỗ trợ tối đa 50 job/lần, nhưng dispatcher chủ động claim từng event (`p_limit = 1`) ngay trước khi xử lý; mỗi invocation xử lý tối đa 20 lượt claim và bị chặn thêm bởi ngân sách thời gian 90 giây.
- Subscription và delivery ledger đọc theo trang 500.
- Lease token, lease renewal, retry/backoff và dead-letter.
- Recipient snapshot bất biến được tạo trong PostgreSQL; ledger lưu trạng thái từng thiết bị.
- CI mô phỏng PostgreSQL kiểm tra nhiều worker, lease fencing, retry và hơn 3.000 người nhận (3.003 thiết bị giả lập trong bài stress test); kiểm thử đồng thời 20 giao dịch tạo phản ánh, xác nhận mỗi phản ánh có đúng một event outbox; và 20 yêu cầu rate-limit cạnh tranh cùng một khóa với đúng 5 yêu cầu được phép. Đây chỉ là kiểm thử database/ledger, không phải kiểm thử gửi push qua mạng.
- Payload push không chứa nội dung riêng tư của phản ánh.

### Điểm nghẽn / việc cần xác minh
- Dispatcher vẫn gửi tuần tự từng thiết bị, nhưng đã được chia lát: tối đa 25 recipient hoặc 45 giây/event/lát; invocation tối đa 90 giây. Khi còn recipient, worker yield lease có fencing, lưu trạng thái trong delivery ledger và chuyển sang event khác; nếu không còn event khác sẵn sàng, nó resume event đã yield lâu nhất ngay trong invocation hiện tại. Trang 500 chỉ là giới hạn truy vấn; giới hạn lát 25/45 giây mới giới hạn công việc mỗi lần giữ lease. Thay đổi đã được CI run 336 xác nhận và được kiểm tra lại trong suite CI run 381 trên PostgreSQL mô phỏng; chưa được staging hoặc push provider thật xác nhận.
- Đã bỏ bước gom toàn bộ subscription/UUID vào RAM. PostgreSQL insert snapshot theo event type và áp dụng trần 10.000 trong cùng giao dịch; Edge Function chỉ đọc tối đa 500 delivery rows và tối đa 500 subscription rows mỗi trang. Cần đo memory peak, thời gian snapshot transaction, truy vấn cursor và dung lượng ledger trên staging. Mọi yêu cầu Supabase qua client đều dùng fetch timeout 8 giây. Nếu timeout hoặc lỗi mạng khiến không rõ transaction đã commit hay chưa, dispatcher phân loại là kết quả không chắc chắn, yield lease (hoặc để lease recovery xử lý nếu không yield được) thay vì tính thành một lần gửi thất bại; các RPC ghi/claim cũng chịu timeout nhưng được xử lý theo nguyên tắc an toàn này. Cần xác minh hành vi thực tế trên Supabase staging.
- Worker giữ tối đa 90 giây cho một invocation, thấp hơn request idle timeout 150 giây của Supabase Edge Functions. Wall-clock tối đa theo plan có thể khác, nhưng không dùng giới hạn 400 giây làm ngân sách vận hành. Migration mới tách `attempts` (lỗi xử lý/gửi) khỏi `lease_expirations` (worker crash); yield có chủ đích không tiêu hao failure budget. Các con số 25 recipient/45 giây/90 giây là giới hạn an toàn ban đầu, phải đo staging trước khi chốt.
- Chưa có giới hạn concurrency gửi push được cấu hình/đo kiểm; không được chuyển sang Promise.all không giới hạn. Nếu tối ưu, phải dùng concurrency pool có giới hạn và backpressure.
- Đã bổ sung completion RPC nhận `Retry-After` tối đa 30 ngày; dispatcher đọc `Retry-After` ở HTTP 429, dừng gửi tiếp event ngay khi gặp 429 và đặt timeout 10 giây cho từng request provider. HTTP 5xx và timeout vẫn dùng exponential backoff, không vô hiệu hóa subscription. Chưa xác minh runtime compatibility/headers của `web-push` trên Supabase Edge Runtime thật.
- Chưa có metric/alert vận hành đầy đủ cho queue depth, oldest pending age, delivery latency, provider 429/5xx, retry rate và dead-letter rate.
- Mỗi TDP cần có phạm vi dữ liệu riêng. UID quản trị cố định trong code và schema hiện tại không phải mô hình đa TDP. Phải thiết kế tenant/organization ID, vai trò quản trị theo TDP, RLS và recipient targeting theo tenant trước khi triển khai liên TDP.
- Chưa xác minh kế hoạch retention/archival cho feedback, audit, outbox, delivery ledger và log khi sử dụng lâu dài.

## 4. Nguyên tắc kiến trúc cần đạt

1. **Tenant isolation:** mọi bản ghi thuộc một TDP phải có định danh tenant rõ ràng; mọi truy vấn, RPC, Edge Function và policy phải giới hạn theo tenant. Kiểm thử chéo TDP phải chứng minh TDP A không đọc, sửa, xuất hoặc gửi thông báo tới dữ liệu TDP B.
2. **Asynchronous first:** tác vụ gửi thông báo, tổng hợp báo cáo và xử lý nền không chạy đồng bộ trong request giao diện.
3. **Bounded concurrency:** hiện vẫn gửi tuần tự; có giới hạn lát và thời gian, backpressure, retry theo loại lỗi và tôn trọng 429/Retry-After. Chỉ xem xét pool song song sau khi đo quota provider.
4. **Chunked fan-out:** xử lý danh sách người nhận theo cursor/lô; tránh tạo mảng lớn và request/transaction khổng lồ. Snapshot phải có tính bất biến và phục hồi được.
5. **Fair scheduling:** đã bổ sung ưu tiên event chưa yield và round-robin theo `last_yielded_at`; CI kiểm tra hai event nhỏ được xử lý trước khi event lớn tiếp tục. Staging vẫn phải đo độ trễ thực tế.
6. **Idempotency & audit:** ghi nhận trạng thái từng recipient; thao tác retry không tạo mất dữ liệu hoặc gửi lặp không kiểm soát; mọi can thiệp thủ công phải có audit.
7. **Database hygiene:** index theo tenant + trạng thái + thời gian/ID; phân trang keyset; giới hạn truy vấn; tránh tải toàn bộ bảng; có chính sách lưu trữ dữ liệu lịch sử.
8. **Privacy by default:** không đưa nội dung phản ánh, danh tính hoặc số điện thoại vào payload push; không để tenant này thấy thông tin tenant khác.

## 5. Ma trận kiểm thử tải đề xuất

Đây là **mức kiểm thử đề xuất**, chưa phải kết quả đã đạt và cần được chốt trước staging:

| Kịch bản | Quy mô kiểm thử | Mục tiêu |
|---|---:|---|
| Dữ liệu nền | 3.000–5.000 nhân khẩu của TDP Ninh Xá | Kiểm tra truy vấn, phân trang và dữ liệu tăng trưởng |
| Người dùng hoạt động | 1.000 phiên giả lập theo đợt | Đo API latency, lỗi và tài nguyên |
| Đỉnh truy cập | 250–500 request đồng thời có kiểm soát | Tìm điểm nghẽn, không mặc định là năng lực cam kết |
| Gửi thông báo | 5.000 thiết bị đăng ký giả lập | Đo fan-out, queue drain, retry và thời gian hoàn tất |
| Phản ánh | 50–100 lượt gửi/phút trong đợt kiểm thử | Kiểm tra ghi đồng thời, chống spam và không mất bản ghi |
| Tải hỗn hợp | Đọc tin + gửi phản ánh + quản trị + push cùng lúc | Đảm bảo tác vụ nền không làm treo luồng người dùng |
| Sự cố | Provider 429/500, timeout, worker crash, DB chậm | Kiểm tra backoff, lease recovery, dead-letter |
| Phân quyền | Tài khoản quản trị và người dân trong TDP Ninh Xá | Không vượt quyền, không lộ dữ liệu quản trị |

Các con số concurrency ở bảng là kịch bản thử tải để tìm giới hạn, không phải cam kết 250–500 người đồng thời. Chỉ công bố năng lực sau khi có số liệu staging, cấu hình Supabase cụ thể và biên an toàn.

## 6. Tiêu chí nghiệm thu đề xuất

Cần đo p50/p95/p99, throughput, error rate, queue age và thời gian hoàn tất thông báo. Các ngưỡng mục tiêu cần thống nhất theo trải nghiệm thực tế và gói hạ tầng trước khi chạy test; không tự đặt số liệu giả định rồi tuyên bố đạt.

Tối thiểu phải chứng minh:
- Không mất phản ánh hoặc thông báo khi có tải đồng thời.
- Không truy cập chéo tenant.
- Không có truy vấn không phân trang trên các tập dữ liệu lớn.
- Queue có thể tự hồi phục sau worker crash.
- Push 429/5xx được retry có backoff; endpoint hết hạn được vô hiệu hóa.
- Một đợt fan-out lớn không làm API gửi phản ánh và đọc nội dung công khai vượt ngưỡng độ trễ đã thống nhất.
- Có cảnh báo khi queue backlog tăng, job quá hạn hoặc dead-letter xuất hiện.

## 7. Trình tự công việc

1. Hoàn tất audit mô hình tenant trên toàn bộ bảng nghiệp vụ, RLS, RPC và Edge Functions.
2. Chốt phạm vi: một TDP độc lập hay nền tảng nhiều TDP. Nếu nhiều TDP, thiết kế tenant isolation trước khi mở rộng.
3. Tối ưu dispatcher: chia fan-out theo lát công việc có giới hạn, nhả/nhận lease không tăng số lần lỗi giả, ưu tiên fairness giữa các event, bounded concurrency sau khi đo provider quota, và metrics.
4. Bổ sung chỉ mục/truy vấn dựa trên EXPLAIN ANALYZE ở staging.
5. Dựng staging riêng; áp dụng migration theo checklist; cấu hình secrets và scheduler.
6. Chạy test tải theo ma trận; lưu lại cấu hình, dữ liệu, kết quả p95/p99 và lỗi.
7. Chỉ sau khi đạt nghiệm thu mới đề xuất bật push hoặc triển khai production.

## 8. Tài liệu kỹ thuật tham chiếu

- Supabase Edge Functions limits: https://supabase.com/docs/guides/functions/limits — request idle timeout, wall-clock, memory và CPU limits.
- Web Push Protocol RFC 8030, mục 8.4: https://www.rfc-editor.org/rfc/rfc8030.html#section-8.4 — push service có thể trả HTTP 429 và SHOULD gửi `Retry-After` để chỉ thời gian chờ.
- `web-push` API: https://www.npmjs.com/package/web-push — error response expose `statusCode` và `headers`; request options có `timeout`.

## 9. Giới hạn bằng chứng hiện tại

Tài liệu và mã đã được rà soát trên feature branch. CI PostgreSQL fixture và Deno type-check không đại diện cho Supabase staging thật. Chưa có migration staging, chưa có Edge Function runtime, chưa có push provider thật, chưa có test tải thực tế. Production branch vẫn phải giữ nguyên cho tới khi có phê duyệt triển khai riêng.
