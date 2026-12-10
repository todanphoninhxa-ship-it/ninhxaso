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

- [ ] Xác minh trên staging header `X-Forwarded-For` thực tế qua gateway. Code hiện lấy phần tử đầu tiên theo hướng dẫn chính thức Supabase, từ chối nếu header thiếu/rỗng và không dùng `X-Real-IP` làm fallback. Chỉ coi rate limit theo IP là đạt sau khi đối chiếu request thực tế trên project staging.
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

GitHub Actions run 437, commit `84ffbbd685840fd3c1e8eb98af0e6df768d02112`, đã thành công toàn bộ: 15 migration trên PostgreSQL fixture, migration idempotency postflight với assertion fail-closed, integration tests, static validators, fail-closed client/CORS, dispatcher, sáu Edge Function security invariants, Retry-After, provider/lease fault injection và Deno type-check. Đây vẫn là CI; không xác nhận live Supabase staging, gateway headers, secrets, JWT thực hoặc push provider.


## Rủi ro vận hành cần kiểm chứng ở staging

- Dispatcher xử lý theo lát tối đa 25 recipient hoặc 45 giây, giới hạn invocation 90 giây. Khi còn delivery pending, worker yield lease bằng token hiện hành; worker khác không thể ghi ledger bằng token cũ. Claim sắp xếp theo `coalesce(last_yielded_at, created_at)` để event lớn nhường lượt cho event khác; khi queue không còn event khác sẵn sàng, các event đã yield tiếp tục được resume round-robin trong cùng invocation.
- `attempts` chỉ đếm lần xử lý/gửi thất bại; `lease_expirations` đếm riêng worker crash/lease hết hạn. Yield có chủ đích không tăng hai bộ đếm. Mười hai lần thất bại hoặc mười hai lease hết hạn độc lập đưa event vào dead-letter; requeue lưu và reset cả hai bộ đếm.
- CI run 336 đã thành công: 13 PostgreSQL migrations/integration, 3.003 recipient qua lát 25 thiết bị, fairness/yield fencing, ba queue/cursor index được xác nhận bằng EXPLAIN ANALYZE trên fixture, ACL/security validators và Deno type-check. Đây vẫn là fixture mô phỏng; staging phải đo thời gian xử lý, invocation, queue age và kiểm chứng provider thật.
- Dispatcher gửi từng thiết bị tuần tự. Không đổi sang `Promise.all` không giới hạn. Chỉ xem xét concurrency có giới hạn, backpressure và timeout sau khi đo runtime staging.
- Recipient snapshot đã chuyển sang RPC DB-side `nx_snapshot_push_recipients_from_db`; Edge Function không gom toàn bộ ID thiết bị trong RAM. Giới hạn 10.000 được áp dụng nguyên tử trong transaction; vượt ngưỡng thì rollback toàn bộ snapshot, không cắt cụt danh sách. Staging vẫn phải đo thời gian transaction và memory peak.
