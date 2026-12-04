# Keepit Admin Web 0.2.13

## Cập nhật hiện tại — Xoá tài khoản 30 ngày + chặn đăng ký lại (SQL010, web 0.2.13, extension 3.5.786)

1. Giải nén `Keepit-Backend-Zip/Keepit-Backend-AccountDeletion-010.zip`, dán `010_account_deletion.sql` vào SQL Editor, Run **một lần** (sau 009). Kết quả: `keepit_010_account_deletion_ready` (chạy lại → `keepit_010_already_installed`).
2. Supabase → Authentication → Hooks → **Before User Created** → Postgres function `public.keepit_before_user_created_hook` → bật. (Hook Custom Access Token của 009 giữ nguyên.)
3. Edge Functions → tạo `keepit-account-purge` từ `account-purge.ts`, **Verify JWT: OFF**. Dùng các secret sẵn có: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `DRIVE_TOKEN_KEY_V1`.
4. Deploy lại `keepit-usage` từ `usage-service.ts` (thêm mã `account_pending_deletion`).
5. Lên lịch chạy mỗi giờ (SQL Editor, cần extension `pg_cron` + `pg_net`) — xem README.txt trong ZIP.
6. Giải nén `Keepit-Admin-Web-v0.2.13.zip`, tải đủ sáu file lên deployment Cloudflare hiện tại, `index.html` ở gốc. Kiểm nhãn **0.2.13**.

- **Xoá** (Chủ hệ thống): gõ đúng email + lý do. Mặc định chờ 30 ngày: người dùng bị đăng xuất, đăng nhập lại thấy «Tài khoản đã bị xoá… liên hệ», không tự khôi phục. Ô **Chặn đăng ký lại** (mặc định tắt) chỉ lưu Google sub + hash email. **Xoá ngay** (Chủ hệ thống) xoá dữ liệu server và Drive ngay.
- **Khôi phục** (Chủ hệ thống) trong 30 ngày: trả lại nguyên gói, quà, lịch sử, Drive. Cũng huỷ hoặc làm nhanh lệnh xoá do người dùng tự yêu cầu.
- **Người dùng tự xoá** (extension 3.5.786): chờ 30 ngày, đăng nhập lại thấy [Khôi phục tài khoản] / [Đăng xuất].
- Sau 30 ngày: `keepit-account-purge` xoá tài khoản, xoá thư mục ẩn `appDataFolder` của Keepit trên Google Drive và thu hồi quyền Google. Không vào được Drive (quyền đã bị thu hồi/hết hạn) vẫn xoá tài khoản; người dùng tự xoá «dữ liệu ứng dụng ẩn».
- Bộ lọc **Trạng thái**: Hoạt động / Đang khoá / Khoá tạm / Khoá vĩnh viễn / Chờ xoá. Mục **Đã xoá**: email che, ngày, người xoá, lý do, có chặn hay không, nút **Bỏ chặn** (Chủ hệ thống).

## SQL008 cho extension 3.5.781 (đã chạy)

1. Giải nén `Keepit-Backend-Zip/Keepit-Backend-AccountStatus-008.zip`, dán `008_account_status_detail.sql` vào SQL Editor, Run **một lần** (sau 007). Kết quả: `keepit_008_account_status_detail_ready`.
2. Deploy lại Edge Function `keepit-usage` từ `Keepit-OCR/docs/supabase/usage-service.ts` (thêm mã `account_banned`/`account_deleted`).
3. Web Admin giữ 0.2.12, không cần upload lại. Extension 3.5.781 hiện «Khoá đến …»/«Khoá vĩnh viễn» hoặc «Tài khoản đã bị xoá».

## Khoá / xoá tài khoản người dùng (0.2.12)

**Nâng từ 0.2.11 — cần SQL007 một lần:**
1. Giải nén `Keepit-Backend-Zip/Keepit-Backend-Moderation-007.zip`, mở Supabase → SQL Editor của project Keepit hiện tại, dán toàn bộ `007_account_moderation.sql`, Run **một lần** (database owner). Kết quả: `keepit_007_account_moderation_ready`. Chạy lại sẽ báo `keepit_007_already_installed` và không đổi gì. Không chạy lại 001–006.
2. Giải nén `Keepit-Admin-Web-v0.2.12.zip`, tải đủ sáu file lên deployment Cloudflare hiện tại, `index.html` ở gốc. Kiểm nhãn **0.2.12**.
3. Không cần deploy Edge. Extension 3.5.780 đã bị chặn gói/hạn mức ngay và tự đăng xuất khi làm mới phiên thất bại (tối đa ~1 giờ). Thông báo riêng «Tài khoản đã bị khoá» và đăng xuất ngay sẽ có ở extension 3.5.781.

- **Khoá** (Chủ hệ thống, Quản lý): 1 / 7 / 30 ngày hoặc vĩnh viễn, có lý do; mở khoá bất cứ lúc nào. Supabase Auth từ chối đăng nhập/làm mới phiên; RPC tài khoản, nhận quà và hạn mức trả `account_banned`. Không xoá gói, quà hay dữ liệu.
- **Xoá** (chỉ Chủ hệ thống): ngay lập tức, không khôi phục; phải gõ đúng email. Xoá tài khoản đăng nhập, gói, quà, lịch sử sử dụng trên server Keepit. Không đụng dữ liệu trên máy hay Google Drive của người dùng. Nhật ký giữ email đã che.
- Không khoá/xoá chính mình hoặc thành viên quản trị (gỡ quyền quản trị trước). Hỗ trợ viên chỉ xem. Mọi thao tác ghi nhật ký (`user_ban`, `user_unban`, `user_delete`), có bộ lọc trong «Nhật ký thao tác».
- SQL007 bọc các RPC cũ (đổi tên bản gốc sang schema private) thay vì chép lại thân hàm; chữ ký public giữ nguyên nên extension/Edge hiện tại không cần đổi.

### Kiểm thử
`tests/validation.json` (77), `tests/moderation-validation.json` (32, SQL007 + SQL008), `tests/frontend-unit-validation.json` (75), `tests/browser-validation.json` (698). Auth mock cục bộ + PostgreSQL WASM; không thay thế nghiệm thu GoTrue/hosted thật. Agent không chạy SQL hay deploy trên hosted.

---
## Lịch sử 0.2.11

## Cập nhật hiện tại — email hỗ trợ và khoảng cách nút Gmail

**Nâng từ 0.2.10:** giải nén `Keepit-Admin-Web-v0.2.11.zip`, tải đủ sáu file lên deployment Cloudflare hiện tại, để `index.html` ở gốc. Kiểm nhãn **0.2.11** sau khi tải lại. Bản này chỉ đổi Admin; **không cần SQL mới, deploy Edge hay cập nhật extension**. Nếu chưa làm bước005 của bản trước, làm theo hướng dẫn005 riêng; không chạy lại khi đã cài.

- Đăng nhập thẳng bằng tài khoản quản trị, không hỏi URL/key; không còn nút đổi project ở màn đăng nhập/lỗi. Kết nối cố định đúng project Keepit của extension hiện tại.
- Không có hành động xem cài đặt nào xóa kết nối/đăng xuất. Session key cùng project, theme, Google login và yêu cầu MFA giữ nguyên. Cấu hình local cũ không bị xóa nhưng không còn dùng để chọn project. Một phiên vốn đã hết hạn vẫn phải đăng nhập lại như trước.
- **Hộp thư phản hồi → Mở Gmail:** mở tab riêng. Email hỗ trợ **huuson889@gmail.com** do người dùng chỉ định, hiển thị ngay trong Admin. Nút mở Gmail với `authuser` chọn tài khoản đó; vẫn cần đăng nhập và có quyền Gmail. Nút cách đường kẻ phía trên **16px**, giữ căn trái.
- Đây không phải hộp thư nhúng: không có Gmail API/OAuth mới, đọc/đồng bộ thư, trạng thái ticket, phân công, gửi thư tự động hay lưu tệp trên server Keepit. Quyền Admin không cấp quyền truy cập Gmail. Ảnh/video do Gmail xử lý hoặc dùng đường dẫn chia sẻ; giới hạn tài khoản Gmail vẫn áp dụng. Chưa thêm form phản hồi trong extension.

### Dành cho người triển khai

`web/deployment.js` chứa URL và **publishable key công khai**, đối chiếu từ cấu hình đang dùng của extension. Đây không phải secret. Không đặt `service_role`, mật khẩu hay Google client secret vào mã web/ZIP. Chỉ người triển khai sửa project tại source rồi build; không đưa lựa chọn project vào giao diện hàng ngày. Không được đổi sang project khác rồi tuyên bố giữ phiên cũ.

`SUPPORT_EMAIL` trong `web/deployment.js` hiện là `huuson889@gmail.com`, theo yêu cầu rõ ràng của người dùng. Gmail dùng `authuser` chọn tài khoản nhưng không tự cấp quyền truy cập; không chia sẻ mật khẩu cho các quản trị viên. Chưa thay đổi extension để gửi phản hồi.

Không đổi SQL005, Edge `keepit-usage`, extension3.5.731, catalog, quyền gói hay dữ liệu đã lưu. Agent không thực hiện triển khai hosted.

### Kiểm thử

Xem `tests/frontend-unit-validation.json`, `tests/validation.json` và `tests/browser-validation.json` cho lần kiểm cục bộ mới nhất. Auth trong trình duyệt là mock cục bộ, SQL là PostgreSQL WASM; không thay thế nghiệm thu Supabase/Google/Cloudflare thật. Không đăng nhập Gmail hoặc đọc thư người dùng trong quá trình kiểm.

---
## Lịch sử 0.2.9 — không phải các bước cần chạy lại cho 0.2.10

# Keepit Admin Web 0.2.9 — lịch sử

## Cập nhật hiện tại — thay thế gói thủ công và bảo mật

Dùng cùng project đã cài/bật001–004. **Cần migration005 mới**, không chạy lại004/ACTIVATE/installer/bootstrap. Agent chỉ chuẩn bị file và kiểm cục bộ, chưa thay đổi hosted.

1. Giải nén `Keepit-Backend-Security-005.zip`, chạy toàn bộ `005_manual_plan_security.sql` một lần trong SQL Editor của project hiện tại bằng database owner. Kết quả: `keepit_005_manual_plan_security_ready`, `policy_active` giữ giá trị cũ.
2. Deploy lại **chỉ Edge Function `keepit-usage`** bằng `keepit-usage/index.ts` trong cùng ZIP. Giữ cách xác minh JWT của bản004 (handler tự gọi Auth để xác minh); không bật/tắt gateway tùy tiện, không thêm secret mới hoặc đưa service_role vào client. Không redeploy hai EdgeDrive.
3. Upload đủ sáu static file trong `Keepit-Admin-Web-v0.2.9.zip` lên Worker hiện tại, `index.html` ở gốc. Kiểm nhãn **0.2.9**. Giữ URL/config/session/MFA/theme.
4. Cập nhật extension **3.5.731 cùngID**, không gỡ/reset. Làm mới gói để kiểm ngay; cache hiển thị vẫn5phút, không Realtime.

### Hành vi
- Form đổi gói có **Free / Pro / Ultra**. Lần chọn mới kết thúc mọi manualgrant còn hạn/chưabắtđầu trước đó trong transaction, không xóa lịch sử. Không thể thu hồi quyền mới rồi làm manual cũ quay lại. Retry cũ không undo lựa chọn mới; nút thu hồi stale không thu hồi lựa chọn mới.
- **Free là bỏ quyền thủ công**, không tạo entitlementFree hay thu hồi paid/trial/quà đã nhận. Nếu còn những quyền đó thì gói hiệu lực vẫn theo chúng; form/xác nhận ghi rõ. Không giả báo badgeFree khi server còn quyền khác. Không có checkout/revenue mới.
- Dùng RPC `_set_manual_plan`; thiếu005 báo lỗi, không fallback API stack cũ. RPC grant cũ cũng được005 đổi thành replacement để webcũ không thêm stack. AAL2+verified+enabledmembership+owner/manager ở server, support bị cấm ghi.
-005 thêm rateadmission theo account cho online dịch/TTS:60newrequests/phút kể cảcancelled, tối đa12held; sameIDretry không thêm slot. Quota/day/month/gift/usage không reset khi đổi gói. Không tự thay catalog lúc cài.
- Extension731 OFF/khóa tính năng ngoài gói và lưuOFF thật trước publishbadge; nâng gói không phục hồi ON cũ. Pro data-only không còn yêu cầu user tắt côngtắcđãkhóa. Đây không phảiDRM cho OCR/PDF/Drivecục bộ.

### Kiểm thử
SQLsecurity005 và Edgefactory được kiểm riêng; Admin77database+51unit+605browserHTTP PASS (sau chạy cuối), browsererrors[]. Authmock+PostgreSQLWASM không chứng minh Supabase/Google/Cloudflare thật, chữkýJWT/gateway/revoked-sessiontứcthì hay race nhiềudbsession. Chưa deploy thay user.

---
## Lịch sử bản cũ (không làm theo hướng dẫn nâng cấp cũ bên dưới)

# Keepit Admin Web 0.2.8 — lịch sử

## Cập nhật 0.2.8 — đúng icon đăng xuất Keepit

User ảnh95 xác nhận UI0.2.7 ổn, chỉ yêu cầu icon signout đúng Keepit và hỏi trạng thái nối extension. Ảnh96 là Arena đang “Recovering the previous message”, không phải lỗi websiteKeepit; agent không điều khiển được nútDừng của nền tảng.

- `web/icons.js`: giữ nguyên văn SVG signout từ `Keepit-OCR/js/shared/profile-menu.js` (`path`+`polyline`+`line`), không tự vẽ icon gần giống. Thêm aria-hidden chỉ cho icon trang trí.
- Style đúng18px,stroke2,roundcap/join,màu đỏ#ef4444 như sharedprofilemenu. Nút vẫn có aria-label/title và hành vi local logout cũ.
- Không thay phầnUI đã duyệt, auth/session/theme, skeleton, audit, userdetail hoặc backend. Không SQL mới. Chỉ upload sáufile trong `Keepit-Admin-Web-v0.2.8.zip` vào worker cũ.
- QA77SQL+51unit+595Chromium PASS, errors[]; kết quả trong tests/browser-validation.json. Unit đối chiếu byte SVGnguồn; browser đối chiếu path/polyline/line và stroke/màu thật, hồi quy logout/MFA/ACL/forms/filter.

**Trạng thái extension:** vẫn3.5.724, chưa nối RPC `keepit_v1_account`/`keepit_v1_claim_gift`. Module usage-limits hiện có là local prototype, không phải catalog/quota server. Admin có lưu catalog/cấp-thu hồi/nhật ký nhưng không tự biến thành enforcement ở extension.

Bước tích hợp tiếp theo đề xuất: đọc quyền/cập nhật badge và hạn mức từ accountRPC; nhận quà chủ động; sau đó nối quyềnsync với kế hoạch chuyển tiếp không xóa local/Drive hoặc tự đổi các toggle hiện có; usageaccounting/reservecommit phía server để quota không chỉ là bộđếmlocal. Chưa chỉnh extension trong bản icon này; không tuyên bố đã tích hợp hoặc đã chặnquota.


## Cập nhật 0.2.7 — audit, sidebar, MFA & loading

Theo ảnh91–94 và năm phản hồi mới. User xác nhận thao tác cấp/thu hồi và ghi nhật ký hosted hoạt động; ảnh có manual_grant/manual_revoke. Đây là bằng chứng ghi hosted do user cung cấp, không phải agent đăng nhập/chạy thay. ACL độc lập và gifts vẫn chưa nghiệm thu hosted.

**Chỉ giải nén `Keepit-Admin-Web-v0.2.7.zip`, upload toàn bộ sáu file vào worker cũ. Không SQL mới, không chạy lại003/install/bootstrap.** Bản này bao gồm sửa khung tài khoản0.2.6; không cần upload riêng0.2.6 trước.

- Nhật ký tìm/lọc/phân trang/clear/bổ sung cập nhật tbody và tablefoot tại chỗ, giữ form/heading/input/focus/scroll. Search debounce220ms, response có sequence/session/view guards. Khi chờ, giữ kết quả trước và báo bận ở bảng; không remount toàn trang. Vẫn đủ bảy cột riêng, không gộp.
- Toolbar audit: label nằm trên input, bốn nhóm tìm/thao tác/từ/đến và nhóm hai nút; responsive chuyển hàng hợp lý. Không để text bị ép dọc. Thêm hàng trạng thái cố định chống layout shift.
- Sidebar cuối: một dòng project ngắn có ellipsis+tooltip hostname đầy đủ; hàng tài khoản/MFA/nút thoát đỏ có aria-label và tooltip. Bỏ card kết nối lồng nhau, vẫn truy cập thoát bằng bàn phím và cuộn trên màn thấp. Không tuyên bố trạng thái kết nối realtime.
- MFA: “Quay lại đăng nhập” thay “Đăng xuất”, căn giữa kiểu secondary; nút kết thúc phiên local chưa hoàn tất MFA, không bypass auth. OTP tự focus khi mở challenge/enroll, chọn lại nội dung nếu mã sai. Tên factor tạo tự động không lộ chuỗi timestamp dài ở label (custom name giữ nguyên).
- Skeleton ban đầu căn giữa theo auth card thay dòng chữ góc trái. Điều hướng lần đầu có skeleton theo vùng stats/cards/table; user/campaign detail có skeleton trong drawer, response không mở lại panel đã đóng. Tìm/lọc không dùng skeleton toàn trang.
- Mutation nút lưu/gửi dùng disabled+spinner+aria-busy, tiến độ gửi chiến dịch vẫn là thông tin thật. Không thay thông tin tiến độ bằng nội dung giả. Skeleton có status/sr-only và tắt animation khi prefers-reduced-motion.
- Giữ nguyên các thay đổi0.2.5/0.2.6, logo, theme, config/session keys. Backend/extension3.5.724/Drive/Auth callback không đổi. Phiên Supabase hết hạn vẫn có thể yêu cầu MFA, không lược bỏ MFA cho đỡ nhập.

QA:77SQL+49unit+593Chromium PASS, errors[]; báo cáo trong tests/browser-validation.json. Kiểm thêm MFAback/focus/AAL1, skeleton khi vào trang, delay audit response/no remount/focus/scroll, bảy cột, responsive label/actions và hồi quy toàn bộ chức năng trước. Authmock+PGlite chỉ là QA cục bộ.


## Cập nhật 0.2.6 — khung Chi tiết tài khoản

Ảnh89 (bản thiết kế gốc) và90 (hosted0.2.5) xác nhận khung tài khoản còn rút gọn. Đã sửa theo đúng cấu trúc `openUser` của nguồn thiết kế duy nhất:

- Avatar chữ cái từ tên thật, tên/email/badge gói.
- Khối thông tin đúng thứ tự: ID và ngày đăng ký bên trái; nguồn quyền hiệu lực và hoạt động mẫu bên phải; hai quyền đồng bộ ở hàng sau. ID UUID thật được wrap, không thay thành ID mẫu.
- Các quyền cấp dùng grantline, nguồn/trạng thái/thời hạn/lý do thật. Chỉ manual chưa revoke có thao tác thu hồi; không mở nút thu hồi paid/gift. Hết hạn/chưa bắt đầu/thu hồi được phân biệt.
- **Thêm quyền cấp thủ công và form nằm ngay trong khung chi tiết**, không bấm nút để chuyển sang một form rời. Header Cấp gói → chọn người cũng mở cùng khung này.
- Form có Pro/Ultra,30/90/365ngày/không hết hạn,lý do và xác nhận. Giữ RPC/idempotency/ACL/audit thật; retry sau lỗi dùng cùng payload/request, khóa inputs đã gửi. Support form disabled cả fields và submit.
- Sử dụng minh họa giữ hai hàng Dịch/OCR với số mẫu; hoạt động mẫu giữ ngày tham khảo, đánh dấu Chưa triển khai. Không giả là telemetry thật.
- Email verified/điều kiện quà/nút Tặng Ultra chuyển xuống khối bổ sung thu gọn sau các section gốc, không chiếm chỗ layout tham chiếu.

**User đã chạy SQL003 thành công (ảnh87:3plan/19RPC) và deploy0.2.5 (ảnh88/90). Lần này chỉ giải nén `Keepit-Admin-Web-v0.2.6.zip`, upload đủ sáu static file vào worker cũ. Không chạy SQL/install/bootstrap hoặc cấu hình lại Auth.**

Giữ config/session/theme keys; không chủ động logout. Không đổi extension3.5.724/Drive/backend. Các sửa0.2.5 (form quà/50–50/filter tại chỗ/editor gói) được giữ nguyên và kiểm hồi quy.

Kiểm0.2.6:77SQL+44unit+561Chromium PASS, errors[]; kết quả trong tests/browser-validation.json (có layout khung tài khoản1512/390 sáng/tối và grant/revoke qua form inline). Chưa thực hiện cấp/thu hồi trên hosted; ảnh user chứng minh UI và install, không chứng minh hosted write acceptance.

## Lịch sử nền 0.2.5 — đã được user cài

Phần bên dưới lưu cách nâng cấp từ0.2.4, **không yêu cầu user chạy lại**.

## Nâng cấp từ bản 0.2.4 đang chạy

Bản 0.2.4 đã được user deploy. Bản 0.2.5 sửa bốn phản hồi ở ảnh 82–86, không phải chỉ thay nhãn hoặc mở nút giả:

1. **Ưu đãi:** hai card desktop bằng cả chiều rộng (50/50) lẫn chiều cao; mobile xếp dọc.
2. **Form chiến dịch:** đủ năm chip người nhận của bản thiết kế duy nhất, controls theo ngữ cảnh, chọn từng tài khoản/chọn tất cả, email dedup, nhóm, kết quả lọc, tất cả tài khoản; hai section và ba ô ngân sách riêng. Ngân sách API chưa có backend/enforcement nên giữ 20.000 dịch / 5.000 TTS / 5 phút AI ở trạng thái disabled + giải thích, không giả lưu.
3. **Người dùng:** tìm/lọc tự động, debounce tìm kiếm 220ms, cập nhật tbody/số lượng/thanh chọn tại chỗ. Không thay cả trang bằng loading, không dựng lại form/heading. Giữ disclosure, focus trên filter và scroll; chặn response cũ ghi đè response mới.
4. **Gói:** editor lưu catalog thật, chỉ owner với AAL2. Lý do bắt buộc, nhật ký trước/sau, kiểm giá trị và ngày ≤ tháng, bài tối đa 5 phút, đồng bộ originals cần data, optimistic conflict và retry idempotent. Manager/support không được sửa catalog. Dictation/Shadowing dùng cùng khóa `lessons_day`, hai ô được đồng bộ.

### Bước 1 — chỉ nâng cấp SQL 003

Trong **project Keepit hiện tại → SQL Editor**, chạy toàn bộ file riêng **`Keepit-Admin-Upgrade-003-v0.2.5.sql`** một lần bằng trusted database owner. Đây là bản sao nguyên văn `migrations/003_plan_editor.sql`.

- Kết quả mong đợi: `keepit_admin_003_plan_editor_ready`, `plan_count = 3`.
- Chỉ thêm một RPC; không đổi giá trị catalog khi cài, không tạo bảng mới, không thay dữ liệu tài khoản/gói/quà/nhật ký cũ.
- **Không chạy lại installer 0.2.1, 001, 002 hoặc bootstrap owner. Không reset/drop/reinstall.**
- Nếu báo `keepit_admin_003_already_installed`: đã có hàm, transaction dừng có chủ đích; kiểm trạng thái, không xóa hàm để chạy lại.
- Nếu báo thiếu install hoặc lỗi khác: dừng để kiểm kết quả, không mở quyền bảng hay bỏ MFA.
- SQL tự gửi NOTIFY để PostgREST tải lại schema. Không upload SQL lên Cloudflare.

### Bước 2 — upload một bản web

1. Giải nén **`Keepit-Admin-Web-v0.2.5.zip`**.
2. Upload **toàn bộ sáu file** vào deployment Cloudflare cũ. `index.html` ở gốc; JS/CSS có tên `app-0.2.5.js`, `styles-0.2.5.css`.
3. Deploy rồi mở lại trang (Ctrl+Shift+R nếu cần). Xác nhận phiên bản **0.2.5**.
4. Vào Gói & hạn mức bằng owner để sửa. Khi SQL 003 chưa có, vẫn xem được catalog/editor nhưng Lưu bị khóa và có thông báo cần nâng cấp; không báo lưu thành công giả.

Giữ nguyên origin, khóa config/session/theme; không chủ động logout hoặc xóa cấu hình. Phiên Supabase hết hạn vẫn có thể cần đăng nhập/MFA. Logo, Google-first login, sidebar và bảy cột nhật ký giữ nguyên. Không đổi Auth callback, Drive hoặc extension **3.5.724**.

## Phạm vi thật và chưa triển khai

- Dữ liệu thật: users và bộ lọc phía server, catalog, cấp/thu hồi manual, preview/gửi/thu hồi quà chưa nhận, lịch sử, audit và sửa catalog sau SQL 003.
- Quà: Ultra 2/3 ngày, hạn nhận 7 ngày, email verified, một pending, cooldown từ một lần nhận thành công trong 90 ngày; không claim thay user, không thu tiền, không gửi email. Ultra hữu hạn được nối, Ultra vĩnh viễn bỏ qua.
- Chiến dịch tối đa 1.000 UUID; dán email tối đa 200; email không có tài khoản được liệt kê bỏ qua. Không âm thầm gửi một phần nếu vượt giới hạn.
- CSV tối đa 10.000 dòng, quote/chống công thức. Users offset pagination không khóa snapshot khi DB thay đổi; audit cursor time/UUID. Bộ lọc ngày theo UTC, giờ hiển thị theo thiết bị.
- Billing/giá/chi phí/API/trial/quản trị team và bộ lọc chưa có dữ liệu giữ nội dung tham khảo của bản thiết kế + disabled + “Chưa triển khai / Số liệu minh họa”. Không dùng giá trị mẫu để thay lỗi RPC.
- **Lưu catalog không phải quota enforcement.** Extension 3.5.724 chưa áp/chặn theo hạn mức và chưa có nút nhận quà mới. Cần bước tích hợp riêng; không tuyên bố đã triển khai.
- Cấu hình chỉ dùng Supabase Project URL + publishable/anon key; không chứa service-role/secret, mật khẩu DB, Google secret hoặc token extension.

## Kiểm thử và giới hạn bằng chứng

- SQL PGlite: **77 PASS / 0 FAIL**, bao gồm baseline 001+002 và upgrade 003, ACL anon/user/service-role/manager/support/owner, MFA, bảo toàn catalog lúc nâng cấp, validates, audit trước/sau, conflict, retry và entitlement catalog propagation.
- Unit: **38 PASS / 0 FAIL**.
- Chromium UI: **552 PASS / 0 FAIL**, `errors: []`; kết quả trong `tests/browser-validation.json`. SDK thật + Auth giả cục bộ + RPC SQL thật trong PGlite; không đồng nghĩa nghiệm thu Supabase/JWT/Google/Cloudflare thật.
- Thử sáu width × hai theme × tám trang, bốn tab tài chính desktop/mobile, form quà, quota save/restore, baseline chưa có 003, conflict giữ form, filter racing/DOM/focus/scroll và ACL.
- Hosted Google/MFA/owner/users/audit read đã có ảnh user; thao tác ghi hosted/ACL độc lập/nhiều PostgreSQL connection chạy đua/Cloudflare headers/rate limit/tải lớn/tích hợp extension vẫn chưa nghiệm thu. Không tự chạy SQL hosted hoặc deploy.

## Nguồn và tái build

Một nguồn thiết kế duy nhất: `Keepit-Admin-demo-v4.html`, SHA256 `16a45c03257e4ce7ff1769dbc61d868aea14dcbe9c89e0259bf930503657dbbb`; không sửa hoặc tạo demo khác. Compiler build-time trích HTML bất hoạt trong `reference-views.js`; adapter hydrate phần thật, giữ phần chưa triển khai có khóa. Engine demo, mocks, SQL và tests không nằm trong ZIP web.

```sh
npm ci
npm test
npm run build
```

- `web/`: frontend; `gift-form.js` và `plan-editor.js` giữ các form tương tác.
- `site/`: sáu static assets đã build.
- `migrations/003_plan_editor.sql`: nâng cấp duy nhất cho project đã cài.
- `Keepit-Admin-Install-v0.2.1.sql`, `bootstrap-owner.sql`, `preflight.sql`: chỉ cho cài mới được review riêng; **không dùng lại trên project đã cài**. Cài mới cần baseline, owner rồi 003; không tự cấp admin từ login.
- `tests/preview-server.mjs`: QA cục bộ, tuyệt đối không dùng làm backend thật. `/` không mock; `/qa` và `/qa-app` có Auth mock riêng.
- `PROJECT.md`, `API-CONTRACT.md`: kiến trúc, lịch sử, hợp đồng.

Bộ cài cũ giữ nguyên. Không push GitHub, không sửa ZIP extension, không xóa dữ liệu Drive/Auth.
