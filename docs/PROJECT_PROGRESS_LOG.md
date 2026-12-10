# SỔ THEO DÕI CÔNG VIỆC — NINH XÁ SỐ V1

Cập nhật: 10/12/2026  
Nhánh: `feature/audit-push-notifications-2026-12-10`  
Commit đã kiểm tra gần nhất: `487a3638e48d3420649d0318fc1a03d655e09f90` (CI run 395 success).  
Nguyên tắc: chỉ đánh dấu **ĐÃ HOÀN THÀNH – ĐẠT** khi có bằng chứng kiểm tra tương ứng. Kiểm thử CI không được diễn giải thành nghiệm thu staging hoặc production.

## 1. ĐÃ HOÀN THÀNH – ĐẠT TRONG PHẠM VI CI / MÃ NGUỒN

| Mã | Hạng mục | Bằng chứng | Phạm vi kết luận |
|---|---|---|---|
| NX-PUSH-001 | Bộ kiểm tra CI cho NINH XÁ SỐ V1 | GitHub Actions run 387, run ID `48459810508`, commit `5eaa05c`, conclusion `success` | Tất cả bước của job validate đều hoàn tất thành công. |
| NX-PUSH-002 | Kiểm tra JavaScript ứng dụng inline | Run 387, step “Check inline application JavaScript” success | Kiểm tra tĩnh/CI, không thay thế kiểm thử giao diện trên thiết bị. |
| NX-PUSH-003 | Kiểm tra tĩnh SQL migration và cấu hình fail-closed/CORS | Run 387: các step SQL migrations, Web Push client, Edge Function CORS đều success | Xác nhận các invariant trong mã nguồn được kiểm tra. |
| NX-PUSH-004 | Chạy bộ 14 migration và integration SQL trên PostgreSQL CI | Run 387, step “Execute Web Push migrations against PostgreSQL” success | PostgreSQL CI fixture; không phải Supabase staging/production. |
| NX-PUSH-005 | Kiểm tra dispatcher, lease/fairness và giới hạn fan-out | Run 387, step “Validate lease-safe push dispatcher” success | Validator mã nguồn; chưa đo tải trên hạ tầng thật. |
| NX-PUSH-006 | Kiểm tra 6 Edge Function security invariants | Run 387, step “Validate six Edge Function security invariants” success | Kiểm tra tĩnh; chưa xác minh JWT/RLS/gateway trên Supabase thật. |
| NX-PUSH-007 | Deno type-check cho Supabase Edge Functions | Run 387, step “Type-check Supabase Edge Functions” success | Xác nhận kiểu biên dịch; chưa chứng minh runtime provider tương thích. |
| NX-PUSH-008 | Bổ sung xử lý kết quả DB không xác định do lỗi mạng/timeout | Commit `a1d05dd`; validator dispatcher và Deno type-check ở run 387 đạt | Lỗi transport có thể xảy ra sau commit được coi là ambiguous; tránh tăng failure budget sai và dựa vào lease recovery. |
| NX-PUSH-009 | Bảo toàn nguyên nhân lỗi qua các lớp bọc lỗi DB | Commit `a1d05dd`; static validator run 387 đạt | Giúp nhận diện lỗi mạng/timeout ở lớp xử lý ngoài. |
| NX-PUSH-010 | Bổ sung test giới hạn snapshot 10.001 recipient và dọn fixture | Integration SQL test chạy trong run 387 thành công | Kiểm tra từ chối vượt giới hạn 10.000, không ghi snapshot/delivery một phần trong PostgreSQL CI fixture. |
| NX-PUSH-011 | Cập nhật tài liệu staging, checklist triển khai và scale readiness | Commit trên feature branch; nội dung được rà soát cùng runbook | Tài liệu đã phản ánh migration 23, giới hạn snapshot và timeout DB; không đồng nghĩa đã triển khai. |

## 2. ĐANG CÓ – CHƯA ĐỦ BẰNG CHỨNG NGHIỆM THU THỰC TẾ

| Mã | Hạng mục | Trạng thái / điều kiện còn thiếu |
|---|---|---|
| NX-STAGE-001 | Áp dụng migration lên Supabase staging | Chưa thực hiện; cần project staging, backup và preflight. Bộ migration hiện có 15 file (đến `20261224000000`). |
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
- Đã bổ sung migration `20261224000000_feedback_idempotency.sql`: thêm `feedbacks.idempotency_key` và unique partial index; thay RPC bằng phiên bản nhận mã yêu cầu; cùng mã + cùng nội dung trả lại ID cũ, không tạo phản ánh/outbox mới; cùng mã nhưng nội dung khác bị từ chối. Hàm cũ 4 tham số được loại bỏ để tránh PostgREST gọi nhầm overload cũ.
- Đã cập nhật Edge Function kiểm tra UUID và truyền mã yêu cầu; giao diện tạo và lưu mã + fingerprint (không lưu nội dung phản ánh), dùng lại mã khi kết quả lần trước không xác định, chặn bấm đồng thời. Lỗi tải lại danh sách sau khi server xác nhận không còn bị báo nhầm là gửi thất bại.
- Đã bổ sung integration test lặp lại cùng request ID, kiểm tra đúng một phản ánh và một outbox event; bổ sung test cạnh tranh 20 yêu cầu đồng thời dùng chung một request ID trong `scripts/tests/push-concurrency.sh`.
- GitHub Actions run 395, ID `48462617900`, commit `487a3638e48d3420649d0318fc1a03d655e09f90`: **success**. PostgreSQL migration/integration tests, effective RLS/ACL regression, concurrency script, static validators, Edge Function security checks và Deno type-check đều thành công. Đây là CI PostgreSQL fixture, không phải Supabase staging.
- Các run 391–394 có thất bại trong quá trình hoàn thiện test harness: lần lượt là chữ ký hàm cũ trong ACL test, biểu thức regex validator, assertion regex không khớp và khai báo biến validator trùng. Đã sửa; run 395 là lần kiểm tra đầy đủ sau các sửa đổi và đạt.
- Đã thay cache version Service Worker từ `ninhxaso-v1.4` sang `ninhxaso-v1.5` để khi triển khai bản giao diện mới, trình duyệt cũ nhận bản HTML có request ID bắt buộc. Thay đổi này cần kiểm thử cập nhật PWA trên thiết bị thật ở staging.
- Trạng thái mục: **Đã triển khai trên feature branch + CI đạt**; chưa áp dụng migration 24 lên Supabase; chưa deploy Edge Function; chưa kiểm thử thiết bị thật.

### Việc tiếp theo sau mục idempotency

1. Hoàn tất rà soát quyền truy cập và bảo vệ dữ liệu (RLS/grants/JWT, X-Forwarded-For, CORS và log) ở mức mã nguồn; các kiểm tra phụ thuộc Gateway phải chờ staging.
2. Sau đó kiểm thử phục hồi end-to-end: phản ánh có phản hồi mạng bị mất, gửi lại cùng mã; worker timeout/khởi động lại; lease hết hạn; gửi tiếp từ ledger mà không mất hoặc gửi trùng thông báo.
3. Chỉ khi các kiểm thử trên đạt mới chuyển sang đo tải và độ trễ với quy mô thiết bị thực tế.



## 7. KHẮC PHỤC GỬI PHẢN ÁNH TRÙNG — IDEMPOTENCY

- **Phát hiện:** thao tác gửi hai lần hoặc gửi lại sau timeout/mất phản hồi có thể tạo nhiều bản ghi phản ánh và nhiều sự kiện push cho cùng một yêu cầu. Trước sửa, RPC `nx_create_feedback_with_push_link` không nhận mã yêu cầu duy nhất.
- **Đã triển khai trên feature branch:** migration `20261224000000_feedback_idempotency.sql` thêm `feedbacks.idempotency_key` và unique partial index; RPC nhận `p_request_id`, trả lại ID cũ nếu cùng mã và cùng payload; từ chối dùng lại mã với payload khác. Yêu cầu từ client được gắn UUID; client lưu tạm UUID + fingerprint nội dung (không lưu nội dung phản ánh trong khóa chờ), tái sử dụng khóa sau kết quả mạng không chắc chắn, chặn nhấn gửi đồng thời.
- **Phạm vi chống trùng:** một request ID tạo tối đa một feedback row và một trigger event; retry cùng payload trả về cùng feedback ID. Nội dung khác dùng cùng request ID bị từ chối. Người dân gửi một phản ánh mới sau khi lần trước thành công sẽ nhận request ID mới.
- **Kiểm thử được bổ sung:** PostgreSQL integration test cho retry cùng mã / khác payload; concurrency script gửi 20 request đồng thời cùng request ID và xác minh một feedback row, một outbox event. Bộ validator tĩnh kiểm tra migration, Edge Function, client và test.
- **CI:** các run 391–394 thất bại trong quá trình hoàn thiện validator (lỗi pattern kiểm tra, rồi khai báo biến trùng); đã sửa theo log cụ thể, không bỏ qua bước. Run 395 (ID `48462617900`) trên commit `487a3638e48d3420649d0318fc1a03d655e09f90` **success**, toàn bộ 18 bước trong job validate thành công: JavaScript, static SQL, fail-closed client, CORS, migrations + PostgreSQL integration, dispatcher, 6 Edge Function security invariants và Deno type-check.
- **Kết luận:** mục NX-PUSH-012 **ĐÃ TRIỂN KHAI TRÊN NHÁNH + CI ĐẠT**. Chưa áp dụng migration hoặc deploy Edge Function lên Supabase staging/production; chưa có kiểm thử người dùng thật.
- **Điểm cần lưu ý ở lần rà soát kế tiếp:** xác minh hành vi retry khi rate-limit gần ngưỡng, các luồng nhiều tab/thiết bị, và bảo đảm migration thay đổi chữ ký RPC tương thích với các lời gọi hiện có. Không đánh dấu staging đạt trước khi chạy trên staging.
- **CI các lượt sửa:** run 391–394 là các lần kiểm tra thất bại trong khi đang chỉnh validator; run 395 mới là bằng chứng đạt cho bộ mã nguồn hiện tại.
- **Branch:** đối chiếu sau commit mã nguồn cho thấy ahead 476, behind 0 so với `main`; không merge/deploy.
