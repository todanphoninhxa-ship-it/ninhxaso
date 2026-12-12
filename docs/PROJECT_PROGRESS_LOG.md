# SỔ THEO DÕI CÔNG VIỆC — NINH XÁ SỐ V1

Cập nhật: 10/12/2026 (bổ sung trạng thái triển khai Staging cuối ngày)
Nhánh: `feature/audit-push-notifications-2026-12-10`  
Commit đã kiểm tra gần nhất: `3e848d1159c7192c25c15a422f0dbc89255be505` (GitHub Actions run 411 success).  
Nguyên tắc: chỉ đánh dấu **ĐÃ HOÀN THÀNH – ĐẠT** khi có bằng chứng kiểm tra tương ứng. Kiểm thử CI không được diễn giải thành nghiệm thu staging hoặc production.

## 1. ĐÃ HOÀN THÀNH – ĐẠT TRONG PHẠM VI CI / MÃ NGUỒN

| Mã | Hạng mục | Bằng chứng | Phạm vi kết luận |
|---|---|---|---|
| NX-PUSH-001 | Bộ kiểm tra CI cho NINH XÁ SỐ V1 | GitHub Actions run 397, ID `48462942596`, commit `dcc34c8`, conclusion `success` | Tất cả 18 bước của job validate đều hoàn tất thành công. |
| NX-PUSH-002 | Kiểm tra JavaScript ứng dụng inline | Run 397, step “Check inline application JavaScript” success | Kiểm tra tĩnh/CI, không thay thế kiểm thử giao diện trên thiết bị. |
| NX-PUSH-003 | Kiểm tra tĩnh SQL migration và cấu hình fail-closed/CORS | Run 397: các step SQL migrations, Web Push client, Edge Function CORS đều success | Xác nhận các invariant trong mã nguồn được kiểm tra. |
| NX-PUSH-004 | Chạy bộ 15 migration và integration SQL trên PostgreSQL CI | Run 397, step “Execute Web Push migrations against PostgreSQL” success | PostgreSQL CI fixture; không phải Supabase staging/production. |
| NX-PUSH-005 | Kiểm tra dispatcher, lease/fairness và giới hạn fan-out | Run 397, step “Validate lease-safe push dispatcher” success | Validator mã nguồn; chưa đo tải trên hạ tầng thật. |
| NX-PUSH-006 | Kiểm tra 6 Edge Function security invariants | Run 397, step “Validate six Edge Function security invariants” success | Kiểm tra tĩnh; chưa xác minh JWT/RLS/gateway trên Supabase thật. |
| NX-PUSH-007 | Deno type-check cho Supabase Edge Functions | Run 397, step “Type-check Supabase Edge Functions” success | Xác nhận kiểu biên dịch; chưa chứng minh runtime provider tương thích. |
| NX-PUSH-008 | Bổ sung xử lý kết quả DB không xác định do lỗi mạng/timeout | Commit `a1d05dd`; validator dispatcher và Deno type-check ở run 387 đạt | Lỗi transport có thể xảy ra sau commit được coi là ambiguous; tránh tăng failure budget sai và dựa vào lease recovery. |
| NX-PUSH-009 | Bảo toàn nguyên nhân lỗi qua các lớp bọc lỗi DB | Commit `a1d05dd`; static validator run 387 đạt | Giúp nhận diện lỗi mạng/timeout ở lớp xử lý ngoài. |
| NX-PUSH-010 | Bổ sung test giới hạn snapshot 10.001 recipient và dọn fixture | Integration SQL test chạy trong run 397 thành công | Kiểm tra từ chối vượt giới hạn 10.000, không ghi snapshot/delivery một phần trong PostgreSQL CI fixture. |
| NX-PUSH-011 | Cập nhật tài liệu staging, checklist triển khai và scale readiness | Commit trên feature branch; nội dung được rà soát cùng runbook | Tài liệu đã phản ánh migration 23, giới hạn snapshot và timeout DB; không đồng nghĩa đã triển khai. |

## 2. ĐANG CÓ – CHƯA ĐỦ BẰNG CHỨNG NGHIỆM THU THỰC TẾ

| Mã | Hạng mục | Trạng thái / điều kiện còn thiếu |
|---|---|---|
| NX-STAGE-001 | Áp dụng migration lên Supabase staging | Chưa thực hiện; cần project staging, backup và preflight. Bộ migration hiện có 15 file; migration idempotency đã được sắp đúng thứ tự thành `20261216010000`, trước migration 17. |
| NX-STAGE-002 | Kiểm tra RLS, grants, owner, search_path và ACL trên staging | Chưa xác minh trên project thật. |
| NX-STAGE-003 | Kiểm chứng X-Forwarded-For và chống giả mạo IP | Chưa kiểm tra qua Supabase gateway staging. |
| NX-STAGE-004 | Deploy và kiểm thử 6 Edge Functions trên staging | Chưa deploy; chưa xác minh runtime thực tế. |
| NX-STAGE-005 | Cấu hình VAPID, dispatch secret, rate-limit salt và origin | Chưa cấu hình secrets; không đưa secrets vào repository/chat. |
| NX-STAGE-006 | Cấu hình scheduler gọi dispatcher | Chưa cấu hình. |
| NX-STAGE-007 | Push thực tế đến Android/iOS PWA | Chưa thử; iOS cần cài ứng dụng lên Home Screen và người dùng cấp quyền. |
| NX-STAGE-008 | Kiểm thử tải gần 3.000–5.000 người dân | Chưa chạy trên hạ tầng staging; không suy diễn số người dân thành số phiên đồng thời. |
| NX-STAGE-009 | Quan sát queue latency, memory, retry, dead-letter và log | Chưa có số đo runtime thật. |

## 3. CÁC KHÓA AN TOÀN ĐANG ĐƯỢC GIỮ

- Mọi thay đổi hiện tại chỉ ở nhánh feature; `main` chưa được merge hoặc deploy.
- `PUSH_CLIENT_ENABLED = false`; VAPID public key chưa cấu hình; không kích hoạt đăng ký/gửi push cho người dân.
- Không áp dụng migration, deploy Edge Functions, tạo scheduler hoặc sửa secrets trên production.
- Không ghi mục staging/production là đạt chỉ dựa vào CI.

## 4. NGUYÊN TẮC CẬP NHẬT SỔ

1. Sau mỗi hạng mục hoàn tất, ghi ngay mã mục, kết quả, commit/run hoặc bằng chứng tương ứng.
2. Phân biệt rõ: **Đã thiết kế**, **Đã triển khai trên nhánh**, **CI đạt**, **Staging đạt**, **Production đạt**.
3. Nếu phát hiện lỗi hồi quy, chuyển mục liên quan về trạng thái cần khắc phục; không giữ nhãn đạt sai.
4. Chỉ kết luận sẵn sàng vận hành khi các cổng staging bắt buộc đã được kiểm chứng.

## 5. KIỂM TRA TIẾN ĐỘ MỚI NHẤT — 10/12/2026

- GitHub Actions run 387 (ID `48459810508`) trên commit `5eaa05c0fbfc7def62b0c7cfa7e4cfdbfa211147` đã **success**; toàn bộ 27 bước job validate hoàn tất thành công, gồm 14 migration trên PostgreSQL CI, integration tests, dispatcher validators, 6 Edge Function security invariants và Deno type-check.
- Run 383–386 bị hủy khi các commit kế tiếp thay thế; không xem các lượt hủy là lỗi kiểm thử.
- Đối chiếu branch với `main`: ahead 468, behind 0. Không merge/deploy production.
- Rà soát lại các luồng lease/yield/resume, retry, snapshot 10.000 recipient, xử lý DB ambiguous, kiểm tra endpoint và log: trong phạm vi mã nguồn đã đọc, chưa xác định được lỗi code mới cần sửa. Đây không phải tuyên bố không còn lỗi.
- Việc chưa hoàn tất vẫn là toàn bộ NX-STAGE-001 đến NX-STAGE-009 ở mục 2; các mục này là cổng xác minh staging/runtime, không được tự động coi là lỗi code đã khắc phục.


## 6. PHÁT HIỆN VÀ KHẮC PHỤC TRONG VÒNG RÀ SOÁT TIẾP THEO

- Phát hiện thiếu sót trong tài liệu kiểm tra staging chỉ đọc `supabase/diagnostics/20261210_push_security_preflight.sql`: danh sách hàm đặc quyền chưa bao gồm `nx_snapshot_push_recipients_from_db` và `nx_yield_push_outbox`; danh sách migration lịch sử mới dừng ở migration 19, bỏ sót migration 20–23.
- Đã sửa trên feature branch tại commit `4dcdda74e05c9cf615d8dd405f175387b811674c`: bổ sung hai RPC mới và các migration 20–23 vào các truy vấn preflight. Script vẫn chỉ SELECT, không thay đổi schema hoặc dữ liệu.
- Trạng thái: **Đã sửa trên nhánh – chờ CI mới**. Chưa chạy script trên Supabase staging; chưa đánh dấu staging đạt.
- CI run 388 tại commit `b7ca800426fbc37024ff0773dbbf2a831deb81a8` đã success toàn bộ 27 bước. Run 388 diễn ra trước bản sửa preflight ở commit `4dcdda74`, vì vậy không dùng run 388 làm bằng chứng kiểm tra commit mới.


## 7. KIỂM SOÁT GỬI PHẢN ÁNH TRÙNG VÀ PHỤC HỒI KHI MẤT KẾT NỐI

- Phát hiện từ đối chiếu `index.html`, Edge Function `feedback-create` và RPC PostgreSQL: khi người dân bấm gửi nhiều lần hoặc máy chủ đã lưu nhưng phản hồi mạng bị mất, lần gửi lại có thể tạo thêm phản ánh và thêm sự kiện thông báo. Trước thay đổi, RPC chưa có idempotency key.
- Đã bổ sung migration `20261216010000_feedback_idempotency.sql`: thêm `feedbacks.idempotency_key` và unique partial index; thay RPC bằng phiên bản nhận mã yêu cầu; cùng mã + cùng nội dung trả lại ID cũ, không tạo phản ánh/outbox mới; cùng mã nhưng nội dung khác bị từ chối. Hàm cũ 4 tham số được loại bỏ để tránh PostgREST gọi nhầm overload cũ.
- Đã cập nhật Edge Function kiểm tra UUID và truyền mã yêu cầu; giao diện tạo và lưu mã + fingerprint (không lưu nội dung phản ánh), dùng lại mã khi kết quả lần trước không xác định, chặn bấm đồng thời. Lỗi tải lại danh sách sau khi server xác nhận không còn bị báo nhầm là gửi thất bại.
- Đã bổ sung integration test lặp lại cùng request ID, kiểm tra đúng một phản ánh và một outbox event; bổ sung test cạnh tranh 20 yêu cầu đồng thời dùng chung một request ID trong `scripts/tests/push-concurrency.sh`.
- GitHub Actions run 395, ID `48462617900`, commit `487a3638e48d3420649d0318fc1a03d655e09f90`: **success**. PostgreSQL migration/integration tests, effective RLS/ACL regression, concurrency script, static validators, Edge Function security checks và Deno type-check đều thành công. Đây là CI PostgreSQL fixture, không phải Supabase staging.
- Các run 391–394 có thất bại trong quá trình hoàn thiện test harness: lần lượt là chữ ký hàm cũ trong ACL test, biểu thức regex validator, assertion regex không khớp và khai báo biến validator trùng. Đã sửa; run 395 là lần kiểm tra đầy đủ sau các sửa đổi và đạt.
- Đã thay cache version Service Worker từ `ninhxaso-v1.4` sang `ninhxaso-v1.5` để khi triển khai bản giao diện mới, trình duyệt cũ nhận bản HTML có request ID bắt buộc. Thay đổi này cần kiểm thử cập nhật PWA trên thiết bị thật ở staging.
- Trạng thái mục NX-PUSH-012: **Đã triển khai trên feature branch + CI đạt**; chưa áp dụng migration 24 lên Supabase; chưa deploy Edge Function; chưa kiểm thử thiết bị thật.
- CI run 397, ID `48462942596`, commit `dcc34c87ca1b00ecff26162f23d7d8173456f6a6`, đã kiểm tra lại toàn bộ feature branch sau cập nhật tài liệu và Service Worker cache v1.5: **success**, đủ 18 bước.
- CI run 398, ID `48463224254`, commit `876b7c3ae388dac73bef5c64f7c8f15ea298b2fd`, tiếp tục đạt toàn bộ 18 bước sau khi hợp nhất sổ ghi chép; không có lỗi mới.
- Đối chiếu mới nhất với `main` tại thời điểm run 399: ahead 480, behind 0; không merge/deploy production.

### Việc tiếp theo sau mục idempotency

1. Hoàn tất rà soát quyền truy cập và bảo vệ dữ liệu (RLS/grants/JWT, X-Forwarded-For, CORS và log) ở mức mã nguồn; các kiểm tra phụ thuộc Gateway phải chờ staging.
2. Sau đó kiểm thử phục hồi end-to-end: phản ánh có phản hồi mạng bị mất, gửi lại cùng mã; worker timeout/khởi động lại; lease hết hạn; gửi tiếp từ ledger mà không mất hoặc gửi trùng thông báo.
3. Chỉ khi các kiểm thử trên đạt mới chuyển sang đo tải và độ trễ với quy mô thiết bị thực tế.

## 8. RÀ SOÁT QUYỀN TRUY CẬP VÀ BẢO VỆ DỮ LIỆU — VÒNG MÃ NGUỒN

- Đã rà soát các migration nền và bảo mật, 6 Edge Functions, dispatcher, Service Worker và các kiểm thử SQL liên quan.
- Kết quả trong phạm vi mã nguồn: bảng push riêng tư bật RLS và thu hồi quyền anon/authenticated; RPC đặc quyền kiểm tra service_role, SECURITY DEFINER và search_path rỗng; quyền quản trị gắn với UID cố định ở Edge Function/RLS; người dân không đọc trực tiếp danh sách phản ánh; thao tác hủy đăng ký công dân yêu cầu token thiết bị và chỉ lưu hash; admin JWT được xác thực bằng getUser.
- Kiểm tra origin/CORS theo origin chính xác; giới hạn endpoint push theo host HTTPS được cho phép; log dispatcher chỉ ghi số liệu tổng hợp, không ghi endpoint hoặc khóa thiết bị; payload thông báo phản ánh dùng nội dung chung, không gửi nội dung phản ánh riêng tư. Thông báo công khai chỉ đưa tiêu đề thông báo đã công khai.
- Bằng chứng CI: run 397, 398, 399 và 401 đều đạt các bước kiểm tra 6 Edge Function security invariants, effective RLS/ACL regression trong PostgreSQL integration, static CORS và Deno type-check. Run 401 (ID `48464013583`) trên commit `006ca41` thành công toàn bộ 18 bước.
- **Chưa kết luận bảo mật runtime đạt:** X-Forwarded-For vẫn cần xác minh qua Supabase Gateway thật để biết client có thể giả mạo phần tử đầu hay không; JWT, RLS/grants trên project staging, secrets và hành vi trình duyệt phải được kiểm tra trong staging.
- Kết luận vòng mã nguồn: chưa phát hiện lỗi quyền truy cập mới có đủ bằng chứng để sửa ngay; các kiểm tra phụ thuộc gateway/staging tiếp tục ở NX-STAGE-002 đến NX-STAGE-005.
- Ngữ nghĩa gửi push cần hiểu là **at-least-once**, không thể cam kết exactly-once ở phía nhà cung cấp: nếu provider đã nhận nhưng phản hồi bị mất trước khi ledger ghi nhận, recipient còn pending có thể được gửi lại. Dispatcher dùng tag ổn định theo event và Service Worker đặt `renotify: false` để hạn chế thông báo hiển thị/báo lại trùng; hiệu quả cuối cùng phải kiểm tra trên thiết bị thật.

### Việc tiếp theo được xác định

**NX-STAGE-001/002/003 — Mở cổng staging an toàn:** xác nhận một Supabase staging riêng, chạy script preflight chỉ đọc để kiểm tra RLS/grants/ACL trước khi áp dụng schema; sau đó mới áp dụng đủ 15 migration trên staging và xác minh X-Forwarded-For qua gateway thật. Không dùng production làm môi trường thử nghiệm.



## 9. KIỂM THỬ PHỤC HỒI SAU KHI WORKER MẤT PHẢN HỒI — NX-PUSH-013

- Đã bổ sung kiểm thử SQL resume_after_committed_delivery_test trong scripts/tests/push-migrations-integration.sql.
- Kịch bản: worker đầu tạo recipient snapshot và ghi một dòng delivery là delivered; sau đó mô phỏng worker mất phản hồi/dừng bằng cách làm lease hết hạn; worker mới nhận lease token khác.
- Kiểm thử xác nhận dòng đã delivered không quay lại pending, worker mới chỉ xử lý các dòng còn pending, toàn bộ snapshot hoàn tất rồi outbox event mới được đánh dấu thành công.
- GitHub Actions run 401, ID 48464013583, commit 006ca41c52a71b41c6872413248a28ec2c8397da: success, đủ 18 bước; PostgreSQL migrations/integration, concurrency, static validators, 6 Edge Function security checks và Deno type-check đều đạt.
- Sau khi cập nhật sổ, run 402 bị hủy do commit ghi nhận tiếp theo thay thế; không phải lỗi kiểm thử. GitHub Actions run 403, ID 48464317808, commit fcb133c99c79e31c06adca8f9430968a369d93c5: success, đủ 18 bước; xác nhận lại toàn bộ trạng thái nhánh có kiểm thử phục hồi mới và sổ công việc cập nhật.
- Phạm vi bằng chứng: PostgreSQL CI fixture. Đây là mô phỏng trường hợp ledger đã commit nhưng worker không nhận được phản hồi; chưa phải push provider thật hoặc kiểm thử Supabase staging.
- Ngữ nghĩa gửi: hệ thống vẫn là at-least-once đối với tình huống provider đã nhận push nhưng DB chưa ghi nhận trạng thái thành công. Không thể tuyên bố exactly-once với provider bên ngoài khi không có cơ chế idempotency phía provider. Tag thông báo ổn định giúp nền tảng có thể thay thế thông báo cùng sự kiện trên thiết bị, nhưng không bảo đảm mọi trình duyệt/OS đều khử trùng lặp.
- Đã bổ sung kiểm tra tĩnh trong `scripts/validate-push-dispatch.mjs`: giữ tag ổn định theo `feedback_id`/`announcement_id` cho mỗi event và bắt buộc Service Worker dùng `renotify: false`. Dispatcher có chú thích rõ ràng rằng provider acceptance và DB ledger không thể commit nguyên tử; timeout sau khi provider nhận có thể gây retry.
- GitHub Actions run 405 (ID `48464596835`), commit `cd3dde3b70756b066d916baa3023094f2ddb3bf6`: **success**, đủ 18 bước; SQL recovery test, stable-tag validator, dispatcher, 6 security invariants và Deno type-check đều đạt.
- Trạng thái NX-PUSH-013: **CI mô phỏng ledger recovery + kiểm tra ổn định notification tag đạt**; phần provider thật vẫn chờ staging.
- Đã bổ sung guard trong scripts/validate-push-dispatch.mjs để kiểm tra tag ổn định theo từng loại sự kiện (feedback, announcement) và Service Worker giữ renotify=false; nhờ đó CI phát hiện hồi quy làm tag phụ thuộc lần retry hoặc bật thông báo lặp.
- GitHub Actions run 405, ID 48464596835, commit cd3dde3b70756b066d916baa3023094f2ddb3bf6: success, đủ 18 bước; kiểm tra SQL/integration, dispatcher, CORS, 6 Edge Function security invariants và Deno type-check đều đạt. Run 402 và 404 bị hủy khi commit mới hơn thay thế; không phải lỗi kiểm thử.

### Việc tiếp theo sau NX-PUSH-013

1. Mở Supabase staging riêng; chạy preflight chỉ đọc trước migration và xác minh RLS/grants/ACL.
2. Áp dụng 15 migration, deploy Edge Functions và cấu hình secrets trên staging sau khi rà soát; xác minh X-Forwarded-For qua gateway.
3. Kiểm thử provider thật, mất phản hồi có kiểm soát, worker restart, lease recovery và notification tag trên Android/iOS.
4. Sau khi các cổng trên đạt mới đo tải thực tế và độ trễ; tuyệt đối không merge/deploy production nếu chưa có phê duyệt riêng.


## 10. KIỂM TRA TAG THÔNG BÁO ỔN ĐỊNH KHI RETRY — NX-PUSH-014

- Đã đối chiếu dispatcher và Service Worker: tag mặc định theo outbox event; các nhánh phản ánh dùng feedback ID/event type; thông báo công khai dùng announcement ID. Cùng một sự kiện giữ cùng tag qua các lần retry, không dùng delivery ID/attempt number làm tag.
- Service Worker giới hạn tag tối đa 100 ký tự và đặt renotify:false. Đây là cơ chế giảm hiển thị/báo lại trùng, không phải bảo đảm khử trùng lặp trên mọi browser/OS.
- Đã bổ sung static validator kiểm tra ba dạng tag nghiệp vụ và renotify:false trong scripts/validate-push-dispatch.mjs.
- GitHub Actions run 405, ID 48464596835, commit cd3dde3b70756b066d916baa3023094f2ddb3bf6: success. Xác nhận validator mới cùng toàn bộ workflow hiện hành.
- Trạng thái NX-PUSH-014: kiểm tra tĩnh + CI đạt; hành vi thay thế notification theo tag vẫn chờ thử trên Android/iOS staging.
- Lưu ý: run 404 bị hủy khi commit kiểm tra tag mới được đẩy lên; không phải test failure. Run 405 là run hoàn tất thành công trên commit mới nhất tại thời điểm kiểm tra.

### Bước kế tiếp sau NX-PUSH-014

1. Kiểm tra đầy đủ đường đi dispatcher khi provider timeout/429/5xx ở trước và sau ledger update; xác minh trạng thái pending/delivered và failure budget không bị tính sai.
2. Đối chiếu toàn bộ notification event type với tag, URL điều hướng và payload chung; giữ nguyên nguyên tắc không đưa nội dung phản ánh riêng tư vào push.
3. Sau khi CI đạt, cập nhật sổ và chuyển sang mở cổng staging (NX-STAGE-001 trở đi) khi có project staging được xác nhận; không đụng production.


## 11. KIỂM TRA RETRY-AFTER VÀ PHÂN LOẠI LỖI PROVIDER — NX-PUSH-015

- Đã tách bộ phân tích Retry-After thành module độc lập supabase/functions/push-dispatch/retry-after.ts để có thể kiểm thử trực tiếp; dispatcher sử dụng lại module này, không còn giữ bản sao hàm.
- Đã bổ sung Deno unit tests cho delta-seconds, làm tròn số lẻ lên giây, HTTP-date trong tương lai/quá khứ, Headers object, giới hạn tối đa 30 ngày, giá trị thiếu/sai định dạng và số giây âm.
- Đã sửa trường hợp header số âm: trả null thay vì tiếp tục diễn giải chuỗi âm như HTTP-date. Backoff exponential của database vẫn là mức tối thiểu khi không có Retry-After hợp lệ.
- Đã bổ sung static guard xác nhận HTTP 404/410 mới đi vào nhánh vô hiệu hóa endpoint và ghi expired; lỗi retryable (bao gồm 429/5xx/timeout) giữ delivery pending; 429 dừng fan-out event hiện tại và chuyển Retry-After sang RPC completion.
- Bộ SQL integration hiện có kiểm tra Retry-After 120 giây không bị exponential backoff rút ngắn và kiểm tra lỗi 503 chuyển pending rồi có thể delivered ở lần thử sau. Các kiểm thử này là PostgreSQL fixture, không gọi push provider thật.
- CI run 409, ID 48465407292, thất bại tại static SQL validator vì validator cũ vẫn tìm Number()/Date.parse() trong dispatcher sau khi hàm được tách module. Đây là lỗi test harness, không phải lỗi migration hoặc runtime provider; đã sửa validator để đọc module Retry-After mới.
- CI run 410, ID 48465593346, commit 3b057ed7134d3fd9126d242cf72310da9879ae37: **success**, đủ 19 bước; static SQL checks, PostgreSQL migrations/integration, dispatcher checks, six Edge Function security invariants, Deno unit tests Retry-After và Deno type-check đều đạt.
- Trạng thái NX-PUSH-015: module parser + unit tests + static checks + CI đạt trên feature branch. Chưa kiểm thử runtime web-push với provider thật; timeout sau provider accept nhưng trước ledger commit vẫn có ngữ nghĩa at-least-once.

### Việc tiếp theo sau NX-PUSH-015

1. Đối chiếu từng event type (feedback_created, feedback_replied, feedback_resolved, announcement_published) với tag, nội dung chung và URL đích; bảo đảm không rò rỉ nội dung phản ánh riêng tư.
2. Rà soát lại nhánh DB ambiguous trước/sau ledger update và ghi rõ trường hợp provider có thể nhận push nhưng client không xác nhận được.
3. Sau khi hoàn tất vòng mã nguồn, chuyển sang NX-STAGE-001: xác nhận project Supabase staging riêng; chạy preflight chỉ đọc; chỉ áp dụng migration sau khi preflight và backup được xác nhận. Không dùng production làm môi trường thử.


## 12. ĐỐI CHIẾU PHẠM VI KIỂM THỬ PUSH PROVIDER / DELIVERY LEDGER — NX-PUSH-016 (RÀ SOÁT, CHƯA SỬA CODE)

- Đã đối chiếu trực tiếp các kiểm thử hiện có trong `scripts/tests/push-migrations-integration.sql`, migration delivery ledger/fair chunking, dispatcher và các mục NX-PUSH-013 đến NX-PUSH-015 trong sổ. Mục đích là tránh tạo lại các bài kiểm thử đã có.
- **Đã có – không làm lại:** `resume_after_committed_delivery_test` (NX-PUSH-013) mô phỏng ledger đã commit `delivered` nhưng worker mất phản hồi/dừng; worker thay thế giữ nguyên dòng terminal và chỉ tiếp tục các dòng pending. Phạm vi PostgreSQL CI fixture.
- **Đã có – không làm lại:** `lease_ledger_test` xác nhận worker dùng lease token cũ không thể ghi delivery hoặc hoàn tất event sau khi lease hết hạn/được worker mới nhận; `final_attempt_lease_expiry_test` kiểm tra lease expiration thứ 12 được dead-letter độc lập với số lần gửi thất bại.
- **Đã có – không làm lại:** `large_fanout_test` kiểm tra recipient attempts sau mô phỏng HTTP 503 rồi delivered và xác nhận clean yield không tiêu hao event failure attempts; `retry_after_test` kiểm tra Retry-After không bị backoff rút ngắn; `dead_letter_recovery_test` kiểm tra lưu audit và requeue; NX-PUSH-015 có unit tests parser Retry-After và static guard phân loại 404/410 với lỗi retryable.
- **Giới hạn cần ghi đúng:** các kiểm thử SQL trên mô phỏng trạng thái database/ledger, không gọi Push Provider. NX-PUSH-013 không mô phỏng provider đã nhận push nhưng phản hồi provider bị mất trước khi ledger ghi `delivered`.
- **Khoảng trống còn lại:** chưa có kiểm thử dispatcher/provider adapter có kiểm soát cho trường hợp provider đã nhận push nhưng kết nối/response bị mất trước khi client xác nhận; và chưa có kiểm thử request provider còn đang chạy trong lúc lease bị worker khác thu hồi. Hai tình huống này có liên quan nhưng khác thứ tự sự kiện, cần kiểm thử ở lớp dispatcher với provider giả lập, không lặp lại SQL fixture.
- **Kết luận mã nguồn hiện tại:** đây là khoảng trống kiểm chứng, chưa phải bằng chứng xác nhận một lỗi runtime mới. Ngữ nghĩa at-least-once vẫn đúng; nếu provider đã nhận nhưng client không biết, recipient có thể được gửi lại. Không sửa để đánh dấu delivered trước khi provider xác nhận vì có nguy cơ mất thông báo.
- **Kế hoạch tiếp theo duy nhất:** thiết kế một bộ kiểm thử dispatcher fault-injection dùng provider giả lập để kiểm tra (a) accept rồi làm mất response, (b) request treo qua thời điểm lease hết hạn và worker cũ bị fencing; xác nhận số lần gửi/attempt, pending/delivered và retry. Chỉ sửa runtime nếu kiểm thử chứng minh có lỗi; nếu chỉ xác nhận khả năng gửi trùng at-least-once thì ghi nhận giới hạn và kiểm tra mitigation, không tuyên bố exactly-once.
- **Bằng chứng CI hiện tại:** GitHub Actions run 410, ID `48465593346`, commit `3b057ed7134d3fd9126d242cf72310da9879ae37`, success (19 bước); run 411, ID `48465819292`, commit `3e848d1159c7192c25c15a422f0dbc89255be505`, success. Run 411 kiểm tra lại commit cập nhật sổ; không phải bằng chứng provider thật.
- **Trạng thái NX-PUSH-016:** rà soát phạm vi test hoàn tất; chưa sửa code; khoảng trống provider/lease-in-flight được ghi nhận để xử lý một lần theo bộ fault-injection chuyên biệt.


## 12. SỬA BIỂU TƯỢNG THÔNG BÁO VÀ MỞ DEEP LINK KHI OFFLINE — NX-PUSH-016

- Phát hiện Service Worker dùng manifest.json làm icon và badge của Notification. Đây là JSON manifest, không phải tài nguyên ảnh; đã thay bằng notification-icon.svg và notification-badge.svg.
- Đã thêm hai SVG vào cache assets của Service Worker để biểu tượng vẫn sẵn có khi thiết bị offline.
- Đã tăng cache version từ ninhxaso-v1.5 lên ninhxaso-v1.6 để trình duyệt cài PWA nhận Service Worker và asset mới.
- Đã bổ sung navigation fallback: URL deep link có query string (tab=feedback, tab=news, section=admin-feedback) được phục vụ từ cached index.html khi cache không có URL có query; query vẫn giữ trên URL để app điều hướng sau khi khởi tạo.
- Đã bổ sung static guard cho ảnh notification và offline app-shell fallback; workflow có bước node --check sw.js.
- CI run 413 thất bại ở bước kiểm tra inline JavaScript do biểu thức regex trong workflow bị escape kép khi thêm bước mới; đã sửa regex về dạng chuẩn.
- GitHub Actions run 414, ID 48466370984, commit 55a0f01c70ce98d919cea2e01481cd97804e6589: **success**, đủ 20 bước, bao gồm kiểm tra inline JS, Service Worker JS, SQL/static checks, PostgreSQL integration, dispatcher, sáu Edge Function security invariants, Retry-After unit tests và Deno type-check.
- Trạng thái NX-PUSH-016: đã sửa trên feature branch + CI đạt. Hành vi notification icon/deep-link trên iOS/Android thật vẫn chờ staging; không coi CI là kiểm thử thiết bị.

### Cập nhật kế hoạch sau NX-PUSH-016

NX-PUSH-018 (đối chiếu event → người nhận → nội dung → tag → URL) đã hoàn thành và được ghi chi tiết tại mục 14. Bước tiếp theo là mở cổng staging NX-STAGE-001; không triển khai trên production.


## 13. FAULT-INJECTION PUSH PROVIDER / LEASE IN-FLIGHT — NX-PUSH-017 (HOÀN THÀNH TRONG CI)

- Đã tạo seam kiểm thử dùng chung với dispatcher tại `supabase/functions/push-dispatch/send-and-record.ts`. Dispatcher gọi helper này để giữ đúng thứ tự: provider resolve thành công trước, sau đó mới ghi ledger `delivered`. Lỗi provider đi vào nhánh xử lý retry hiện có; lỗi ghi ledger/lease được ném ra ngoài, không bị nhầm thành lỗi provider.
- Đã thêm `scripts/tests/push-delivery.test.ts` với hai fault injection:
  1. Fake provider đã chấp nhận thông báo nhưng làm mất response/kết nối bị reset: helper không ghi `delivered`, trả lỗi để dispatcher xử lý retry. Điều này giữ ngữ nghĩa at-least-once; không tuyên bố exactly-once.
  2. Provider request còn đang chờ, lease được worker B tiếp quản trước khi worker A nhận response: worker A bị fencing khi ghi ledger; worker B vẫn giữ quyền ghi. Kiểm thử helper orchestration dùng lease guard giả lập; quy tắc fencing ở database tiếp tục được kiểm tra riêng trong PostgreSQL test `lease_ledger_test`.
- Đã thêm bước Deno test vào workflow và static guard để bảo đảm dispatcher thực sự sử dụng helper; không tạo lại SQL test NX-PUSH-013 hoặc các test lease hiện có.
- Phạm vi đã kiểm chứng: fault-injection unit tests + static guard + PostgreSQL CI hiện hữu. Không gọi Push Provider thật, không kiểm thử Supabase staging, không sửa migration/production.
- Các lần chạy trung gian: run 417 thất bại ở dispatcher validator do tree commit trung gian thiếu các static checks từ commit cha; run 418 và 420 thất bại ở SQL static recipient checks do pattern kiểm tra không phù hợp cấu trúc nhánh SQL. Các kiểm tra đã được sửa/refactor trước run 421. Run 419 và 422 bị hủy bởi commit tiếp theo, không phải lỗi kiểm thử.
- GitHub Actions run 421, ID `48467599614`, commit `f55ddd850973a00ba1bf20e14b0c43796045e737`: **success**, đủ các bước PostgreSQL migrations/integration, dispatcher validator, sáu Edge Function security invariants, Retry-After tests, provider/lease fault-injection tests và Deno type-check.
- GitHub Actions run 423, ID `48467906066`, commit `aa10ec3a088bb1b5374590bea5cf80df2fdea7a5`: **success**, xác nhận bản cập nhật sổ công việc.
- GitHub Actions run 425, ID `48468292181`, commit `3dd98819d1e36fcf20d00f45113a7c49d710c4f6`: **success**, xác nhận bản sổ đã được chỉnh lý/gộp mục; toàn bộ bước CI đều đạt.
- Kết luận: NX-PUSH-017 hoàn thành trong phạm vi CI. Lease takeover trong fault injection là mô phỏng ở lớp helper; không thay thế kiểm thử Supabase staging. Khả năng provider đã nhận nhưng response mất vẫn có thể dẫn đến gửi lại; stable tag/renotify:false chỉ giảm trùng hiển thị, không bảo đảm exactly-once.

### Việc tiếp theo — NX-STAGE-001 (CHỜ KẾT NỐI STAGING)

- Chuyển sang cổng staging theo runbook: xác minh đúng project Supabase staging; chạy preflight chỉ đọc; kiểm tra migration history, grants/RLS/SECURITY DEFINER/search_path, RPC và cấu hình gateway IP trước khi cân nhắc apply migration.
- Chưa áp dụng migration, deploy Edge Function, tạo scheduler hoặc cấu hình secrets trên staging/production trong lượt này. Cần có kết nối Supabase và xác nhận đúng project staging trước khi thao tác; tuyệt đối không dùng production làm môi trường thử.


## 14. ĐỐI CHIẾU EVENT → NGƯỜI NHẬN → NỘI DUNG → TAG → URL — NX-PUSH-018

- Đã đối chiếu recipient snapshot trong migration 23 theo từng nhánh SQL: `feedback_created` chỉ gửi tới nhóm admin có UID được duyệt; `announcement_published` gửi tới citizen; `feedback_replied` và `feedback_resolved` chỉ gửi tới thiết bị citizen liên kết với phản ánh qua `feedback_push_links`.
- Đã đối chiếu dispatcher: phản ánh mới dùng câu thông báo chung; phản hồi/đã xử lý dùng nội dung chung; announcement chỉ dùng tiêu đề khi `is_published=true`. Dispatcher không đọc nội dung, author, số điện thoại hoặc email của phản ánh để tạo push payload.
- Payload gửi provider chỉ gồm title, body, URL nội bộ và tag. Tag gắn với feedback ID/event type hoặc announcement ID; không gắn attempt number/delivery ID.
- Đã đối chiếu URL: `admin-feedback` chỉ mở khu vực quản trị khi `isAdmin()`; `tab=feedback` và `tab=news` được xử lý qua `applyNotificationDeepLink` sau khi khôi phục session/đồng bộ dữ liệu. Service Worker giới hạn URL cùng origin và trong scope ứng dụng.
- Đã thêm static guards trong `scripts/validate-push-dispatch.mjs` và `scripts/validate-push-sql.mjs` để kiểm tra payload giới hạn, nội dung chung, deep link, quyền admin và từng nhánh recipient SQL.
- GitHub Actions run 421, ID `48467599614`, và run 423, ID `48467906066`: **success**, gồm static SQL/dispatcher validators, PostgreSQL integration, provider/lease fault-injection, Retry-After unit tests, sáu Edge Function security invariants và Deno type-check. Run 425, ID `48468292181`: **success**, xác nhận sổ sau chỉnh lý.
- Trạng thái NX-PUSH-018: **hoàn thành trong phạm vi mã nguồn + CI**. Chưa thay thế kiểm thử runtime trên Supabase staging và thiết bị Android/iOS; mapping recipient thực tế, hành vi deep link và quyền truy cập cần xác minh tại staging.

### Bước tiếp theo — NX-STAGE-001

Xác nhận một Supabase staging project tách biệt hoàn toàn production; xác minh quyền truy cập và backup; chạy diagnostics preflight chỉ đọc để kiểm tra RLS, grants, SECURITY DEFINER, search_path, trigger và migration history. Chỉ sau khi preflight đạt mới đề xuất áp dụng migration lên staging. Chưa có thao tác nào được thực hiện trên production.


## 15. SỬA THỨ TỰ MIGRATION IDEMPOTENCY TRƯỚC KHI DEPLOY FEEDBACK-CREATE — NX-STAGE-001A

- Phát hiện khi đối chiếu source handler `feedback-create` với staging runbook: handler hiện tại gửi `p_request_id` và gọi RPC 5 tham số, nhưng thứ tự staging cũ yêu cầu deploy/test handler trước khi chạy migration idempotency; migration cũ lại nằm sau migration 23. Đây là dependency-order defect có thể làm bước gửi phản ánh staging thất bại hoặc buộc phải dùng code cũ tạm thời.
- Đã kiểm tra migration idempotency chỉ phụ thuộc các bảng/RPC đã được tạo trước migration 17 (feedbacks, feedback_push_links, trigger/outbox từ migration 11–16). Vì vậy đã đổi version từ `20261224000000` thành `20261216010000`, đặt ngay sau migration 16 và trước migration 17; chưa có staging/production nào được áp dụng nên việc sắp lại an toàn ở nhánh.
- Đã cập nhật đồng bộ: tên migration, thứ tự migration trong CI workflow, danh sách expected migrations và đường dẫn đọc migration trong SQL validator, migration-history preflight, staging runbook, deployment checklist và sổ công việc. Run 427 phát hiện một đường dẫn đọc cũ trong validator (ENOENT); đã sửa. Kiểm tra chéo tiếp theo phát hiện một version 230 bị lặp trong danh sách preflight sau khi đổi version; đã loại bản lặp và xác nhận danh sách đủ 15 version duy nhất trước khi chốt CI. Giữ nguyên nội dung SQL migration và logic idempotency; không sửa schema/function behavior.
- Đã xác nhận integration SQL hiện có kiểm tra: cùng request ID + cùng payload trả cùng feedback ID; chỉ một feedback row và một outbox event; cùng request ID + payload khác bị SQLSTATE 22023. Workflow chạy migration theo thứ tự version tăng dần rồi chạy integration tests.
- GitHub Actions run 428, ID `48468861804`, commit `4badd17f45fffc9d42c266edc7f472842f322039`: **success**. Run 429, ID `48469044064`, commit `8c243101a3b394dac3c21156b3f2901bd511cdde`: **success**, đủ PostgreSQL migrations/integration, dispatcher validator, sáu Edge Function security checks, Retry-After, provider/lease fault injection và Deno type-check.
- Run 427 (commit `27d61d84d8c5133ceec6be9188449a97d9cb99ca`) thất bại ở static SQL validator do đường dẫn đọc migration còn tên cũ; không chạy tới migration DB. Đã sửa và run 428/429 xác nhận.
- Để tránh lặp lỗi thiếu/trùng version ở preflight, đã bổ sung static validator so sánh chính xác toàn bộ version trong truy vấn `schema_migrations` với 15 migration file, bao gồm số lượng, tính duy nhất và thứ tự tăng dần. Phần bổ sung này đang chờ CI riêng.
- Trạng thái NX-STAGE-001A: **hoàn tất sửa thứ tự trên feature branch và CI đạt**. Chưa chạy migration trên staging, chưa deploy Edge Function, không thay đổi production.
- GitHub Actions run 430, ID `48469257397`, commit `e3952f964dabfc71d5b56989c6170d81968778ff`: **success**. Static guard mới xác nhận truy vấn migration-history trong preflight phải khớp chính xác 15 file migration theo version tăng dần; toàn bộ PostgreSQL migrations/integration, dispatcher validation, sáu Edge Function security invariants, Retry-After, provider/lease fault injection và Deno type-check đều đạt.
- Run 428 (ID `48468861804`) và run 429 (ID `48469044064`) cũng **success**; run 427 là lỗi đường dẫn cũ của validator đã được sửa và được run sau xác nhận. Không còn migration version trùng/thiếu trong danh sách preflight ở source hiện tại.
- Cổng tiếp theo NX-STAGE-001 vẫn **chưa thể thực hiện từ môi trường hiện tại**: chưa có Supabase staging project được kết nối/xác định để chạy truy vấn preflight chỉ đọc. Không lấy hoặc sử dụng secret qua hội thoại; không áp dụng migration lên production.


## 16. ĐỒNG BỘ MỐC CI HIỆN HÀNH TRONG TÀI LIỆU STAGING — NX-DOC-001

- Đối chiếu 6 tài liệu vận hành và bảo mật với lịch sử CI, phát hiện một số dòng “CI mới nhất” vẫn trỏ run 381/14 migration dù nhánh hiện đã có 15 migration và run 431 đã xanh. Đây là lỗi thông tin trạng thái, không phải lỗi runtime.
- Đã cập nhật các mốc CI hiện hành trong `EDGE_FUNCTION_SECURITY_REVIEW.md`, `SCALE_READINESS_3000_5000.md`, `WEB_PUSH_DESIGN.md`, `STAGING_RUNBOOK.md` và `WEB_PUSH_DEPLOYMENT_CHECKLIST.md` theo run 431; giữ các lần chạy cũ ở vị trí lịch sử khi cần để không làm sai hồ sơ thời gian.
- Đã bỏ câu xác nhận Supabase bị lặp trong checklist. Không thay đổi code, migration SQL, cấu hình triển khai hoặc secrets.
- Run 431, ID `48469438731`, commit `b90194816b575ff7c19f82919e843ff13e6171d7`: success toàn bộ 15 migration/PostgreSQL integration, static checks, dispatcher, 6 Edge Function security checks, Retry-After, provider/lease fault injection và Deno type-check.
- Trạng thái NX-DOC-001: **hoàn tất trên feature branch và CI đạt**. Run 432, ID `48469741159`, commit `8b947fe338b5393902336c1a27af406a0006fd23`: success toàn bộ suite. Các cổng staging/runtime vẫn chưa thực hiện.


## 17. BỔ SUNG HẬU KIỂM MIGRATION IDEMPOTENCY TRƯỚC KHI DEPLOY FEEDBACK-CREATE — NX-STAGE-001B

- Rà soát sâu hơn cổng staging sau khi sắp đúng thứ tự migration: preflight hiện tại xác nhận lịch sử migration và liệt kê function/ACL, nhưng chưa có truy vấn hậu kiểm độc lập chứng minh các thành phần idempotency thực sự tồn tại sau khi migration 16.01 được áp dụng.
- Đã thêm script chỉ đọc `supabase/diagnostics/20261210_feedback_idempotency_postflight.sql`, kiểm tra bốn điều kiện: cột UUID `feedbacks.idempotency_key`; unique partial index `feedbacks_idempotency_key_uidx`; RPC đúng 5 tham số với EXECUTE chỉ dành cho service_role; overload 4 tham số cũ không còn.
- Đã thêm static guards trong `scripts/validate-push-sql.mjs` để giữ postflight read-only và ngăn bỏ sót từng điều kiện. Đã cập nhật staging runbook và deployment checklist: phải chạy postflight, cả bốn kết quả true, rồi mới deploy `feedback-create`.
- Không thay đổi migration SQL, schema, handler hoặc production; chỉ bổ sung kiểm tra hậu triển khai trên staging.


- GitHub Actions run 436, ID `48470753754`, commit `afdffe2f06d7b70cd495e3e8e9e11cbc3b7e4600`: **success**. CI đã thực thi postflight SQL với assertion fail-closed trên PostgreSQL; toàn bộ các bước còn lại cũng đạt.
- Cập nhật mốc CI hiện hành trong các tài liệu staging/security/design theo run 439; làm rõ thứ tự migration bằng version timestamp thay vì cách gọi dễ nhầm “migration 18–23”. GitHub Actions run 439, ID `48471228936`, commit `4effd5f1cf154eeb059a200314d4e17e7a2d1667`: **success** toàn bộ, bao gồm thực thi postflight fail-closed trên PostgreSQL.
- Tình trạng cuối lượt: NX-PUSH-017/018, NX-STAGE-001A/001B và NX-DOC-001 đã đạt trong phạm vi source/CI. NX-STAGE-001 đến NX-STAGE-009 vẫn chờ môi trường Supabase staging riêng, quyền kết nối, backup và nghiệm thu runtime; không được coi CI là staging, không deploy production.


## 18. ĐỒNG NHẤT KIỂM TRA UUID IDEMPOTENCY Ở CLIENT VÀ EDGE FUNCTION — NX-PUSH-019

- Rà soát luồng gửi phản ánh từ `index.html` đến `feedback-create`: Edge Function đã kiểm tra UUID theo đúng cấu trúc UUID có version/variant; client trước đó chỉ kiểm tra chuỗi 36 ký tự gồm hex và dấu gạch ngang. Nếu localStorage chứa giá trị 36 ký tự sai cấu trúc, client có thể tái sử dụng request ID đó và server từ chối lặp lại, khiến yêu cầu hợp lệ không thể tiến tiếp cho đến khi fingerprint thay đổi hoặc dữ liệu lưu cục bộ được làm mới.
- Đã thay kiểm tra lỏng ở client bằng cùng một regex UUID chặt như Edge Function; thêm static validator buộc hai nơi dùng cùng mẫu để tránh lệch chuẩn về sau.
- Không thay đổi cách tạo request ID (`crypto.randomUUID()`), fingerprint, dữ liệu lưu localStorage, RPC, migration hoặc nội dung phản ánh. Chỉ làm chặt kiểm tra dữ liệu request ID đã lưu.
- GitHub Actions run 441, ID `48471488650`, commit `560e1e01ec67fc102425c2e68f83a7cb4cb8a55f`: **success**. Kiểm tra inline JavaScript, static SQL validator (bao gồm đối chiếu regex UUID client/Edge), PostgreSQL migrations + postflight + integration/concurrency, fail-closed client checks, dispatcher, sáu Edge Function security invariants, Retry-After, provider/lease fault injection và Deno type-check đều đạt.
- Trạng thái NX-PUSH-019: **hoàn tất trên feature branch và CI đạt**. Run 443, ID `48471975116`, commit `3a98f0a1807f0592217985b26be97b8c2f12485c`: **success**, xác nhận lại toàn bộ workflow sau khi khôi phục mục ghi chép bị một lần đồng bộ tài liệu trước đó ghi đè. Không triển khai production/staging.


## 19. SUPABASE STAGING — NX-STAGE-001C (10/12/2026)

- Đã tạo project riêng `ninhxaso-staging` trong organization `ninhxaso-v1`, region `ap-southeast-1`; ref `myxzhantovuukuxqldah`. Gọi lại `get_project` xác nhận `ACTIVE_HEALTHY`, PostgreSQL 17.12. Production không bị thay đổi.
- Read-only preflight: không có migration ứng dụng, không có bảng/policy/grant/function nghiệp vụ trong schema `public`, không có Edge Function. Advisors security/performance/health hoàn tất, không có findings; đây chỉ là trạng thái database trống.
- Feature branch có 15 migration (20261210000000–20261223000000); CI run 444 (`48472157563`) success. Không đồng nghĩa staging đã triển khai.
- Cổng chặn: migration đầu tiên tham chiếu `public.feedbacks`; các migration sau phụ thuộc `announcements`, `audit_logs`, `public_info`, `tasks` và policy nền. Staging mới chưa có các bảng này; không được apply 15 migration ngay. Phải xác định baseline schema trước.
- Default privileges của owner `postgres` và `supabase_admin` trong `public` đang cấp quyền mặc định cho anon/authenticated/service_role trên table/sequence/function tương lai. Chưa có bảng ứng dụng nên chưa có quyền truy cập dữ liệu thực tế; baseline cần harden default privileges và cấp quyền tối thiểu theo object.
- Chưa chạy DDL/migration/seed, chưa deploy Edge Functions, secrets, scheduler hay push; không đọc/ghi production. Exposed schemas setting chưa xác minh qua cấu hình Dashboard.
- Trạng thái: staging tạo thành công; kiểm tra chỉ đọc ban đầu hoàn tất; chờ xác định baseline schema và hoàn thiện kế hoạch hardening trước triển khai.


## 20. TRUY NGUỒN BASELINE SCHEMA V1 — NX-STAGE-002 (10/12/2026)

- Đã tìm thấy nguồn schema nền có thẩm quyền hơn việc suy đoán: metadata catalog đọc trực tiếp từ project production `ninhxaso-v1` (project ref `pvjailftlbtmwbtkxovg`), chỉ truy vấn cấu trúc, policy, grants, trigger; không đọc nội dung phản ánh/thông tin dân cư và không ghi dữ liệu.
- Đối chiếu mã ứng dụng `index.html` xác nhận V1 hiện sử dụng đúng 5 bảng nền: `announcements`, `feedbacks`, `tasks`, `public_info`, `audit_logs`. Đã thu được tên cột, kiểu dữ liệu, nullable/default, primary key, RLS flags và owner từ catalog production; chi tiết cấu trúc đã đủ để soạn bản baseline riêng cho staging. Không sao chép dữ liệu production.
- Production hiện báo 5 bảng, tất cả bật RLS, owner `postgres`; chưa có trigger ở 5 bảng tại thời điểm truy vấn. `list_migrations` của project production trả danh sách trống, nên không có lịch sử migration đáng tin cậy để tái sử dụng.
- Phát hiện bảo mật cần giữ nguyên trong hồ sơ, không được sao chép mù quáng sang staging:
  1. Policy `Dan xem phan anh` trên `feedbacks` có `USING (true)`, cho phép SELECT công khai qua policy; cần loại bỏ trong baseline staging.
  2. Các policy quản trị production hiện chỉ kiểm tra `auth.role() = 'authenticated'`, không khóa theo UID admin cố định; không đủ để chứng minh chỉ admin được duyệt mới có quyền.
  3. `information_schema.role_table_grants` liệt kê grants rộng cho anon/authenticated trên các bảng; RLS vẫn là lớp kiểm soát nhưng baseline staging cần thu hẹp grants tối thiểu, không bê nguyên grants hiện tại.
  4. `audit_logs` policy hiện cũng chỉ xác thực role, chưa giới hạn UID.
- Preview hardening SQL trong repo đã có phương án policy theo UID admin cố định `96770e00-51d0-494e-91f9-12d2f2dd58fa`, giữ public read announcements đã publish, public read public_info, public insert feedback có giới hạn độ dài; bỏ public read feedback. Tuy nhiên đây là draft và cần kiểm thử độc lập, không tự động xem là đã nghiệm thu.
- Không thay đổi production; không đọc nội dung bảng; không chạy DDL trên staging. Bước tiếp theo: tạo migration baseline staging-only từ catalog schema đã xác minh, với policy/grants hardening; review phụ thuộc với 15 migration push hiện có; bổ sung validator/CI trước khi apply.
- Trạng thái NX-STAGE-002: **đã xác định được schema nền V1 từ catalog production và tìm ra các policy/grants cần harden**; baseline migration chưa được tạo hoặc áp dụng.


## 21. DỰNG BASELINE V1 RIÊNG CHO STAGING — NX-STAGE-003 (10/12/2026)

- Đã tạo `supabase/staging/20261209000000_v1_baseline.sql`, đặt ngoài `supabase/migrations` để tránh tự động đi vào luồng migration production. SQL dựng đúng 5 bảng nền theo catalog production đã xác minh (không sao chép dữ liệu): announcements, feedbacks, tasks, public_info, audit_logs; đúng kiểu UUID/column/default/nullability/PK đã đọc.
- Baseline có guard từ chối chạy nếu một trong năm bảng đã tồn tại; yêu cầu các role Supabase cần thiết. Bật RLS trên cả 5 bảng; giữ public SELECT cho thông báo đã công khai và public_info; khóa toàn bộ quyền quản trị theo UID đã được dự án dùng; không tạo policy đọc công khai feedback và không tạo direct INSERT policy cho feedback (luồng tạo phản ánh phải qua Edge Function).
- Quyền bảng được cấp tối thiểu theo vai trò: anon đọc thông báo/thông tin công khai và có SELECT trên feedbacks nhưng không có policy SELECT nên không đọc được hàng; authenticated có quyền thao tác nhưng RLS chỉ cho UID quản trị; service_role có quyền backend. Default privileges cho objects mới trong schema public của postgres và supabase_admin được thu hẹp đối với anon/authenticated; không sửa default privileges của các schema Supabase khác.
- Cập nhật CI: fixture không còn tự tạo schema nền giả lập; workflow chạy baseline trước 15 migration Web Push, sau đó chạy contract test kiểm tra 5 bảng, RLS, fixed-admin policies, feedback privacy, grants và default privileges. Thêm `scripts/tests/staging-baseline-contract.sql`.
- Lần CI 450 thất bại tại integration test cũ do test thực hiện SELECT feedbacks dưới role anon và nhận permission denied khi baseline không cấp SELECT. Đã điều chỉnh baseline cấp SELECT nhưng giữ nguyên không có policy SELECT cho anon, nên RLS vẫn chặn dữ liệu và API trả tập rỗng thay vì lỗi quyền bảng. Đây là sửa tương thích hành vi, không mở dữ liệu phản ánh.
- CI run 452: **success**, ID `48487248954`, commit `6e9d4090f56f2c3427c9197ac12ee4ad534b2082`. Thành công gồm baseline contract test, toàn bộ 15 migration, idempotency postflight, PostgreSQL integration/concurrency tests, các validator, Deno tests và typecheck Edge Functions.
- Giới hạn: baseline hiện mới được kiểm thử trong PostgreSQL CI fixture; **chưa áp dụng lên Supabase staging thật**. Chưa deploy Edge Functions, chưa cấu hình secrets/VAPID/scheduler, chưa thử X-Forwarded-For hay push thật. Production không bị thay đổi.
- Trạng thái NX-STAGE-003: **baseline draft đã dựng và CI xác nhận tương thích với 15 migration**; còn chờ review cuối và người dùng cho phép áp dụng lên staging thật.


## 22. TRIỂN KHAI BASELINE + 15 MIGRATION TRÊN STAGING — NX-STAGE-004 (10/12/2026)

- Người dùng đã đồng ý rõ ràng việc áp dụng baseline và 15 migration lên đúng dự án `ninhxaso-staging` (ref `myxzhantovuukuxqldah`); không áp dụng production.
- Lần áp dụng baseline đầu tiên bị Supabase từ chối tại `ALTER DEFAULT PRIVILEGES` với lỗi `permission denied to change default privileges`. Đã xác minh giao dịch thất bại không để lại bảng hoặc migration record. Chỉnh baseline bỏ thao tác thay đổi default ACL không được Supabase managed DB cho phép; vẫn giữ REVOKE/GRANT trực tiếp cho từng bảng. CI run 455 success.
- Áp dụng thành công baseline `20261209000000_v1_baseline` và đủ 15 migration Web Push từ `20261210000000` đến `20261223000000`. Staging ghi nhận 16 migration, 11 bảng public; tất cả 11 bảng bật RLS. Không có dữ liệu thử nghiệm/dữ liệu dân cư được nạp.
- Kiểm tra quyền sau triển khai phát hiện ba identity sequences của push có quyền USAGE cho anon/authenticated do default ACL Supabase. Đã sửa migration cuối `20261223000000_push_snapshot_in_database.sql` để revoke client access trên mọi sequence public, thêm assertion vào `scripts/tests/staging-baseline-contract.sql`; CI run 457 success (commit `080a536e227fbc69b3127a4b5aac07cf4de1a91f`).
- Đã áp dụng corrective staging migration `staging_20261210_revoke_client_sequence_access`; kiểm tra pg_catalog xác nhận ba sequence `push_outbox_id_seq`, `push_outbox_deliveries_id_seq`, `push_outbox_recovery_log_id_seq` đều không còn USAGE/SELECT cho anon hoặc authenticated; service_role vẫn có USAGE.
- Kiểm tra quyền bổ sung: anon không có INSERT vào feedbacks; anon SELECT feedbacks trả 0 hàng do không có policy SELECT; anon không có quyền đọc/ghi các bảng tasks, audit_logs, push tables. Tám hàm SECURITY DEFINER không có quyền EXECUTE cho PUBLIC; các RPC nghiệp vụ chỉ cấp EXECUTE cho service_role. Non-admin authenticated UID thử nghiệm không nhìn thấy hàng trong feedbacks/tasks/audit_logs. Các bảng hiện rỗng.
- Supabase Advisors không báo phát hiện bảo mật mức nghiêm trọng trong kết quả đã rà; còn cảnh báo hiệu năng: 5 policy admin nên dùng `(select auth.uid())` để tránh initplan theo từng dòng; 2 bảng announcements/public_info có nhiều permissive SELECT policies; 4 foreign key thiếu index covering. Các cảnh báo này chưa được tự ý sửa trong lượt triển khai đã duyệt.
- Giới hạn còn lại: Supabase managed DB từ chối ALTER DEFAULT PRIVILEGES, nên default ACL toàn schema chưa được thay đổi. Mọi migration tạo sequence mới trong `public` phải chủ động revoke quyền client; migration cuối hiện đã làm việc đó cho bộ push hiện tại. SQL corrective được lưu tại `supabase/staging/20261210000001_revoke_client_sequence_access.sql`.
- Chưa deploy Edge Functions (staging hiện 0 functions); chưa cấu hình secrets/VAPID, scheduler/cron; chưa chạy push thật hoặc kiểm thử qua API frontend. Chưa kiểm tra đầy đủ cấu hình exposed schemas của PostgREST. Production không bị thay đổi.
- Trạng thái NX-STAGE-004: **baseline + 15 migration đã áp dụng thành công trên staging; kiểm tra cấu trúc và quyền cơ bản đạt; còn các cảnh báo hiệu năng và các bước tích hợp Edge Functions/chạy thử cần thực hiện tiếp.**


## 23. TỐI ƯU RLS VÀ BỔ SUNG INDEX KHÓA NGOẠI — NX-STAGE-005 (10/12/2026)

- Rà soát lại trực tiếp catalog của staging ref `myxzhantovuukuxqldah` trước khi sửa; xác nhận đúng 5 policy admin gọi `auth.uid()` trực tiếp, 2 bảng `announcements`/`public_info` có policy SELECT chồng lặp đối với authenticated, và đúng 4 FK thiếu index dẫn đầu.
- Đối chiếu baseline và migration hiện hữu. Không sửa ngược các migration đã áp dụng; tạo migration mới `20261224000000_optimize_rls_and_fk_indexes.sql` để thay đổi tăng dần, không xóa dữ liệu.
- Thiết kế chính sách: `announcements` có một policy SELECT duy nhất cho anon/authenticated, cho đọc thông báo đã công khai và cho UID quản trị đọc cả bản nháp; tách quyền INSERT/UPDATE/DELETE quản trị thành policy riêng. `public_info` giữ SELECT công khai duy nhất, tách quyền INSERT/UPDATE/DELETE quản trị. Ba bảng `audit_logs`, `feedbacks`, `tasks` giữ quyền quản trị hiện hữu nhưng chuyển `auth.uid()` sang scalar SELECT.
- Bổ sung index cho `feedback_push_links.subscription_id`, `push_outbox.announcement_id`, `push_outbox.feedback_id`, `push_outbox_recovery_log.event_id`. Không xóa 9 index đang được advisor đánh dấu chưa sử dụng vì staging chưa có tải thực tế.
- Bổ sung contract test hậu migration và cập nhật workflow CI để chạy migration mới cùng test ngay sau 15 migration hiện có. CI run 460/461 phát hiện danh sách migration trong preflight chưa đồng bộ; CI run 462 phát hiện kiểm tra tĩnh mới có regex chưa đúng; đã sửa từng nguyên nhân và không bỏ qua bước kiểm thử. CI run 463 (ID `48491990870`), commit `63371da3477cd90f9b7704ffbf80d02b4533db7a`: **success**, gồm static checks, toàn bộ migration trên PostgreSQL CI, contract RLS/FK, 6 Edge Function security invariants, Deno tests và type-check.
- Sau CI thành công, đã áp dụng lên đúng staging ref `myxzhantovuukuxqldah` bằng migration `staging_20261210_optimize_rls_and_fk_indexes`, version ghi nhận `20261210070240`. Không sửa production, không xóa hoặc cập nhật dữ liệu nghiệp vụ.
- Đã chạy lại contract test read-only trên staging: không có assertion lỗi. Xác minh từng FK: cả 4 đều có index dẫn đầu hợp lệ. Supabase Advisor không còn cảnh báo performance mức warning; security warning cũng không có. Còn 13 thông tin index chưa được sử dụng; chưa xóa vì staging chưa có tải thực tế.
- Kiểm tra hành vi RLS bằng hai dòng thông báo thử trong transaction và rollback: anon thấy 1 thông báo đã công khai; authenticated không phải admin thấy 1; UID admin thấy cả 2 gồm bản nháp. Đã xác nhận các dòng thử không được lưu lại.
- Rà soát 6 Edge Functions: các kiểm tra bảo mật, type-check CI đều đạt. Bảng ánh xạ biến môi trường và trình tự cấu hình được lưu tại `supabase/staging/EDGE_FUNCTION_STAGING_CHECKLIST.md`.
- Phát hiện điểm chặn trước kiểm thử thiết bị: `index.html` ở nhánh tính năng/production vẫn trỏ tới Supabase production, `PUSH_CLIENT_ENABLED=false`, `PUSH_VAPID_PUBLIC_KEY` còn trống. Không sửa các giá trị production. Đã tạo nhánh frontend staging riêng `staging/vercel-preview-2026-12-10`, trong đó `index.html` chỉ trỏ tới Supabase staging và Push vẫn tắt.
- Sáu Edge Functions vẫn chưa deploy; secrets/VAPID và scheduler chưa cấu hình; chưa đăng ký thiết bị hoặc gửi Push thật. Production không thay đổi.
- Trạng thái NX-STAGE-005: **đã lưu mã nguồn, CI run 463 thành công, migration đã áp dụng và xác minh trên staging; phần RLS/index hoàn tất. Đang chuyển sang chuẩn bị secrets và frontend staging, chưa kích hoạt Push.**


## 24. TẠO FRONTEND STAGING RIÊNG TRÊN VERCEL — NX-STAGE-006 (10/12/2026)

- Đã tạo nhánh GitHub riêng `staging/vercel-preview-2026-12-10`, tách từ nhánh thử nghiệm `feature/audit-push-notifications-2026-12-10`. Commit frontend staging: `e5ceeac8985c46b90a265cd6d579344adfd21afe`.
- Chỉ trên nhánh staging: thay URL Supabase thành `https://myxzhantovuukuxqldah.supabase.co` và publishable key thành key public của đúng staging project. Kiểm tra tệp không còn URL/key production; không thay đổi `main` hoặc nhánh production.
- Tạo Vercel project riêng `ninhxaso-staging`, ID `prj_YXIbjFO5LjwnTdst0YMU5Diz0LX4`, trong team `tung-lam3`. Deployment ID `dpl_vwwQcNP1PmTYx2ePTDjkcXzbzxSf`, trạng thái `READY`.
- Alias ổn định: `https://ninhxaso-staging.vercel.app/`. Vercel SSO protection đang bật cho mọi deployment URL không gắn custom domain (`all_except_custom_domains)); không tạo link bypass công khai.
- Đã tải và xác minh HTTP 200 cho trang chủ, `manifest.json`, `sw.js`, `notification-icon.svg`, `notification-badge.svg`. HTML được kiểm tra dùng staging URL; `PUSH_CLIENT_ENABLED=false`, VAPID public key để trống.
- Deployment được tạo từ năm tệp frontend đã kiểm tra và tải inline lên Vercel; project chưa được liên kết Git tự động. Lần tạo deployment qua Git source bị Vercel API trả 429 do GitHub API rate limit, vì vậy không lặp yêu cầu gây thêm tải. Có thể kết nối tự động sau khi rate limit được giải quyết.
- Lưu ý phân biệt: Vercel ghi `target=production` cho deployment bên trong project độc lập có tên `ninhxaso-staging`; đây không phải project/site production NINH XÁ SỐ, không có custom domain production và đang được SSO bảo vệ. Supabase production ref `pvjailftlbtmwbtkxovg` không bị truy cập hoặc thay đổi.
- Chưa cấu hình Supabase secrets, chưa deploy 6 Edge Functions, chưa bật Push, chưa tạo scheduler/cron. `NX_ALLOWED_ORIGIN` dự kiến là origin ổn định `https://ninhxaso-staging.vercel.app` sau khi cấu hình secret ở Supabase staging.
- Trạng thái NX-STAGE-006: **frontend staging độc lập đã deploy và xác minh HTTP; chưa kiểm thử nghiệp vụ với Edge Functions vì secrets và functions chưa được cấu hình.**


## 25. KIỂM TRA CI VÀ CHUẨN HÓA HƯỚNG DẪN SECRETS — NX-STAGE-007 (10/12/2026)

- Kiểm tra lại GitHub Actions run 465 (ID `48494598528`): trạng thái **completed / success**; toàn bộ job `validate` thành công.
- Kiểm tra trực tiếp Supabase project `ninhxaso-staging` ref `myxzhantovuukuxqldah`: `ACTIVE_HEALTHY`; Edge Functions list trả về rỗng (0 functions). Chưa có function nào được deploy.
- Tra cứu tài liệu Supabase hiện hành: Edge Functions hosted có sẵn các biến chuẩn `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (cùng các biến runtime khác). Vì vậy không hướng dẫn người dùng copy/paste lại service-role/anon key nếu runtime đã cung cấp; tránh thao tác không cần thiết với credential nhạy cảm.
- Xác định 6 custom secrets cần cấu hình ở Dashboard staging: `NX_ALLOWED_ORIGIN`, `NX_RATE_LIMIT_SALT`, `NX_PUSH_DISPATCH_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Origin cố định: `https://ninhxaso-staging.vercel.app`. Salt và dispatch secret tối thiểu 32 ký tự; VAPID public/private phải cùng cặp; VAPID subject phải là mailto của địa chỉ liên hệ thật được anh xác nhận.
- Đường dẫn Dashboard: `https://supabase.com/dashboard/project/myxzhantovuukuxqldah/functions/secrets`. Connector Supabase hiện không cung cấp thao tác ghi secrets; em không giả vờ đã cấu hình và không yêu cầu anh gửi secrets qua chat.
- Không deploy Edge Functions trước khi secrets có đủ, để tránh mở endpoint chưa sẵn sàng. Không tạo cron, không gọi dispatcher, không gửi Push thật. Production không thay đổi.
- Trạng thái NX-STAGE-007: **CI 465 đạt; staging được xác nhận khỏe; đã xác định chính xác thao tác secrets còn chờ; đang chặn có chủ đích bước deploy functions cho đến khi secrets được lưu an toàn.**


## 26. XÁC NHẬN ĐỊA CHỈ LIÊN HỆ VAPID — NX-STAGE-008 (10/12/2026)

- Anh xác nhận email liên hệ chính thức dùng cho Web Push VAPID Subject: `todanphoninhxa@gmail.com`.
- Giá trị cấu hình đã chốt: `VAPID_SUBJECT=mailto:todanphoninhxa@gmail.com`.
- Cập nhật checklist Edge Functions và hồ sơ frontend staging. Email này là thông tin liên hệ VAPID, không phải credential.
- Còn chờ cấu hình các custom secrets trong Supabase Dashboard staging; đặc biệt cần tạo cặp VAPID public/private đúng chuẩn và đặt private key chỉ trong Supabase Secrets. Không gửi private key/dispatch secret/rate-limit salt qua chat.
- Chưa deploy Edge Functions, chưa bật Push, chưa tạo scheduler; production không thay đổi.
- Trạng thái NX-STAGE-008: **địa chỉ liên hệ VAPID đã được xác nhận; bước secrets vẫn đang chờ cấu hình an toàn.**


## 27. KIỂM TRA LẠI CỔNG SECRETS VÀ CI — NX-STAGE-009 (10/12/2026)

- Kiểm tra trực tiếp Supabase project staging `myxzhantovuukuxqldah`: trạng thái `ACTIVE_HEALTHY`; truy vấn danh sách Edge Functions trả về `functions=[]` (0 hàm đang triển khai).
- Kiểm tra GitHub Actions mới nhất trên feature branch: run 467, ID `48495626381`, commit `c18cf0ba0ba3f338496db9f921f2ec599a31af73`, trạng thái `completed / success`.
- Kết luận: CI và sức khỏe project đạt trong phạm vi đã kiểm tra; không được suy diễn thành Edge Functions đã triển khai hoặc Push đã kiểm thử.
- Cổng chặn còn lại: chưa có xác nhận rằng 6 custom secrets đã được lưu trong Supabase Dashboard. Connector hiện không hỗ trợ ghi/đọc giá trị secrets; không thể xác minh sự tồn tại của chúng qua công cụ đang có. Không yêu cầu hoặc ghi giá trị bí mật vào chat.
- Vì chưa xác nhận secrets, không triển khai 6 Edge Functions, không gọi endpoint dispatch, không tạo scheduler, không bật Push. Production vẫn không bị thay đổi.
- Bước tiếp theo: anh lưu đủ 6 custom secrets trực tiếp tại Dashboard staging theo checklist; chỉ cần xác nhận đã lưu, không gửi giá trị. Sau đó mới deploy và kiểm thử từng luồng trên staging.
- Trạng thái NX-STAGE-009: **CI mới nhất đạt; staging khỏe; Edge Functions vẫn 0; đang chờ hoàn tất cấu hình secrets để mở cổng triển khai.**

## NX-STAGE-010 — Deploy 6 Edge Functions lên Supabase staging
- Ngày thực hiện: 10/12/2026.
- Người quản lý xác nhận đã thay mới và lưu hai custom secrets `NX_RATE_LIMIT_SALT` và `NX_PUSH_DISPATCH_SECRET` trong Supabase staging; không thu thập hoặc ghi lại giá trị bí mật.
- Đã đọc lại checklist `supabase/staging/EDGE_FUNCTION_STAGING_CHECKLIST.md` và lấy mã nguồn trực tiếp từ nhánh `feature/audit-push-notifications-2026-12-10`.
- Đã deploy thành công 6 Edge Functions vào project staging `myxzhantovuukuxqldah`: `feedback-create`, `push-dispatch`, `push-register-admin`, `push-register-citizen`, `push-unregister-admin`, `push-unregister-citizen`.
- `push-dispatch` được deploy kèm đủ `retry-after.ts` và `send-and-record.ts`.
- Cả 6 function được cấu hình `verify_jwt=false` theo checklist và thiết kế handler hiện tại; handler tự kiểm tra origin, JWT quản trị hoặc dispatch secret theo từng endpoint.
- Đã gọi công cụ liệt kê Edge Functions sau triển khai: xác nhận đúng 6 function và cả 6 ở trạng thái `ACTIVE`.
- Chưa thực hiện kiểm thử HTTP chức năng/đăng ký thiết bị trong bước này; chưa gọi dispatcher, chưa tạo cron/scheduler, chưa gửi Push thực tế.
- Frontend staging vẫn giữ `PUSH_CLIENT_ENABLED=false`; chưa bật đăng ký Push trên giao diện.
- Production project `pvjailftlbtmwbtkxovg` không bị thay đổi.
- Trạng thái: **Đã triển khai staging; còn kiểm thử an toàn trước khi thử Push trên thiết bị thử nghiệm.**

## NX-STAGE-011 — Kiểm tra hậu triển khai và điểm chặn cấu hình frontend Push
- Ngày thực hiện: 10/12/2026.
- Xác minh project `ninhxaso-staging` ref `myxzhantovuukuxqldah` ở trạng thái `ACTIVE_HEALTHY`; danh sách Supabase xác nhận đủ 6 Edge Functions trạng thái `ACTIVE`.
- Kiểm tra read-only số bản ghi: `push_subscriptions=0`, `push_outbox=0`, `feedbacks=0`; không phát sinh dữ liệu thử hoặc thông báo.
- Truy vấn Edge logs: chưa có request nào tới đường dẫn `/functions/v1/*`; do đó chưa thể kết luận endpoint runtime đã được kiểm thử. Các request REST công khai từ frontend staging trước đó trả HTTP 200.
- Đã thử truy cập endpoint bằng công cụ đọc web nhưng host Supabase Edge Function không được công cụ đó hỗ trợ; không xem đây là kiểm thử endpoint thành công.
- Rà soát frontend staging branch `staging/vercel-preview-2026-12-10`: Supabase URL/key đang trỏ staging đúng; `PUSH_CLIENT_ENABLED=false`, `PUSH_VAPID_PUBLIC_KEY=''`.
- Cần lấy đúng giá trị **VAPID public key** từ cặp đã tạo để điền vào frontend staging và bật riêng cờ Push của bản staging. Giá trị public key không được suy ra từ secret đã lưu; private key tuyệt đối không yêu cầu/không đưa vào Git hoặc chat.
- Trạng thái: **Staging backend đã deploy; kiểm tra runtime endpoint và bật đăng ký Push staging đang chờ VAPID public key. Chưa gửi Push, chưa tạo scheduler/cron, production không thay đổi.**


## NX-STAGE-012 — Cấu hình VAPID public key trên frontend Staging (10/12/2026)

- Người dùng đã tạo một cặp VAPID mới sau khi không tìm lại được public key cũ; xác nhận đã thay cả `VAPID_PUBLIC_KEY` và `VAPID_PRIVATE_KEY` tương ứng trong Supabase Secrets của dự án staging. Private key không được đưa vào Git hoặc cuộc trò chuyện.
- Đã cập nhật riêng `index.html` trên nhánh `staging/vercel-preview-2026-12-10`: `PUSH_CLIENT_ENABLED=true`, `PUSH_VAPID_PUBLIC_KEY` được điền bằng public key mới tương ứng.
- Commit cấu hình frontend trên staging branch: `c19d1819b89e73f9dccf8e1a69e1d390ae47f6d8`. Sau đó cập nhật sổ trên staging branch tại commit `c7f55fb622427d8bc22f811d71a0bf4a214be73f`.
- Đây mới là cấu hình phía trình duyệt trong mã nguồn; chưa được triển khai lên deployment mới, chưa xác minh HTTP runtime của Edge Functions, chưa đăng ký thiết bị/subscription, chưa gửi thông báo thật, chưa chạy dispatcher hoặc scheduler/cron.
- Production không bị thay đổi.

## NX-STAGE-013 — Kiểm tra và thử triển khai frontend Staging, bị giới hạn API (10/12/2026)

- Xác nhận Vercel project riêng `ninhxaso-staging`, project ID `prj_YXIbjFO5LjwnTdst0YMU5Diz0LX4`, team ID `team_qxsWUyNBigFOJteI2YdVpHtq`; alias Staging hiện có: `https://ninhxaso-staging.vercel.app/`.
- Vercel project chưa liên kết Git tự động. Đã yêu cầu tạo deployment Preview từ GitHub branch `staging/vercel-preview-2026-12-10`, commit `c7f55fb622427d8bc22f811d71a0bf4a214be73f`.
- Nhiều lần gọi tạo deployment đều bị Vercel API từ chối với HTTP `429 rate_limited`, thông báo `GitHub API rate limit exceeded`. Đây là giới hạn API ở bước lấy nguồn GitHub; chưa có bằng chứng build đã bắt đầu hoặc có lỗi build của ứng dụng.
- Đã kiểm tra deployment theo đúng project và branch sau các lần thử; Vercel trả về `No deployment found yet`. Vì vậy chưa có deployment mới chứa cấu hình VAPID frontend; deployment cũ vẫn là bản trước đó.
- Kết luận hiện tại: frontend staging đã được commit trên GitHub nhưng **chưa deploy**. Cần đợi giới hạn API được gỡ rồi thử lại, sau đó kiểm tra trạng thái BUILDING/READY và log. Không khẳng định thời gian hết rate limit; mốc 10–30 phút chỉ là thời điểm thử lại, không phải cam kết.
- Trong lúc chờ, không cần người dùng thao tác trên máy tính; không tạo lại VAPID pair hoặc thay secrets lần nữa.
- Supabase staging vẫn ở trạng thái khỏe; sáu Edge Functions `feedback-create`, `push-dispatch`, `push-register-admin`, `push-register-citizen`, `push-unregister-admin`, `push-unregister-citizen` đã được xác nhận `ACTIVE`. Các custom secrets staging đã được người dùng xác nhận lưu trực tiếp trong Dashboard; không ghi giá trị bí mật vào sổ.
- Các số liệu read-only gần nhất: `push_subscriptions=0`, `push_outbox=0`, `feedbacks=0`. Chưa có request endpoint `/functions/v1/*` trong Edge logs tại lần kiểm tra trước; runtime endpoint vẫn chưa được nghiệm thu.
- Chưa đăng ký thiết bị, chưa gửi Push thật, chưa gọi dispatcher, chưa tạo scheduler/cron. Không được coi việc bật cờ trong source là đã bật Push trên deployment thực tế.
- Production project `pvjailftlbtmwbtkxovg`, nhánh `main` và domain production không bị thay đổi; không merge, không deploy production.
- Trạng thái: **Supabase staging database + 6 Edge Functions đã triển khai; frontend staging có commit cấu hình VAPID nhưng deployment mới bị chặn bởi HTTP 429; kiểm thử endpoint, thiết bị và Push thật còn chờ.**

### Việc tiếp theo

1. Kiểm tra lại deployment của đúng branch/project; khi API cho phép, tạo Preview deployment từ commit mới nhất.
2. Khi deployment READY, kiểm tra URL, HTML, manifest, Service Worker và xác nhận frontend đang trỏ Supabase staging với VAPID public key đúng.
3. Kiểm thử OPTIONS/preflight và các phản hồi từ chối an toàn của Edge Functions; chưa tạo subscription và chưa gửi Push.
4. Chỉ sau khi người dùng đồng ý rõ ràng mới đăng ký thiết bị thử nghiệm; chưa tạo scheduler/cron hoặc kích hoạt gửi Push thực tế.
5. Giữ nguyên ranh giới staging/production; mọi thao tác production cần phê duyệt riêng.

## NX-STAGE-014 — Triển khai frontend Staging và xác minh HTTP (10/12/2026)

- Lần tạo deployment bằng Git source từ commit `c7f55fb622427d8bc22f811d71a0bf4a214be73f` không còn bị HTTP 429; Vercel chấp nhận tạo deployment nhưng kết thúc `ERROR` với `git_info_fail`. Kiểm tra project cho thấy Vercel project chưa có liên kết Git repository (repo=null); đây là lỗi lấy metadata/nguồn Git, không phải lỗi biên dịch ứng dụng.
- Đã kiểm tra repo GitHub công khai và lấy đúng 5 tệp frontend tại commit staging nói trên: `index.html`, `manifest.json`, `sw.js`, `notification-icon.svg`, `notification-badge.svg`. Không đưa mã nguồn Edge Functions, migration, tài liệu hoặc secrets vào deployment frontend.
- Đã xác minh trước khi deploy: HTML trỏ đúng Supabase staging `myxzhantovuukuxqldah`; Supabase key trong HTML khớp với publishable key đang hoạt động của project staging; `PUSH_CLIENT_ENABLED=true`; VAPID public key đã được cấu hình. Không in/ghi lại giá trị khóa vào sổ.
- Khắc phục đường triển khai bằng cách tạo deployment từ 5 tệp frontend inline, giữ nguyên nội dung của commit staging; không sửa mã nguồn hoặc nhánh Git. Deployment ID `dpl_CMLQJuk6uih8Eu8EHNjMC7MPbVzG`, trạng thái cuối cùng `READY`, target `staging`.
- Đã gán alias ổn định `https://ninhxaso-staging.vercel.app/` sang deployment mới; alias trước đó trỏ về deployment cũ. Việc gán alias chỉ tác động domain staging, không tác động production.
- Xác minh HTTP qua Vercel: trang chủ trả 200 và đúng title; HTML qua alias ổn định trỏ Supabase staging, Push flag true; `manifest.json`, `sw.js`, `notification-icon.svg`, `notification-badge.svg` đều trả 200 với content-type phù hợp. Service Worker có handler push.
- Phạm vi đạt: **frontend Staging đã deploy READY và các tài nguyên tĩnh đã xác minh HTTP 200**. Chưa kiểm thử đầy đủ tương tác trình duyệt/iPhone, chưa xác minh runtime Edge Function, chưa đăng ký thiết bị/subscription, chưa gửi Push thật, chưa gọi dispatcher và chưa tạo scheduler/cron.
- Không thay đổi khóa Supabase trong lần triển khai này; không thay đổi Supabase production, không merge nhánh `main`, không deploy production.

### Việc tiếp theo sau NX-STAGE-014

1. Kiểm tra endpoint Edge Functions theo hướng an toàn (OPTIONS/preflight và các yêu cầu thiếu/không hợp lệ để xác nhận phản hồi từ chối); chưa dùng dispatch secret hợp lệ.
2. Kiểm tra cấu hình frontend qua domain staging ổn định và hành vi đăng nhập/đọc dữ liệu staging; không ghi dữ liệu thử vào production.
3. Chỉ đăng ký thiết bị thử nghiệm sau khi người dùng đồng ý rõ ràng; chưa gửi Push thật, chưa chạy dispatcher hoặc tạo scheduler/cron.

## NX-STAGE-015 — Rà soát an toàn 6 Edge Functions sau deploy frontend (10/12/2026)

- Xác nhận lại Supabase staging project `myxzhantovuukuxqldah` ở trạng thái `ACTIVE_HEALTHY`.
- Liệt kê Edge Functions: đủ 6 hàm `feedback-create`, `push-dispatch`, `push-register-admin`, `push-register-citizen`, `push-unregister-admin`, `push-unregister-citizen`; tất cả trạng thái `ACTIVE`, version 3, `verify_jwt=false`. Việc `verify_jwt=false` là cấu hình đã có từ trước; mỗi handler phải tự kiểm tra quyền theo thiết kế.
- Đọc mã nguồn đang deploy của cả 6 hàm. Rà soát các cổng chính: origin allowlist và method cho các endpoint có CORS; yêu cầu Bearer token + xác minh user UID quản trị ở luồng admin; device token hash ở luồng citizen unregister; VAPID public key match và kiểm tra host HTTPS cho luồng citizen register; dispatch secret kiểm tra constant-time trước mọi thao tác claim outbox; giới hạn kích thước body và rate limit ở các luồng tương ứng.
- Truy vấn SQL chỉ đọc sau rà soát: `push_subscriptions=0`, `push_outbox=0`, `feedbacks=0`. Không có subscription, outbox hoặc phản ánh thử phát sinh.
- Truy vấn unified Edge logs không tìm thấy log function invocation phù hợp tại thời điểm kiểm tra; chưa có bằng chứng endpoint đã nhận request.
- Đã thử mở trực tiếp cả 6 endpoint qua công cụ web, nhưng host Supabase Edge Functions không được công cụ này hỗ trợ. Bộ công cụ connector hiện có không cung cấp thao tác HTTP invoke với method/headers/body tùy chỉnh; do đó **chưa thực hiện được OPTIONS/POST negative tests qua Supabase Gateway**. Không diễn giải việc đọc source hoặc status ACTIVE thành runtime test.
- Không gọi `push-dispatch`, không gửi body hợp lệ tới register/unregister/feedback, không tạo subscription, không kích hoạt Push, không tạo scheduler/cron.
- Production không bị thay đổi; không merge `main`, không deploy production.
- Trạng thái: **Rà soát mã nguồn 6 Edge Functions đạt trong phạm vi đọc; staging project khỏe và dữ liệu thử vẫn bằng 0; runtime HTTP/CORS/auth negative tests còn CHỜ công cụ HTTP có method/headers hoặc kiểm thử từ trình duyệt/PowerShell.**

## NX-STAGE-016 — Kiểm thử HTTP an toàn các Edge Functions và xác minh VAPID public key (10/12/2026)

- Thực hiện kiểm thử trực tiếp qua PowerShell/curl.exe tới Supabase staging project `myxzhantovuukuxqldah`, với Origin `https://ninhxaso-staging.vercel.app`.
- Cả 5 endpoint dành cho trình duyệt đều trả OPTIONS HTTP 200 và CORS allow-origin đúng:
  - `feedback-create`
  - `push-register-admin`
  - `push-register-citizen`
  - `push-unregister-admin`
  - `push-unregister-citizen`
- `push-dispatch` trả OPTIONS HTTP 405 Method not allowed. Đây là hành vi đúng theo thiết kế server-to-server, không phải endpoint trình duyệt; không bật CORS cho dispatcher.
- `push-dispatch` POST không có dispatch secret trả HTTP 401 Unauthorized: xác nhận request thiếu secret bị chặn.
- `push-register-admin` POST thiếu JWT trả HTTP 401 Authentication required: xác nhận endpoint admin yêu cầu xác thực.
- `push-register-citizen` là endpoint tự đăng ký công dân và theo thiết kế không yêu cầu JWT. POST body rỗng/missing applicationServerKey trả HTTP 400; sau đó POST JSON hợp lệ có trường `applicationServerKey` đúng với public key đang cấu hình trên frontend staging trả HTTP 400 `Invalid subscription` vì cố ý không gửi subscription.
- Kết quả `Invalid subscription` xác nhận JSON đã được phân tích và phép so sánh public VAPID key giữa frontend request và `VAPID_PUBLIC_KEY` của Edge Function đã vượt qua. Đây chỉ là xác nhận public key khớp; không chứng minh private VAPID key tương ứng hoặc provider Push hoạt động.
- Lần thử đầu gửi JSON trực tiếp bằng PowerShell/curl gặp `Invalid JSON`; chuyển sang ghi JSON UTF-8 không BOM vào tệp tạm và gửi bằng `--data-binary` thì nhận được kết quả `Invalid subscription` như mong đợi.
- Theo thứ tự xử lý trong mã nguồn `push-register-citizen`, request thiếu subscription bị dừng trước rate-limit và trước mọi truy vấn/ghi bảng `push_subscriptions`; do đó phép thử này không tạo đăng ký thiết bị. Các truy vấn read-only trước đó ghi nhận `push_subscriptions=0`, `push_outbox=0`, `feedbacks=0`; chưa có kiểm tra số đếm mới sau lượt này.
- Phạm vi đạt: **đã kiểm tra runtime HTTP/CORS và một số negative-auth/secret cases trên staging; đã xác nhận public VAPID key khớp**. Chưa thử subscription hợp lệ, chưa xác minh private key bằng provider, chưa gửi Push thật, chưa chạy dispatcher với secret hợp lệ, chưa tạo scheduler/cron.
- Production không thay đổi; không merge `main`, không deploy production.

### Việc tiếp theo

1. Rà soát lại số lượng bảng staging bằng truy vấn chỉ đọc sau các lượt kiểm thử; xác nhận không có bản ghi thử ngoài dự kiến.
2. Xác nhận riêng rằng cặp VAPID public/private đã được lưu cùng một lần tạo khóa (không gửi private key qua chat); chỉ sau đó mới cân nhắc đăng ký một thiết bị thử nghiệm có sự đồng ý rõ ràng.
3. Chưa gửi Push thật, chưa gọi dispatcher bằng secret hợp lệ và chưa tạo scheduler/cron nếu chưa có phê duyệt riêng.

## NX-STAGE-017 — Đối soát số bản ghi sau kiểm thử endpoint (10/12/2026)

- Xác nhận đúng Supabase project `ninhxaso-staging`, ref `myxzhantovuukuxqldah`, trạng thái `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- Chạy một truy vấn SQL chỉ đọc (SELECT COUNT) trên đúng ba bảng staging:
  - `public.push_subscriptions`: 0 bản ghi.
  - `public.push_outbox`: 0 bản ghi.
  - `public.feedbacks`: 0 bản ghi.
- Kết luận: không có đăng ký thiết bị, outbox hoặc phản ánh nào được tạo trong các lượt kiểm thử HTTP vừa thực hiện; trạng thái dữ liệu đúng như mong đợi.
- Không có câu lệnh INSERT/UPDATE/DELETE/DDL; không thay đổi schema hoặc dữ liệu.
- Trạng thái: **Đối soát dữ liệu staging đạt — cả ba bảng đều bằng 0.**
- Chưa đăng ký thiết bị, chưa yêu cầu quyền thông báo, chưa gửi Push thật, chưa gọi dispatcher với secret hợp lệ, chưa tạo scheduler/cron. Production không thay đổi.

### Cổng tiếp theo — thiết bị thử nghiệm

- Muốn kiểm tra tiếp cần có sự đồng ý riêng của anh cho việc đăng ký một thiết bị thử nghiệm trên Staging. Bước này sẽ tạo một bản ghi subscription trong `push_subscriptions` và lưu token thiết bị dạng hash; không phải chỉ là truy vấn đọc.
- Trước khi làm, cần xác nhận cặp VAPID public/private đã được lưu cùng một lần tạo khóa. Không gửi private key vào chat.
- Chỉ sau khi anh đồng ý rõ ràng mới hướng dẫn bật quyền thông báo và đăng ký một thiết bị; không gửi Push thật hoặc chạy dispatcher nếu chưa có phê duyệt riêng.

## NX-STAGE-018 — Sửa URL chuyển hướng đặt lại mật khẩu và chờ triển khai Staging (10/12/2026)

- Đã kiểm tra mã nguồn `index.html` trên nhánh `staging/vercel-preview-2026-12-10`; trong luồng `resetPasswordForEmail`, tham số `redirectTo` đã được sửa thành URL Staging chính xác: `https://ninhxaso-staging.vercel.app/`.
- Blob SHA của `index.html` sau chỉnh sửa: `7cd312e500f6b17274b3bc27c3767d1c6e1c9c56`. Nội dung đã được đọc lại và xác nhận đúng tại dòng 954–962.
- Đối chiếu nhánh Staging với commit đang triển khai trước đó `c7f55fb622427d8bc22f811d71a0bf4a214be73f`: nhánh Staging đang ahead 1 commit, behind 0; thay đổi khác biệt được ghi nhận chỉ là `index.html` (1 dòng thêm, 1 dòng xóa). Vì vậy mã mới đã có trên GitHub nhưng chưa có bằng chứng được đưa vào deployment.
- Đã thử tạo deployment mới từ đúng repository `todanphoninhxa-ship-it/ninhxaso`, đúng branch `staging/vercel-preview-2026-12-10`, đúng Vercel project `ninhxaso-staging` và target `staging`; Vercel API trả HTTP `429 rate_limited`, thông báo GitHub API rate limit exceeded. Yêu cầu chưa tạo được deployment mới; chưa có build mới để đánh giá.
- Deployment Staging cũ vẫn là deployment ID `dpl_CMLQJuk6uih8Eu8EHNjMC7MPbVzG`, trạng thái `READY`, URL `https://ninhxaso-staging-2ub4ig7kv-tung-lam3.vercel.app`; deployment này được tạo từ commit cũ `c7f55fb622427d8bc22f811d71a0bf4a214be73f`, nên không chứa redirect vừa sửa. Không dùng deployment cũ để kết luận luồng đặt lại mật khẩu đã được sửa.
- Người dùng đã mở được ứng dụng Staging từ biểu tượng trên màn hình chính iPhone. Chưa gửi email khôi phục, chưa mở liên kết đặt lại mật khẩu, chưa thay mật khẩu và chưa nghiệm thu luồng reset end-to-end.
- Trạng thái: **Mã nguồn redirect đã sửa và xác minh trên nhánh Staging; triển khai mới đang CHỜ do giới hạn API 429; kiểm thử đặt lại mật khẩu CHƯA THỰC HIỆN.**
- Bước tiếp theo: đợi giới hạn API được gỡ, tạo lại deployment từ đúng nhánh/commit Staging, xác nhận deployment mới `READY` và URL alias Staging trỏ đúng bản mới. Sau đó kiểm tra cấu hình allow-list redirect của Supabase staging trước khi hướng dẫn người dùng gửi email khôi phục.
- Trong thời gian chờ, người dùng không cần thao tác trên iPhone và không cần tạo lại VAPID key hoặc thay đổi secrets.
- Không thay đổi Supabase production, Vercel production, nhánh `main`; không merge hoặc deploy production. Không đăng ký thêm thiết bị, không gửi Push, không gọi dispatcher bằng secret hợp lệ và không tạo scheduler/cron trong công việc này.



## NX-STAGE-019 — Triển khai lại frontend Staging và xác minh alias (10/12/2026)

- Sau khi Vercel tiếp tục trả HTTP 429 khi lấy GitHub source, đã chuyển sang phương án triển khai từ các tệp frontend được đọc trực tiếp từ đúng nhánh `staging/vercel-preview-2026-12-10`; không sửa nội dung tệp.
- Đã lấy và đóng gói đúng 5 tệp: `index.html`, `manifest.json`, `sw.js`, `notification-icon.svg`, `notification-badge.svg`. Blob SHA lần lượt: `7cd312e500f6b17274b3bc27c3767d1c6e1c9c56`, `c2fef414f652d09e82a2cf606ca3e3716a2f32cf`, `9c951324aa5cadada6db3097c358c9931e9acd4f`, `6736521f37d4bb11e91889f877a62cc7e4148b03`, `a3e3e6c6b401b31f372fe4ab27d4db1d13658e92`.
- Trước khi deploy đã kiểm tra trong `index.html`: redirect khôi phục mật khẩu là `https://ninhxaso-staging.vercel.app/`; Supabase URL trỏ đúng project staging `myxzhantovuukuxqldah`; Push client flag bật và public VAPID key có giá trị. Không ghi giá trị khóa vào sổ.
- Vercel deployment mới `dpl_CzDH1DqpJC5TJhFcVqCEKsk5Wd2m`, URL riêng `ninhxaso-staging-7imk4hip7-tung-lam3.vercel.app`, target `staging`, trạng thái `READY`.
- Đã chuyển alias ổn định `https://ninhxaso-staging.vercel.app/` từ deployment cũ sang deployment mới; kiểm tra lại alias xác nhận đúng deployment ID mới.
- Kiểm tra HTTP qua alias ổn định: trang chủ 200, nội dung có redirect mới và đúng Supabase staging; `manifest.json` 200 với content-type JSON; `sw.js` 200 với content-type JavaScript và cache version `ninhxaso-v1.6`.
- Phạm vi đạt: **frontend Staging đã deploy READY, alias ổn định đã trỏ đúng bản mới, các tài nguyên chính trả HTTP 200**. Deployment được tạo từ 5 tệp frontend đã xác minh; không phải Git-linked deployment.
- Chưa xác minh được Supabase Auth Additional Redirect URLs trong Dashboard/Management API; cần kiểm tra URL `https://ninhxaso-staging.vercel.app/` được cho phép trước khi gửi email khôi phục. Chưa gửi email, chưa đổi mật khẩu, chưa nghiệm thu luồng reset end-to-end.
- Supabase staging project vẫn được xác nhận `ACTIVE_HEALTHY`. Chưa tạo subscription mới, chưa gửi Push, chưa gọi dispatcher bằng secret hợp lệ, chưa tạo scheduler/cron.
- Không thay đổi Supabase production, Vercel production hoặc nhánh `main`; không merge và không deploy production.

### Việc tiếp theo
1. Kiểm tra Supabase Dashboard > Authentication > URL Configuration của đúng project `ninhxaso-staging`; xác nhận `https://ninhxaso-staging.vercel.app/` nằm trong Additional Redirect URLs. Nếu chưa có, chỉ bổ sung sau khi được người dùng đồng ý.
2. Sau khi allow-list đạt, hướng dẫn người dùng tự gửi email khôi phục và thử mở link trên iPhone; không yêu cầu người dùng chia sẻ link/token/mật khẩu.
3. Ghi nhận riêng kết quả nhận email, mở link, hiển thị form đặt mật khẩu mới và đăng nhập lại; không coi HTTP 200 là nghiệm thu reset end-to-end.

## NX-STAGE-020 — Sửa luồng giữ phiên xác thực khi đặt lại mật khẩu trên Staging (10/12/2026)

- Điều tra lỗi người dùng gặp sau khi mở email khôi phục và nhập mật khẩu mới: Supabase trả `Auth session missing!`.
- Đối chiếu mã nguồn cho thấy tài khoản kiểm thử Staging vừa tạo có UID khác `ADMIN_UID`. Trong bước khởi tạo ứng dụng, mã hiện tại gọi `signOut()` với mọi phiên không thuộc UID quản trị; điều này vô tình kết thúc chính phiên `PASSWORD_RECOVERY` trước khi `updateUser({ password })` chạy.
- Đã sửa `index.html` trên nhánh riêng `fix/password-recovery-session-2026-12-10` (tạo từ nhánh Staging): đánh dấu riêng sự kiện `PASSWORD_RECOVERY`, giữ phiên tạm chỉ trong luồng khôi phục, không cấp quyền quản trị và không thay đổi quy tắc từ chối các phiên người dùng khác; thêm kiểm tra phiên trước khi cập nhật mật khẩu để hiển thị hướng dẫn rõ ràng nếu phiên hết hạn.
- Blob SHA mới của `index.html`: `3f113ab85f4933e7c30cf28158e382b33dced606`; commit mã nguồn: `c9a03ee5b885c8e31a6edb6fe49f55a3d3ff8167`.
- Kiểm tra tĩnh: nhánh có cờ `passwordRecoveryActive`, điều kiện giữ phiên giới hạn trong PASSWORD_RECOVERY, kiểm tra `getSession()` trước `updateUser()`; redirect vẫn trỏ đúng Staging; không có URL project Production trong tệp vừa sửa.
- Trạng thái: **Đã sửa mã nguồn trên nhánh riêng; CHƯA triển khai và CHƯA kiểm thử end-to-end trên iPhone.**
- Bước tiếp theo: triển khai đúng bản sửa lên Staging, xác minh deployment READY và alias Staging; sau đó người dùng gửi email khôi phục mới, mở liên kết mới nhất và thử đổi mật khẩu. Không dùng lại liên kết đã mở trước khi sửa.
- Không merge `main`, không deploy Production, không thay đổi Supabase Production, không đổi UID hoặc mật khẩu tài khoản bằng công cụ, không tạo Push/cron/scheduler.

### Bổ sung xác minh triển khai cho NX-STAGE-020 (10/12/2026)

- Đã tăng cache Service Worker từ `ninhxaso-v1.6` lên `ninhxaso-v1.7` để iPhone/PWA không tiếp tục dùng bản `index.html` cũ sau khi cập nhật.
- Commit cập nhật Service Worker: `196e0df29fd1b4ec8c24ddfa72a4e1bf265cbf91`; blob SHA mới của `sw.js`: `52caf06e617007ea528e2f02f3ea562b41a6230f`.
- Đã triển khai trực tiếp 5 tệp frontend được đọc từ nhánh sửa lỗi lên đúng Vercel project `ninhxaso-staging`, target `staging`. Deployment cuối cùng: `dpl_GvTL7cNqNJvStG5F1Uu31tauLuxq`, trạng thái `READY`.
- Đã gán lại alias ổn định `https://ninhxaso-staging.vercel.app/` sang deployment mới. Kiểm tra nội dung qua alias xác nhận: cờ giữ phiên PASSWORD_RECOVERY có mặt, điều kiện không signOut phiên recovery có mặt, kiểm tra phiên trước updateUser có mặt, URL Supabase trỏ đúng staging; `sw.js` trả về cache version `ninhxaso-v1.7`.
- Đây là deployment trực tiếp từ 5 tệp frontend đã xác minh, không phải Git-linked deployment. Chưa có kiểm thử tương tác end-to-end trên iPhone; cần gửi một email khôi phục MỚI sau deployment và thử đổi mật khẩu bằng liên kết mới nhất.
- Không merge `main`, không deploy Production, không thay đổi Supabase Production, không gửi Push, không tạo cron/scheduler.

### Bổ sung cấu hình tài khoản quản trị Staging và triển khai bản cuối (10/12/2026)

- Đối chiếu chỉ đọc bảng `auth.users` ở hai dự án cho cùng email kiểm thử: Staging có UID riêng `2f555bd7-d87e-4f02-9ac4-553745e5ba3b`; Production có UID `96770e00-51d0-494e-91f9-12d2f2dd58fa`. Hai UID khác nhau đúng theo nguyên tắc hai dự án độc lập.
- Phát hiện frontend đang hard-code `ADMIN_UID` của Production. Nếu chỉ sửa giữ phiên khôi phục mà không đổi UID trên Staging, tài khoản Staging sau khi đổi mật khẩu vẫn bị từ chối đăng nhập quản trị. Vì vậy đã cập nhật `ADMIN_UID` trong nhánh Staging riêng sang UID tài khoản Staging; không sửa tài khoản, UID hay cấu hình Production.
- Blob SHA cuối của `index.html`: `87c72a3cc7219a72396a466573447f573ca385b0`; commit cập nhật: `daaf9ce5768952a84d5a5d80f68f9f542d399eab`.
- Triển khai bản cuối lên Vercel project `ninhxaso-staging`, target `staging`: deployment `dpl_GKPaSCm8QHXCNBq8q34y3jvKmmK6`, trạng thái `READY`; alias ổn định `https://ninhxaso-staging.vercel.app/` đã được gán sang deployment này.
- Đọc lại nội dung qua alias và xác nhận: Supabase URL đúng Staging; cờ giữ phiên PASSWORD_RECOVERY và điều kiện bỏ qua signOut chỉ trong recovery có mặt; kiểm tra phiên trước `updateUser` có mặt; `ADMIN_UID` của Staging đúng UID Staging và UID Production không xuất hiện trong bản frontend Staging.
- Trạng thái: **Đã sửa, triển khai và kiểm tra tĩnh/HTTP trên Staging. Chưa nghiệm thu thao tác đổi mật khẩu thực tế trên iPhone.**
- Bước tiếp theo: người dùng đóng hẳn app Staging trên iPhone, mở lại có mạng để Service Worker `ninhxaso-v1.7` nhận bản mới; sau đó yêu cầu email khôi phục MỚI, mở liên kết mới nhất, lưu mật khẩu mới và thử đăng nhập quản trị Staging. Không dùng liên kết cũ đã mở trước khi sửa.
- Production không thay đổi; không merge `main`, không deploy Production, không thay đổi Supabase Production, không gửi Push, không tạo cron/scheduler.


## NX-V1-UI-ICON-001 — Chốt biểu tượng ngôi nhà xanh đậm trong khu vực Quản lý (10/12/2026)

- Người dùng chính thức chốt giữ biểu tượng ngôi nhà (không dùng biểu tượng bắt tay); nét biểu tượng màu xanh thép đậm trên nền xanh lam rất nhạt, viền và bóng nhẹ.
- Phạm vi CSS chỉ áp dụng cho `#adminArea .admin-profile-icon`; không đổi biểu tượng thương hiệu ở đầu trang, bố cục, kích thước, nhãn hoặc chức năng.
- Đã tạo nhánh triển khai Staging riêng `staging/admin-house-icon-soft-blue-2026-12-10` từ nhánh đã xác minh luồng khôi phục mật khẩu `fix/password-recovery-session-2026-12-10`; không mang theo bản phối xanh đậm-vàng thử nghiệm trước đó.
- Mã CSS được thêm vào cuối `index.html` để ghi đè đúng thành phần đích. Nền #EAF2FA → #DCE9F5; nét nhà #315B83; viền #C6D8EA.
- Trạng thái: **Đã chốt thiết kế và ghi mã nguồn trên nhánh Staging riêng; CHỜ triển khai và kiểm tra giao diện thực tế.**
- Không merge `main`, không deploy Production, không thay đổi Supabase hoặc dữ liệu; chưa gán alias Staging cho đến khi build mới READY và được kiểm tra.


### Kết quả triển khai và xác minh NX-V1-UI-ICON-001 (10/12/2026)

- Đã đặt CSS của biểu tượng đúng bên trong khối `<style>` của `index.html`; kiểm tra mã nguồn xác nhận không còn đoạn CSS nằm ngoài `</html>`.
- Service Worker được tăng cache từ `ninhxaso-v1.7` lên `ninhxaso-v1.8` để thiết bị nhận bản giao diện mới.
- Lần Git-linked deployment trả lỗi `git_info_fail`; không dùng deployment lỗi. Đã chuyển sang triển khai trực tiếp 5 tệp frontend đọc từ nhánh Staging đã xác minh.
- Deployment Staging cuối cùng: `dpl_FdEjapbiTsbe2dSvDumfQrQ767Xg`, trạng thái **READY**, URL riêng `https://ninhxaso-staging-ioykejpxm-tung-lam3.vercel.app/`.
- Đã gán alias ổn định `https://ninhxaso-staging.vercel.app/` sang deployment mới; truy vấn lại hostname trả đúng deployment ID `dpl_FdEjapbiTsbe2dSvDumfQrQ767Xg`.
- Kiểm tra HTTP qua alias ổn định: trang chủ trả **200 OK**, CSS màu nền #EAF2FA và nét nhà #315B83 có trong trang; `sw.js` trả **200 OK** và khai báo cache `ninhxaso-v1.8`. Nội dung trang tiếp tục trỏ Supabase staging và giữ bản sửa PASSWORD_RECOVERY đã được nghiệm thu.
- Trạng thái: **Đã triển khai Staging và xác minh HTTP/mã CSS/cache. Chưa có kiểm tra trực quan bằng thao tác đăng nhập trên iPhone sau cập nhật; cần người dùng mở lại ứng dụng và kiểm tra màn hình Quản lý.**
- Không thay đổi Production, không merge `main`, không thay đổi Supabase hoặc dữ liệu, không bật Push/cron/scheduler.


### Điều chỉnh màu theo phản hồi người dùng — NX-V1-UI-ICON-001 (10/12/2026)

- Người dùng yêu cầu nền biểu tượng ngôi nhà xanh đậm giống nền thanh “BẢNG ĐIỀU KHIỂN”.
- Đã thay nền xanh nhạt bằng đúng dải màu xanh của thanh điều khiển: `linear-gradient(100deg,#063783 0%,#0869CE 75%,#16A0ED 100%)`; nét ngôi nhà chuyển trắng để rõ trên nền đậm. Giữ nguyên biểu tượng, kích thước, vị trí, bố cục và chức năng.
- Service Worker tăng từ `ninhxaso-v1.8` lên `ninhxaso-v1.9`.
- Mã nguồn đã cập nhật trên nhánh Staging riêng; chờ triển khai và kiểm tra HTTP. Production không thay đổi.


### Kết quả triển khai màu xanh đậm theo thanh BẢNG ĐIỀU KHIỂN (10/12/2026)

- Deployment Staging mới `dpl_HRauEVtQRFYq6fD8QHCCAFbgaHxn` đạt trạng thái **READY**.
- Đã gán alias `https://ninhxaso-staging.vercel.app/` sang deployment mới; phản hồi thao tác gán alias ghi nhận deployment cũ là `dpl_FdEjapbiTsbe2dSvDumfQrQ767Xg`.
- Kiểm tra qua alias ổn định: trang chủ **HTTP 200 OK**; mã CSS có dải xanh `#063783 → #0869CE → #16A0ED` giống thanh “BẢNG ĐIỀU KHIỂN”, nét ngôi nhà màu trắng; `sw.js` **HTTP 200 OK**, cache `ninhxaso-v1.9`.
- Đã kiểm tra mã nguồn trước triển khai: CSS nằm trong `<style>`, URL Supabase vẫn là Staging, bản sửa luồng PASSWORD_RECOVERY vẫn còn.
- Trạng thái: **Đã triển khai và xác minh HTTP/mã nguồn/cache; chờ người dùng kiểm tra trực quan trên iPhone.**
- Production không thay đổi; không merge `main`, không thay đổi Supabase/dữ liệu, không bật Push/cron/scheduler.


### Nghiệm thu trực quan trên iPhone — NX-V1-UI-ICON-001 (10/12/2026)

- Sau khi hướng dẫn người dùng đóng/mở lại ứng dụng để làm mới cache, người dùng xác nhận: “Được rồi”.
- Kết luận: biểu tượng ngôi nhà nền xanh đậm, nét trắng đã hiển thị đúng trên ứng dụng iPhone; hạng mục **ĐÃ HOÀN THÀNH – ĐƯỢC NGƯỜI DÙNG XÁC NHẬN**.
- Giữ nguyên thiết kế hiện tại; không cần chỉnh sửa hoặc triển khai thêm cho hạng mục này.
- Phạm vi: chỉ xác nhận hiển thị giao diện trên Staging. Không merge `main`, không deploy Production; Production không thay đổi.


## NX-STAGE-021 — Sửa quyền quản trị Staging cho phản ánh và các khu vực điều hành (10/12/2026)

- Điều tra trên đúng Supabase Staging project `myxzhantovuukuxqldah`: ứng dụng Staging dùng `ADMIN_UID` là UID tài khoản Staging `2f555bd7-d87e-4f02-9ac4-553745e5ba3b`, nhưng 10 chính sách RLS quản trị tại Staging vẫn tham chiếu UID Production `96770e00-51d0-494e-91f9-12d2f2dd58fa`.
- Nguyên nhân này làm tài khoản quản trị Staging không thỏa điều kiện RLS khi đọc phản ánh; đồng thời ảnh hưởng các thao tác quản trị trên thông báo, nhật ký, thông tin chung và công việc.
- Đã áp dụng migration Staging có tên `staging_20261210_correct_admin_uid_policies` trên đúng project Staging; thay UID trong 10 chính sách hiện hữu sang UID Staging. Giữ nguyên tên policy, lệnh SELECT/INSERT/UPDATE/DELETE/ALL, phạm vi công khai thông báo đã xuất bản và các quyền công khai thông tin chung. Không tạo policy SELECT công khai cho bảng `feedbacks`.
- Kiểm tra lại `pg_policies`: cả 10 chính sách quản trị đã tham chiếu UID Staging; chính sách đọc thông báo vẫn chỉ cho phép thông báo đã xuất bản hoặc tài khoản quản trị; chính sách đọc phản ánh vẫn chỉ giới hạn tài khoản quản trị.
- Kiểm thử RLS trong transaction chỉ đọc bằng role `authenticated` và claim UID Staging: truy vấn `feedbacks` trả đúng 1 bản ghi. Kiểm thử role `anon`: trả 0 bản ghi. Cả hai transaction đều rollback; không sửa/xóa dữ liệu phản ánh.
- Đối soát dữ liệu: bảng `feedbacks` vẫn có 1 phản ánh, trạng thái `Chờ xử lý`, thời điểm tạo `2026-12-10 13:17:48.611515+00`. Bản ghi không bị mất.
- Đã lưu SQL vận hành riêng tại `supabase/staging/20261210_correct_admin_uid_policies.sql` trên nhánh `staging/fix-admin-rls-feedback-2026-12-10`; file được ghi rõ **STAGING ONLY — DO NOT APPLY TO PRODUCTION**. Không đưa SQL có UID Staging vào thư mục migration tự động dùng chung.
- Trạng thái: **ĐÃ SỬA VÀ KIỂM TRA RLS TRÊN STAGING; CHỜ NGƯỜI DÙNG KIỂM TRA DANH SÁCH TRÊN GIAO DIỆN iPHONE.**
- Push chưa được xử lý: `push_outbox` còn sự kiện `feedback_created` chưa xử lý; `push_subscriptions` chưa có thiết bị quản trị đăng ký. Chưa gửi Push, chưa gọi dispatcher bằng secret hợp lệ, chưa bật Push công khai và chưa tạo cron/scheduler.
- Không thay đổi Supabase Production, không merge `main`, không deploy Production, không thay đổi dữ liệu phản ánh.


## NX-QA-001 — Khởi động rà soát toàn diện Người dân và Ban điều hành trên Staging (10/12/2026)

- Theo yêu cầu người dùng, bắt đầu kiểm tra toàn bộ chức năng V1 ở cả hai phía Người dân và Ban điều hành trước khi xem xét vận hành chính thức.
- Tạo nhánh kiểm thử riêng `staging/qa-full-app-2026-12-10` từ nhánh đã ghi nhận sửa RLS Staging; không merge `main`, không triển khai Production.
- Tạo tài liệu `docs/QA_CHECKLIST_V1.md` làm ma trận kiểm thử: chức năng Người dân, Ban điều hành, hệ thống/bảo mật; phân biệt đã xác minh, chờ kiểm thử iPhone, chờ dữ liệu, chưa có chức năng và bị khóa theo chủ trương.
- Rà soát tĩnh `index.html`: 44 hàm JavaScript; 47 inline event handlers đều tham chiếu hàm đã khai báo; không phát hiện ID HTML trùng. Đây chỉ là kiểm tra tĩnh, không thay thế thao tác thực tế.
- Xác nhận Supabase Staging `myxzhantovuukuxqldah` ở trạng thái `ACTIVE_HEALTHY`; có 19 migration đã ghi nhận; 6 Edge Functions ở trạng thái `ACTIVE`.
- Kiểm tra dữ liệu Staging: `announcements=0`, `public_info=0`, `feedbacks=1`, `tasks=0`, `audit_logs=0`, `push_outbox=1` sự kiện chưa xử lý, `push_subscriptions=0`. Không tạo hoặc xóa dữ liệu trong đợt kiểm kê này.
- Kiểm tra quyền: RLS bật trên các bảng nghiệp vụ; bảng Push nội bộ không cấp quyền truy cập dữ liệu cho `anon`/`authenticated`, chỉ `service_role`; tài khoản quản trị Staging đọc được phản ánh, tài khoản thường không đọc được phản ánh/công việc/nhật ký. Các màn hình chưa có dữ liệu chưa thể nghiệm thu hiển thị dữ liệu.
- Đã xác nhận domain ổn định `https://ninhxaso-staging.vercel.app/` thuộc Vercel project `ninhxaso-staging`.
- Phát hiện 2 Edge Functions `push-register-admin` và `push-unregister-admin` vẫn hard-code UID Production `96770e00-51d0-494e-91f9-12d2f2dd58fa`, trong khi tài khoản quản trị Staging là `2f555bd7-d87e-4f02-9ac4-553745e5ba3b`. Ghi nhận lỗi cấu hình theo môi trường; chưa gọi các hàm đăng ký/hủy Push.
- Phát hiện `PUSH_CLIENT_ENABLED=true` và VAPID public key đang được nhúng trong `index.html`, trong khi bộ kiểm tra CI `scripts/validate-push-client.mjs` bắt buộc flag false và khóa rỗng khi chưa được phê duyệt Staging. Đây là sai lệch giữa mã nguồn và hàng rào an toàn; cần khóa lại trước khi tiếp tục thử nghiệm Push. Chưa yêu cầu quyền thông báo, chưa tạo subscription và chưa gửi Push.
- Ghi nhận chức năng mã QR hiện chỉ là màn hình giới thiệu, chưa quét mã; giao diện Người dân chưa có phần tra cứu trạng thái/xem phản hồi riêng cho phản ánh đã gửi; mục PCCC có lưu dữ liệu nhưng chưa có điểm hiển thị tương ứng ở giao diện Người dân.
- Workflow CI hiện chỉ tự chạy trên nhánh feature đã chỉ định hoặc pull request vào `main`; chưa tự chạy khi push nhánh `staging/**`. Vì vậy không có CI run cho commit ghi nhận Staging hiện tại; cần bổ sung nhánh Staging vào phạm vi CI kiểm thử.
- Ghi nhận cần kiểm thử Service Worker với deep link ở đường dẫn gốc `/` khi offline; mã hiện nhận diện riêng đường dẫn `/index.html`, chưa có bằng chứng fallback đúng cho deep link root.
- Security advisors: 6 INFO về bảng Push bật RLS nhưng không có policy (đang phù hợp mô hình bảng nội bộ service-role-only); 1 WARN về leaked-password protection đang tắt. Performance advisors: 11 index chưa được dùng, chưa xem là lỗi khi queue chưa vận hành; không tự ý xóa index. Health advisor không có finding.
- Trạng thái NX-QA-001: **ĐANG THỰC HIỆN — ĐÃ LẬP MA TRẬN VÀ HOÀN TẤT KIỂM KÊ MÃ NGUỒN/DỮ LIỆU BAN ĐẦU; CHƯA NGHIỆM THU TOÀN BỘ CHỨC NĂNG TRÊN IPHONE.**
- Phạm vi an toàn: không thay đổi dữ liệu nghiệp vụ; không đăng ký thiết bị Push, không gọi dispatcher, không tạo cron/scheduler; không thay đổi Supabase Production, Vercel Production hoặc `main`.


## NX-QA-002 — Khóa Push an toàn, sửa UID Edge Function và deep link PWA (10/12/2026)

- Trên nhánh `staging/qa-full-app-2026-12-10`, đã khóa phía trình duyệt bằng `PUSH_CLIENT_ENABLED=false` và để VAPID public key rỗng. Việc này khớp với chủ trương chưa kích hoạt Push và yêu cầu của `scripts/validate-push-client.mjs`; không xin quyền thông báo, không tạo subscription.
- Sửa hai Edge Functions `push-register-admin` và `push-unregister-admin`: thay UID Production hard-code bằng bản đồ UID theo Supabase project ref. Staging dùng UID Staging, Production giữ UID Production; project không có trong bản đồ trả về chuỗi rỗng để từ chối quyền (fail-closed).
- Đã deploy riêng hai hàm trên đúng Supabase Staging project `myxzhantovuukuxqldah`; cả hai ACTIVE version 4. Đọc lại source triển khai xác nhận mapping Staging/Production đã có. Không deploy Edge Functions Production.
- Sửa Service Worker: điều hướng root của ứng dụng (`/`) và `/index.html` đều được nhận diện là app navigation; deep link có query fallback về app shell đã cache. Tăng cache từ `ninhxaso-v1.9` lên `ninhxaso-v1.10`.
- Bổ sung workflow CI trigger cho nhánh `staging/**`, thêm script `scripts/validate-sw-navigation.mjs` và bước kiểm tra root/deep-link; mở rộng `scripts/validate-edge-security.mjs` để kiểm tra mapping UID theo môi trường.
- Đã chạy các manual static assertions trên source Staging: **PASS** cho Push fail-closed, VAPID rỗng, permission prompt chỉ phát sinh trong thao tác người dùng, không tự xin quyền/subscribe khi tải trang, Service Worker root fallback/cache version và UID map của hai Edge Functions. Kiểm tra markup: 44 hàm, 47 inline handlers đều có hàm đích, không có ID trùng. Đây không phải GitHub Actions CI run.
- Vercel Staging deployment mới: `dpl_3jjcVzXDMriU3roFjyb8Q33SvSiF`, trạng thái **READY**. Đã chuyển alias ổn định `https://ninhxaso-staging.vercel.app/` sang deployment này; Vercel xác nhận alias cũ được gỡ khỏi deployment trước.
- Runtime logs lỗi/fatal của deployment mới trong cửa sổ 30 phút kiểm tra: không có log phù hợp. Chưa có bằng chứng kiểm thử iPhone sau bản cập nhật.
- GitHub Actions: chưa nhận được workflow run cho commit mới nhất dù workflow đã bổ sung trigger `staging/**`; giữ trạng thái CI là **CHỜ XÁC NHẬN**, không ghi CI đạt.
- Push vẫn chưa kích hoạt: `push_subscriptions=0`, `push_outbox` còn 1 sự kiện chưa xử lý. Không gọi đăng ký/hủy thiết bị, không gọi dispatcher, không gửi Push, không tạo cron/scheduler.
- Trạng thái NX-QA-002: **ĐÃ SỬA VÀ TRIỂN KHAI TRÊN STAGING; ĐÃ KIỂM TRA SOURCE/DEPLOYMENT VÀ MANUAL STATIC ASSERTIONS; CHỜ KIỂM THỬ THAO TÁC iPHONE VÀ CI TỰ ĐỘNG.**
- Không thay đổi Supabase Production, Vercel Production, `main` hoặc dữ liệu nghiệp vụ.


## NX-QA-003 — Hoàn thiện biểu mẫu phản ánh và kiểm tra CI (10/12/2026)

- Người dùng đã mở lại PWA Staging trên iPhone và xác nhận thanh trạng thái đồng bộ **màu xanh**. Đây là xác nhận kết nối ban đầu, chưa thay thế kiểm thử từng luồng.
- Người dùng trực tiếp xác nhận biểu mẫu hiện có các trường Loại, Người gửi, Nội dung; danh mục cũ gồm Phản ánh sự cố, Góp ý cộng đồng, Vệ sinh môi trường, An ninh trật tự.
- Người dùng đã duyệt bổ sung loại **Hạ tầng, điện, nước, đường giao thông** và **Khác**; bổ sung **Địa điểm xảy ra** và **Ảnh đính kèm** (cả hai không bắt buộc). Nội dung tiếp tục bắt buộc, giữ Người gửi.
- Đã bổ sung sáu loại ở giao diện và kiểm tra lại whitelist ở Edge Function feedback-create.
- Đã bổ sung cột location, image_path cho public.feedbacks trên Supabase Staging; migration 20261210144024_feedback_location_private_attachments đã áp dụng thành công và được lưu trong repo.
- Đã tạo bucket feedback-attachments dạng **private**, giới hạn 2 MB, chỉ nhận JPEG/PNG/WEBP. Không có quyền upload trực tiếp từ anon; Edge Function dùng service role sau khi kiểm tra loại ảnh, kích thước và chữ ký file. Storage SELECT policy chỉ cho hai UID quản trị đã định danh; người dân/anon không được đọc ảnh.
- Đã cập nhật Edge Function feedback-create trên Supabase Staging lên version 5: kiểm tra loại phản ánh hợp lệ, giới hạn địa điểm 250 ký tự, giới hạn ảnh 2 MB, xác minh MIME/signature, upload private, cập nhật image_path. Không thay đổi Production.
- Đã cập nhật giao diện Người dân: trường địa điểm, chọn ảnh, giới hạn định dạng/kích thước, giữ cơ chế idempotency theo fingerprint; phản hồi sau gửi phân biệt trường hợp ảnh tải lên không thành công.
- Đã cập nhật giao diện Ban điều hành: hiển thị địa điểm và nút xem ảnh qua signed URL 5 phút sau khi kiểm tra quyền quản trị.
- Chưa thử gửi phản ánh mới hoặc upload ảnh trên iPhone; chưa xác nhận luồng end-to-end. Chờ CI cho commit cập nhật mới và deployment Staging của giao diện.
- CI vòng QA trước: GitHub Actions run #482, ID 48568364418, kết luận **success**; toàn bộ bước trong job validate đều thành công. Đây là CI cho commit c99d557f1411af23e5b61649b093fc2dc7386105, không phải commit biểu mẫu mới.
- Push vẫn khóa; không đăng ký thiết bị, không gọi dispatcher, không gửi Push, không tạo scheduler. Không sửa Production hoặc main.
- Trạng thái NX-QA-003: **ĐÃ CẬP NHẬT SOURCE VÀ SCHEMA TRÊN STAGING; CHỜ CI MỚI, DEPLOYMENT UI VÀ KIỂM THỬ iPHONE END-TO-END.**

- Đã khắc phục kiểm tra CI: lần chạy đầu phát hiện thiếu migration mới trong danh sách preflight; đã đồng bộ filename 14 chữ số, danh sách preflight, fixture Storage và danh sách migration PostgreSQL CI. GitHub Actions run #496, ID 48571912585 trên commit d4a4c63e4f707b548aebed084ccd54263870a987 kết luận **success**; toàn bộ bước gồm kiểm tra JavaScript, SQL migrations/PostgreSQL, security invariants, Deno tests và type-check Edge Functions đều thành công.
- Vercel Staging deployment: dpl_AwYjdhRpRDrFu3wQqWzdsXzymvjF, trạng thái **READY**, target staging, commit d4a4c63e4f707b548aebed084ccd54263870a987. Đã xác nhận file tree có src/index.html, src/manifest.json, src/sw.js và hai icon. Alias ổn định https://ninhxaso-staging.vercel.app/ đã được chuyển sang deployment này và đọc lại xác nhận trỏ đúng deployment READY.
- Luồng deploy Git trực tiếp trả lỗi git_info_fail do Vercel team chưa có Git-linked project; đã dùng phương thức upload 5 file tĩnh theo đúng cấu trúc outputDirectory hiện hữu. Không thay đổi Production.
- Trạng thái NX-QA-003 cập nhật: **CI ĐẠT; SCHEMA VÀ EDGE FUNCTION ĐÃ CẬP NHẬT STAGING; GIAO DIỆN ĐÃ DEPLOY STAGING; CHỜ KIỂM THỬ TRỰC TIẾP TRÊN iPHONE.**

- Hoàn tất cập nhật cache PWA: Service Worker được tăng từ ninhxaso-v1.10 lên **ninhxaso-v1.11** để buộc iPhone nhận index.html mới; validator CI cũng được cập nhật tương ứng. GitHub Actions run #501, ID 48573298860 trên commit 2e458c4e451ff4f43af71d9622281fd51a80d49b kết luận **success** toàn bộ.
- Deployment cuối cùng cho cache v1.11: dpl_9fDk2Trm4Ftx3QhaoJvTN1fZvCX4, **READY**, target staging; file tree xác nhận đủ 5 tài nguyên dưới src/ (index.html, manifest.json, sw.js, notification-icon.svg, notification-badge.svg). Alias https://ninhxaso-staging.vercel.app/ đã được xác minh trỏ tới deployment này.
- Cập nhật trạng thái NX-QA-003: **CI ĐẠT; SCHEMA/EDGE FUNCTION/GIAO DIỆN/CACHE ĐÃ CẬP NHẬT TRÊN STAGING; CHỜ ANH KIỂM TRA BIỂU MẪU MỚI TRÊN iPHONE.**

## NX-QA-004 — Nâng giới hạn và hỗ trợ nhiều ảnh phản ánh (10/12/2026)

- Người dùng phê duyệt phương án: tối đa **3 ảnh/phản ánh**, mỗi ảnh gốc tối đa **10 MB**, tự động nén trước khi gửi; tiếp tục chỉ nhận JPEG/PNG/WEBP và giữ bucket private.
- Đã cập nhật biểu mẫu index.html: cho phép chọn tối đa 3 ảnh; giới hạn từng ảnh gốc 10 MB; nén trên thiết bị về WebP tối đa 900 KB/ảnh trước khi gửi. Giới hạn này giữ payload Edge Function nhỏ và tránh truyền ảnh nguyên gốc dạng base64 quá lớn.
- Đã cập nhật Edge Function feedback-create trên Supabase Staging lên **ACTIVE version 6**: nhận tối đa 3 ảnh; xác minh chữ ký/MIME; giới hạn mỗi ảnh sau nén 900 KB; upload từng ảnh; nếu có lỗi giữa chừng thì xóa các object vừa upload để tránh lưu bộ ảnh thiếu; cập nhật image_paths và giữ image_path tương thích.
- Đã áp dụng migration 20261225000000_feedback_multiple_attachments trên Supabase Staging: thêm image_paths text[], giới hạn tối đa 3 đường dẫn bằng CHECK constraint; backfill đường dẫn cũ từ image_path; nâng giới hạn bucket private lên 10 MB; không đổi RLS policy.
- Truy vấn xác minh Staging: có 3 phản ánh; 1 phản ánh có image_path cũ và đã có image_paths tương ứng; không có bản ghi vượt quá 3 ảnh. Bucket feedback-attachments vẫn private, giới hạn 10,485,760 bytes, chỉ nhận JPEG/PNG/WEBP.
- Đã cập nhật giao diện Ban điều hành: hiển thị nút mở riêng từng ảnh, signed URL 5 phút; vẫn hỗ trợ các phản ánh cũ chỉ có image_path.
- CI GitHub Actions run **#509**, ID 48575641250, commit b1b0723e270e37c797097ed950ce616a0be941ab: **SUCCESS**; JavaScript check, static SQL checks, PostgreSQL migration/integration steps, Edge security invariants, Deno tests và type-check Edge Functions đều đạt.
- Vercel Staging deployment dpl_BudGSrU7EyzAWm85yTN4dxdZcUy5, trạng thái **READY**, target staging; alias https://ninhxaso-staging.vercel.app/ đã được gán và đọc lại xác nhận trỏ tới deployment mới.
- Chưa kiểm thử trên iPhone với 2–3 ảnh thực tế và ảnh gốc dung lượng gần 10 MB. Đây là bước nghiệm thu còn lại; không ghi nhận tính năng mới là hoàn tất trước khi người dùng xác nhận.
- Không sửa Production, không merge main, không kích hoạt Push, không tạo scheduler.
- Trạng thái NX-QA-004: **SOURCE / MIGRATION / EDGE FUNCTION / CI / DEPLOYMENT STAGING ĐÃ ĐẠT; CHỜ KIỂM THỬ iPHONE VỚI NHIỀU ẢNH.**
- Bổ sung an toàn PWA sau khi triển khai: đã tăng Service Worker cache từ v1.11 lên **v1.12** để buộc iPhone tải lại giao diện nhiều ảnh; validator validate-sw-navigation.mjs đã đồng bộ. CI run **#513**, ID 48576103887, commit 06a8ff4a0a739700988b805feeee6d4ddbc94010: **SUCCESS** toàn bộ.
- Deployment Staging ban đầu dpl_BudGSrU7EyzAWm85yTN4dxdZcUy5 được thay bằng deployment cuối cùng **dpl_3eEBJN5takTBvCnEv56hHrxk6cd2**, READY. Alias https://ninhxaso-staging.vercel.app/ đã chuyển sang deployment cuối và được đọc lại xác nhận trỏ đúng.

## NX-UI-ADMIN-WORKSPACES-002 — Đồng bộ trang làm việc và tách trường lịch truyền thông (12/12/2026)

- Đã rà soát mã nguồn Staging trước khi chỉnh sửa: các phân hệ **Thông báo và tin tức** (adminAnnouncementsPage), **Quản lý phản ánh** (adminFeedbackPage) và **Điều hành công việc** (adminTaskPage) đã có trang làm việc riêng, được điều hướng bằng showAdminWorkspace; mỗi trang có nút quay lại Trang chủ và các tab nội bộ. Giữ nguyên các trang, tab, chức năng, quy trình và điều hướng hiện hữu; không tạo trang trùng lặp.
- Đồng bộ giao diện tiêu đề trang dùng chung cho các trang làm việc Quản lý, gồm ba phân hệ trên và Soạn tin truyền thông; chỉ thay đổi phần trình bày tiêu đề/trang, không đổi cấu trúc nghiệp vụ.
- Trong tab Soạn nội dung mới của Soạn tin truyền thông, đánh dấu riêng hai trường Ngày dự kiến và Thời gian thành hai ô có khung riêng; giữ nguyên input id nxCommsDate/nxCommsTime, kiểu date/time, tên cột planned_date/planned_time và logic lưu dữ liệu. Trên màn hình phổ thông hai ô nằm cạnh nhau; chỉ xếp dọc ở màn hình rất hẹp (<=360px).
- Chỉ sửa index.html, communication.js và sw.js; tăng cache Service Worker ninhxaso-v1.17 lên ninhxaso-v1.18 và version query communication.js v4 lên v5 để iPhone nhận giao diện mới. Không sửa schema/dữ liệu Supabase, không gửi thông báo, không bật Push, không thay đổi Production.
- Kiểm tra tĩnh sau cập nhật: xác nhận ba trang admin riêng và menu điều hướng còn nguyên; xác nhận hai trường ngày/giờ có class ô riêng và hai ID dữ liệu gốc còn nguyên; cache/version query đã tăng. Chưa thực hiện kiểm thử tương tác thực tế trên iPhone; chờ deployment Staging READY và người dùng nghiệm thu.
- Trạng thái: **SOURCE ĐÃ CẬP NHẬT TRÊN NHÁNH STAGING; CHỜ CI/DEPLOYMENT VÀ KIỂM THỬ iPHONE.**

- Kiểm tra CI lần đầu phát hiện validator Service Worker vẫn cố định kỳ vọng cache v1.12 từ đợt cũ. Đã xác định đúng nguyên nhân (không phải lỗi JavaScript/giao diện) và cập nhật validator sang kỳ vọng v1.18; sẽ chạy lại toàn bộ CI trước khi triển khai Staging.


- Kết quả triển khai cuối: Vercel Staging deployment **dpl_8D2u2WFxbArhb87kazQe88DmL2Q1**, trạng thái **READY**, commit source af3d84228322df97f4a52c2ad78f97cd640c055e, target staging. Alias ổn định https://ninhxaso-staging.vercel.app/ đã được gán và đọc lại xác nhận trỏ đúng deployment mới.
- Kết quả CI run #656: kiểm tra inline JavaScript, kiểm tra Service Worker navigation fallback (sau khi cập nhật validator cache v1.18) và cú pháp Service Worker đều **SUCCESS**. CI dừng tại static check validate-push-sql.mjs do danh sách version trong diagnostic preflight hiện thiếu bốn migration đã tồn tại trong repository: 20261211002608, 20261211002910, 20261211003222 và 20261211150000. Đây là sai lệch kiểm tra/migration preflight có sẵn, ngoài phạm vi thay đổi UI lần này; không sửa SQL, không áp dụng migration và không làm thay đổi Supabase. Vì vậy không ghi nhận CI toàn bộ là PASS.
- Đã triển khai Staging sau khi kiểm tra riêng cú pháp JavaScript và Service Worker; chờ người dùng cập nhật PWA trên iPhone và kiểm thử tương tác thực tế. Không thay đổi Production.

- Cập nhật tiếp sau triển khai: Vercel Staging deployment **dpl_6DhF1NVFN8kfXwwNZMpw45K5vdVp** đã ở trạng thái **READY**, target staging; alias ổn định https://ninhxaso-staging.vercel.app/ đã chuyển sang deployment mới và được đọc lại xác nhận đúng deployment. Bộ file deploy gồm index.html, communication.js, sw.js, manifest.json và hai SVG notification, nằm dưới src/ theo outputDirectory hiện có.
- GitHub Actions run #654 (ID 48924075048, commit 6683f83f7bd32c733b73b457acc06968d769a277) thất bại tại bước “Validate Service Worker navigation fallback”; các bước sau bị skip. Đã rerun failed job nhưng cùng bước vẫn báo failure. Đối chiếu trực tiếp source sw.js và validator tại đúng commit, sáu biểu thức kiểm tra trong validator đều khớp khi kiểm tra tĩnh trong runtime; chưa lấy được log chi tiết từ runner để xác định nguyên nhân lệch. Không đánh dấu CI đạt; cần tiếp tục chẩn đoán pipeline trước khi kết luận kiểm thử kỹ thuật đầy đủ.
- Trạng thái hiện tại: **SOURCE ĐÃ CẬP NHẬT; VERCEL STAGING READY VÀ ALIAS ĐÃ TRỎ ĐÚNG; KIỂM TRA TĨNH CÁC ĐIỀU KIỆN GIAO DIỆN ĐẠT; CI CÒN LỖI VALIDATOR SERVICE WORKER CHƯA GIẢI THÍCH; CHƯA NGHIỆM THU iPHONE.**


## NX-UI-ADMIN-SCROLL-001 — Đồng bộ hành vi cuộn giữa các trang làm việc (12/12/2026)

- Theo phản hồi người dùng, khi mở các trang Thông báo và tin tức, Quản lý phản ánh và Điều hành công việc, giao diện tự cuộn về đầu trang; hành vi này khác với Soạn tin truyền thông và gây bất tiện.
- Rà soát mã nguồn xác định nguyên nhân trực tiếp: ba lệnh `window.scrollTo({ top: 0, behavior: 'smooth' })` trong luồng chuyển workspace và chuyển tab thông báo/phản ánh. Không thay đổi hành vi cuộn của các thành phần/modal khác.
- Trên nhánh `staging/unified-workspace-scroll-2026-12-12`, đã bỏ cả ba lệnh ép cuộn về đầu trang; thay bằng giữ nguyên vị trí cuộn hiện tại khi chuyển giữa các trang/tab nghiệp vụ. Không thay đổi cấu trúc trang, menu, tab, quyền, dữ liệu hoặc quy trình nghiệp vụ.
- Tăng Service Worker cache từ `ninhxaso-v1.18` lên `ninhxaso-v1.19` để PWA nhận mã giao diện mới; đồng bộ validator `scripts/validate-sw-navigation.mjs` với cache v1.19.
- Đã cập nhật source `index.html`, `sw.js`, validator CI. Chưa chạy CI, chưa triển khai Vercel Staging và chưa kiểm thử thực tế trên iPhone. Không thay đổi Production, Supabase, dữ liệu nghiệp vụ; không gửi thông báo và không bật Push.
- Trạng thái: **SOURCE ĐÃ CẬP NHẬT TRÊN NHÁNH STAGING; CHỜ KIỂM TRA TĨNH/CI, DEPLOYMENT STAGING VÀ NGHIỆM THU iPHONE.**


- Kết quả kiểm tra tự động: GitHub Actions run #663, ID 48925981257, commit 10b1e557533328f25cf44aead4e1603c0f9d6e8e. Ba bước **Check inline application JavaScript**, **Validate Service Worker navigation fallback** và **Check Service Worker JavaScript** đều SUCCESS. CI toàn bộ vẫn **FAIL** tại bước static checks for Web Push SQL migrations; các bước sau bị skip. Đây là cùng lỗi preflight danh sách migration đã được ghi nhận ở NX-UI-ADMIN-WORKSPACES-002, không phải lỗi ba bước kiểm tra giao diện/Service Worker. Không sửa SQL hoặc migration ngoài phạm vi.
- Vercel Staging deployment mới: **dpl_DPqVU8MYHkVZKWM7wGYVZDYgXZLP**, URL riêng `ninhxaso-staging-hmq7faufs-tung-lam3.vercel.app`, trạng thái **READY**, target staging. Alias ổn định `https://ninhxaso-staging.vercel.app/` đã được chuyển và đọc lại xác nhận trỏ đúng deployment mới. Yêu cầu GET tới alias trả **HTTP 200 OK**; đây là kiểm tra truy cập trang, chưa phải kiểm thử thao tác iPhone.
- Trạng thái cập nhật: **SOURCE ĐÃ CẬP NHẬT; BA KIỂM TRA JS/SW LIÊN QUAN ĐẠT; VERCEL STAGING READY VÀ ALIAS ĐÃ XÁC MINH; CI TỔNG THỂ CÒN FAIL Ở PREFLIGHT SQL NGOÀI PHẠM VI; CHỜ NGƯỜI DÙNG KIỂM THỬ THỰC TẾ TRÊN iPHONE.**


## NX-STD-001 — Quy chuẩn vận hành đồng bộ toàn hệ thống NINH XÁ SỐ V1 (12/12/2026)

**Trạng thái: ĐÃ ĐƯỢC NGƯỜI DÙNG XÁC NHẬN — QUY CHUẨN CHUNG CỦA DỰ ÁN.**

Người dùng xác nhận áp dụng thống nhất ba nguyên tắc sau cho toàn bộ NINH XÁ SỐ V1:

1. **Hành vi cuộn:** Không tự động kéo màn hình lên đầu khi mở trang làm việc hoặc chuyển tab; giữ hành vi cuộn như bản Staging vừa điều chỉnh. Không tự ý bổ sung cơ chế cuộn hoặc thay đổi vị trí cuộn ngoài yêu cầu rõ ràng của người dùng.
2. **Bảo toàn cấu trúc và chức năng:** Giữ nguyên cấu trúc, menu, tab, chức năng, quyền và quy trình nghiệp vụ đã được duyệt. Chỉ đồng bộ cách vận hành giữa các phân hệ; không tự ý thiết kế lại, thêm/bớt hoặc thay đổi cấu trúc/chức năng đã duyệt.
3. **Quy trình triển khai:** Mọi thay đổi chỉ thực hiện trên Staging. Người dùng trực tiếp kiểm tra và nghiệm thu trên Staging trước; chỉ xem xét Production sau khi có xác nhận nghiệm thu và chỉ đạo riêng. Không tự ý đưa thay đổi lên Production.

**Phạm vi:** Quy chuẩn áp dụng chung cho tất cả phân hệ hiện có và các phân hệ tiếp theo thuộc NINH XÁ SỐ V1. Đây là quy chuẩn vận hành/phát triển; không phải yêu cầu thực hiện thêm thay đổi mã nguồn ngay tại thời điểm ghi nhận.

**Cách áp dụng:** Trước mỗi thay đổi, đối chiếu quy chuẩn này và các quyết định riêng đã duyệt cho phân hệ; nếu có điểm chưa rõ hoặc có nguy cơ ảnh hưởng cấu trúc/chức năng, phải hỏi người dùng trước khi thực hiện. Ghi rõ bằng chứng và trạng thái kiểm tra; không đồng nhất CI hoặc HTTP 200 với nghiệm thu người dùng.


## NX-QA-005 — Mở rộng tệp đính kèm dùng chung cho phân hệ Gửi phản ánh (12/12/2026)

- Người dùng phê duyệt mở rộng dùng chung cho mọi loại phản ánh: tối đa 5 tệp/phản ánh, tối đa 10 MB/tệp; hỗ trợ PDF, JPG/PNG, DOCX, XLSX; ảnh tiếp tục được nén trước khi gửi; tài liệu gốc giữ nguyên. Giới hạn ảnh hiện hữu tối đa 3 ảnh được giữ lại; tổng số ảnh và tài liệu không vượt quá 5.
- Đã tạo nhánh làm việc riêng `feature/feedback-doc-attachments-2026-12-12` từ nhánh Staging `staging/unified-workspace-scroll-2026-12-12`. Không sửa `main`/Production.
- Đã thêm migration `20261226000000_feedback_document_attachments.sql`: bảng metadata tài liệu riêng tư, RLS bật và thu hồi quyền anon/authenticated, chỉ service_role được truy cập; bucket feedback-attachments vẫn private, cho phép PDF/DOCX/XLSX và ảnh hiện có, giới hạn 10 MB/tệp. Bổ sung trigger dùng advisory lock để kiểm tra tổng số ảnh + tài liệu tối đa 5.
- Đã áp dụng migration nền trên Supabase Staging project `myxzhantovuukuxqldah`; sau đó cập nhật hàm trigger và hai trigger kiểm soát tổng số tệp bằng SQL. Chưa có tệp người dân thật nào được tải lên trong quá trình thay đổi.
- Đã tạo Edge Function `feedback-attachment` với các thao tác: cấp signed upload URL sau khi xác thực mã truy cập phản ánh; xác minh kích thước và chữ ký nội dung PDF/DOCX/XLSX sau tải lên; hủy lượt tải chưa hoàn tất; danh sách và signed download URL chỉ dành cho tài khoản quản trị cố định. Function đã ACTIVE trên Staging, version 5, verify_jwt=false nhưng tự xác thực Origin, mã truy cập hoặc UID quản trị trong handler.
- Đã cập nhật Edge Function `feedback-portal` version 8 trên Staging để khi xóa vĩnh viễn phản ánh đã lưu trữ, dọn cả ảnh cũ và tài liệu mới; giữ nguyên điều kiện xóa hiện có.
- Đã cập nhật giao diện nguồn: biểu mẫu Người dân chọn chung ảnh/tài liệu; ảnh đi theo luồng nén cũ; tài liệu tải lên bằng signed upload URL; tổng số tệp và dung lượng được kiểm tra; workspace Quản lý phản ánh hiển thị nút tải tài liệu cho hồ sơ tương ứng. Giữ tương thích dữ liệu ảnh cũ.
- Đã tăng Service Worker cache từ v1.19 lên v1.20 và đồng bộ validator để PWA tải giao diện mới.

- Bổ sung policy RLS `feedback_attachments_service_role_all` chỉ áp dụng cho `service_role`; xác minh Staging: bảng có RLS bật, không có quyền SELECT cho anon/authenticated, service_role có quyền SELECT, không có dòng tài liệu thử nghiệm còn sót. Bucket private, giới hạn 10,485,760 bytes và MIME allow-list đúng như thiết kế.
- Kiểm thử SQL trong giao dịch Staging: ba ảnh + hai tài liệu được chấp nhận; thao tác thêm tệp thứ sáu bị trigger từ chối bằng check_violation; dữ liệu thử được dọn trong cùng giao dịch. Đây chỉ là kiểm thử ràng buộc DB, chưa phải kiểm thử upload file end-to-end.
- Vercel Staging deployment `dpl_2EFxRdSCmtYSVP9XYXcBG4tB4Vsd` ở trạng thái **READY**; alias ổn định `https://ninhxaso-staging.vercel.app/` đã được gán và đọc lại xác nhận trỏ tới deployment này. Chưa kiểm thử thao tác thực tế trên iPhone.
- Trạng thái kiểm tra: GitHub Actions run #681, ID 48936007935 cho commit đang làm việc được tạo và đang chờ kết quả tại thời điểm ghi log. Chưa đánh dấu CI đạt, chưa kiểm thử end-to-end trên iPhone, chưa xác nhận tải lên/thử mở PDF/DOCX/XLSX thực tế.
- Chưa deploy giao diện Vercel Staging trong mục này; chưa chuyển alias Staging sang bản mới. Chưa hoàn tất nghiệm thu.

- Đã fast-forward nhánh Staging `staging/unified-workspace-scroll-2026-12-12` tới commit `a58bbadf91729e2c1ea16005836a85fab588e823`; nhánh `main`/Production không thay đổi.
- Vercel deployment cuối hiện tại: `dpl_2EFxRdSCmtYSVP9XYXcBG4tB4Vsd`, trạng thái READY; alias ổn định đã được xác minh trỏ tới deployment này.
- GitHub Actions run #687 (ID 48936354952) bị **CANCELLED** tại bước Initialize containers; toàn bộ bước kiểm tra mã nguồn bị skipped, nên không có kết quả CI hợp lệ. Cần một lần chạy CI hoàn chỉnh trước khi kết luận kiểm tra tự động đạt.

- Không thay đổi Supabase Production, Vercel Production, `main`, không bật Push, không gửi thông báo cư dân. Tất cả còn chờ CI, deployment Staging và kiểm thử của người dùng.


## 12/12/2026 – Bổ sung phân loại tài chính trong Gửi phản ánh và tài liệu đính kèm

- Phạm vi đã được người dùng duyệt: không tạo phân hệ phản ánh tài chính độc lập; dùng chung phân hệ **Gửi phản ánh** trên trang Người dân, phân biệt bằng nhãn loại phản ánh và bộ lọc riêng ở workspace Quản lý phản ánh.
- Biểu mẫu Người dân giữ nguyên các nhóm phản ánh hiện có và bổ sung nhóm **Tài chính** với 7 nhãn: Khoản thu, Khoản chi, Miễn giảm, Công khai báo cáo, Số dư quỹ, Chứng từ, Khác.
- Workspace Quản lý phản ánh có bộ lọc Tất cả / Tài chính / từng nhãn tài chính; dữ liệu vẫn nằm trong danh sách phản ánh chung, không tạo luồng nghiệp vụ hoặc bảng phản ánh riêng cho tài chính.
- Đã cập nhật Edge Function `feedback-create` version 12 để chấp nhận đúng các nhãn tài chính đã duyệt; đã bỏ ghi log lỗi chứa ngữ cảnh thông tin mã truy cập.
- Đính kèm trong cùng biểu mẫu: JPG/PNG (đi theo luồng ảnh hiện có), PDF, DOCX, XLSX. Giới hạn hiện triển khai: tối đa 5 tệp tổng cộng/phản ánh, tối đa 3 ảnh; mỗi tệp gốc tối đa 10 MB. Nếu tải tài liệu thất bại sau khi phản ánh đã được nhận, giao diện báo rõ và giữ mã truy cập để người dân có thể tiếp tục liên hệ.
- Đã áp dụng migration `feedback_document_attachments` trên Supabase Staging: bảng metadata riêng, RLS bật, thu hồi quyền anon/authenticated, chỉ service_role thao tác; bucket riêng tư; ba trigger kiểm soát tổng số ảnh + tài liệu không vượt 5.
- Edge Function `feedback-attachment` ACTIVE version 6: kiểm tra Origin chính xác; giới hạn tốc độ trước khi kiểm tra mã truy cập; signed upload/download; xác minh dung lượng và chữ ký nội dung PDF/DOCX/XLSX; chỉ UID quản trị cố định được xem danh sách và mở tài liệu. Edge Function `feedback-portal` version 7 giữ luồng dọn tài liệu khi hồ sơ bị xóa vĩnh viễn theo điều kiện đã có.
- Đã xác minh trực tiếp trên Supabase Staging: bảng `feedback_attachments` tồn tại; 3 trigger hoạt động; bucket không public; giới hạn 10,485,760 bytes; allow-list MIME gồm JPG/PNG/WebP/PDF/DOCX/XLSX; hiện chưa có bản ghi tài liệu thử nghiệm.
- CI GitHub Actions run `48937633329` trên commit `9efd875b02d8e9d5c9dc65ee5ecc48d0a914f11b` đã **SUCCESS** toàn bộ: JavaScript, Service Worker, kiểm tra push fail-closed, CORS, chạy migrations PostgreSQL, kiểm tra dispatcher, Edge Function security invariants, fault-injection và type-check Deno.
- Đã tạo Vercel Staging deployment `dpl_i9ZLZwCc4yrBGv4msiuYYW2w5v43`, trạng thái **READY**; alias ổn định `https://ninhxaso-staging.vercel.app/` đã được gán và xác minh trỏ đúng deployment này.
- Trạng thái nghiệm thu: **đã triển khai lên Staging, chưa kiểm thử end-to-end trên iPhone và chưa được người dùng nghiệm thu**. Chưa có tệp thật được tải lên; chưa gửi thông báo/push cho cư dân.
- Không thay đổi Supabase Production, Vercel Production hoặc nhánh `main`; không bật Push. Nhánh tính năng vẫn cần đối chiếu/cập nhật với commit mới nhất của nhánh Staging trước khi xem xét hợp nhất; chưa tạo PR hoặc merge.


### Bổ sung kết quả triển khai NX-QA-005 — 12/12/2026

- Đã bổ sung nhãn chính **Tài chính** và 7 nhãn phụ đã được người dùng duyệt vào đúng biểu mẫu **Gửi phản ánh** dùng chung: Khoản thu; Khoản chi; Miễn giảm; Công khai báo cáo; Số dư quỹ; Chứng từ; Khác. Giá trị nhãn được lưu cùng trường loại phản ánh hiện có theo dạng `Tài chính · [nhãn phụ]`; không tạo phân hệ, hộp thư hoặc quy trình phản ánh tài chính riêng.
- Workspace **Quản lý phản ánh** được bổ sung bộ lọc lĩnh vực Tài chính (tất cả) và từng nhãn phụ; vẫn xử lý trong danh sách phản ánh hiện hữu. Tài liệu đính kèm không tự động chuyển vào kho tài liệu công khai của Quản lý tài chính.
- Sửa kiểm tra CI và bộ dữ liệu dựng nền: bổ sung bảng `announcement_history` vào baseline kiểm thử theo cấu trúc Staging, đồng bộ RLS policy dùng scalar `(SELECT auth.uid())`; không thay đổi dữ liệu Staging thật ở phần này.
- GitHub Actions run **#713**, ID `48937633329`, commit `9efd875b02d8e9d5c9dc65ee5ecc48d0a914f11b`: **SUCCESS** toàn bộ các bước, gồm kiểm tra JavaScript giao diện, Service Worker, kiểm tra tĩnh SQL/Push/CORS, chạy toàn bộ migration trong PostgreSQL kiểm thử, kiểm tra bảo mật Edge Function, kiểm thử Retry-After, kiểm thử fault-injection và Deno type-check.
- Supabase Staging project `myxzhantovuukuxqldah`: Edge Functions hiện ACTIVE — `feedback-create` version 12, `feedback-attachment` version 6, `feedback-portal` version 8. Các function này có `verify_jwt=false` nhưng tự kiểm tra Origin, mã truy cập phản ánh hoặc UID quản trị ở phía server. Không bật Push.
- Vercel Staging deployment `dpl_8Jax1CufbtHpgLCh7hdAEqzmWy14`: **READY**, source branch `feature/feedback-doc-attachments-2026-12-12`, commit `9efd875b02d8e9d5c9dc65ee5ecc48d0a914f11b`. Alias ổn định `https://ninhxaso-staging.vercel.app/` đã được gán và đối chiếu trong danh sách alias của deployment.
- **Chưa nghiệm thu end-to-end trên iPhone**: chưa gửi phản ánh thử có tài liệu từ giao diện mới; chưa xác minh thực tế từng định dạng PDF/DOCX/XLSX trên thiết bị; chưa xác minh người quản lý tải mở tệp và luồng lỗi/hủy tải trên thiết bị. Chưa gửi phản ánh thật của người dân.
- Trạng thái: **MÃ NGUỒN VÀ CI ĐẠT; SUPABASE STAGING VÀ VERCEL STAGING ĐÃ CẬP NHẬT; CHỜ NGƯỜI DÙNG KIỂM THỬ TRÊN iPHONE VÀ NGHIỆM THU.** Production, main và dữ liệu người dân không bị thay đổi.
