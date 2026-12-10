# NINH XÁ SỐ V1 — Rà soát bảo mật 6 Edge Functions

Ngày rà soát: 10/12/2026  
Phạm vi: feature branch `feature/audit-push-notifications-2026-12-10`  
Trạng thái: rà soát mã nguồn tĩnh; chưa phải kiểm thử runtime trên Supabase.

## Kết luận

- Đã rà soát đủ 6 handler và cấu hình gateway trong `supabase/config.toml`.
- Không thấy endpoint nào cho phép trình duyệt gửi trực tiếp service-role key; service-role key chỉ được đọc từ Edge Function secrets.
- Hai endpoint quản trị xác thực Bearer JWT bằng `auth.getUser()` và đối chiếu UID quản trị cố định ở phía máy chủ.
- Dispatcher không dựa vào JWT trình duyệt; bắt buộc secret máy chủ có độ dài tối thiểu 32 ký tự và so sánh digest theo cách tránh so sánh chuỗi thông thường.
- Năm endpoint có giao diện trình duyệt kiểm tra Origin chính xác, không dùng wildcard CORS.
- Đây là đánh giá tĩnh. Chưa xác minh gateway, RLS thực tế, secrets, JWT thật, push provider hoặc Supabase Edge Runtime.

## Ma trận 6 Edge Functions

| Function | Quyền truy cập | Kiểm tra chính | Kết quả rà soát tĩnh |
|---|---|---|---|
| `push-register-citizen` | Công khai, người dân tự nguyện đăng ký | POST/Origin, giới hạn body 16 KiB, JSON/object, VAPID public key, HTTPS + allow-list push host, key bounds, rate limit; token thiết bị ngẫu nhiên, DB chỉ lưu SHA-256 | Đạt các lớp kiểm tra trong mã; còn phụ thuộc xác minh IP gateway và unique constraint/runtime |
| `push-register-admin` | Chỉ UID quản trị đã duyệt | Bearer JWT; `auth.getUser()`; so khớp UID; kiểm tra Origin, payload, VAPID, push host và rate limit | Đạt kiểm tra UID ở server; bắt buộc test JWT giả, hết hạn, tài khoản khác |
| `feedback-create` | Công khai gửi phản ánh | POST/Origin, body 16 KiB, giới hạn loại/tên/nội dung, token format, rate limit, gọi atomic RPC | Đạt kiểm tra đầu vào tĩnh; phải kiểm thử RPC, quyền INSERT/SELECT và luồng không đăng ký push |
| `push-unregister-citizen` | Người giữ token thiết bị | POST/Origin, body tối đa 4 KiB, token 64 hex, rate limit; chỉ cập nhật audience citizen theo hash token | Đạt kiểm tra sở hữu bằng token; cần thử token giả, token cũ và gọi lặp |
| `push-unregister-admin` | Chỉ UID quản trị đã duyệt | Bearer JWT, `auth.getUser()`, UID cố định, UUID subscription, cập nhật đồng thời ID + audience + admin UID | Đạt kiểm tra UID và ràng buộc hàng cập nhật; cần test JWT tài khoản khác và ID thuộc citizen |
| `push-dispatch` | Scheduler/webhook máy chủ | POST, secret tối thiểu 32 ký tự, so sánh digest, secrets VAPID/service-role, claim lease, recipient snapshot, delivery ledger | Kiểm tra truy cập tĩnh đạt; phải kiểm thử secret sai/thiếu, runtime, timeout, provider 404/410, retry và dead-letter |

## Các điểm phải giữ nguyên

1. `verify_jwt = false` cho cả sáu function là cấu hình có chủ ý hiện tại. Vì vậy không được bỏ các kiểm tra bên trong handler:
   - Hai function admin tự xác minh JWT và UID.
   - Dispatcher tự xác minh secret máy chủ.
   - Endpoint công khai phải giữ Origin, validation và rate limit.
2. Không đưa service-role key, VAPID private key, dispatch secret hoặc rate-limit salt vào mã nguồn, HTML, log hay trình duyệt.
3. Không đưa nội dung phản ánh, tên người gửi, số điện thoại hoặc dữ liệu riêng tư vào push payload.
4. Không bật `PUSH_CLIENT_ENABLED` hoặc điền VAPID public key vào client trước khi qua đủ cổng staging.

## Các cổng chưa được xác nhận

- [ ] Xác minh Supabase gateway cung cấp IP thật trong `X-Forwarded-For` / `X-Real-IP`; hiện code lấy giá trị cuối XFF. Nếu không chứng minh được caller không thể giả mạo giá trị này, không coi rate limit theo IP là bảo vệ production.
- [ ] Xác minh RLS, grants, function owner, search_path và EXECUTE ACL bằng preflight SQL trên staging.
- [ ] Kiểm tra anon không SELECT được feedback, push subscriptions, feedback links, outbox, rate limits và delivery ledger.
- [ ] Kiểm tra JWT admin hợp lệ, JWT tài khoản khác, JWT giả/hết hạn và anon.
- [ ] Kiểm tra Origin staging được phép; Origin không được phép và request thiếu Origin bị từ chối.
- [ ] Kiểm tra iPhone Safari push endpoint nằm trong allow-list thực tế.
- [ ] Xác minh `web-push` hoạt động trên Supabase Edge Runtime.
- [ ] Xác minh scheduler chỉ gọi dispatcher với secret máy chủ; không để secret trong client.
- [ ] Kiểm tra log không ghi token thiết bị, IP thô, nội dung phản ánh hoặc secrets.

## Lưu ý về rate limit và CORS

Các handler dùng `NX_ALLOWED_ORIGIN` với fallback production origin. Staging phải đặt biến này thành origin HTTPS chính xác của app staging, không có dấu gạch chéo cuối. Không dùng `*`. Các handler công khai từ chối Origin khác. CORS không thay thế xác thực hoặc RLS.

Rate limit sử dụng HMAC-SHA256 với `NX_RATE_LIMIT_SALT` tối thiểu 32 ký tự. Việc hash IP không làm cho nguồn IP tự động đáng tin cậy; phải xác minh hành vi proxy của Supabase trước khi bật production.

## Phạm vi kiểm thử đã có

CI run `48435604867` tại commit `7c620fa22949101d34173dc0f04313cddaf9ac81` đã thành công với static SQL checks, PostgreSQL fixture migrations/integration tests và Deno type-check. CI không xác nhận live Supabase staging, gateway headers, secrets, JWT thực hoặc push provider.


## Rủi ro vận hành cần kiểm chứng ở staging

- Dispatcher hiện claim tối đa 20 event trong một lần gọi, nhưng xử lý từng event tuần tự. Lease 15 phút bắt đầu từ lúc claim; các event ở cuối batch có thể hết lease trong khi event đầu đang gửi nhiều thiết bị. Lease token ngăn worker cũ ghi đè trạng thái sau khi bị worker khác claim lại, nên đây là rủi ro lãng phí lượt thử/đẩy event sang dead-letter sớm hơn dự kiến, không phải bằng chứng worker cũ có thể hoàn tất event đã mất quyền.
- Trước khi production, đo thời gian xử lý event lớn và thời gian chờ của các event cùng batch. Nếu thời gian có thể tiến gần lease 15 phút, cần chuyển sang claim theo lô nhỏ hơn hoặc claim từng event ngay trước khi xử lý; không tăng lease một cách tùy tiện.
- Dispatcher gửi từng thiết bị tuần tự. Không đổi sang `Promise.all` không giới hạn. Chỉ xem xét concurrency có giới hạn, backpressure và timeout sau khi đo runtime staging.
- Recipient snapshot đang gom ID thiết bị trong bộ nhớ và RPC giới hạn tối đa 10.000 ID. Với giai đoạn một TDP, phải đo số thiết bị push thực tế; nếu vượt ngưỡng, cần thiết kế snapshot theo trang/transaction trước khi mở rộng, không cắt cụt danh sách.
