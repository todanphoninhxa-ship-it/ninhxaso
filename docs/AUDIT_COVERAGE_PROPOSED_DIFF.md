# NINH XÁ SỐ — Bản diff đề xuất (chưa áp dụng mã nguồn)

Tài liệu này đi cùng `AUDIT_COVERAGE_TECHNICAL_DESIGN.md`. Đây là **diff kế hoạch theo từng file**, không phải unified patch có thể áp dụng trực tiếp. Không có dòng mã chạy nào bị thay đổi trong nhánh review này.

## 1. Phạm vi diff dự kiến

| File | Loại thay đổi | Nội dung diff dự kiến | Rủi ro cần kiểm soát |
|---|---|---|---|
| `index.html` | Sửa | Bổ sung audit cho các thao tác quản trị phản ánh; thêm metadata before/after/reason cho thao tác hiện hữu; thêm audit khi mở hồ sơ chi tiết và lịch sử | Không làm lộ nội dung phản ánh; không gửi access code; không ghi sync nền |
| `communication.js` | Sửa | Bổ sung audit sau khi lưu nội dung, phiên bản kênh, mẫu; lưu trữ/khôi phục; tạo nội dung từ mẫu; ghi nhận xem phiên bản cụ thể | Không tạo event khi chỉ render hoặc tải lại dữ liệu; không ghi nội dung đầy đủ vào detail |
| `supabase/functions/feedback-portal/index.ts` | Sửa | Thêm helper ghi audit phía máy chủ cho action quản trị; ghi trước khi xóa vĩnh viễn; không chấp nhận actor từ request body | Nếu audit lỗi, phải dừng thao tác phá hủy; tránh trường hợp nghiệp vụ đã đổi nhưng audit không được ghi |
| `supabase/functions/audit-write/audit-core.ts` | Sửa | Mở rộng allowlist action/module; validate `result`; kiểm tra giới hạn và lọc metadata | Client/server phải cùng allowlist; không cho client chọn actor |
| `supabase/functions/audit-write/index.ts` | Sửa | Lưu `result` đã được validate; tiếp tục xác định actor bằng token; giữ idempotency | Không hạ điều kiện xác thực hiện tại; không mở quyền cho citizen trong đợt này |
| `scripts/tests/audit-write.test.ts` | Sửa | Test action/module/result, idempotency, actor, dữ liệu nhạy cảm | Test phải dùng dữ liệu giả và rollback |
| `scripts/validate-audit-coverage.mjs` | Thêm | Validator kiểm tra mapping action/module, tên action và các điểm gọi bắt buộc | Không chỉ grep chuỗi đơn giản; cần test theo mẫu cú pháp để tránh false positive |
| `.github/workflows/validate-ninhxa-v1.yml` | Sửa | Gọi validator audit coverage trong CI | Không làm thay đổi pipeline deploy |

## 2. Các đoạn thay đổi trọng tâm

### 2.1. Hợp đồng action/module

- Client `auditModuleForAction()` và server `ACTION_MODULE` phải dùng cùng danh sách action.
- Mỗi action chỉ thuộc một module.
- Unknown action hoặc module mismatch phải bị từ chối; không tự động gán vào module mặc định.

### 2.2. Metadata trước/sau

Với thao tác sửa, client chỉ gửi trường thay đổi cần thiết. Ví dụ dạng payload dự kiến:

```js
await logAudit('SUA_CONG_VIEC', id, {
  entity_type: 'task',
  entity_id: id,
  before_data: { status: before.status },
  after_data: { status: updated.status },
  reason: reason || null
});
```

Đây là minh họa hợp đồng, không phải patch đã được kiểm thử. Bản code cuối phải lấy giá trị trước/sau từ dữ liệu thực tế đã đọc/đã lưu, không tự suy ra.

### 2.3. Phản ánh — ghi phía máy chủ

Luồng đề xuất:

1. Xác thực admin và lấy actor từ JWT ở `feedback-portal`.
2. Đọc bản ghi hiện tại và xác định action hợp lệ.
3. Ghi sự kiện kiểm toán với actor do server xác định, `feedback_id`, action, before/after đã lọc và reason.
4. Với thao tác thay đổi thông thường: chỉ trả thành công sau khi cả thao tác nghiệp vụ và lịch sử chuyên biệt đã thành công; xác định rõ cách xử lý khi audit thất bại.
5. Với xóa vĩnh viễn: ghi audit thành công trước khi xóa; nếu audit thất bại thì không xóa.

Không ghi `accessCode`, nội dung đầy đủ, ảnh, token hoặc dữ liệu riêng tư vào `audit_logs`.

### 2.4. Phân biệt kết quả

Hiện writer gán cố định `result='success'`. Bản sửa cần định nghĩa rõ:
- `success`: nghiệp vụ đã hoàn tất thành công.
- `failure`: yêu cầu hợp lệ nhưng nghiệp vụ thất bại.
- `denied`: máy chủ xác định actor đã xác thực nhưng không có quyền thực hiện.
 
Không ghi `success` chỉ vì client đã đưa event vào hàng đợi. Chỉ xác nhận đã đồng bộ khi server trả `RECORDED` hoặc `ALREADY_RECORDED`.

## 3. Những việc cố ý không đưa vào diff

- Không thay đổi migration, quyền RLS/GRANT hoặc trigger append-only đã triển khai.
- Không thay đổi dữ liệu hiện có.
- Không thay đổi giao diện hoặc nghiệp vụ tài chính mới.
- Không ghi log mọi lần polling, đồng bộ, tải danh sách hoặc render.
- Không ghi hành vi citizen vào `audit_logs` trong đợt này; lịch sử citizen hiện có vẫn được giữ.
- Không bật push, không gửi thông báo cho người dân.
- Không deploy Staging hoặc Production.

## 4. Cổng duyệt trước khi viết patch mã nguồn

Chỉ sau khi anh duyệt thiết kế này, mới tạo một nhánh code riêng để sửa các file ở mục 1, chạy kiểm tra tĩnh/CI và trình unified diff thực tế. Sau khi anh duyệt unified diff, mới xem xét triển khai Staging theo một phê duyệt riêng.

## 5. Trạng thái hiện tại

- [x] Đã rà soát mã nguồn trên commit gốc.
- [x] Đã lập ma trận hiện trạng và khoảng trống.
- [x] Đã lập thiết kế kỹ thuật.
- [x] Đã lập kế hoạch diff theo file.
- [ ] Chưa viết patch mã nguồn.
- [ ] Chưa chạy CI cho thay đổi audit coverage.
- [ ] Chưa triển khai Staging.
- [ ] Chưa thay đổi Production.
