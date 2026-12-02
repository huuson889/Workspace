# Keepit — Cập nhật quyền và bảo mật 005

Dành cho project Keepit hiện tại đã cài SQL001–004 và đã bật policy004. Bộ này đi cùng **Admin web0.2.9** và **extension3.5.731**. Agent chưa chạy SQL, deploy hay thay tài khoản trên hệ thống thật.

## Làm theo thứ tự

1. Trong Supabase project hiện tại → SQL Editor, chạy TOÀN BỘ `005_manual_plan_security.sql` MỘT LẦN bằng database owner.
   - Kết quả: `keepit_005_manual_plan_security_ready`.
   - `policy_active` phải giữ giá trị đang dùng (trước đó bạn đã bật true).
   - Không chạy lại004, ACTIVATE, installer001–003, bootstrap hoặc cleanup/rollback để nâng cấp.
   -005 không reset catalog/quota/usage, không sửa dữ liệu Auth/Drive. Không tự thu hồi hàng entitlement cũ lúc cài; thao tác đổi/thu hồi thủ công tiếp theo áp dụng semantics mới trong transaction.
   - Nếu báo `already_installed`, không drop/reset để chạy lại. Nếu lỗi, transaction rollback; dừng và kiểm lỗi, không cài lại hệ thống.
2. Deploy lại CHỈ Supabase Edge Function **keepit-usage**, dùng nội dung `keepit-usage/index.ts` trong ZIP này.
   - Giữ cấu hình gateway như bản004 đang chạy: handler tự xác minh access token qua Auth. Không đổi gateway JWT để thử bỏ qua lỗi mà chưa kiểm nguyên nhân.
   - Chỉ dùng các biến Supabase built-in hiện có. Không cần secret mới; không đưa service_role vào extension, Admin web hay chat.
   - Không sửa/deploy lại `drive-connection` và `drive-token-refresh`.
3. Giải nén `Keepit-Admin-Web-v0.2.9.zip`, upload đủ sáu static file vào Cloudflare Worker hiện tại, `index.html` ở gốc. Không upload file SQL/source/test. Kiểm nhãn Admin **0.2.9**, không cần đổi URL/config/Google/MFA.
4. Cập nhật extension bằng `Keepit - Optimize Test-v3.5.731.zip` trên cùng extension ID rồi Reload. Không gỡ cài đặt, reset hay xóa dữ liệu local/Drive. Bấm **Làm mới gói** để kiểm ngay; nếu không, cache hiển thị có thể trễ khoảng5phút, lâu hơn khi offline/ngủ.

## Thay đổi

### Admin
- Free / Pro / Ultra. Lần chọn mới KẾT THÚC mọi quyền thủ công cũ còn hạn/chưa bắt đầu; lịch sử và audit không bị xóa. Thu hồi/lựa chọn hết hạn không làm manual cũ quay lại. API grant cũ cũng được chuyển sang semantics này.
- Retry cùng request trả cùng kết quả, không ghi lại hoặc undo lựa chọn mới. Nút thu hồi stale không thu hồi lựa chọn mới.
- **Free là kết thúc quyền THỦ CÔNG**, không cưỡng bức xóa quyền trả phí/trial/quà đã nhận. Nếu còn những quyền đó, gói hiệu lực vẫn theo chúng. Form/xác nhận nói rõ; không báo badgeFree giả. Không tạo giao dịch/doanh thu.
- Mutation yêu cầu phiên AAL2, email verified, membership enabled và vai trò owner/manager phía DB. Support chỉ đọc; không tin role từ body/user metadata.

### Extension
- Cùng snapshot gói cập nhật badge và tính năng. Free thật sự OFF/khóa Auto và tệp gốc; Pro tệp gốc OFF/khóa, đồng bộ dữ liệu vẫn được phép; Ultra cho phép hai loại.
- Không giữ ON ngầm để khôi phục sau này; nâng gói không tự khôi phục ON cũ. Không còn ngoại lệ công tắc khóa vẫn bấm được hay yêu cầu người dùng tắt thủ công.
- Snapshot đã xác minh tắt cấu hình thật trước khi trả badge; generation/account/session guards chặn flight/completion cũ bật lại. Lỗi mạng/unknown chỉ khóa tạm, không giả làm Free để xóa cấu hình.
- Nếu Sync phát hiện gói đổi sớm hơn chu kỳ hiển thị, thông báo NỘI BỘ extension yêu cầu các trang đọc lại cache. Không server Realtime/socket/poll mới. Cache5phút/coalescing và usage totals chỉ khi mởUpgrade vẫn giữ.

### Server
- Quota dùng tài khoản/gói/thời gian/ledger phía server; không tin plan/allowed/userId/amount client khai. Proxy đo ký tự, gọi provider cố định, không forward token tới provider.
-005 thêm giới hạn **60 yêu cầu online mới/phút/account**, kể cả đã cancel; tối đa **12 online holds chưa hết hạn**. SameID retry không thêm slot. Không reset lượng đã dùng khi đổi gói.
- Edge kiểm body/reservation/commit state; timeout Auth/RPC10giây và provider18giây; lỗi không lộ rawsecret và không refund commit mơ hồ. Rate limit trả429. Đây không thay rate limit hạ tầng hay chống nhiều tài khoản bot.

## Kiểm tra sau khi cập nhật

- Dùng một tài khoản không có quyền paid/trial/gift khác: Ultra → Pro → Free, Làm mới gói. Kiểm badge/controls cùng thay đổi; Pro originalOFF/khóa nhưng data dùng được; Free cảhaiOFF/khóa.
- Đổi lênUltra lại: ON cũ không tự quay lại. Thử chuột/bàn phím trên controls đã khóa, đồng bộ khi offline và downgrade trong lúc đang chạy. Không xóa dữ liệu để kiểm.
- Admin cấpPro rồiUltra rồiPro: chỉ một manual còn hiệu lực; thu hồi manual mới nhất thì manual cũ không quay lại. Free giữ lịch sử/audit. Với paid/trial/claimedgift, kiểm quyền đó vẫn còn và effectiveplan hiển thị thật.
- Kiểm dịch/TTS thật, quota đã dùng không bị reset, request trùng không chạy provider hai lần. Kiểm manager/support/MFA và tài khoản thường bị từ chối trên API thực, không chỉ nút UI.

## Giới hạn và bằng chứng

Đã có kiểm thử cục bộ trên production modules, browserHTTP/IndexedDB thật, PostgreSQLWASM role/SQL và Edgefactory với JWT/RPC/provider giả. Chưa xác minh hosted JWT/gateway/provider/Cloudflare, nhiều DB sessions thật, revoked-session tức thì hoặc ảnh extensionnative1512/390 sáng-tối+4×. Supabase JWT có vòng đời riêng; không hứa logout thu hồi mọi access token cũ tức thì.

**Không phải DRM:** OCR/PDF chạy trên máy và Google Drive do người dùng sở hữu vẫn có thể bị client đã sửa mã bỏ chặn. Server bảo vệ tài nguyên/quota/dữ liệu riêng của Keepit; không chuyển tài liệu lên server chỉ để chống sửa extension. AI scoring và checkout thanh toán chưa được triển khai.
