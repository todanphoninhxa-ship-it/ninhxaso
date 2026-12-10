# KIỂM THỬ TOÀN DIỆN NINH XÁ SỐ V1 — STAGING

Ngày bắt đầu: 10/12/2026  
Nhánh kiểm thử: `staging/qa-full-app-2026-12-10`  
Môi trường: Supabase `myxzhantovuukuxqldah`; Vercel project `ninhxaso-staging`; URL `https://ninhxaso-staging.vercel.app/`.

## 1. Nguyên tắc kiểm thử

- Chỉ kiểm tra và sửa trên Staging; tuyệt đối không dùng Production làm môi trường thử.
- Giữ nguyên các chức năng đã có; mọi sửa đổi phải có lý do, phạm vi hẹp và kiểm tra lại.
- Không xóa dữ liệu thật. Dữ liệu thử phải được nhận diện rõ và dọn sạch sau khi kiểm tra.
- Không bật gửi Push công khai, không đăng ký thiết bị nhận Push, không gọi dispatcher bằng secret hợp lệ, không tạo cron/scheduler khi chưa có phê duyệt riêng.
- Không merge `main`, không promote/deploy Production.
- Phân biệt rõ: rà soát mã nguồn, kiểm tra dữ liệu/quyền, kiểm thử tự động, kiểm thử thao tác thực tế trên iPhone.

## 2. Danh mục chức năng

### 2.1. Người dân

| Mã | Chức năng | Nội dung kiểm tra | Trạng thái ban đầu |
|---|---|---|---|
| C-01 | Mở ứng dụng / Trang chủ | Tải trang, nhận diện, nội dung, trạng thái đồng bộ | Chờ kiểm thử iPhone |
| C-02 | Chuyển tab | Trang chủ, Tin tức, Phản ánh, Cá nhân | Chưa kiểm thử thao tác |
| C-03 | Xem thông báo | Danh sách, thứ tự, nội dung, ký tự đặc biệt | Chưa có dữ liệu thông báo |
| C-04 | Công khai thu chi | Mở nội dung, hiển thị khi chưa có dữ liệu | Chưa có dữ liệu public_info |
| C-05 | Lịch hoạt động | Mở nội dung, hiển thị khi chưa có dữ liệu | Chưa có dữ liệu public_info |
| C-06 | Liên hệ Ban điều hành | Mở nội dung, hiển thị khi chưa có dữ liệu | Chưa có dữ liệu public_info |
| C-07 | Góp ý cộng đồng | Mở form, chọn đúng loại góp ý | Chưa kiểm thử thao tác |
| C-08 | Gửi phản ánh | Kiểm tra bắt buộc, độ dài, gửi, chống gửi trùng, thông báo kết quả | Đã có 1 bản ghi Staging; cần kiểm thử thêm có kiểm soát |
| C-09 | Theo dõi phản ánh / xem trả lời | Kiểm tra khả năng người gửi tra cứu trạng thái và phản hồi | Chưa có giao diện tra cứu riêng |
| C-10 | Tùy chọn cá nhân | Lưu tên hiển thị/xóm vào thiết bị, tải lại và kiểm tra | Chưa kiểm thử thao tác |
| C-11 | Thông báo trên điện thoại | Điều kiện PWA, quyền thiết bị, đăng ký/hủy | Đang khóa; không kích hoạt trong đợt này |
| C-12 | Mã QR | Kiểm tra nút và chức năng quét mã thực tế | Hiện chỉ là màn hình giới thiệu, chưa quét mã |

### 2.2. Ban điều hành

| Mã | Chức năng | Nội dung kiểm tra | Trạng thái ban đầu |
|---|---|---|---|
| A-01 | Đăng nhập | Đúng tài khoản, sai mật khẩu, tài khoản không có quyền | Luồng đăng nhập đã có; cần kiểm thử lại trên thiết bị |
| A-02 | Khôi phục mật khẩu | Gửi email, mở liên kết mới, đổi mật khẩu, đăng nhập lại | Người dùng đã xác nhận đổi mật khẩu thành công |
| A-03 | Mở Bảng điều hành | Hiển thị đúng tài khoản, không lộ khu vực quản trị cho người dân | Người dùng đã xác nhận biểu tượng quản trị hiển thị đúng |
| A-04 | Xem phản ánh | Danh sách, nội dung, trạng thái, dữ liệu riêng tư | Đã xác nhận danh sách hiển thị trên iPhone |
| A-05 | Trả lời phản ánh | Lưu phản hồi, tải lại, ghi nhật ký | Chưa kiểm thử thao tác end-to-end |
| A-06 | Đánh dấu đã xử lý | Cập nhật trạng thái, đồng bộ và ghi nhật ký | Chưa kiểm thử thao tác end-to-end |
| A-07 | Đăng thông báo | Kiểm tra trường bắt buộc, lưu, hiển thị phía người dân | Chưa có dữ liệu thông báo |
| A-08 | Giao việc | Tạo việc, người phụ trách, hạn, hiển thị danh sách | Chưa có dữ liệu công việc |
| A-09 | Đổi trạng thái việc | Chu trình trạng thái và đồng bộ | Chưa có dữ liệu công việc |
| A-10 | Xóa việc | Xác nhận trước khi xóa, kiểm tra sau xóa | Chưa kiểm thử; chỉ dùng dữ liệu QA |
| A-11 | Thu phí VS & Quỹ | Lưu nội dung tổng hợp, người dân xem được | Chưa có dữ liệu public_info |
| A-12 | PCCC & An toàn | Lưu nội dung; cần xác minh vị trí hiển thị cho người dân | Chưa có màn hình công dân tương ứng trong mã nguồn hiện tại |
| A-13 | Sửa lịch & danh bạ | Lưu lịch/danh bạ, người dân xem được | Chưa có dữ liệu public_info |
| A-14 | Soạn tin Loa/Zalo | Sinh nội dung, xử lý trường trống, sao chép clipboard | Chưa kiểm thử thao tác iPhone |
| A-15 | Dữ liệu dân cư V2 | Kiểm tra thông báo phân hệ độc lập, không truy cập hồ sơ dân cư từ V1 | Hiện là màn hình thông tin, không phải tích hợp V2 |
| A-16 | Sao lưu JSON | Xuất file, nội dung, tên file, dữ liệu nhạy cảm trong bản xuất | Chưa kiểm thử thao tác |
| A-17 | Đăng xuất | Hủy phiên, xóa dữ liệu quản trị khỏi giao diện, quay lại Người dân | Chưa kiểm thử thao tác |

### 2.3. Hệ thống và bảo mật

| Mã | Hạng mục | Nội dung kiểm tra | Trạng thái ban đầu |
|---|---|---|---|
| S-01 | Đồng bộ dữ liệu | Lỗi mạng, tải lại, trạng thái đồng bộ từng phần | Đã rà mã nguồn; cần kiểm thử thiết bị |
| S-02 | RLS / quyền dữ liệu | Người dân, người dùng thường, quản trị Staging | Đã kiểm tra RLS đọc; cần kiểm thử CRUD có kiểm soát |
| S-03 | Edge Functions | CORS, xác thực, rate limit, kiểm tra dữ liệu đầu vào | 6 hàm ACTIVE; chưa kiểm thử runtime toàn bộ |
| S-04 | Đăng ký/hủy Push quản trị | UID Staging, xác thực và quyền thiết bị | Đang có lỗi lệch UID Production/Staging trong mã nguồn |
| S-05 | Hàng đợi Push | Outbox, retry, lease, phục hồi, ledger | Có 1 sự kiện chờ; chưa gọi dispatcher |
| S-06 | Service Worker | Cập nhật cache, mở deep link, offline fallback | Đã có cache v1.9; cần kiểm tra deep link root/offline |
| S-07 | PWA iPhone | Cài màn hình chính, mở lại, trạng thái standalone | Người dùng đã dùng PWA; cần kiểm thử các luồng còn lại |
| S-08 | CI tự động | JavaScript, Service Worker, SQL, Edge Function, integration tests | Workflow hiện chưa chạy khi push lên nhánh `staging/**` |
| S-09 | Advisors | Security, performance, health | Security có 6 INFO nội bộ và 1 WARN bảo vệ mật khẩu; performance có 11 index chưa dùng; health không có finding |

## 3. Kết quả rà soát ban đầu ngày 10/12/2026

### Đã xác minh

- Supabase Staging ở trạng thái `ACTIVE_HEALTHY`.
- 19 migration đã được ghi nhận trên Staging.
- 6 Edge Functions ở trạng thái `ACTIVE`.
- Kiểm tra tĩnh mã nguồn: 44 hàm JavaScript; 47 inline event handlers đều trỏ tới hàm đã khai báo; không phát hiện ID HTML trùng.
- RLS bật trên các bảng nghiệp vụ và bảng Push nội bộ.
- Quyền anon không có quyền ghi các bảng nghiệp vụ; bảng Push nội bộ chỉ cấp quyền dữ liệu cho `service_role`.
- Quản trị Staging đọc được phản ánh hiện có; tài khoản thường không đọc được phản ánh/công việc/nhật ký.
- Người dùng đã xác nhận danh sách phản ánh hiển thị trong khu vực quản trị trên iPhone.
- Domain Staging ổn định đã được xác nhận gắn với Vercel project `ninhxaso-staging`.

### Dữ liệu Staging tại thời điểm kiểm tra

| Bảng | Số bản ghi |
|---|---:|
| announcements | 0 |
| public_info | 0 |
| feedbacks | 1 |
| tasks | 0 |
| audit_logs | 0 |
| push_outbox | 1 sự kiện chưa xử lý |
| push_subscriptions | 0 |

Do chưa có thông báo, nội dung công khai và công việc, các màn hình tương ứng hiện chưa thể nghiệm thu hiển thị dữ liệu thật. Không tự tạo dữ liệu hiển thị công khai khi chưa có kế hoạch kiểm thử rõ ràng.

### Phát hiện cần khắc phục / xác minh

1. `PUSH_CLIENT_ENABLED` trong `index.html` đang là `true` và VAPID public key đang được nhúng, trong khi validator CI yêu cầu flag `false` và khóa rỗng cho đến khi Staging được phê duyệt. Cần giữ Push ở trạng thái khóa trong đợt kiểm thử hiện tại.
2. Hai Edge Functions `push-register-admin` và `push-unregister-admin` đang hard-code UID Production `96770e00-51d0-494e-91f9-12d2f2dd58fa`; ứng dụng Staging dùng UID `2f555bd7-d87e-4f02-9ac4-553745e5ba3b`. Không thể nghiệm thu đăng ký/hủy thiết bị quản trị trên Staging cho đến khi xử lý cấu hình UID theo môi trường.
3. Nút mã QR hiện chỉ mở màn hình giới thiệu; chưa có chức năng quét mã.
4. Phía người dân chưa có màn hình tra cứu phản ánh đã gửi và xem phản hồi riêng.
5. Dữ liệu `public_info` đang rỗng; các mục thu chi, lịch hoạt động, danh bạ sẽ hiển thị trạng thái “Đang cập nhật...”.
6. Mục PCCC & An toàn có lưu khóa `pcccInfo` nhưng hiện chưa có mục tương ứng ở giao diện Người dân để xem nội dung.
7. Workflow CI chỉ chạy khi push lên nhánh feature đã chỉ định hoặc pull request vào main; nhánh Staging hiện không tự chạy bộ kiểm tra này.
8. Cần kiểm thử Service Worker với deep link ở đường dẫn gốc `/` khi mất mạng; mã hiện tại nhận diện điều hướng `/index.html` riêng, nên chưa đủ bằng chứng rằng deep link gốc được fallback đúng.

## 4. Quy tắc nghiệm thu

- Chỉ đánh dấu **ĐẠT** khi có bằng chứng tương ứng: kết quả truy vấn, log, CI, kiểm thử trên giao diện hoặc xác nhận trực tiếp của người dùng.
- Hạng mục chưa có dữ liệu đầu vào phải ghi **CHỜ DỮ LIỆU**, không đánh dấu lỗi chức năng.
- Hạng mục chưa triển khai phải ghi **CHƯA CÓ CHỨC NĂNG**, không ghi “đạt”.
- Hạng mục bị khóa theo chủ trương an toàn phải ghi **CHƯA KÍCH HOẠT THEO CHỦ TRƯƠNG**.
- Mọi thao tác tạo/sửa/xóa dữ liệu thử phải được giới hạn trên Staging và có bước dọn dữ liệu thử.
- Sau mỗi đợt kiểm tra, cập nhật cả bảng này và `docs/PROJECT_PROGRESS_LOG.md`.


## 5. Khắc phục an toàn vòng đầu — NX-QA-002 (10/12/2026)

Đã sửa trên nhánh `staging/qa-full-app-2026-12-10` và triển khai riêng lên Staging:

1. **Khóa Push ở phía trình duyệt:** `PUSH_CLIENT_ENABLED=false`, VAPID public key để rỗng. Điều này khớp với chủ trương chưa đăng ký thiết bị/gửi Push và với validator fail-closed. Không có subscription mới được tạo.
2. **Sửa định danh quản trị theo môi trường:** hai Edge Functions `push-register-admin` và `push-unregister-admin` chọn UID theo Supabase project ref. Mapping Staging và Production được khai báo riêng; project không nằm trong danh sách sẽ fail-closed. Đã deploy hai hàm lên Supabase Staging, cả hai ACTIVE version 4. Không sửa Edge Functions Production.
3. **Sửa điều hướng offline:** Service Worker nhận diện cả đường dẫn gốc của app và `index.html`, giữ fallback về app shell đã cache cho deep link. Tăng cache lên `ninhxaso-v1.10`.
4. **Mở kiểm thử CI cho Staging:** workflow bổ sung trigger `staging/**` và bước kiểm tra Service Worker root/deep-link; thêm `scripts/validate-sw-navigation.mjs`.
5. **Tăng kiểm soát tĩnh:** Edge Function validator yêu cầu mapping UID theo hai project ref đã khai báo.

### Bằng chứng sau sửa

- Manual static assertions: **PASS** cho cờ Push fail-closed, VAPID rỗng, permission prompt chỉ trong thao tác người dùng, không tự đăng ký khi tải trang, Service Worker root fallback, cache v1.10 và mapping UID trong cả hai Edge Functions.
- Kiểm tra lại JavaScript markup: 44 hàm khai báo; 47 inline event handlers đều có hàm đích; không có ID trùng.
- Vercel Staging deployment: `dpl_3jjcVzXDMriU3roFjyb8Q33SvSiF`, trạng thái **READY**; alias ổn định `https://ninhxaso-staging.vercel.app/` đã chuyển sang deployment mới.
- Kiểm tra runtime logs lỗi/fatal trong cửa sổ 30 phút sau deploy: không có log phù hợp. Đây không thay thế kiểm thử thao tác trên thiết bị.
- Supabase Staging: `push-register-admin` và `push-unregister-admin` đều ACTIVE version 4; đã đọc lại source triển khai và xác nhận mapping Staging/Production có mặt.
- Chưa có GitHub Actions run được trả về cho commit kiểm thử mới nhất; vì vậy CI tự động vẫn **CHỜ XÁC NHẬN**, không được ghi là đạt.
- Chưa gọi endpoint đăng ký/hủy thiết bị; `push_subscriptions` vẫn 0; `push_outbox` vẫn còn 1 sự kiện chưa xử lý; không gửi Push và không tạo cron/scheduler.

### Các mục chưa giải quyết

- QR scanner chưa được triển khai.
- Người dân chưa có màn hình tra cứu phản ánh và xem phản hồi riêng.
- PCCC & An toàn chưa có điểm hiển thị tương ứng ở phía Người dân.
- Nội dung thông báo, thu chi, lịch, danh bạ và công việc chưa có dữ liệu Staging để kiểm thử đầy đủ.
- Chưa nghiệm thu thao tác thực tế trên iPhone sau bản cập nhật v1.10.


## 6. Kiểm thử iPhone và hoàn thiện biểu mẫu phản ánh — NX-QA-003 (10/12/2026)

- C-01: người dùng mở lại PWA Staging, thanh đồng bộ báo màu xanh — **ĐẠT Ở BƯỚC KẾT NỐI BAN ĐẦU**.
- C-07/C-08: người dùng xác nhận form có Loại, Người gửi, Nội dung; đã xem danh sách 4 loại cũ. Chưa gửi bản ghi thử mới.
- Danh mục sau khi cập nhật: Phản ánh sự cố; Góp ý cộng đồng; Vệ sinh môi trường; An ninh trật tự; Hạ tầng, điện, nước, đường giao thông; Khác.
- Biểu mẫu mới có thêm Địa điểm xảy ra và Ảnh đính kèm; hai trường này không bắt buộc. Nội dung bắt buộc tối thiểu 5 ký tự, tối đa 2.000 ký tự. Địa điểm tối đa 250 ký tự. **Giới hạn 2 MB/1 ảnh trong ghi nhận ban đầu đã được thay thế bởi NX-QA-004: tối đa 3 ảnh gốc, mỗi ảnh tối đa 10 MB, tự động nén trước khi gửi.**
- Ảnh được lưu trong bucket private feedback-attachments; người dân không có quyền đọc trực tiếp. Chỉ hai UID quản trị Staging/Production được phép đọc object qua policy; giao diện quản trị tạo signed URL 5 phút. Upload đi qua Edge Function có rate limit sẵn có, kiểm tra kích thước/MIME/chữ ký file.
- Supabase Staging migration 20261210144024_feedback_location_private_attachments: **APPLIED**. Edge Function feedback-create: **ACTIVE version 5**.
- Các bước còn chờ: CI trên commit mới; deploy giao diện lên Vercel Staging; người dùng kiểm thử chọn loại, gửi không ảnh, gửi có địa điểm, gửi có ảnh; Ban điều hành xem ảnh/địa điểm; xác minh RLS và dọn dữ liệu thử nếu có.
- Không gửi Push, không thay đổi Production hoặc main.

- CI mới nhất trên commit d4a4c63e4f707b548aebed084ccd54263870a987: run ID 48571912585 — **SUCCESS**, tất cả bước đều đạt, bao gồm SQL migrations/PostgreSQL và Deno type-check.
- Vercel Staging deployment dpl_AwYjdhRpRDrFu3wQqWzdsXzymvjF — **READY**, target staging; alias https://ninhxaso-staging.vercel.app/ đã được xác minh trỏ về deployment này. Chưa nghiệm thu giao diện/ảnh trên iPhone sau deploy.

- Service Worker cache được tăng lên v1.11 để iPhone tải giao diện biểu mẫu mới; script validate-sw-navigation.mjs kiểm tra v1.11. CI run #501 (48573298860) — **SUCCESS** toàn bộ.
- Vercel deployment cuối cùng dpl_9fDk2Trm4Ftx3QhaoJvTN1fZvCX4 — **READY**, file tree đủ 5 tài nguyên app; alias ổn định https://ninhxaso-staging.vercel.app/ trỏ đúng deployment.

## 7. Nâng cấp ảnh phản ánh — NX-QA-004 (10/12/2026)

- Phương án đã được người dùng duyệt: tối đa 3 ảnh cho một phản ánh; mỗi ảnh gốc tối đa 10 MB; tự động nén ảnh trước khi tải lên.
- Giao diện cho phép chọn nhiều ảnh, tối đa 3; chỉ nhận JPEG/PNG/WEBP. Ảnh được nén về WebP tối đa 900 KB/ảnh trên thiết bị trước khi gọi Edge Function.
- Edge Function Staging version 6 xác minh chữ ký file và MIME, chặn quá 3 ảnh, chặn ảnh sau nén vượt 900 KB; upload riêng tư. Nếu một ảnh lỗi, các object vừa upload trong lượt đó được dọn để không lưu thiếu bộ ảnh.
- Cột image_paths lưu danh sách đường dẫn; image_path cũ vẫn được giữ và đồng bộ ảnh đầu tiên để tương thích. Giao diện Ban điều hành có nút xem riêng từng ảnh qua signed URL 5 phút.
- Bucket feedback-attachments: private, giới hạn cấu hình 10 MB, chỉ JPEG/PNG/WEBP. Người dân không được đọc object trực tiếp; policy đọc ảnh của quản trị giữ nguyên.
- Migration 20261225000000_feedback_multiple_attachments đã áp dụng trên Staging. Đã kiểm tra có 3 phản ánh hiện hữu, 1 đường dẫn ảnh cũ đã được backfill; không có hàng nào vượt giới hạn 3 ảnh.
- CI run #509 / ID 48575641250: **SUCCESS**. Vercel deployment dpl_BudGSrU7EyzAWm85yTN4dxdZcUy5: **READY**, alias ổn định đã được xác minh.
- **Chờ kiểm thử trực tiếp trên iPhone:** chọn 2–3 ảnh, trong đó có ảnh gốc gần 10 MB; gửi và xác minh Ban điều hành mở được từng ảnh. Chưa đánh dấu nghiệm thu end-to-end.
- Bổ sung cache PWA: Service Worker đã tăng lên v1.12 để iPhone nhận giao diện mới. CI run #513 / ID 48576103887: **SUCCESS** toàn bộ.
- Deployment cuối cùng dpl_3eEBJN5takTBvCnEv56hHrxk6cd2: **READY**; alias https://ninhxaso-staging.vercel.app/ đã được xác minh trỏ về deployment cuối. Deployment dpl_BudGSrU7EyzAWm85yTN4dxdZcUy5 trước đó đã được thay thế.