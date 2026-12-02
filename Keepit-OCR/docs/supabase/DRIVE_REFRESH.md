# Triển khai làm mới quyền Drive (707)

> 719 bổ sung [kho grant lâu dài](DRIVE_CONNECTION.md) riêng;720 đã bật sau user xác nhận deploy. Hướng dẫn này mô tả endpoint stateless707 vẫn phục vụ bản chưa bật vault; không chạy SQL cloud cũ hoặc xóa function này khi chuyển đổi.

Chỉ cập nhật ZIP **chưa đủ**: extension dùng endpoint `https://drpfvxmcxgwlfpotnebh.supabase.co/functions/v1/drive-token-refresh`. Agent chưa triển khai hay cấu hình tài khoản thật. Không chạy `supabase-schema.sql`: luồng Drive không dùng SQL sync.

## 1. Chuẩn bị

- Quyền quản trị project Supabase hiện tại và Google OAuth web client đang cấu hình trong Supabase → Authentication → Providers → Google.
- Google Drive API bật; scope `https://www.googleapis.com/auth/drive.appdata` đã được cấu hình/duyệt phù hợp. Không thêm quyền toàn bộ Drive.
- Dùng **đúng cùng OAuth client ID/secret** với Google provider của project, không tạo client khác cho refresh. Không gửi secret/token vào chat, Git, ZIP hay Giới thiệu → Xuất log.

## 2. Tạo Edge Function

Supabase Dashboard → Edge Functions → tạo function tên chính xác `drive-token-refresh`. Chép toàn bộ nội dung `docs/supabase/drive-token-refresh.ts` vào entry `index.ts`, rồi deploy.

Trong Secrets của Edge Functions thêm:

| Tên | Giá trị |
|---|---|
| `GOOGLE_OAUTH_CLIENT_ID` | Client ID của Google provider hiện tại |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Client secret của cùng client, nhập trực tiếp trên Dashboard |

`SUPABASE_URL` và `SUPABASE_ANON_KEY` là biến sẵn có của Edge Functions. Không dùng service-role key. Không có bảng mới hoặc lưu refresh token phía server.

Gateway JWT verification: để hỗ trợ publishable keys/JWT signing keys mới, có thể tắt **Verify JWT with legacy secret** cho riêng function này. **Không bỏ bước kiểm `/auth/v1/user` trong code**: chính function xác minh Bearer với Auth của project trước mọi lần gọi Google. Anonymous, JWT giả/khác project và user không có Google identity đã xác minh bị từ chối. CORS không phải xác thực.

CLI thay thế: chép entry vào `supabase/functions/drive-token-refresh/index.ts` trong project deploy riêng; cấu hình secrets qua môi trường an toàn, rồi `supabase functions deploy drive-token-refresh --project-ref drpfvxmcxgwlfpotnebh --no-verify-jwt`. Không đặt secret vào command có lưu history. Không thêm secret vào cây nguồn extension.

## 3. Cấp offline grant một lần trên từng profile

1. Nạp bản707, vẫn giữ dữ liệu hiện có. Không reset/reinstall/xóa Drive.
2. Trong Đồng bộ, nếu hết quyền/thiếu offlinegrant hãy bấm **Kết nối lại** bằng **đúng tài khoản hiện tại** và cấp quyền Google một lần. Không cần ngắt trước: ngắt kết nối chủ động sẽ tắt Auto (sau đó cần tự bật lại nếu muốn). Việc ngắt chỉ xóa credential cục bộ; không xóa thư viện/gói. 707 cả đăng nhập thường và reconnect đều xin `access_type=offline` + `prompt=consent select_account`; trước707 đăng nhập thường chỉselect_account nên grant lặp có thể không trả refresh token. Chỉ mở Google khi người dùng bấm, không background OAuth.
3. Google phải trả `provider_refresh_token` từ OAuth PKCE. Token chỉ lưu trong `KeepitAuth/credentials`, không storage.local/UI/export. Nếu Google không trả token, manual fallback vẫn còn, không giả vờ đã bật refresh.
4. Auto đã bật nhưng paused do access sẽ tự resume sau reconnect/status hợp lệ, không cần Đồng bộ ngay/tắt-bật; kiểm đúng scope/approval. Không tự bật AutoOFF hay bỏ pause dữ liệu/xung đột. Có thể dùng Đồng bộ ngay để kiểm tra thủ công nếu muốn.

Không cần đổi redirect/manifest key hoặc Supabase site URL. Không thu hồi Google grant hàng loạt; điều đó có thể ảnh hưởng các máy khác.

## 4. Kiểm tra thực tế sau deploy

- Gọi endpoint không Authorization phải trả401; không thử bằng cách dán refresh token vào công cụ public.
- Sau lần consent trên, dùng bình thường hơn50phút rồi Đồng bộ ngay: không xuất hiện popup, đồng bộ vẫn thành công; kiểm tra Edge Function chỉ có status/latency, không log request/response body.
- Thử logout/disconnect trong lúc refresh: callback muộn không được khôi phục token. Thử Google grant revoked: yêu cầu reconnect, giữ dữ liệu.
- Kiểm tra hai profile cùng tài khoản và profile sai tài khoản; endpoint cũng kiểm email Google/Drive khớp user Supabase.
- `Giới thiệu → Xuất log` thêm operation `refresh`, stage `access`: reason `auth.refresh-missing` (hết hạn, không offline token), `auth.drive-missing` (không credential), `auth.refresh-http` + status của relay, `auth.refresh-network`, `auth.refresh-response`, `auth.refresh-verify`, `auth.refresh-ok`. Chỉ enum/status, không body/token/email/URL. Không thể suy chính xác lỗi secret/grant từ một HTTP400; không gửi secret để chẩn đoán. Không chụp/gửi Network request body hoặc IDB credentials.

Function dùng timeout15s, client20s; mạng/5xx retry theo scheduler, grant sai/hết hạn yêu cầu reconnect. Endpoint chưa deploy404 vẫn giữ credential cũ nhưng báo cần kết nối lại. Google Testing mode có thể làm offline grant hết hạn khoảng7ngày; user/admin revocation hoặc chính sách cũng làm mất hiệu lực. Không đảm bảo quyền vĩnh viễn, không thay hạn giả.

## 5. Giới hạn và bảo mật vận hành

Không lưu credential trên máy chủ, không SQL, không service-role, không đọc nội dung học liệu. Refresh token đi bằng HTTPS đến **cùng project** để đổi token bằng web-client secret; đây là thay đổi đường đi credential cần được người quản trị hiểu trước triển khai. Function chỉ trả access token (và refresh token mới nếu Google rotate); extension kiểm email/appData lại trước ghi có epoch/generation fence. Response `no-store`, không cookies/redirect. Không log token hoặc lỗi raw.

Giữ platform request/rate limits, theo dõi invocation bất thường bằng status/count; không bật capture body/tracing chứa secret. Chưa có durable per-user rate limiter. Mock/VM pass không chứng minh function đã deploy hoặc Google production đã nghiệm thu. Rollback bằng gỡ function nếu cần; manual reconnect còn, dữ liệu không bị xóa.
