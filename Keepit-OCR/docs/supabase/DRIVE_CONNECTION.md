# Kết nối Google Drive lâu dài — 722

**Trạng thái720:** user đã xác nhận chạy SQL, lưu secrets, deploy `drive-connection`, tắt/lưu Verify JWT with legacy secret (ảnh43). Extension720 bật `CLOUD_DRIVE_CONNECTION = true` trong `js/background/auth.js`. Đây là xác nhận triển khai của user, **chưa phải agent nghiệm thu Supabase/Google thật**. Không cần chạy lại SQL, tạo lại key hoặc deploy lại function chỉ để cập nhật720; giữ endpoint707 cho thiết bị cũ. Không gửi secret/token qua chat hoặc log.

**Luồng722:** verified Supabase Google-linked account+session/profile được lưu trước rồi đóng Google popup, báo account success/name/initial. Drive chuẩn bị riêng qua Edge hiện có; server vẫn verify Auth/Google subject/email/appData trước cấp access. Candidate riêng bền trong credential DB, lỗi Drive chỉ Sync không xóa account. Ordinary login không tự mở consent sau success; user Connect/reconnect khi thiếu grant, lúc đó mới có tối đa một retry428 đúng account. Logout giữ remote grant; Disconnect tombstone+revoke không đổi. **Không cần chạy lại SQL, tạo key hoặc redeploy Edge.** Tên tức thì sau account verify, ảnh Google optional tải sau; không đảm bảo tốc độ mạng/Google thực.

## 1. Thiết kế và điều kiện

- Lần kết nối đầu xin cùng scope hiện có: `openid email profile https://www.googleapis.com/auth/drive.appdata`, không quyền toàn Drive.
- Đăng nhập thường dùng `prompt=select_account`, `access_type=offline`. Backend còn grant hợp lệ thì không ép consent. Nếu Google đã tự hiện consent vì chưa cấp quyền, không hiện thêm lần nữa khi provider trả refresh token dùng được.
- Ưu tiên grant hợp lệ đã có trên server, không ghi đè bằng refresh token cũ từ thiết bị khác. Khi server thiếu grant, token mới hoặc token707 còn trên máy được gửi HTTPS đến cùng project, kiểm refresh thực + immutable Google subject + email Drive + appData probe rồi mã hóa AES-256-GCM phía Edge. ID/email/owner không lấy từ request client. Client giữ Supabase session, short access đã xác minh và tạm private pending refresh candidate trong Background IDB cho đến setup thành công/logout/disconnect; candidate không phải usable Drive access.
- Backend không có grant/token thực sự bị Google báo `invalid_grant` → trả428 `grant_required`. Chỉ explicit Connect/reconnect do người dùng khởi tạo mới retry consent **tối đa một lần**, khóa vào đúng tài khoản vừa xác minh. Không OAuth tự phát từ timer/status/refresh. Lỗi mạng, DB, secret, 404, rate limit hay5xx **không** kích hoạt consent.
- Đăng xuất xóa session/access/token cục bộ và dừng sync qua identity fence, **không xóa grant server**. Profile/máy mới dùng được grant server khi đăng nhập cùng tài khoản.
- Ngắt kết nối: tombstone server trước, CAS/row-lock ngăn refresh/store đang bay ghi sống lại; sau đó gọi Google revoke. Xóa credential local trước network, không xóa nhầm phiên đăng nhập mới. Không xóa tệp hay thư viện Drive.
- Google có thể hết hiệu lực token vì bảo mật, quản trị, không sử dụng, giới hạn token hoặc OAuth Testing; không cam kết vĩnh viễn. Revocation không lập tức vô hiệu mọi access token đã phát trên mọi thiết bị; tác vụ đã gửi/phiên khác có thể còn hoạt động đến khi provider từ chối hoặc token hết hạn. Thiết bị bấm ngắt bị chặn ngay bằng generation fence.

**Chuyển đổi:** đã cấp quyền trước đây nhưng cả máy lẫn backend không còn refresh token thì có thể phải cấp lại **một lần để đưa kết nối vào kho mới**; không thể khôi phục refresh token chỉ từ email/quyền Google đã ghi nhớ. Nếu token707 còn hợp lệ, lần truy cập Drive đầu sẽ tự chuyển lên backend, không mở Google; sau thành công loại refresh token local. Người dùng vẫn có quyền từ chối cấp lại, không được xóa dữ liệu.

## 2. Supabase: migration và secrets

1. Dùng đúng project `drpfvxmcxgwlfpotnebh`, sao lưu/cân nhắc vận hành như thay đổi backend thật.
2. SQL Editor → chạy **chỉ** `docs/supabase/drive-connection.sql`. Không chạy `supabase-schema.sql` (schema cloud học liệu khác). Migration thêm bảng `public.keepit_drive_connections` và ba RPC service-only. RLS bật, `anon`/`authenticated` không có quyền table hay RPC; không tạo policy client. Row gồm owner UUID FK Auth, Google sub, version UUID, cipher và timestamp; không lưu nội dung học liệu.
3. Edge Functions → Secrets: giữ đúng `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` đang dùng cho Supabase Google provider. Thêm **`DRIVE_TOKEN_KEY_V1`** là 32 byte ngẫu nhiên mã hóa base64, tạo trên máy quản trị bằng `openssl rand -base64 32`, nhập trực tiếp ở Secrets. Không đưa giá trị vào code, file ZIP, shell history hay chat. Key là bí mật độc lập với Google client secret và Supabase JWT key.
4. Edge dùng biến server sẵn có `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. Service role tuyệt đối không đặt trong extension hoặc client; không trao thêm DB grants cho client để khắc phục lỗi triển khai.
5. Không thay/xóa `DRIVE_TOKEN_KEY_V1` tùy tiện: mất key không giải mã được grant, sẽ phải kết nối lại. Lưu backup key theo secret-manager của quản trị, tách khỏi backup DB. Muốn xoay key cần migration có kiểm soát old-key→new-key (chưa có tool tự xoay); không thay trực tiếp khi còn dữ liệu.

Mã hóa AES-GCM có IV ngẫu nhiên12byte, AAD gồm owner ID + Google sub, định dạng `v1.iv.cipher`. Backup DB chỉ chứa ciphertext nhưng backend có cả DB+key vẫn có thể giải mã: đây là mã hóa phía server, không phải end-to-end chống quản trị server.

## 3. Deploy Edge và kiểm quyền

1. Tạo function tên chính xác **`drive-connection`**. Chép `docs/supabase/drive-connection.ts` thành entry `index.ts`, deploy. Giữ `drive-token-refresh` cũ trong giai đoạn chuyển đổi cho profile chưa nâng cấp; không xóa endpoint đang phục vụ.
2. Với publishable keys/JWT signing keys mới có thể tắt **Verify JWT with legacy secret** cho riêng function. Không bỏ kiểm `/auth/v1/user`: mỗi request được xác minh bởi Auth cùng project, Google identity đã xác minh, subject/email khớp. CORS không phải xác thực.
3. CLI nếu dùng: entry nằm `supabase/functions/drive-connection/index.ts` trong project deploy của quản trị; deploy function đó với project-ref đúng và `--no-verify-jwt` nếu cần. Không tạo/lưu secret trong cây nguồn.
4. Kiểm SQL thực bằng role `anon` và `authenticated`: không SELECT table, không EXECUTE ba RPC được. Kiểm cả cột cipher không xuất hiện trong REST client thông thường. Service role phải gọi được; kiểm tên/args RPC, UUID và CAS thật qua integration trên staging trước production.
5. Không Authorization →401; GET→405; preflight→204. Không dùng trang public để thử bằng token thật. Sau khi đăng nhập bằng ứng dụng kiểm Edge status/count, không log body/Authorization/token/plaintext/error raw. Response luôn no-store.

**API chỉ dành cho Background:** Bearer Supabase session + apikey công khai cùng project, POST JSON. `{"action":"store","refresh_token":"..."}` kiểm và lưu token; `{"action":"access"}` gia hạn từ grant đã lưu; hai action chỉ trả `access_token, expires_in`. `{"action":"disconnect"}` xóa grant và thử revoke, trả `connected:false, revoked:boolean`. Không chấp nhận owner/email/sub/URL tùy ý. Token endpoint/revoke/Drive đều cố định. Server timeout18s, client22s.

Nếu Google revoke lỗi, tombstone vẫn giữ và trả `revoked:false`: không được báo đã thu hồi Google thành công. Không có durable retry queue revoke; người dùng cần thu hồi tại Google Account nếu muốn chắc chắn, nhất là khi thiết bị khác còn access token. Nếu request disconnect không đến backend do offline/mạng, local đã chặn nhưng grant server **chưa được xác nhận xóa**; UI báo lỗi, phải thử lại khi có mạng (đăng nhập cùng tài khoản nếu cần) hoặc thu hồi trong Google Account. Không thể bảo đảm ngắt server khi hoàn toàn offline.

## 4. Google Cloud và bật extension

- Dùng đúng OAuth web client đã gắn Supabase Google provider; không đổi manifest key/callback/redirect/site URL.
- Kiểm Audience/Publishing status: **In production**, hoàn tất verification cần thiết cho loại app/scopes thực tế. External Testing với Drive offline grant có thể hết hạn sau7ngày. Production không có nghĩa token vĩnh viễn.
- Extension720 đã bật cờ sau user xác nhận deploy/migration/secrets; cập nhật cùng ID từ ZIP720. Không sửa key/SQL lại khi nâng cấp. Không có remote kill-switch/toggle cho trang web; client không thể ép đổi backend qua runtime message. Người triển khai mới trên project khác vẫn phải hoàn tất các bước backend/ACL ở trên trước khi dùng build enabled.
- Nâng cấp cùng extension ID, không uninstall/reset/xóa dữ liệu. Các profile chưa nâng cấp còn xóa token local/ép consent theo luồng cũ; cập nhật đồng bộ các thiết bị khi nghiệm thu.
- Kiểm grant cũ còn local tự migrate; grant mới; Google chọn tài khoản đã cấp đủ→vào; logout/relogin và máy mới không consent. Kiểm Auto+originals714 vẫn ON sau login, sync thật >50phút, khởi động worker/browser lại và offline→online.
- Kiểm hai user khác nhau không dùng nhầm grant; thử logout/ngắt trong lúc refresh/store; callback muộn không ghi lại credential. Thu hồi Google thật rồi kết nối lại một lần; không tạo vòng lặp consent.

## 5. Vận hành, giới hạn và nghiệm thu

- Backend dùng service role chỉ trong Edge. DB table/RPC không công khai. CAS UUID đổi mỗi ghi/xóa; refresh đồng thời hai thiết bị có thể khiến một request409, giữ credential và retry sau, không ép consent. Chưa có single-flight liên thiết bị; rotation hiếm vẫn cần nghiệm thu thật với Google.
- Cần cấu hình platform rate limits/giám sát invocation; code chưa có durable per-user rate limiter. Không bật HTTP body tracing. Chỉ xem status/count; chẩn đoán app bằng **Giới thiệu → Xuất log** (không xóa log).
- Rollback client về flag false không tự tải refresh token từ server xuống máy. Có thể cần một lần reconnect theo luồng cũ; giữ bảng/key/Edge để không phá grant. Không xóa cloud library, không revoke hàng loạt.
- QA719 gồm WebCrypto thực + mock Auth/Google/PostgREST và auth production chạy trên HTTP/IDB thật. QA720 dùng mặc định flag ON đúng source (không activation override), thêm hồi quy login defaults714 với synthetic server grants. Migration/ACL/RLS/RPC/CAS đã chạy trong PostgreSQL WASM (PGlite), kể cả tích hợp với Edge và WebCrypto thực. **Agent chưa kiểm trên PostgreSQL/Supabase hosted/Deno, Google OAuth thật, native unpacked/Edge điện thoại hoặc nghiệm thu ảnh1512/390+4×.** User đã báo deploy nhưng kết nối/gia hạn/revoke thật còn cần nghiệm thu. Không đánh đồng mock với triển khai xong.
