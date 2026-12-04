# Keepit Admin API — web 0.2.12 / baseline001–004 + upgrade005 + upgrade007 + upgrade008

**Baseline hosted do user đã cài; Google/MFA/read có ảnh xác nhận. Upgrade003 đã được user chạy (ảnh87). User xác nhận manual grant/revoke và audit qua ảnh91/92. Agent không deploy/hostedwrite; gifts/ACL độc lập còn chờ nghiệm thu.**

## 1. Xác thực và quyền

- Mọi request dùng Supabase PostgREST `POST /rest/v1/rpc/<name>`, JSON theo tên tham số SQL. Auth/JWT được PostgREST xác minh; PGlite QA chỉ giả lập claims, không kiểm chữ ký thật.
- `keepit_admin` là schema private, **không expose** trong PostgREST. RLS bật; không cấp direct table/function access cho anon/authenticated/service_role. Client chỉ có EXECUTE các public RPC tường minh.
- RPC SECURITY DEFINER có `search_path=''`, object đủ schema; migration chạy bằng trusted database owner có quyền đúng. Không đưa service-role key vào web/extension.
- `keepit_admin_v1_access()` chỉ trả membership của chính người gọi (role/user_id/aal2), yêu cầu email verified + enabled membership. Đây là handshake trước MFA, **không mở dữ liệu admin**.
- Các RPC admin dữ liệu đều gọi `require_admin`: membership + enabled + email verified + JWT `aal2`; support chỉ đọc, manager/owner được thao tác gói/quà/audit. Không lấy role từ client/user_metadata.
- Web dùng Supabase SDK PKCE, auth email/password hoặc Google; enroll/challenge TOTP của chính admin. Các tác vụ quản trị MFA/người khác vẫn chưa triển khai.
- Người dùng thường chỉ đọc `keepit_v1_account()` của mình hoặc nhận quà của mình qua `keepit_v1_claim_gift`; không cần admin/MFA cho hai RPC này.

## 008 — chi tiết lỗi khoá/xoá cho extension (3.5.781)

- Chỉ thay `keepit_admin.require_not_banned(uuid)` (gọi `keepit_admin.require_active_account(uuid)` mới, private, SECURITY DEFINER, search_path=''). Mọi wrapper 007 (`keepit_v1_account`, `keepit_v1_claim_gift`, `usage_reserve` user + Edge) hưởng luôn.
- `account_banned` (42501): `details` = hạn khoá `YYYY-MM-DDTHH:MI:SSZ` (UTC), `hint` = `permanent` (khoá > 50 năm) hoặc `timed`.
- `account_deleted` (42501): JWT còn hạn nhưng `auth.users` không còn dòng. Người ẩn danh (uid null) vẫn nhận `verified_login_required` như cũ.
- Edge `keepit-usage` trả `{error:'account_banned'|'account_deleted'}` HTTP 403 (cả khi `/auth/v1/user` báo `user_banned`/`user_not_found`).
- Extension: đăng xuất máy này, giữ dữ liệu local/Drive, dialog một lần. Xoá rồi đăng nhập lại = tài khoản Free mới (không chặn email).

## 007 — khoá / xoá tài khoản (web 0.2.12)

| RPC | Tham số | Kết quả |
|---|---|---|
| `keepit_admin_v1_ban_user` | p_user UUID, p_days 1/7/30 hoặc null (= vĩnh viễn, lưu +100 năm), p_reason 1–400, p_request UUID | user_id, banned_until, permanent, days, replayed. Owner/manager; gọi lại khi đang khoá = đổi thời hạn |
| `keepit_admin_v1_unban_user` | p_user UUID, p_reason, p_request UUID | user_id, changed (false nếu đã hết khoá, khi đó không ghi audit), replayed |
| `keepit_admin_v1_delete_user` | p_user UUID, p_email (phải khớp email, không phân biệt hoa thường), p_reason, p_request UUID | user_id, deleted, replayed. **Chỉ owner**; xoá `auth.users` ngay, keepit_admin cascade |

- Đều yêu cầu `require_admin(true)` (membership enabled + email verified + AAL2); support → `admin_forbidden`. Lỗi: `moderation_self`, `moderation_admin_target` (mọi thành viên `keepit_admin.members`), `not_found`, `invalid_ban_duration`, `reason_required`, `owner_delete_required`, `delete_confirm_mismatch`, `idempotency_mismatch`, `invalid_request`.
- Idempotency: `keepit_admin.moderation_changes` (actor, request_key) không FK, nên retry xoá vẫn trả kết quả cũ sau khi user đã bị xoá; chỉ lưu email đã che.
- Audit: `user_ban` (days/permanent/banned_until), `user_unban` (previous_banned_until), `user_delete` (email đã che, created_at, gói hiệu lực). Audit không FK nên còn sau khi xoá.
- `keepit_v1_account`, `keepit_v1_claim_gift`, `keepit_admin.usage_reserve` (đường user và Edge) raise `account_banned` (42501) khi `banned_until > now()`. Bản gốc được đổi tên sang schema private (`*_006`, `usage_reserve_005`) và không client nào gọi trực tiếp được.
- `keepit_admin_v1_user` thêm `banned_until` (null nếu không khoá/đã hết) và `admin_role`; mỗi dòng `keepit_admin_v1_search_users.users` thêm `banned_until`.

## 005 — gói thủ công thay thế (hiện tại)

- `keepit_admin_v1_set_manual_plan(p_user uuid,p_plan text,p_end timestamptz,p_reason text,p_request uuid) → uuid`: owner/manager AAL2+verified+enabled; Free/Pro/Ultra, Free buộc p_endNULL. ID trả là operationID trênFree, entitlementID trênPro/Ultra; không phải proof cấp quyền.
- Actor+requestkey idempotency và account advisorylock. Thay thế tất cả manual còn hạn/chưabắtđầu, audit `manual_plan_set` chứa replacedIDs và effectiveplan; không xóa lịch sử/usage/paid/trial/claimedgift. Free không thể hạ paid/trial/gift, UI ghi rõ.
- GrantRPC cũ forward cùng luồng005. Revoke manual active/future đóng các manual khác còn sống cùngaccount; stale/expired/revoked target trảfalse, không động vào lựa chọn mới. Oldretry sau replace không phục hồi quyền.
- privateRLS `manual_changes`, không client/service_role directgrants. Hàm mới pinemptysearchpath; membership/role từservertable, không tin user_metadata/body.
- Online reserve thêm60newjobs/account/phút và12heldonline, đếm cảcancelled để chống refundabuse; serialized với quota/grants, sameIDreplay không chiếm slot. Server-only đo identity/amount qua Edge giữ. Không cần secret mới, không endpointAI.
- Các bảngRPC001 bên dưới là baseline lịch sử; quy tắc manual ở005 này ưu tiên khi đã cài.

## 2. RPC nền — migration 001

| RPC | Tham số | Kết quả |
|---|---|---|
| `keepit_admin_v1_users` | p_search='', p_limit=50 (1–200), p_offset=0 | API directory nền 0.1.0, vẫn giữ để tương thích |
| `keepit_admin_v1_grant` | p_user UUID, p_plan Pro/Ultra, p_end timestamptz/null, p_reason, p_request UUID | UUID quyền thủ công, retry cùng payload trả cùng ID |
| `keepit_admin_v1_revoke_grant` | p_id UUID, p_reason | boolean; chỉ manual |
| `keepit_admin_v1_campaign` | p_name 1–80, p_days 2/3, p_users UUID[] tối đa 1.000, p_reason, p_request UUID | UUID chiến dịch, chưa gửi |
| `keepit_admin_v1_campaign_detail` | p_campaign UUID | Recipients/status/skip reason/gift timestamps |
| `keepit_admin_v1_send` | p_campaign UUID, p_limit=100 (1–100) | sent/skipped trong batch, pending còn lại |
| `keepit_admin_v1_revoke_offers` | p_campaign UUID, p_reason | Số offer chưa nhận/còn hạn vừa thu hồi |
| `keepit_admin_v1_audit` | p_limit=50, p_before timestamptz/null, p_before_id UUID/null | Cursor time/id; hai tham số cursor phải cùng có hoặc cùng null |
| `keepit_admin_v1_annotate` | p_ref UUID audit, p_note 1–1.000 ký tự | Append bản bổ sung có ref, giữ bản gốc |
| `keepit_v1_account` | Không tham số | Quyền hiện tại, pending_gifts, gift_block, server_time |
| `keepit_v1_claim_gift` | p_offer UUID | entitlement_id/starts_at/ends_at/already_claimed |

Lý do thông thường bắt buộc 1–400 ký tự không chỉ khoảng trắng. Client tạo request UUID một lần và giữ cùng payload khi retry. Không đổi request key chỉ vì timeout. API không nhận actor/role từ request.

## 3. RPC web — migration 002

| RPC | Tham số | Kết quả |
|---|---|---|
| `keepit_admin_v1_access` | Không | role/user_id/aal2 của chính admin, trước challenge MFA |
| `keepit_admin_v1_search_users` | p_filters JSON={}, p_limit=50 (1–200), p_offset=0 | users, total theo lọc, all_total, counts Free/Pro/Ultra toàn DB, server_time |
| `keepit_admin_v1_user` | p_user UUID | Identity, quyền hiệu lực và lịch sử quyền, không credential |
| `keepit_admin_v1_plans` | Không | Catalog đã chốt, chỉ đọc |
| `keepit_admin_v1_campaigns` | p_limit=50 (1–100), p_offset=0 | total và campaigns, số sent/claimed/revoked/skipped/pending |
| `keepit_admin_v1_preview_gifts` | p_users UUID[], 1–1.000 | Dedup UUID, eligibility snapshot, không ghi DB; UUID không tồn tại bị từ chối |
| `keepit_admin_v1_audit_search` | p_search='', p_action='', p_from/p_to date UTC/null, p_limit=50 (1–200), p_before/p_before_id nullable | Audit theo search/action/ngày và cursor time/id |

### Bộ lọc users được phép

- `search`: tên, email, UUID, tối đa 200 ký tự, tìm substring literal, không SQL động.
- `plan`: Free/Pro/Ultra; `source`: default/manual/gift/trial/paid, đều là quyền **hiệu lực**.
- `expiry`: 7/30 ngày còn lại; none không thời hạn/Free; expired có quyền hết hạn chưa thu hồi trong lịch sử.
- `sync`: none/data/full dựa vào catalog; không phải trạng thái kết nối Drive.
- `gift`: eligible/blocked.
- `from`/`to`: ngày đăng ký UTC inclusive; ngày đảo bị từ chối.
- `sort`: newest/name/expiry.

Khóa bộ lọc lạ bị từ chối. Drive/activity/cadence chưa có dữ liệu, web giữ control disable thay vì gửi chúng xuống SQL. Tên từ Auth metadata chỉ để hiển thị, không quyết định quyền và luôn escape ở UI.

### Phân trang / xuất dữ liệu

Directory/campaigns dùng offset pagination. Users CSV tối đa 10.000 dòng, ghép các trang không khóa snapshot; UI báo rõ có thể thay đổi khi DB đổi đồng thời. Campaign snapshot tối đa 1.000 UUID, không gửi ngầm một phần. Audit dùng cursor time/id, CSV tối đa 10.000 và không xuất một phần nếu vượt trần. Cell CSV có quoting + chống công thức.

## 4. Quy tắc quyền/quà/audit

### Quyền hiệu lực

Free mặc định. Chọn gói cao nhất trong các quyền đã bắt đầu, chưa hết hạn/chưa thu hồi; cùng gói ưu tiên không thời hạn rồi ngày hết xa nhất. Quyền tương lai không được tính sớm. Manual revoke không sửa paid/trial/gift; hết quyền không xóa học liệu. API không tạo tiền, hóa đơn hay lịch sử thanh toán.

### Quà

- Chỉ tài khoản/email verified; không tạo Auth user từ email paste. Frontend resolve email thật thành UUID; email không tìm thấy hiển thị bỏ qua.
- Mỗi campaign/user một recipient/offer. Gửi kiểm lại điều kiện dưới khóa tài khoản, có quà còn chờ thì không gửi chồng. Preview không thay kiểm tra khi gửi.
- Hạn nhận 168 giờ từ thời điểm offer được tạo. Gửi batch chỉ tạo quà trong ứng dụng, không có email provider/worker.
- User tự nhận. Khóa offer + account trong transaction; server kiểm chủ sở hữu, verified email, expiry/revoke, Ultra vô hạn và cooldown.
- Cooldown 2.160 giờ từ **nhận thành công**. Quà gửi lỗi/chưa nhận/hết hạn nhận/thu hồi trước khi nhận không tốn lượt. Retry cùng offer trả quyền cũ, không nối thêm lần nữa.
- Ultra quà chạy ngay nếu không có Ultra hữu hạn. Nếu có Ultra hữu hạn, xếp sau mốc hết xa nhất kể cả đã xếp lịch. Không dừng/sửa thời hạn Pro. Ultra không thời hạn chưa thu hồi, kể cả đã xếp lịch tương lai, bị bỏ qua.
- Mỗi người/cả đợt (2 hoặc 3 ngày): ngân sách mặc định dịch 20.000 ký tự, TTS 5.000, AI 5 phút. Budget gắn riêng grant, không cộng vào quyền đang chạy. Chưa có RPC chỉnh budget hoặc tiêu thụ budget.
- Thu hồi pending cần lý do mới. Không thu hồi quà đã nhận. Row lock/UPDATE predicate bảo vệ race claim/revoke; vẫn cần nghiệm thu nhiều session thật.
- DB error rollback cả batch. Retry xử lý pending, không ghi sent giả khi lỗi transaction. Chưa có trạng thái failed của email vì chưa có email integration.

### Audit

Mutation và audit cùng commit/rollback. Actor server-side; bổ sung có ref. Trigger chặn UPDATE/DELETE/TRUNCATE thông thường. Không phải kho WORM chống database owner; owner vẫn có khả năng thay DDL/trigger, cần chính sách backup/retention và vận hành riêng.

## 5. Chưa triển khai / nghiệm thu còn thiếu

- Chưa có API trial activation, billing/webhook/paid grant, phí API, usage reserve/commit/enforcement, sửa catalog, quản trị thành viên/phiên khác, realtime invalidation hoặc conversion trả phí.
- Extension 3.5.724 chưa đọc backend quyền mới và chưa có UI nhận quà; không khóa sync hiện tại theo gói.
- Web không dùng dữ liệu demo khi RPC lỗi. Trang chi phí/finance có mẫu được gắn DEMO và disable, không trộn với KPI thật.
- Hosted JWT/PostgREST/MFA/Google OAuth, Cloudflare headers và nhiều connection đồng thời chưa nghiệm thu. Test cục bộ dùng SDK thật + Auth mock + PGlite; không thay chứng cứ hosted.

Các lỗi server chính: admin_forbidden/admin_mfa_required, login_required/verified_login_required, reason_required/note_required, invalid_filters/invalid_date_range/invalid_cursor/invalid_pagination, invalid_grant/invalid_end, invalid_campaign/unknown_user, idempotency_mismatch, not_found/manual_only, gift_unavailable/email_unverified/ultra_unlimited/claimed_within_90_days/gift_pending. UI ánh xạ mã an toàn, không hiển thị raw SQL stack/token. Không giả định mọi lỗi nghiệp vụ tự thành HTTP 409; 42501 dùng cho từ chối quyền.


## Upgrade 003 — catalog editor (web 0.2.5)

`public.keepit_admin_v1_plan_update(p_code text default null, p_quotas jsonb default null, p_sync_data boolean default null, p_sync_originals boolean default null, p_expected jsonb default null, p_reason text default null, p_request uuid default null, p_check boolean default true) returns jsonb`

- `p_check:true` (hoặc không tham số): verified enabled member + AAL2; trả `{available:true,can_edit:<role=owner>,schema_version:3}`. Không ghi.
- `p_check:false`: chỉ owner. Manager/support bị `admin_owner_required`, dù có quyền ghi các RPC gói/quà khác. Anon/service-role không được execute RPC mới, user thường không có membership.
- `p_code`: Free/Pro/Ultra; rank và mã không được chỉnh. `p_expected`: toàn bộ row catalog từ `plans()`; khác snapshot hiện tại trả `plan_conflict`, không mất cập nhật người khác.
- `p_quotas`: đúng mười khóa `pdf_day,ocr_pages_day,translate_day,translate_month,tts_day,tts_month,lessons_day,lesson_max_minutes,ai_minutes_day,ai_minutes_month`. Mỗi giá trị là integer0–100000000 hoặc JSON null (không giới hạn); riêng lesson_max_minutes integer1–5. Các cặp day/month khi đều hữu hạn phải day≤month. Dictation/Shadowing share lessons_day, không có hai trường lưu độc lập.
- `p_sync_originals:true` yêu cầu `p_sync_data:true`. Không chỉnh/xóa entitlement, không nối hoặc rút ngắn thời hạn paid/gift.
- `p_reason`: bắt buộc theo helper hiện có. `p_request`: UUID ổn định khi retry cùng payload. Advisory lock theo actor/request rồi row lock theo code; retry giống trả `{plan:<after>,replayed:true}`, payload khác trả `idempotency_mismatch`; update mới trả `{plan:<after>,replayed:false}`.
- Ghi audit action `plan_update`, target_id null, detail `{plan,before,after,request,payload}`, actor/role/time từ server. Idempotent retry không thêm log. Không sửa audit cũ.
- Sau thay đổi, effective entitlement resolver đọc catalog mới cho tài khoản thuộc gói. Đây **không phải usage enforcement**; không tự deploy hoặc đổi extension3.5.724.
- Upgrade transaction guarded chỉ thêm RPC + ACL + NOTIFY. Không UPDATE catalog lúc cài; chạy lặp báo `keepit_admin_003_already_installed`. Không chạy lại baseline installer/001/002/bootstrap.
- Web backend cũ (PGRST202) vẫn đọc catalog, owner mở form xem nhưng save disabled và yêu cầu003; không nuốt network/ACL error thành thông báo upgrade giả.
