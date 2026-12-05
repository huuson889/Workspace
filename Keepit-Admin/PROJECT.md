# Keepit Admin — handoff

## 1. Snapshot
- **Web0.2.22 (không SQL mới)**: thẻ đăng nhập/lỗi/MFA/TOTP căn giữa theo chiều dọc cả trên điện thoại (trước ghim lên trên ở ≤760px): `.authstage>.authcard{margin-block:auto}` = căn giữa an toàn (thẻ cao hơn màn thì bắt đầu từ trên, cuộn, không bị cắt). Thẻ TOTP xếp dọc gọn hơn trên điện thoại (QR 172px, khoảng cách nhỏ, tên ứng dụng căn giữa) → vừa 390×780 không cuộn. Kiểm Chromium bằng iframe 390×780 và 390×520. Test: frontend-unit 90, database 77, moderation 77.
- Web0.2.21 (không SQL mới)**: thẻ «Thiết lập TOTP» gọn một màn hình (~520px, trước phải cuộn): QR + «khóa nhập tay» bên trái, tên trong ứng dụng («Keepit Admin: email»), thông báo bí mật, ô mã 6 số, nút Xác minh / Hủy bên phải; màn hẹp (≤760px) xếp dọc. Ẩn eyebrow «ADMIN CONSOLE» trùng ở mọi thẻ auth (thẻ Login vốn đã ẩn). User xác nhận 0.2.20 + Google Authenticator hiện đúng tên; huuson687 đã nhận lời mời (Quản trị gói, MFA bật). Test: frontend-unit 90, database 77, moderation 77.
- Web0.2.20 (không SQL mới)**: thẻ đăng nhập lỗi/MFA/thiết lập TOTP căn giữa như thẻ Login (logo, eyebrow, tiêu đề, mô tả, chân thẻ; nút chính/phụ full-width; khung thông báo + ô nhập vẫn căn trái). TOTP enroll gửi `issuer:'Keepit Admin'` → Google Authenticator hiện «Keepit Admin: email» (trước đây GoTrue lấy host Site URL `localhost:3000` nên hiện «localhost:3000: 3000»). QR vẽ tại chỗ từ chính `totp.uri` (`web/totp-qr.js`, qrcode-generator 2.0.4 MIT, mức sửa lỗi H, logo Keepit ~22% cạnh ≈5% module; kiểm jsQR giải mã OK cả khi vùng logo trắng/đen/ngẫu nhiên); lỗi thì quay về QR của Supabase. Mục cũ trong Authenticator giữ tên cũ (user tự đổi tên). User đã chạy SQL013 + deploy 0.2.19, lời mời huuson687 đang chờ. Test: frontend-unit 90, database 77, moderation 77.
- Web0.2.19 / SQL013 (mới, user chạy một lần, sau 012; không Edge, không đổi extension)**: trang «Quản trị viên» thật (`web/team.js`). `keepit_admin_v1_team()` (mọi admin xem; `can_manage` = owner): thành viên (tên/ảnh Google, email, vai trò, bật/khoá, MFA TOTP verified, `last_seen_at`, thêm bởi) + lời mời. Lời mời theo email (`member_invites`, 7 ngày, không gửi email; owner sao chép lời nhắn) — `keepit_admin_v1_access()` nhận lời mời khi đúng email đã xác minh đăng nhập (member row + audit `admin_invite_accept`), rồi AAL2/TOTP như cũ. Owner-only RPC: `team_invite`, `team_cancel_invite`, `team_update(user, role|disable|enable|remove|reset_mfa, role, reason)` (reset_mfa xoá `auth.mfa_factors`), `team_transfer(user, email gõ lại, reason)` (người nhận enabled + TOTP; đổi chỗ atomic, chủ cũ → manager). Quy tắc: không tự thao tác, không sửa owner trừ chuyển quyền, unique index một owner, mọi thao tác cần lý do + audit `admin_*`. Khoá/gỡ chỉ mất quyền Admin, không đụng extension. Bảng phân quyền khớp server. Test: moderation 77 (+12), database 77, frontend-unit 87 (+8); kiểm Chromium preview: list, đổi vai trò, tạo lời mời, form chuyển quyền.
- Web0.2.18 (không SQL mới)**: admin đang đăng nhập hiện tên + ảnh Google (Supabase `user_metadata.full_name/name`, `avatar_url/picture`; ảnh chỉ nhận https `lh3.googleusercontent.com`) ở dòng «(bạn)» trang Quản trị viên (tên đậm, email · Phiên hiện tại), avatar góc phải trên và cuối thanh bên. Không có/ảnh lỗi → chữ viết tắt (chữ đầu + chữ cuối của tên, `error` listener vì CSP cấm inline). CSP `img-src` thêm `https://lh3.googleusercontent.com`. Dòng demo 2–3 giữ nguyên. QA mock owner có `full_name` + ảnh hỏng → hiện «SQ». frontend-unit 79, database 77, moderation 65 PASS.
- Web0.2.17 / SQL012 (mới, user chạy một lần, sau 011; không Edge, không đổi extension)**: form «Xoá tài khoản» có ô Owner «Cho dùng thử lại khi đăng ký lại» (để test, user ít Gmail mới). Khi tick: gọi `keepit_admin_v1_reset_trial(p_user,p_reason)` TRƯỚC `v2_delete_user` — xoá `trial_claims` theo user id/sub hash/email hash, thu hồi trial đang chạy, `accounts.trial_claimed_at=null`, audit `trial_reset`. Dùng kèm «Xoá ngay» → cùng tài khoản Google đăng nhập lại như mới, được Ultra dùng thử; nếu chỉ xoá chờ 30 ngày thì dấu `account_deletions` vẫn chặn trial tới khi purge. Ô tự tắt + khoá khi tick «Chặn đăng ký lại». Lỗi 012: `owner_trial_required`, `reason_required`, `not_found`, `keepit_011_required`, `keepit_012_already_installed`. moderation 65 (+5 kiểm 012), database 77, frontend-unit 79 PASS; QA preview: xoá ngay + dùng thử lại → toast «Đã xoá vĩnh viễn tài khoản; đăng nhập lại sẽ như tài khoản mới (được dùng thử)».
- Web0.2.16 (không SQL mới): mọi toast chuyển lên giữa phía trên (top 16px, trước là bottom 25px) theo ý user, giống toast «Đã đăng nhập» của extension; vẫn trên lớp phủ drawer (z15>5). Kiểm Chromium preview: toast lưu dùng thử hiện trên cùng.
- **Web0.2.15 (không SQL mới)**: form «Chỉnh dùng thử» không còn bấm im lặng (user báo: bấm Lưu không toast). Nút Lưu bị khoá tới khi có thay đổi + có lý do; dòng gợi ý trực tiếp nói lý do (chưa thay đổi gì / số ngày 1–30 / nhập lý do) hoặc kết quả sẽ xảy ra kèm số tài khoản đang dùng thử; xác nhận + toast sau khi lưu nêu số tài khoản đang dùng thử không bị ảnh hưởng. Hosted: SQL011 đã chạy (ready/true/7), Admin 0.2.14 chạy ở https://keepit-admin.pages.dev (Redirect URL đã thêm), englishvip nhận Ultra trial (Đã nhận 1). QA preview Chromium: 7→10 ngày, hint + toast đúng; frontend-unit 79.
- **Web0.2.14 / SQL011 (mới, user chạy một lần, sau 010; không Edge, không đổi extension)**: Ultra dùng thử cho tài khoản mới. Lần gọi `keepit_v1_account` đầu tiên (đăng nhập Keepit) tự cấp entitlement Ultra `source=trial` N ngày (mặc định 7, BẬT), hạn mức = hạn mức ngày của Ultra. Một lần / tài khoản Google mãi mãi (`keepit_admin.trial_claims` giữ SHA-256 sub + email, không FK → xoá rồi đăng ký lại không được lần 2). Tài khoản cũ chưa từng dùng thử cũng nhận ở lần đăng nhập kế. Đang có Ultra còn hạn → hoãn (không tiêu lượt). Bị khoá/chờ xoá → không cấp (check 007/010 chạy trước). Lỗi trial không chặn đăng nhập. Owner-only `keepit_admin_v1_trial_update(enabled,days 1..30,reason)` (lỗi `owner_trial_required`, không dùng admin_forbidden vì UI coi đó là mất quyền), audit `trial_settings`/`trial_claim`; đổi ngày chỉ áp dụng cho người nhận sau. Thẻ «Ultra cho tài khoản mới» ở Ưu đãi thành thật (Chỉnh dùng thử). QA: moderation 60/60 (8 check 011), database 77, frontend-unit 79, preview Chromium chỉnh 7→10 ngày OK. User chốt: 7 ngày, admin tuỳ chỉnh, tự kích hoạt, một lần/tài khoản Google, tài khoản cũ cũng được, hạn mức theo ngày.
- **Web0.2.13 / SQL010 (mới, user chạy một lần, sau 009) / Edge keepit-account-purge / extension3.5.786**: xoá tài khoản chờ 30 ngày (admin: chỉ admin khôi phục; người dùng tự xoá: tự khôi phục khi đăng nhập lại), «Xoá ngay», «Chặn đăng ký lại» (hook Before User Created `public.keepit_before_user_created_hook`, chỉ lưu google_sub_hash + email_hash), mục «Đã xoá» + Bỏ chặn, bộ lọc Trạng thái. Restore/Xoá ngay/Bỏ chặn chỉ Chủ hệ thống. Bảng `keepit_admin.account_deletions`, `deleted_accounts` (tombstone), `drive_purge_queue`; Edge chạy mỗi giờ bằng pg_cron (pg_net). 52 PASS moderation, 77 database, 79 unit, Edge mock 2 PASS. Chưa agent hostedwrite.
- **SQL009 (mới, user chạy một lần, sau 008) / extension3.5.785**: khoá chuyển từ `auth.users.banned_until` sang bảng private `keepit_admin.account_bans` (khoá SQL007 đang hiệu lực được chuyển sang, xoá khỏi auth.users). Hook Supabase «Custom Access Token» `public.keepit_auth_token_hook` từ chối cấp token (đăng nhập + refresh) với message `account_banned|<hạn UTC ISO>|permanent|timed` → máy nào cũng hiện «Khoá đến …». User bật hook một lần: Authentication → Hooks → Custom Access Token → public.keepit_auth_token_hook. Chưa bật hook vẫn an toàn: extension 785 kiểm `keepit_v1_account` ngay sau đăng nhập. Web 0.2.12 không đổi; Edge không cần deploy lại. 39 PASS moderation.
- SQL008 (mới, user chạy một lần, sau 007) / extension3.5.781**: SQL008 chỉ thay helper private `require_not_banned` → `require_active_account`: `account_banned` kèm DETAIL = hạn khoá UTC ISO, HINT = permanent/timed; token còn hạn của user đã xoá nhận `account_deleted`. Không đổi bảng/grant/web. Extension781 đăng xuất ngay + dialog «Tài khoản đã bị khoá/xoá». Edge keepit-usage (docs/supabase/usage-service.ts trong Keepit-OCR) chuyển tiếp hai mã này → cần deploy lại. 32 PASS moderation (26 SQL007 + 6 SQL008).
- Web0.2.12 / SQL007 (đã chạy hosted: `keepit_007_account_moderation_ready`, banned_now 0) / extension3.5.780. Thêm khoá/xoá tài khoản người dùng; chưa agent deploy/chạy hosted. SQL005 trở về trước giữ nguyên.
- Quyết định user (ask_user): Chủ hệ thống + Quản lý được **khoá** (1/7/30 ngày hoặc vĩnh viễn) và mở khoá; **chỉ Chủ hệ thống xoá**, xoá ngay không grace, phải gõ đúng email. Người bị khoá: extension tự đăng xuất, báo «Tài khoản đã bị khoá», dữ liệu local giữ dùng được.
- Khoá = `auth.users.banned_until` (Supabase Auth chặn đăng nhập/refresh) + `account_banned` trên `keepit_v1_account`/`claim_gift`/`usage_reserve` (cả đường Edge) để access token còn hạn cũng bị chặn. Xoá = `delete from auth.users`, mọi bảng keepit_admin cascade; audit giữ email đã che. Không khoá/xoá chính mình hay bất kỳ thành viên admin nào.
- QA012: **77DB+26SQL007+75unit+698Chromium=876PASS**, 0FAIL/errors[]; tự tay kiểm khoá7ngày→list/detail/mở khoá, xoá gõ email hoa/thường. PGlite+Authmock không thay thế nghiệm thu GoTrue/hosted thật (chặn refresh do ban chưa kiểm trên hosted).
- Extension3.5.780 hiện đã tự đăng xuất khi refresh bị từ chối (≤1 giờ, thông báo «phiên hết hạn»). Thông báo riêng «Tài khoản đã bị khoá» + đăng xuất ngay khi RPC trả `account_banned` để bản extension 3.5.781 (lượt sau, một version mỗi lượt).

## 2. Việc còn mở
- **SQL010:** user chạy `migrations/010_account_deletion.sql` (trong `Keepit-Backend-Zip/Keepit-Backend-AccountDeletion-010.zip`) **một lần**, sau 009; kết quả `keepit_010_account_deletion_ready`; bật hook Before User Created; deploy `keepit-account-purge` (Verify JWT OFF) + deploy lại `keepit-usage`; tạo pg_cron mỗi giờ; upload web 0.2.13.
- **SQL007:** user chạy `migrations/007_account_moderation.sql` (trong `Keepit-Backend-Zip/Keepit-Backend-Moderation-007.zip`) **một lần** ở SQL Editor bằng database owner, sau 001–006; kết quả `keepit_007_account_moderation_ready`. Rồi upload sáu staticfile Admin012. Không cần Edge/extension cho phía server. Kiểm hosted: postgres có quyền UPDATE/DELETE `auth.users` qua security definer (Supabase cho phép), refresh của user bị khoá trả `user_banned`.
- **SQL009:** user chạy `migrations/009_ban_end_on_sign_in.sql` (trong `Keepit-Backend-Zip/Keepit-Backend-BanEndOnSignIn-009.zip`) **một lần**, sau 008; kết quả `keepit_009_ban_end_on_sign_in_ready` (chạy lại → `keepit_009_already_installed`), rồi bật hook Custom Access Token.
- **SQL008:** user chạy `migrations/008_account_status_detail.sql` (trong `Keepit-Backend-Zip/Keepit-Backend-AccountStatus-008.zip`) **một lần**, sau 007; kết quả `keepit_008_account_status_detail_ready` (chạy lại → `keepit_008_already_installed`). Deploy lại Edge keepit-usage từ Keepit-OCR/docs/supabase/usage-service.ts. Extension3.5.781 đã làm (chưa nghiệm thu với GoTrue hosted thật).
- User upload sáu staticfile Admin011 lên Cloudflare cũ; kiểm email hiển thị/Gmail account và Google/MFA/ACL/session thật cùng project. Chưa agent hostedwrite. Chưa thêm form gửi phản hồi vào extension.

- Nếu chưa triển khai bộ731/009/005: user chạy005 một lần trênprojectđãcó004, deploychỉkeepit-usage và updateextension731 cùngID. Nâng010→011 chỉ uploadweb011, không lặp005/Edge/extension; không rerun004/ACTIVATE/install/bootstrap/reset. Agentchưa thực hiện hosted.
- Kiểm hosted JWT/AAL/ACL/directprivateaccess/manager/support/revokedmembership, multi-sessionrace, retry/stalerevoke và paid/trial/giftFreebehavior. Manualgrant/revoke cũ userđã xác nhận qua ảnh, không suy ra005đãdeploy.
- Kiểm native extension gói/badge/Auto/originals/offline/expiry/downgrade khi flight,1512/390sángtối+4×; dữliệu local/Drive phảigiữ. OCR/PDF/DriveclientkhôngDRM.
- Hostedgifts/queue/budget/provider/cost/CSVscale/keyset còn chờ. Payment/AIscoring/teammanagement/telemetrycác khối mẫu vẫn chưa triển khai, không bậtplaceholder.

## 3. Ranh giới
Không tự deploy/push/chạy migration hosted hay nhập credentials. Không đưa service_role/secret/Google grant vào browser/ZIP. Web ZIP chỉ chứa static build, không SQL/mock/test/source map. Đăng nhập/MFA của chính admin là thật; không giả làm đã bật MFA hộ người khác. Giữ một ZIP web admin mới nhất và ZIP extension hiện hành độc lập.

## 4. Kiến trúc
- `web/deployment.js`: public fixed project + explicit supportemail huuson889@gmail.com; `api.readConfig()` validates these settings only. Session key không đổi. `app.js` feedbackView mở Gmail, không mailnetwork/data integration. DeployZIP chỉ sáu staticfile, publickey có chủ đích, không secrets.

-005 `manual_changes` actor/requestidempotency private → `_set_manual_plan` accountlock → endoldmanual/newmanual/audit; legacygrantforward, stale-revokeguard. NoFreeentitlement, paid/trial/claimedgift không đổi. SQLcopy cung cấp trong Backend-Security-005ZIP, không nằm webstatic.
-Extension731 accountsnapshot gọi background applyPlan trước publishbadge; actualsettingsOFF/transportgenerationfence, không restoreON khiupgrade. SQL005 rateadmission trong usage_reserve; updatedEdge riêng tại Keepit-OCR/docs/supabase/usage-service.ts → keepit-usage/index.ts. Không sửa hai EdgeDrive.
- `Keepit-Admin-Install-v0.2.1.sql` sinh bởi `scripts/prepare-install.mjs`: bộ cài gộp một transaction, guard dependency/conflict, NOTIFY schema cache; `tests/install.mjs` kiểm độc lập với Drive hiện có.

- `web/app.js`, `api.js`, `icons.js`, `styles.css`, `index.html`: frontend thật, reuse bố cục/palette từ demo được duyệt; không đọc data demo.
- `scripts/build.mjs`: esbuild bundle SDK tại chỗ, tạo `site/` static với CSP/security headers và notices.
- `migrations/001_entitlements_draft.sql`: tám bảng private, RPC nền quyền/quà/audit.
- `migrations/003_plan_editor.sql`: upgrade độc lập thêm owner-only catalog write, không đổi giá trị lúc cài; không nằm trong baseline installer.
- `migrations/002_web_admin.sql`: access handshake, search users/user detail/plans, preview/list campaigns và audit search.
- `bootstrap-owner.sql` dùng SQL Editor; `.psql` dùng psql; `preflight.sql` chỉ đọc metadata.
- `tests/database.mjs`: PGlite; `frontend-unit.mjs`: validator/CSV; `preview-server.mjs` + `browser-harness.html`: Auth mock chỉ cục bộ, RPC SQL thật; không nằm trong static ZIP.

## 5. Nhật ký

**2026-12-04 | Web 0.2.13 + SQL010 + Edge keepit-account-purge | Arena sửa:**

- Tóm tắt: Xoá tài khoản 30 ngày + chặn đăng ký lại (cùng extension 3.5.786). Admin xoá → chờ 30 ngày (Khôi phục/Xoá ngay chỉ Chủ hệ thống), ô Chặn đăng ký lại; người dùng tự xoá qua `keepit_v1_account_delete_request`, tự khôi phục `keepit_v1_account_restore`. Hook token trả `account_deleted|<hạn>|admin|blocked`; hook Before User Created trả `account_blocked`. Edge purge xoá tài khoản đến hạn + appDataFolder Drive + thu hồi Google grant.
- File: migrations/010_account_deletion.sql (mới), web/user-detail.js, web/app.js, web/api.js, web/icons.js, web/styles.css, web/reference-layout.js, scripts/build.mjs, tests/moderation.mjs (+14), tests/frontend-unit.mjs, tests/preview-server.mjs, README, PROJECT; Keepit-OCR/docs/supabase/account-purge.ts (mới), usage-service.ts.
- Kiểm tra: moderation 52 PASS, database 77 PASS, frontend-unit 79 PASS, Edge mock 2 PASS, QA Chromium /qa-app PASS. Chưa agent hostedwrite.

**2026-12-04 | SQL009 (web giữ 0.2.12) | Arena sửa:**

- Tóm tắt: Supabase Auth từ chối tài khoản bị khoá chỉ với «User is banned» (không có ngày) → máy chưa từng thấy lần khoá không hiện được «Khoá đến …». SQL009 đưa khoá vào `keepit_admin.account_bans` + hook Custom Access Token trả hạn khoá khi từ chối đăng nhập/refresh.
- File: migrations/009_ban_end_on_sign_in.sql (mới), tests/moderation.mjs (+7), tests/preview-server.mjs (nạp 009), PROJECT.
- Kiểm tra: 39 PASS / 0 FAIL moderation; database 77 PASS. Chưa agent hostedwrite.

**2026-12-04 | SQL008 (web giữ 0.2.12) | Arena sửa:**

- Tóm tắt: extension3.5.781 cần biết vì sao tài khoản ngừng (khoá có hạn/vĩnh viễn, hay đã xoá). SQL008 thay helper private, thêm DETAIL/HINT cho `account_banned` và mã `account_deleted`.
- File: migrations/008_account_status_detail.sql (mới), tests/moderation.mjs (+6), tests/preview-server.mjs (nạp 008), API-CONTRACT/README/PROJECT.
- Kiểm tra: 32 PASS / 0 FAIL moderation. Chưa agent hostedwrite.

**2026-12-04 | v0.2.12 + SQL007 | Arena sửa:**

- Tóm tắt: user yêu cầu admin khoá/xoá được tài khoản; chọn Owner+Manager khoá, chỉ Owner xoá, xoá ngay, khoá 1/7/30 ngày/vĩnh viễn + mở khoá. SQL007 thêm `keepit_admin_v1_ban_user/unban_user/delete_user` (AAL2+membership server, lý do bắt buộc, request key idempotent, audit `user_ban/user_unban/user_delete`), bọc (rename sang private) account/claim/usage_reserve/user/search_users thay vì chép lại thân hàm. UI: mục «Khoá / xoá tài khoản» trong chi tiết, nhãn khoá ở danh sách/chi tiết, xác nhận native, xoá phải gõ email; Support chỉ xem, Manager không có nút xoá; bộ lọc nhật ký thêm 3 thao tác.
- File: migrations/007_account_moderation.sql (mới), tests/moderation.mjs (mới), web/user-detail.js/app.js/api.js/styles.css, package/lock/reference-layout/nhãn version, scripts/build.mjs (DEPLOY), tests/preview-server.mjs (áp 006+007, cột banned_until), frontend-unit/browser-harness, README/API-CONTRACT/PROJECT; ZIP web012 + Backend-Moderation-007.
- Kiểm tra: 77DB + 26SQL007 + 75unit + 698Chromium PASS, errors[]; kiểm tay luồng khoá/mở khoá/xoá trên /qa-app. Chưa agent hostedwrite.

**2026-11-26 | v0.2.11 | Arena sửa:**

- Tóm tắt: user chỉ định huuson889@gmail.com (ảnh114) và duyệt sửa nút hơi sát divider. SUPPORT_EMAIL đặt đúng email; Gmail authuser accountselector, không OAuth/API/readmail mới. Scopedfeedback-actions margin-top16px, giữ căntrái; không ảnh hưởng actions khác.
- File: web/deployment.js/app.js/styles.css; package/lock/api/reference-layout/index nhãnversion; build/README/PROJECT và tests. Không extension731, SQL005, Edge, authsession/theme/MFA changes; chưa agent hostedwrite. Ảnh114 cho thấy user đã mở hosted010, không suy ra ACL/005 đã nghiệmthu.
- Kiểm tra:77DB+66unit+698Chromium=841PASS/0FAIL/errors[],20syntaxPASS. Gmail URL/target/noopener/noreferrer bị bắt để kiểm, không mở/đăng nhập mail thật.6width×2theme đo16pxgap/căntrái/emailfit và không overflow; Authmock/SQLWASM không hostedproof. So bytes CSS010 chỉ đúng một scopedrule mới; ZIP731/backend005 SHA unchanged. ZIP011 sáu file CRC/fullbytes/SHA trong tests/release-validation.json.


**2026-11-26 | v0.2.10 | Arena sửa:**

- Tóm tắt: theo user “ok làm”, chỉ Admin: bỏ setup/đổi project ở login và lỗi; bỏ destructivechangeConfig, fixeddeployment khớp Keepit. Localconfig cũ không xóa/không chọnproject; giữ authsessionkey/theme/MFA. Hộpthưphảnhồi→genericGmail tabriêng/noopener/noreferrer; chưa email hỗtrợ nên hiển thị chưa cung cấp, không suy địa chỉ từ screenshot. Không GmailAPI/ticket/server/storage/formextension.
- File: web/deployment.js mới; web/app.js/api.js/reference-layout.js; package/lock; build/README/PROJECT; unit/browser/mockfixture và báo cáo. Không CSS/brand/layoutredesign, không extension731/SQL005/Edge/hostedwrite. Bản deploy chỉ publicURL/publishablekey, không service_role/credentials.
- Kiểm tra:77SQL+64unit+662Chromium=803PASS/0FAIL/errors[], syntax20filePASS. Authmock+SQLWASM; Gmail open được bắt kiểm URL/target/features, không đăng nhập/đọc mail thật. Rà ảnh browser feedback sáng/tối; measurements6width×2theme. ReloadAAL2 không login lại; stale localconfig không xóa; supportreadonly/ordinarydenied giữ. ZIP731SHA giữ nguyên; 242sourceentry hiện có khớp731ZIP, 221vendorentry chỉ nằm gói phát hành, không tái tạo/sửa. Backend005SHA+SQLbytesunchanged. Không native/hostedproof. ZIP CRC/fullbytes/SHA trong tests/release-validation.json.

**2026-11-26 | v0.2.9 + SQL005 | Arena sửa:**

- Tóm tắt: ảnh109–112/user bác bỏstackmanual/khôngFree/disabledcònbấm/bắtusertắt. FormFree-Pro-Ultra replacement, durationsFreeoff, confirmationbảo vệ paid/trial/gift, historyendednorevoke, filterauditmanual_plan_set; nhãnversion009mọiview và bundle009. SQL005 atomic/idempotentactorrequest, sameaccountlock, closeoldfuturemanual, legacygrantforward, stalerevokeguard/audit; không mutateexistingrows lúccài. PrivateRLS/no clientgrants; online60newjobs/phút/cancelcount+12held/rangeindexes. Extension731 thực thiOFFthật/phânquyền snapshot, Edgefactoryhardening cung cấp chung release.
- File: migrations/005_manual_plan_security.sql; web/app.js/user-detail.js/reference-layout.js/api.js; package/lock; scripts/build.mjs/site; README/PROJECT/API-CONTRACT; testsfixtures. KhôngCSS/layout/brand/Authcallback/MFA/Googleconfig/hostedwrite.
- Kiểm tra:77DB+51unit+605ChromiumHTTP PASS/errors[], SQL00527/Edge16 riêng QAngoàiAdmin. SQL thậtPostgreSQLWASM/claimsgiả, SupabaseSDK/Authmock; không hostedproof. QA lặp managerđãenroll bị timeoutfixture, restartfixtureDBsạch mới pass; không bỏMFA. FullstaticCRC/bytes/version kiểm lúcđónggói. User phải deploy005/Edge/web, không chạy lại004.

**2026-11-26 | v0.2.8 exact signout glyph | Arena:**
- User ảnh95 xác nhậnUI0.2.7 OK, yêu cầu đúngsignoutKeepit; ảnh96Arena recovering (không phải Keepit). Trả lời trạng thái extension rõ ràng, không tự sửa extension khi mới hỏi đãnốichưa.
- Lấy SVGnguyênvăn từ js/shared/profile-menu.js (path+polyline+line) vào icons.js, giữ aria-hidden trangtrí. CSS18px/stroke2/round/red#ef4444 trùng shared/profile-menu.css. Khôngđổi UIkhác hoặc logout/session/auth/MFA. Versionassets0.2.8.
-77DB+51unit+595Chromium PASS/errors[], browser report trong tests/browser-validation.json; hai unit và hai browser checks mới đối chiếu SVG/stroke/màu chínhxác. ExtensionZIP/source khôngđổi; SQL003nguyên.
- Phạm vi: iconfix thật + báo trạng thái/đềxuất bước nối extension. Readonly usage-limits.js xác nhận localprototype; không có accountRPC/claimRPC integration trong background/profile. Chưa quotaenforcement; không bậtchặnsync hay reset dữliệu. Tíchhợp cầnthực hiện riêng sau thốngnhất chínhsách chuyển tiếp cho existingFree/toggles/Drive.


**2026-11-26 | v0.2.7 audit / sidebar / MFA / skeleton | Arena:**
- User ảnh91–94 xác nhận ghi cấp/thu hồi/journal hosted OK (manual_grant Ultra/manual_revoke hiện đủ). Chưa suy thành gifts/ACL độc lập/extension đã nghiệm thu. UI request mới cho phép chỉnh toolbar/sidebar/loading ngoài fidelity gốc.
- Audit trước dùng full render gây nháy. Đổi refreshAudit patch tbody/tablefoot, giữ form/heading/scroll/focus; debounce220ms, auditRequest+epoch+view chống stale. Mutation annotate cũng refresh tại chỗ. Bảy cột nguyên vẹn. Toolbar dùng label trên input, nhóm actions và breakpoints, status cố định.
- Sidebar bỏ nested sandbox card, project ellipsis/title + hàng role/MFA/avatar/logout đỏ icon có accessible name. Giữ short-viewport scrolling và keyboard logout.
- MFAback local signout rồi login mới; tự focus OTP challenge/enroll/chọn lại mã sai. Factor auto-generated timestamp đổi label dễ đọc. Không bỏ AAL2/membership/verified checks. SDK/session keys không đổi.
- Skeleton loading.js+initialHTML: centeredauthcard boot, page stats/cards/table, user/campaign panel; status/aria-busy/reducedmotion. Table filtering giữ rows+busy indicator không xóa controls. Action gửi/lưu spinner+disabled để chốngdoubleclick; campaignprogress vẫn số liệu thật, không fake delay.
- BackendSQL/extension3.5.724/Drive/Authcallback không đổi. Artifact0.2.7 bao gồm0.2.6 nên user chỉupload mộtZIPlatest, khôngSQL.
- QA77DB+49unit+593Chromium PASS/errors[]; browser report trong tests/browser-validation.json. Manualgrant/revoke/audit trong screenshot là thao tác user, agent không hostedwrite.


**2026-11-26 | v0.2.6 account detail drawer | Arena:**
- Lỗi user chỉ ra ảnh89/90:0.2.5 vẫn thiếu avatar/source/sync/usage và form inline; agent trước đó kiểm trang tĩnh chưa đủ. Đã đọc chính openUser trong demo gốc, không thiết kế mới.
- web/user-detail.js render cấu trúc identity/avatar → metadata2×2 → Các quyền cấp → Thêm quyền cấp thủ công (form inline) → Sử dụng minh họa. Grant history thật; manual-only revoke, trạng thái theo starts/ends/revoked. Hoạt động thiếuAPI giữ ngày mẫu17/9/2026+Chưa triển khai; usage giữ numerator mẫu+cataloglimit thật+nhãn không telemetry. Email/giftblock/singleGift xuống details bổ sung sau các khối gốc.
- app.js dùng bindGrantForm chung, không chuyển panel khi bấm cấp. Header picker cũng mở userDetail. Giữ stableUUID/frozenpayload/retry/confirmation/API/ACL/audit; support disabled cả select/textarea/submit, backend kiểm như cũ. Không migration mới, không đổi extension/Drive/Auth/storagekeys.
- QA77SQL+44unit+561Chromium PASS, errors[]; browser report trong tests/browser-validation.json, thêm contract/avatar/order/sync/sample/inline grant/revoke/header picker/support và drawer1512/390lightdark. Lần đầu harness đọc kết quả trước RPC hoàn tất vì nútinline luôn tồn tại; sửa wait theo identityPro rồi chạy fixture sạch.
- HostedSQL003/userdeploy0.2.5 đã có ảnh87/88/90. Hostedwrite vẫn chờ; không bảo user uploadSQL hay chạy lại install. Artifact0.2.6 chỉ6staticfiles, khôngSQL/mocks/source.


**2026-11-26 | v0.2.5 bốn sửa lỗi sau phản hồi ảnh 82–86 | Arena:**
- Mục tiêu: không nhầm bằng chiều cao thành bằng kích thước; 50/50 width AND equal height. Giữ nguyên mẫu đầy đủ trong form quà, không chỉ trang tĩnh.
- Form: gift-form.js theo đúng năm scope/chips, controls và sections gốc. Chọn checkbox người thật/email dedup/group/filtered/all. Ngân sách riêng hiển thị 20k/5k/5 phút nhưng disabled + chưa triển khai vì API không hỗ trợ, không giả lưu. Back giữ draft.
- Users: cập nhật tbody/selectionbar/tablefoot/counts tại chỗ, form/search/chips/heading không remount; debounce, stale response sequence + epoch + view guards, giữ focus/disclosure/scroll. Không thay toàn trang bằng loading mỗi lần lọc.
- Catalog: migrations/003_plan_editor.sql thêm đúng một RPC security definer, search_path rỗng, verified member/AAL2/owner-only write; validates exact ten keys/integer/range/day≤month/lesson1–5/sync flags, reason, before/after append-only audit, row locking + optimistic expected snapshot + per-request advisory lock/idempotency. Không đổi catalog lúc upgrade, không đổi baseline installer. plan-editor.js nối save/reload thật; baseline chưa có 003 đọc được, save khóa + hướng dẫn. Chặn manager/support phía server và UI.
- QA: 77 SQL + 38 unit + 552 Chromium PASS, errors[]; 8 installer PASS. Browser report tại tests/browser-validation.json. Drawer quà và hạn mức1512/390 × light/dark không tràn ngang. Hai lần đầu bổ sung QA phát hiện lỗi harness (nav lại cùng page không reload, fixture enroll đã tồn tại do không restart), đã sửa/chạy lại fixture sạch; không coi các lần fail đó là kết quả cuối. Có test fallback baseline/missing RPC, conflict không đóng form, save/restore thật, lesson mirror/unlimited, sync dependency, five recipient tabs, back/filtered/all, delay response filter và DOM/focus/scroll.
- Phát hành: một ZIP web 0.2.5 + SQL003 tách riêng. User chạy SQL003 một lần rồi upload toàn bộ static vào worker cũ. Không chạy lại 001/002/bootstrap; không reset. Agent chưa chạy SQL/deploy/hosted writes. Extension/Drive/Auth callback/logo/config/session/theme nguyên trạng. Extension chưa enforcement, chưa claim UI.


**2026-11-26 | v0.2.4 approved layout restoration | Arena:**
- Mục tiêu: sửa việc rút gọn trái yêu cầu; giữ nguyên bố cục v4 mọi tab, dữ liệu chưa có vẫn mẫu và disable.
- Cách làm: compiler build-time dùng Acorn/VM để tạo HTML từ chính render v4, không chạy demo engine trên browser. Khôi phục overview 4 stats/distribution/simulator/feed/attention; offers 2 full budget cards/history; plans 3 pricing cards/matrix; finance 4 full tabs; usage rows; security team/matrix/reset-disabled. Dữ liệu thật hydrate từ RPC, không fallback giả khi lỗi. User/audit giữ phần thật, bổ sung các controls/card heading đã thiếu.
- Kiểm: 61 DB + 33 unit + 522 browser PASS/errors[]; 6 widths × 2 themes × 8 pages, finance4tabs ở1512/390 ×2themes, cardheight/DOM landmarks/giá trị mẫu disabled. Xem thực tế Chromium overview/offers dark và plans light; badge sizing và spacing được sửa trước đóng gói.
- Nguồn demo gốc hash 16a45c... vẫn nguyên. File mới scripts/compile-reference.mjs, web/reference-views.js/reference-layout.js, tests/reference-source.json. Không tạo HTML demo khác. Acorn chỉ dev dependency, không bundle.
- Không đổi config/session storage keys; không chủ động logout khi user upload web. Giữ logo/auth/theme đã duyệt. SQL/backend/extension3.5.724 không đổi, chưa hosted write acceptance.

**2026-11-26 | v0.2.3 login/branding/copy | Arena:**
- Mục tiêu: logo đúng Keepit, form login như Keepit với Google icon thật ở trên, bỏ nhãn demo/thử nghiệm.
- Cách làm: dùng logo icon.svg byte-for-byte; copy chính SVG Google/Eye từ js/shared/auth-popup.js; card 400px dùng hệ border/glass/spacing của css/dashboard/settings.css. Google-first, email thu gọn; giữ nguyên OAuth/password/MFA authorization. JS/CSS dùng tên version hóa để không lẫn cache cũ.
- Phần chưa triển khai giữ disabled + giá trị cũ và nhãn Chưa triển khai / Số liệu minh họa; không ngụy tạo billing/usage thật.
- QA mục tiêu: 61 DB/26 unit/369 browser checks; report trong tests/. Kiểm login desktop/mobile light/dark, màu SVG Google, thứ tự Google/email, eye và cấm test/demo labels ở mọi trang.
- Không có SQL/Auth/Drive/extension thay đổi hay deploy hosted bởi agent. User upload nguyên 6 file vào worker cũ, không chạy SQL.

**2026-11-26 | v0.2.2 UI | Arena:**
- Mục tiêu: bỏ scrollbar sidebar, tăng phân lớp light, dark cùng kiểu Keepit, logo chính xác.
- Cách làm: đọc token override dashboard.css hiện tại, áp vào Admin độc lập; tạo brand.js + favicon từ icon.svg gốc dạng base64. Không sửa extension/backend/SQL.
- Kiểm: 61 DB + 23 unit + 253 Chromium UI PASS/errors[]. Sidebar ngắn 520px vẫn cuộn tới Logout; logo/favicons byte-for-byte; xem thực tế light/dark và audit bằng Chromium cục bộ.
- Hosted hiện tại vẫn 0.2.1; web 0.2.2 chưa upload. Tiếp theo hosted grant/revoke có thời hạn trên account test do user chọn, kiểm audit rồi mới gifts/ACL và extension.

**2026-11-26 | v0.2.1 installer | Arena:**

- Tóm tắt: dựa trên ảnh preflight của user, chuẩn bị một SQL cài đặt gộp cho project Keepit hiện tại. Không tự chạy Supabase, không auto-provision owner và không sửa source/migration Drive.
- File: scripts/prepare-install.mjs, Keepit-Admin-Install-v0.2.1.sql, tests/install.mjs/install-validation.json, README/PROJECT và npm scripts.
- Kiểm tra: 8 PASS / 0 FAIL PostgreSQL WASM, dữ liệu/ACL/RLS/functions Drive + Auth/pages không đổi; lỗi giữa bộ cài rollback hết schema/RPC mới. Hosted chưa chạy.

**2026-11-26 | v0.2.1 | Arena:**

- Tóm tắt: theo xác nhận người dùng, dùng chung project Keepit đang thử nghiệm thay vì bắt tạo project khác; cập nhật xác nhận cấu hình web, validator tương thích cấu hình cũ và preflight chỉ đọc. Chưa chạy SQL hosted.
- File: web/app.js/api.js, package/lock/build, preflight, bootstrap/README và tests.
- Kiểm tra: xem báo cáo tests/ hiện hành; cần preflight thật trước migration. Không thay extension 3.5.724/Drive.

**2026-11-26 | v0.2.0 | Arena:**

- Tóm tắt: xây frontend có thể upload Cloudflare, cấu hình public staging key, auth/MFA và các thao tác admin thật qua RPC; không deploy hoặc sửa extension. Bổ sung migration 002, SQL Editor bootstrap owner và hướng dẫn upload.
- File: web/, site/, scripts/, migrations/002_web_admin.sql, bootstrap-owner.sql/.psql, package/lock, tests/, README/API-CONTRACT/PROJECT.
- Kiểm tra: DB 61 PASS, frontend unit 19 PASS, Chromium UI 237 PASS/0 FAIL/errors[] (SDK + Auth mock + PGlite). Responsive 1568/1512/1280/1024/390/844 sáng/tối; audit bảy cột không cuộn ngang ở desktop đã kiểm. Hosted/multi-session/extension integration chưa kiểm.

**2026-11-26 | v0.1.0 draft | Arena:**

- Tóm tắt: kiểm nguồn hiện có; tạo backend nền riêng cho gói, quà và nhật ký; không tác động Supabase/extension thật. Quy tắc quà nhận thành công một lần/90 ngày, email xác minh, hạn nhận 7 ngày, nối Ultra hữu hạn, thu hồi quà chưa nhận có lý do.
- File: migration, hợp đồng API, hướng dẫn staging/preflight/bootstrap, package/lock và tests trong thư mục này.
- Kiểm tra: 50 PASS / 0 FAIL cục bộ PGlite; năm file extension được đối chiếu khớp ZIP 3.5.724. Chưa kiểm Supabase hosted/PostgREST/MFA thật, nhiều session, UI admin thật hoặc extension integration.
