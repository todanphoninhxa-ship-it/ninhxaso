# NINH XA SO V1 - Web Push deployment checklist

Status: implementation draft on feature branch only. Nothing in this folder has been deployed to Supabase or GitHub Pages production. CI run 439 passed on commit `4effd5f1cf154eeb059a200314d4e17e7a2d1667`: 15 migrations on PostgreSQL fixture, fail-closed idempotency postflight, integration tests, dispatcher validators, fail-closed client/CORS checks, six Edge Function security invariants, Retry-After, provider/lease fault injection and Deno type-check. Live staging/runtime validation remains outstanding.

## Migration order

Before any staging migration, run the read-only security inventory at `supabase/diagnostics/20261210_push_security_preflight.sql`. Save its output and reconcile every existing policy, grant, RLS flag, function owner/ACL and trigger. Do not proceed if any policy or grant differs from the assumptions in the RLS migration.

Apply only to a staging Supabase project after taking a backup and reviewing current schema/policies:

1. `20261210000000_web_push_tables.sql`
2. `20261211000000_feedback_push_atomic_rpc.sql`
3. `20261212000000_announcement_push_events.sql`
4. `20261213000000_web_push_worker_rpc.sql`
5. `20261214000000_push_rate_limits.sql`
6. `20261215000000_secure_rls_admin_uid.sql` (review policy names and test anon/admin/other-authenticated access)
7. `20261216000000_feedback_resolution_push.sql` (adds the resolved-feedback event).
8. `20261216010000_feedback_idempotency.sql` (must be applied before deploying the current `feedback-create` handler; adds the unique request key and five-argument RPC so network retries cannot create duplicate feedback/outbox events).
   After applying it, run `supabase/diagnostics/20261210_feedback_idempotency_postflight.sql`; all four result columns must be `true`; the script raises an exception and stops if any condition fails. Deploy `feedback-create` only after it passes.
9. Deploy and test the registration/unregistration functions and `feedback-create` with staging secrets; do not deploy or invoke `push-dispatch` yet.
10. `20261217000000_feedback_edge_only.sql` only after `feedback-create` passes end-to-end; it removes direct anonymous INSERT from `feedbacks`.
11. `20261218000000_outbox_lease_recovery.sql` upgrades worker claims to lease-token ownership and adds audited dead-letter recovery.
12. `20261219000000_outbox_delivery_ledger.sql` adds immutable recipient snapshots and per-device delivery status.
13. `20261220000000_push_retry_after.sql` extends completion RPC with bounded provider `Retry-After` scheduling.
14. `20261221000000_push_fair_chunking.sql` adds fair slice yield/resume, independent lease-expiration accounting and audited recovery reset.
15. `20261222000000_push_fair_queue_indexes.sql` adds indexes for fair claim order, expired leases and pending delivery cursors.
16. `20261223000000_push_snapshot_in_database.sql` moves recipient selection/snapshot insertion into PostgreSQL and enforces the 10,000-device cap atomically; overflow rolls back without partial delivery rows.
17. Run the read-only script `supabase/diagnostics/20261222_fair_queue_explain.sql` (`EXPLAIN (ANALYZE, BUFFERS)`) on realistic staging data for the three indexed query paths and retain the results.
18. Deploy the updated `push-dispatch` only after migrations `20261218000000` through `20261223000000` succeed; invoke it only with the staging secret after confirming all RPC contracts and tables are present.

These migrations create private subscription, feedback-link and outbox storage; add an atomic feedback insert RPC; enqueue events for published announcements; and provide claim/complete RPCs with retry backoff. The idempotency migration is applied immediately after migration 7 and before deploying `feedback-create`. Migration 10 adds lease-token fencing/recovery; migration 11 adds the delivery ledger; migration 12 honors provider Retry-After; migration 13 adds fair chunk yield/resume and separates delivery failures from expired worker leases; migration 14 adds the matching queue and cursor indexes; migration 15 moves recipient snapshot selection into PostgreSQL and atomically enforces the 10,000-device safety cap. The updated dispatcher expects all these contracts and must not be deployed ahead of them.

The migration `20261215000000_secure_rls_admin_uid.sql` is the dedicated draft intended to remove the public feedback SELECT exposure and restrict admin policies to the approved authenticated UID. Until that migration is reviewed and applied in staging, the existing `feedbacks` public SELECT policy remains a privacy risk. Do not treat the new push tables as fixing the existing feedback privacy policy.

## Network identity and rate-limit verification

Before enabling rate-limited endpoints in staging, verify from Supabase Edge Function logs and controlled requests which proxy header contains the actual connecting client IP. The current handlers use only the first X-Forwarded-For entry, as documented by Supabase, and fail closed if it is absent or malformed; there is no X-Real-IP fallback. Do not assume this is trustworthy from local tests: confirm that the Supabase gateway provides the actual client address in that first entry and that a caller cannot choose the value used for the quota. If this cannot be demonstrated, replace IP extraction with a gateway-provided trusted field or an upstream rate limiter before production. Test missing, malformed, spoofed, IPv4 and IPv6 headers.

## VAPID key assertion limitation

The registration endpoints compare the client-supplied PushSubscriptionOptions.applicationServerKey value with the configured public key. This detects accidental configuration mismatch but is not cryptographic proof of the endpoint's VAPID binding because the value is supplied by the client. The push service's response to a real signed Web Push request is the authoritative runtime check. Include a successful delivery and a mismatched-key negative test in staging.
## Edge Functions in this branch

- `push-register-citizen`: stores an opted-in citizen browser subscription and returns a one-time random device token; server stores only its SHA-256 hash.
- `push-register-admin`: requires a valid Supabase JWT and checks the one approved admin UID on the server.
- `feedback-create`: inserts feedback through the atomic RPC and optionally links the feedback to the sending device token.
- `push-unregister-citizen`: disables the citizen subscription using the device token.
- `push-unregister-admin`: disables an admin subscription after server-side JWT/UID validation.
- `push-dispatch`: claims outbox jobs and sends announcement, new-feedback, feedback-reply and feedback-resolved notifications.


## Client opt-in / opt-out acceptance tests

The client contains the citizen and admin controls and the four Edge Function calls, but the feature flag remains disabled and the VAPID public key remains empty. Do not enable either until all staging checks below pass.

- [ ] Confirm both enable controls are disabled on a clean browser and after reload while `PUSH_CLIENT_ENABLED = false`.
- [ ] Confirm page load registers only the service worker; it never prompts for notification permission and never creates a PushSubscription.
- [ ] Confirm permission is requested only after an explicit tap/click on the relevant enable button.
- [ ] Confirm iPhone/iPad instructions block registration when the app is not launched from its Home Screen installation.
- [ ] Confirm permission denied, unsupported browser, missing VAPID key, missing Supabase session/client and Edge Function errors fail closed with understandable Vietnamese messages.
- [ ] Confirm a newly created browser subscription is unsubscribed if server-side registration fails; do not silently leave an orphan subscription.
- [ ] Confirm citizen registration returns a one-time device token, stores it only in local storage, and sends only the token (never raw token in logs) with feedback creation.
- [ ] Confirm admin registration and unregistration require the fixed admin UID at the Edge Function; a citizen session must be rejected.
- [ ] Confirm one browser PushSubscription cannot be silently reassigned between citizen and admin audiences; show the server conflict and preserve the existing registration.
- [ ] Confirm server-side unregistration succeeds before the browser subscription and local ownership token are cleared.
- [ ] Confirm feedback submission still works when the citizen has not opted into push.
- [ ] Confirm the notification payload contains no feedback body, author name, phone number, or other private feedback data.
- [ ] On iPhone, test successful permission, registration, delivery in foreground/background, notification tap/deep-link routing, unsubscribe and re-subscribe.
- [ ] Re-run all tests after staging secrets and endpoints are configured; only then review and explicitly approve changing the client feature flag.

## Outbox lease and recovery controls

The latest draft adds a per-claim random `lease_token`. The claim RPC returns that token; completion and renewal require the same token. A worker that loses its lease cannot complete an event after another worker has reclaimed it. The lease expires after 15 minutes and the dispatcher renews it while processing large recipient lists.

Migration 21 separates `attempts` (actual delivery/processing failures) from `lease_expirations` (worker crashes or abandoned leases). A clean slice yield consumes neither counter. Twelve actual failures or twelve expired worker leases independently dead-letter the event. The recovery log preserves both prior counters, the previous error and the operator's reason. Every recipient ledger status change uses `nx_record_push_delivery`, which validates and renews the event lease inside the same transaction. Dead-letter events are not retried automatically.

Manual recovery is restricted to the service-role RPC `nx_requeue_dead_push_outbox`. It requires a reason of 10–500 characters, records prior failure count and prior lease-expiration count plus the reason in `push_outbox_recovery_log`, then resets both counters and the event for another attempt in the same transaction. Do not requeue without first investigating the recorded failure.

After applying migrations 18–23, use the read-only operational report at `supabase/diagnostics/20261219_outbox_runtime_audit.sql` to inspect dead-letter events, recipient outcomes, expired leases and recovery history. Its two consistency checks should return zero rows.

Staging tests must verify:
- Two workers cannot complete the same event with different lease tokens.
- The original worker is rejected after another worker reclaims an expired lease, including attempts to update delivery-ledger rows.
- A worker can renew its own valid lease, but cannot renew an expired or replaced lease.
- Twelve expired worker leases dead-letter an event independently of delivery failures; twelve failed completions also dead-letter it.
- A clean yield/resume does not increment either failure or lease-expiration counters.
- A large event yields after at most 25 recipients or 45 seconds; smaller ready events receive a turn, and yielded events resume round-robin. The dispatcher invocation is bounded to 90 seconds.
- A dead-letter event cannot be claimed until explicitly requeued.
- Requeue without a valid reason fails; successful requeue writes exactly one recovery-log row and resets both failure and lease-expiration counters.
- The delivery ledger snapshots recipients once; snapshot creation now runs inside PostgreSQL via `nx_snapshot_push_recipients_from_db`, avoiding a full recipient array in Edge Function memory. After partial delivery, retries target only rows still pending; already delivered devices are not resent merely because another device failed.
- If a push provider accepts a notification but the worker crashes before the database records that recipient as delivered, a retry may still duplicate that one notification. The design remains at-least-once, not exactly-once.

## Required Supabase secrets

Set these in Supabase Edge Function secrets; never commit their values:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT` (a real `mailto:` contact controlled by the project)
- `NX_PUSH_DISPATCH_SECRET` (random high-entropy secret, at least 32 characters)
- `NX_RATE_LIMIT_SALT` (random secret, at least 32 characters; HMAC key used to hash client IPs before rate-limit storage)
- `NX_ALLOWED_ORIGIN` (non-secret exact HTTPS origin of the deployed app; set separately for staging and production, without a trailing slash)

The VAPID public key must be passed by the browser when creating the PushSubscription and included as `applicationServerKey` when calling the registration functions. The private key must remain server-side. Set `NX_ALLOWED_ORIGIN` to the exact origin of the staging app in staging and the production GitHub Pages origin in production; do not use `*`. The five browser-facing Edge Functions use the production origin as a safe fallback if the variable is absent.

## Client integration status — wired but intentionally locked

The feature branch already contains the citizen/admin enable and disable controls, service-worker subscription helpers, VAPID-key handling, and calls to the four registration/unregistration Edge Functions. The citizen feedback form is routed through `feedback-create`. These are code-level integrations only; they are not live registrations.

- `PUSH_CLIENT_ENABLED` remains `false` and `PUSH_VAPID_PUBLIC_KEY` remains empty.
- Because the feature gate is closed, no permission prompt, browser PushSubscription creation, registration/unregistration request, or device-token creation occurs.
- Page load must never request notification permission or subscribe a device. Permission is requested only after an explicit user action once the feature is approved for staging.
- The one-time citizen device token is stored locally only after a successful server registration; the server stores only its hash.
- End-to-end verification of `feedback-create`, register/unregister functions, iOS Home Screen behavior, VAPID delivery and opt-out is still outstanding in Supabase staging.
- Do not silently enable notifications for existing users. Do not unlock the client feature flag until every staging gate below has passed and the release is explicitly approved.

## Operational and security gates before production

- Atomic server-side rate limits are drafted: citizen registration 6/hour/IP, admin registration 10/hour/IP, citizen unsubscribe 10/hour/IP, feedback creation 5/10 minutes/IP. Confirm the Supabase gateway provides the actual client IP as the first `X-Forwarded-For` value; the functions fail closed if it is absent or malformed and do not use `X-Real-IP` fallback.
- IPs are HMAC-SHA256 hashed with `NX_RATE_LIMIT_SALT`; raw IPs are not stored by the rate-limit table.
- Push subscription endpoints are restricted to known browser push-provider hosts, HTTPS, without custom ports or URL credentials; test the actual iOS Safari endpoint against the allow-list before enabling.
- Edge Functions reject malformed JSON and request bodies over 16 KiB.
- Confirm the `web-push` npm package works in Supabase Edge Runtime; run lint/type-check and integration tests.
- Confirm outbox retry and duplicate behavior, including partial delivery and provider 404/410 responses. The dispatcher now deactivates 404/410 endpoints and does not retry an event solely because of those permanently expired endpoints; if deactivation itself fails, the event remains retryable.
- Test that anon cannot SELECT feedback, push subscriptions, feedback links or outbox.
- Test admin JWT, non-admin authenticated JWT, anon requests and forged device tokens.
- Set `NX_ALLOWED_ORIGIN` to the exact staging app origin before browser-based staging tests; verify preflight OPTIONS and POST from that origin succeed, and an unapproved Origin is rejected. Do not point a production-origin app at staging credentials or backend.
- Confirm the Edge Function dispatcher is invoked only by a trusted scheduler/webhook with the secret; `verify_jwt=false` is set for the six functions in `supabase/config.toml`; admin registration/unregistration verify JWT and fixed UID inside the handler, while dispatcher verifies its server-only shared secret. Public citizen/feedback endpoints use origin checks, input validation and rate limiting.
- Test iOS Home Screen installation, permission prompt, push while app is backgrounded, tap-through and unsubscribe on a real device.
- Review retention/deletion policy for subscription endpoints and device links.

## Known limitations

- No Edge Function has been deployed.
- All 14 SQL migrations have been applied in CI to a clean PostgreSQL 16 fixture. CI run 346 passed: 3.003 recipient stress across 25-device slices, fair scheduling/yield fencing, independent lease-expiration accounting and recovery, queue/cursor index presence, event triggers, atomic feedback/device linking, rate limiting, recipient snapshot immutability, pending-delivery completion guard, stale-lease rejection, ACL/RLS and Deno type-check.
- This PostgreSQL fixture is not the live Supabase project: no migration has been applied to Supabase staging or production, and the Edge Functions/dispatcher have not been runtime-tested against Supabase or real push providers.
- Deno type-check and inline JavaScript checks pass in CI.
- No VAPID keys or dispatch secret have been generated or configured.
- The feature-branch client sends feedback through `feedback-create`. Citizen/admin subscribe and unsubscribe helpers plus UI controls are present, but `PUSH_CLIENT_ENABLED` remains `false`, the VAPID public key is blank, and no push registration or device token is created.
- Rate limiting is implemented in draft code but depends on applying the rate-limit migration and setting `NX_RATE_LIMIT_SALT`; it has not been runtime-tested.
- Push delivery is best-effort; OS settings, network state and push-provider behavior can prevent delivery.
- The immutable recipient snapshot and per-device ledger retry only pending recipients after partial delivery. A duplicate remains possible if the provider accepted a push but the worker crashed before the database recorded that recipient as delivered; delivery is at-least-once, not exactly-once.


## Cập nhật rà soát tiếp theo

- 10/12/2026: CI run 346 tại commit `f957b5de91fba670edcf29c0384143e913d7587f` hoàn thành **success** cho toàn bộ các bước: JavaScript, static SQL security, fail-closed client, 14 migrations trên PostgreSQL fixture, integration tests, fairness/lease/index checks, database-side recipient snapshot, read-only EXPLAIN ANALYZE xác nhận ba đường truy vấn dùng đúng index và Deno type-check 6 Edge Functions. Các thay đổi xử lý DB ambiguous mới nhất đã được xác nhận ở CI run 381. Đây không phải xác nhận đã áp dụng migration lên Supabase. Đây không phải xác nhận đã áp dụng migration lên Supabase.
- 10/12/2026: cập nhật lại mục trạng thái tích hợp client để tránh mâu thuẫn với các phần mô tả sau: UI và lời gọi Edge Function đã có trong mã nguồn, nhưng feature flag vẫn khóa; chưa có thiết bị nào đăng ký push thật.
- 10/12/2026: năm Edge Functions có giao diện trình duyệt được chuyển sang đọc `NX_ALLOWED_ORIGIN` (giữ fallback production origin); bổ sung CI kiểm tra không dùng wildcard CORS. Staging phải cấu hình đúng origin riêng trước khi test trình duyệt.


- Đã sửa lỗi ký tự xuống dòng bị escape sai trong migration `20261213000000_web_push_worker_rpc.sql`; đây là lỗi có thể làm SQL không thực thi được. Bản đã sửa vẫn chưa chạy trên database.
- Đã sửa thẻ mở CSS trùng trong `index.html` trên nhánh thử nghiệm.
- Đã bổ sung hàm `isAdmin()` / `requireAdmin()` và chặn thêm các thao tác mở khu vực quản trị, đăng thông báo, thêm/sửa/xóa công việc, cập nhật thông tin công khai, xử lý/trả lời phản ánh và xuất backup nếu UID phiên không trùng UID quản trị đã duyệt.
- Việc kiểm tra UID ở trình duyệt chỉ là lớp bảo vệ giao diện; không thay thế RLS. Các policy hiện tại vẫn phải được sửa/kiểm thử ở Supabase trước khi đưa bản mới vào production.
- Luồng gửi phản ánh trên feature branch đã gọi Edge Function `feedback-create`; cần kiểm thử end-to-end trên staging trước khi áp dụng migration gỡ INSERT công khai. Không bật push cho người gửi trước khi hoàn thành staging.

- Đã bổ sung đồng bộ trạng thái phiên đăng nhập: khi Supabase báo đăng xuất từ tab/thiết bị khác hoặc xuất hiện phiên không thuộc UID quản trị, giao diện xóa dữ liệu phản ánh/công việc khỏi bộ nhớ và chuyển về chế độ người dân. Đây là bảo vệ trạng thái phía client; quyền dữ liệu vẫn phụ thuộc RLS.


## Giao diện trạng thái thông báo (chưa kích hoạt)

- Khu vực Cá nhân của người dân đã có mục “Thông báo trên điện thoại”, trạng thái “Đang chuẩn bị”.
- Khu vực quản trị đã có thẻ “Thông báo quản trị”, trạng thái “Chưa kết nối”.
- Nút bật/tắt đã được bố trí cho người dân và quản trị. Các nút bị khóa bởi feature flag; ở trạng thái hiện tại không gọi `Notification.requestPermission()`, không tạo `PushSubscription`, không gọi Edge Function đăng ký/hủy và không gửi thông báo.
- Chỉ chuyển `PUSH_CLIENT_ENABLED` sang `true` và điền VAPID public key sau khi backend staging, secrets, rate limit, IP gateway và kiểm thử iPhone đạt yêu cầu; không bật chỉ bằng thay đổi giao diện.
- Rà soát thêm đã phát hiện và sửa ký tự xuống dòng sai trong `push-register-admin/index.ts` có thể làm lỗi cú pháp TypeScript.


## Bổ sung bảo vệ API và điều hướng thông báo

- Migration `20261214000000_push_rate_limits.sql` tạo bảng giới hạn tần suất và RPC chỉ cho `service_role`. Mức dự kiến: 5 phản ánh/10 phút/IP, 6 đăng ký citizen/giờ/IP, 10 đăng ký admin/giờ/IP.
- Các Edge Function công khai dùng HMAC-SHA256 với secret `NX_RATE_LIMIT_SALT` để lưu hash IP; không lưu IP thô. Cần xác minh Supabase gateway cung cấp IP thật ở phần tử đầu tiên của `X-Forwarded-For`; nếu header thiếu hoặc không hợp lệ, function từ chối xử lý và không dùng `X-Real-IP` fallback.
- Đã giới hạn payload thực tế ở 16 KiB, kiểm tra object JSON và allow-list hostname của dịch vụ Push để giảm nguy cơ endpoint giả/SSRF.
- Client nhánh thử nghiệm đã chuyển thao tác gửi phản ánh sang `feedback-create`. Migration `20261217000000_feedback_edge_only.sql` sẽ gỡ INSERT công khai trực tiếp, nhưng chỉ được chạy sau khi Edge Function và RPC hoạt động tốt ở staging.
- Push payload của thông báo mới điều hướng đến tab Tin tức; phản ánh mới và phản hồi điều hướng đến tab Phản ánh. Client đã xử lý tham số `?tab=` sau đồng bộ dữ liệu.
- Chưa tạo secret, chưa chạy migration và chưa deploy Edge Function. Các giới hạn trên chưa được kiểm chứng thực tế.


## Làm rõ cấu hình xác thực Edge Function

Supabase gateway đang đặt `verify_jwt = false` cho cả sáu function trong `supabase/config.toml`, không chỉ dispatcher. Đây là chủ ý của bản thiết kế hiện tại:
- `push-register-admin` và `push-unregister-admin` tự gọi `auth.getUser()` với Bearer token và đối chiếu UID quản trị.
- `push-dispatch` tự kiểm tra `NX_PUSH_DISPATCH_SECRET`.
- Các endpoint citizen/feedback là endpoint công khai, phải tự kiểm tra Origin, payload, giới hạn tần suất và quyền sở hữu token.
Không được bỏ các kiểm tra bên trong handler khi deploy. Cần kiểm thử anon, JWT giả, JWT admin, JWT tài khoản khác và request không có Origin tại staging.


## Inbox quản trị và điều hướng khi bấm thông báo

- Khu vực quản trị có danh sách “Phản ánh & kiến nghị” riêng (`adminFeedbackList`); danh sách này chỉ render dữ liệu khi UID quản trị hợp lệ.
- Khu vực người dân tiếp tục chỉ hiển thị thông tin hướng dẫn, không render toàn bộ phản ánh.
- Khi khôi phục phiên Supabase hợp lệ của UID quản trị sau khi mở lại app, ứng dụng chuyển lại đúng giao diện quản trị trước khi xử lý deep link.
- Push phản ánh mới mở khu vực inbox quản trị; push phản hồi mở tab Phản ánh cho người dân; push thông báo mới mở tab Tin tức.


## Thông báo khi phản ánh đã được xử lý

- Migration `20261216000000_feedback_resolution_push.sql` bổ sung event `feedback_resolved` khi cột `status` chuyển sang đúng giá trị `Đã xử lý`; đồng thời mở rộng `push_outbox_target_chk` để event này bắt buộc gắn `feedback_id` (không gắn `announcement_id`). Nếu chỉ mở rộng danh sách event mà không mở rộng constraint đích, trigger sẽ lỗi khi phản ánh được đánh dấu đã xử lý.
- Dispatcher gửi thông báo trạng thái đã xử lý tới đúng thiết bị liên kết với phản ánh; nội dung phản ánh không được đưa vào push payload.
- Event `feedback_replied` vẫn được phát khi nội dung `admin_reply` thay đổi sang nội dung không rỗng.
- Cả hai sự kiện mở tab Phản ánh của người dân khi chạm thông báo.
- Kiểm thử SQL staging bắt buộc: cập nhật `status` sang `Đã xử lý` phải tạo đúng một hàng `feedback_resolved`; cập nhật lặp lại cùng trạng thái không tạo thêm hàng; đổi trạng thái từ `Đã xử lý` sang trạng thái khác rồi quay lại `Đã xử lý` chỉ tạo event mới ở lần chuyển trạng thái thực sự. Đồng thời xác nhận `feedback_created`, `feedback_replied` và `announcement_published` vẫn thỏa constraint đích cũ.
