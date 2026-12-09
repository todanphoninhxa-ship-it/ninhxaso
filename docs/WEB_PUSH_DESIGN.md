# NINH XÁ SỐ V1 — Thiết kế Web Push và định danh phản ánh (bản rà soát)

Trạng thái: thiết kế kỹ thuật, chưa triển khai gửi push và chưa chạy trên Supabase.
Nhánh: `feature/audit-push-notifications-2026-12-10`

## 1. Hiện trạng đã xác minh từ mã nguồn

- Ứng dụng đang dùng Supabase Auth cho tài khoản quản trị.
- Tài khoản quản trị được xác định bằng UID đã được chủ dự án cung cấp.
- Người dân gửi phản ánh ẩn danh qua bảng `feedbacks`; hiện chỉ gửi `type`, `author`, `content`.
- Bảng `feedbacks` có `admin_reply`, nhưng chưa có định danh thiết bị/người gửi.
- `sw.js` hiện chỉ là service worker cache shell; chưa có listener `push` hoặc `notificationclick`.
- `index.html` chưa đăng ký service worker, chưa gọi Notification API hoặc PushManager.
- Chưa có backend gửi Web Push và chưa có lưu subscription.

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
