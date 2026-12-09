-- NINH XÁ SỐ V1
-- Bản nháp migration bảo vệ RLS theo UID tài khoản Ban điều hành.
-- CHỈ LƯU TRÊN NHÁNH THỬ NGHIỆM. Chưa chạy trên Supabase.
-- Trước khi áp dụng: xác nhận UID quản trị và kiểm thử trên môi trường thử nghiệm.

begin;

-- ANNOUNCEMENTS: người dân chỉ đọc thông báo đã công khai;
-- tài khoản quản trị duy nhất được toàn quyền.
alter policy "Quan tri toan quyen thong bao"
  on public.announcements
  to authenticated
  using (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  with check (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- AUDIT LOGS: chỉ tài khoản quản trị được đọc/ghi/sửa/xóa nhật ký.
alter policy "Quan tri xem va ghi nhat ky"
  on public.audit_logs
  to authenticated
  using (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  with check (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- FEEDBACKS: bỏ chính sách SELECT công khai vì USING (true) làm lộ mọi phản ánh.
drop policy if exists "Dan xem phan anh" on public.feedbacks;

-- Giữ nguyên chính sách gửi phản ánh công khai (INSERT, độ dài 5-2000 ký tự).
-- Tài khoản quản trị duy nhất được đọc và quản lý toàn bộ phản ánh.
alter policy "Quan tri toan quyen phan anh"
  on public.feedbacks
  to authenticated
  using (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  with check (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- PUBLIC INFO: mọi người tiếp tục đọc thông tin chung;
-- chỉ tài khoản quản trị được thêm/sửa/xóa.
alter policy "Quan tri toan quyen thong tin chung"
  on public.public_info
  to authenticated
  using (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  with check (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

-- TASKS: chỉ tài khoản quản trị được truy cập và quản lý công việc.
alter policy "Quan tri toan quyen cong viec"
  on public.tasks
  to authenticated
  using (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid)
  with check (auth.uid() = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid);

commit;
