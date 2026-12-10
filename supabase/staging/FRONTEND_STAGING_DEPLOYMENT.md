# FRONTEND STAGING — NINH XÁ SỐ V1

Cập nhật 10/12/2026.

## Vercel
- Project: `ninhxaso-staging`
- Project ID: `prj_YXIbjFO5LjwnTdst0YMU5Diz0LX4`
- Deployment ID: `dpl_vwwQcNP1PmTYx2ePTDjkcXzbzxSf`
- URL: `https://ninhxaso-staging.vercel.app/`
- State: `READY`
- SSO protection: enabled, `all_except_custom_domains`
- Git integration: chưa kết nối; deployment hiện tại được tạo từ file upload inline.

## Source
- Git branch: `staging/vercel-preview-2026-12-10`
- Commit: `e5ceeac8985c46b90a265cd6d579344adfd21afe`
- Files: `index.html`, `manifest.json`, `sw.js`, `notification-icon.svg`, `notification-badge.svg`.
- Frontend trỏ tới Supabase staging ref `myxzhantovuukuxqldah`.
- Không chứa Supabase service-role key.
- `PUSH_CLIENT_ENABLED=false`; `PUSH_VAPID_PUBLIC_KEY` trống.

## Verification
- Trang chủ: HTTP 200.
- `manifest.json`: HTTP 200.
- `sw.js`: HTTP 200.
- `notification-icon.svg`: HTTP 200.
- `notification-badge.svg`: HTTP 200.
- HTML được đọc lại từ deployment; không chứa Supabase production URL/key.
- Không gửi phản ánh thật, không đăng ký thiết bị, không gửi Push.

## Important
Vercel báo deployment `target=production` vì đây là deployment mặc định trong project độc lập `ninhxaso-staging`. Không được hiểu đây là production NINH XÁ SỐ. Project staging riêng, không custom domain production và SSO protection đang bật. Không thay đổi GitHub Pages production hoặc Supabase production.

## Secrets setup
- Dashboard: `https://supabase.com/dashboard/project/myxzhantovuukuxqldah/functions/secrets`.
- Add custom variables: `NX_ALLOWED_ORIGIN`, `NX_RATE_LIMIT_SALT`, `NX_PUSH_DISPATCH_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- Supabase hosted Edge Functions provide standard variables such as `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`; verify they appear in the runtime, do not paste their values into chat.
- `VAPID_SUBJECT` must use the real contact email confirmed by project owner.

## Remaining blockers
1. Supabase Dashboard staging: cấu hình custom secrets, trong đó `NX_ALLOWED_ORIGIN=https://ninhxaso-staging.vercel.app`.
2. Deploy 6 Edge Functions sau khi secrets sẵn sàng.
3. Kiểm thử chức năng với tài khoản/thiết bị thử nghiệm; chưa bật Push cho người dân.
4. Kết nối Git tự động cho Vercel project sau khi GitHub API rate limit được giải quyết.
