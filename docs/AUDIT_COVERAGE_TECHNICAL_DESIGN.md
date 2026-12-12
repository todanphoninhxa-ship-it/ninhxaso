# NINH XÁ SỐ — Rà soát độ phủ nhật ký kiểm toán và thiết kế kỹ thuật

- Ngày: 12/12/2026
- Nhánh gốc: `staging/communication-workspace-2026-12-12`
- Commit gốc đã rà soát: `19c73f63d19fcb1410aabd61a62bd8eb9fce7380`
- Phạm vi tài liệu: rà soát tĩnh mã nguồn và đề xuất thay đổi; **không phải thay đổi triển khai**.

## 1. Kết luận điều hành

Trên mã nguồn tại commit gốc, `logAudit()` hiện có 9 điểm gọi tại 3 nhóm:

| Nhóm | Hành động hiện có | Số điểm gọi |
|---|---|---:|
| `announcements` | `TAO_THONG_BAO`, `SUA_THONG_BAO` | 2 |
| `tasks` | `THEM_CONG_VIEC`, `SUA_CONG_VIEC`, `CAP_NHAT_KET_QUA_CONG_VIEC`, `DOI_TRANG_THAI_VIEC`, `LUU_TRU_CONG_VIEC`, `KHOI_PHUC_CONG_VIEC` | 6 |
| `public_info` | `CAP_NHAT_THONG_TIN` | 1 |
| **Tổng** | | **9** |

Hàm `logAudit()` và bảng `audit_logs` là tuyến kiểm toán trung tâm. Các bảng lịch sử chuyên biệt hiện hữu như `feedback_events`, `feedback_status_history`, `feedback_content_history`, lịch sử công việc và lịch sử phiên bản truyền thông vẫn có giá trị nghiệp vụ riêng. Không thay thế, xóa hoặc ghi đè các lịch sử đó.

## 2. Phát hiện theo phân hệ

### 2.1. Thông báo (`announcements`)

**Đã có:** tạo và sửa thông báo gọi `logAudit()`.

**Cần bổ sung/đánh giá trong diff:**
- Ghi nhận lần mở xem chi tiết một thông báo trong khu vực quản lý, nếu là thao tác xem hồ sơ cụ thể; không ghi từng lần tải lại danh sách nền.
- Bổ sung `before_data` và `after_data` cho sửa đổi, tối thiểu các trường nghiệp vụ thực sự thay đổi.
- Kiểm tra các chuyển trạng thái công bố/thu hồi/ẩn nếu có ở mã nguồn; chỉ thêm sự kiện cho thao tác thực sự tồn tại, không suy đoán thêm nút hoặc trạng thái.

### 2.2. Công việc (`tasks`)

**Đã có:** tạo, sửa, cập nhật kết quả, đổi trạng thái, lưu trữ, khôi phục gọi `logAudit()`.

**Đã có lịch sử riêng:** `logTaskEvent()` ghi tạo/sửa, kết quả, trạng thái, lưu trữ/khôi phục và sự kiện tệp đính kèm.

**Khoảng trống:**
- Các điểm gọi trung tâm hiện chưa truyền đầy đủ dữ liệu trước/sau và lý do; lịch sử chi tiết hiện nằm ở `task_events` (qua `logTaskEvent`).
- Thêm/gỡ tệp đang ghi lịch sử riêng nhưng chưa có sự kiện trung tâm tương ứng.
- Mở xem chi tiết công việc trong khu vực quản lý chưa có sự kiện trung tâm.

**Thiết kế:** giữ `logTaskEvent()` làm lịch sử chi tiết công việc; bổ sung sự kiện tổng hợp tương ứng vào `audit_logs`, dùng chung `entity_id=task_id` và metadata tham chiếu `task_event_id` nếu có. Không sao chép nội dung tệp, đường dẫn lưu trữ riêng tư hoặc dữ liệu nhạy cảm vào nhật ký trung tâm.

### 2.3. Phản ánh (`feedbacks`)

**Hiện trạng đã xác minh:**
- Giao diện gọi Edge Function `feedback-portal` cho phản hồi của quản lý, đổi trạng thái, lưu trữ, khôi phục, xóa vĩnh viễn, xem lịch sử và xét duyệt yêu cầu đính chính/thu hồi.
- Edge Function ghi lịch sử chuyên biệt vào `feedback_events`, `feedback_status_history` và `feedback_content_history`.
- Chưa tìm thấy lời gọi `logAudit()` ở các thao tác quản lý phản ánh trong `index.html`; Edge Function `feedback-portal` cũng chưa ghi `audit_logs`.

**Khoảng trống cần xử lý:**
- Ghi nhật ký trung tâm cho các thao tác quản trị thành công: trả lời, đổi trạng thái, lưu trữ, khôi phục, xóa vĩnh viễn, chấp thuận/từ chối yêu cầu.
- Ghi nhận xem hồ sơ chi tiết và xem lịch sử ở mức hồ sơ cụ thể; không ghi các lần đồng bộ/tải danh sách tự động.
- Bảo đảm thao tác xóa vĩnh viễn có bản ghi kiểm toán độc lập được ghi trước khi dữ liệu phản ánh bị xóa. Không đưa nội dung phản ánh, mã truy cập hoặc ảnh đính kèm vào payload kiểm toán.

**Lưu ý kiến trúc:** thao tác quản lý phản ánh chạy qua Edge Function và dùng quyền máy chủ. Không chỉ thêm lời gọi từ trình duyệt sau khi API trả về; thiết kế cuối cần bảo đảm sự kiện kiểm toán không bị bỏ qua nếu luồng xử lý kết thúc bất thường. Đề xuất tích hợp ghi audit phía máy chủ trong `feedback-portal`, trong cùng luồng nghiệp vụ và trước thao tác phá hủy dữ liệu. Cần kiểm thử tính nguyên tử/khả năng xử lý lỗi trước khi triển khai.

### 2.4. Soạn tin truyền thông (`communication_contents`, `communication_channel_versions`, `communication_templates`)

**Hiện trạng đã xác minh:** `communication.js` không có lời gọi `logAudit()`. Có các trường người tạo/người sửa/người lưu trữ và lịch sử phiên bản theo kênh.

**Khoảng trống:**
- Tạo/sửa nội dung gốc; lưu trạng thái bản nháp/hoàn thiện.
- Tạo/cập nhật phiên bản theo kênh.
- Tạo/sửa mẫu; lưu trữ/khôi phục mẫu.
- Lưu trữ/khôi phục nội dung truyền thông.
- Tạo nội dung mới từ mẫu.
- Xem hồ sơ/phiên bản cụ thể và thao tác khôi phục phiên bản vào ô soạn.

**Thiết kế:** ghi các thay đổi dữ liệu và thao tác quản trị nêu trên vào `audit_logs`; giữ nguyên lịch sử phiên bản. Sao chép nội dung ra clipboard không phải là thay đổi dữ liệu trên hệ thống, nên không đưa vào đợt này trừ khi chủ dự án duyệt riêng.

### 2.5. Thông tin công khai (`public_info`)

**Đã có:** cập nhật `public_info` gọi `CAP_NHAT_THONG_TIN`.

**Khoảng trống:** payload hiện chỉ truyền tên khóa; chưa có dữ liệu trước/sau hoặc lý do. Thiết kế bổ sung before/after đã lọc theo trường, không lưu thông tin liên hệ nhạy cảm hoặc nội dung vượt giới hạn.

### 2.6. Các phân hệ tài chính dự kiến

Các tab tài chính đã được duyệt nghiệp vụ/thiết kế dữ liệu nhưng chưa được lập trình thành giao diện và luồng giao dịch. Vì vậy không thể báo cáo là đã tích hợp hoặc có thể thêm lời gọi vào các hàm chưa tồn tại.

Khi triển khai tài chính, phạm vi nhật ký phải bao gồm xem hồ sơ/giao dịch cụ thể, tạo, sửa, điều chỉnh, phê duyệt/từ chối, hủy/thu hồi, khôi phục, thay đổi trạng thái và xuất báo cáo; lưu người thực hiện, thời điểm, đối tượng, trước/sau, lý do/chứng từ tham chiếu, kết quả và kỳ báo cáo. Không ghi bí mật, mã định danh truy cập hoặc toàn bộ tài liệu đính kèm vào `audit_logs`.

## 3. Thiết kế kỹ thuật đề xuất

### 3.1. Kiến trúc chung

1. `audit_logs` tiếp tục là sổ kiểm toán trung tâm, append-only; không sửa/xóa bản ghi đã ghi.
2. `logAudit()` tiếp tục tạo `event_id` ổn định, ghi hàng đợi IndexedDB trước, sau đó gửi tới Edge Function `audit-write`.
3. `audit-write` tiếp tục xác thực người thực hiện ở phía máy chủ, kiểm tra action/module, chống ghi trùng theo `event_id`, và chỉ dùng service role ở phía máy chủ.
4. Các luồng nghiệp vụ có Edge Function riêng (đặc biệt `feedback-portal`) phải ghi audit ở phía máy chủ; không dựa hoàn toàn vào JavaScript phía trình duyệt.
5. Lịch sử chuyên biệt vẫn được giữ. Sự kiện trung tâm có thể tham chiếu ID lịch sử chuyên biệt để truy vết hai chiều.

### 3.2. Hợp đồng sự kiện

Mỗi sự kiện đề xuất mang tối thiểu:
- `event_id`, `request_id`: UUID chống ghi trùng và gom cùng một yêu cầu.
- `actor_user_id`, `actor_email`: do máy chủ xác định từ phiên đã xác thực, không nhận từ payload trình duyệt.
- `action`, `module`, `entity_type`, `entity_id`.
- `before_data`, `after_data`: chỉ trường nghiệp vụ cần truy vết; đã lọc dữ liệu cá nhân/bí mật.
- `reason`: bắt buộc với điều chỉnh, từ chối, lưu trữ/khôi phục/xóa khi quy trình yêu cầu lý do.
- `result`: tối thiểu phân biệt `success` và `failure`; trạng thái bị từ chối chỉ ghi khi máy chủ xác định được actor và lý do từ chối. Không coi thông báo đồng bộ ở giao diện là bằng chứng thành công.

Hiện tại `audit-write` đang gán cố định `result='success'`, `source='web'` và allowlist action mới gồm 9 mã nêu tại mục 1. Đây là thay đổi hợp đồng cần được cập nhật đồng bộ ở client, Edge Function, validator và kiểm thử; không chỉ thêm tên action vào một phía.

### 3.3. Danh mục action đề xuất

| Module | Action đề xuất | Phạm vi |
|---|---|---|
| `announcements` | `XEM_CHI_TIET_THONG_BAO` | Xem hồ sơ cụ thể trong quản lý |
| `announcements` | giữ `TAO_THONG_BAO`, `SUA_THONG_BAO` | Bổ sung before/after |
| `tasks` | `XEM_CHI_TIET_CONG_VIEC` | Xem hồ sơ cụ thể |
| `tasks` | giữ 6 action hiện có | Bổ sung before/after/reason phù hợp |
| `tasks` | `THEM_TEP_CONG_VIEC`, `GO_TEP_CONG_VIEC` | Gắn tham chiếu sự kiện task history |
| `feedbacks` | `XEM_HO_SO_PHAN_ANH`, `XEM_LICH_SU_PHAN_ANH` | Xem hồ sơ cụ thể/lịch sử |
| `feedbacks` | `PHAN_HOI_PHAN_ANH`, `DOI_TRANG_THAI_PHAN_ANH`, `LUU_TRU_PHAN_ANH`, `KHOI_PHUC_PHAN_ANH`, `XOA_PHAN_ANH_VINH_VIEN` | Thao tác quản trị |
| `feedbacks` | `DUYET_YEU_CAU_DINH_CHINH`, `TU_CHOI_YEU_CAU_DINH_CHINH`, `DUYET_YEU_CAU_THU_HOI`, `TU_CHOI_YEU_CAU_THU_HOI` | Xét duyệt yêu cầu |
| `communication` | `TAO_NOI_DUNG_TRUYEN_THONG`, `SUA_NOI_DUNG_TRUYEN_THONG`, `HOAN_THIEN_NOI_DUNG_TRUYEN_THONG` | Nội dung gốc |
| `communication` | `CAP_NHAT_PHIEN_BAN_KENH`, `KHOI_PHUC_PHIEN_BAN_SOAN` | Phiên bản theo kênh |
| `communication` | `TAO_MAU_TRUYEN_THONG`, `SUA_MAU_TRUYEN_THONG`, `LUU_TRU_MAU_TRUYEN_THONG`, `KHOI_PHUC_MAU_TRUYEN_THONG`, `TAO_NOI_DUNG_TU_MAU` | Thư viện mẫu/nội dung |
| `communication` | `LUU_TRU_NOI_DUNG_TRUYEN_THONG`, `KHOI_PHUC_NOI_DUNG_TRUYEN_THONG`, `XEM_PHIEN_BAN_TRUYEN_THONG` | Lưu trữ/khôi phục/xem |
| `public_info` | giữ `CAP_NHAT_THONG_TIN` | Bổ sung before/after |

Danh mục trên là đề xuất kỹ thuật để duyệt. Mã action chỉ được thêm khi cả frontend và backend cùng hỗ trợ.

### 3.4. Không ghi nhật ký gây nhiễu

Không ghi:
- Đồng bộ nền, tải lại danh sách tự động, polling, render lại giao diện.
- Mở trang tổng quan chung hoặc mỗi lần chuyển tab nếu không mở hồ sơ cụ thể.
- Sao chép nội dung ra clipboard.
- Thao tác người dùng hủy ở hộp xác nhận trước khi gửi yêu cầu.
- Nội dung bí mật, mã truy cập phản ánh, access token, khóa API, file nhị phân hoặc toàn bộ dữ liệu cá nhân.

### 3.5. Ranh giới dữ liệu người dân

Các thao tác do người dân thực hiện trên phản ánh hiện có sổ lịch sử chuyên biệt và cơ chế mã truy cập riêng. Đợt này tập trung bổ sung kiểm toán trung tâm cho thao tác quản trị có xác thực; không thay đổi cơ chế truy cập công dân, không ghi mã truy cập vào `audit_logs`. Nếu cần gom cả sự kiện công dân vào sổ trung tâm, phải có thiết kế riêng về actor ẩn danh, quyền riêng tư và chống giả mạo.

## 4. Danh sách file dự kiến thay đổi khi triển khai (chưa thay đổi trong nhánh này)

| File | Thay đổi dự kiến |
|---|---|
| `index.html` | Thêm lời gọi audit cho thao tác quản lý phản ánh/công việc/thông báo/thông tin; truyền before/after/reason; không ghi các lần sync nền |
| `communication.js` | Thêm audit cho thao tác nội dung, phiên bản và mẫu; giữ nguyên lịch sử phiên bản |
| `supabase/functions/feedback-portal/index.ts` | Ghi audit phía máy chủ cho thao tác quản trị phản ánh; bảo đảm xóa có audit trước khi xóa dữ liệu |
| `supabase/functions/audit-write/audit-core.ts` | Mở rộng allowlist action/module và validate kết quả |
| `supabase/functions/audit-write/index.ts` | Nhận kết quả hợp lệ, vẫn tự xác định actor và source; không tin actor do client gửi |
| `scripts/tests/audit-write.test.ts` | Bổ sung test action/module/result, idempotency, payload lọc dữ liệu |
| `scripts/validate-audit-coverage.mjs` (mới) | Kiểm tra action được khai báo đồng bộ và các luồng bắt buộc có lời gọi audit |
| `.github/workflows/validate-ninhxa-v1.yml` | Chạy validator mới trong CI |

Không dự kiến migration thay đổi cấu trúc bảng ở bước đầu nếu các cột hiện có đáp ứng hợp đồng. Nếu cần thay đổi schema hoặc quyền, sẽ có migration riêng trong diff và phải trình duyệt riêng.

## 5. Kế hoạch kiểm thử bắt buộc

1. Mỗi action thành công tạo đúng một bản ghi kiểm toán; retry cùng `event_id` không tạo trùng.
2. Lỗi nghiệp vụ không được ghi nhầm là `success`; kiểm tra đường đi `failure` và từ chối.
3. `actor_user_id` do server xác định; không thể giả mạo actor qua payload.
4. `module` phải khớp allowlist của `action`.
5. `before_data`/`after_data` phản ánh đúng trường đã đổi; không chứa mã truy cập, token, ảnh hoặc dữ liệu không cần thiết.
6. Xóa phản ánh: audit phải được ghi trước khi xóa; nếu ghi audit thất bại thì không thực hiện xóa.
7. Mọi lịch sử hiện hữu (`feedback_events`, `feedback_status_history`, `feedback_content_history`, task history, communication version history) vẫn còn nguyên và vẫn đọc được.
8. Không có audit phát sinh từ polling/sync/render tự động.
9. CI chạy validator và test hợp đồng; Staging chỉ triển khai sau khi chủ dự án duyệt diff mã nguồn.
10. Production không nằm trong phạm vi.

## 6. Giới hạn và trạng thái

- Đây là rà soát tĩnh mã nguồn tại commit nêu trên; chưa phải kiểm thử runtime từng thao tác.
- Các thao tác tài chính tương lai không thể đánh dấu đã có audit vì giao diện/nghiệp vụ tài chính mới chưa được triển khai.
- Nhánh này chỉ chứa tài liệu thiết kế để xem xét. Không thay đổi `index.html`, `communication.js`, Edge Functions, migrations, dữ liệu Supabase hoặc cấu hình Vercel.
- Chưa tạo PR merge; chưa chạy deploy/CI; chưa áp dụng Staging/Production.
