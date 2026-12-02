# Keepit — triển khai quyền/hạn mức 004 cho extension3.5.727

**Gói này chưa được agent triển khai hosted.** Không có credential/key mới trong gói.
SQL001–003 đã cài: **KHÔNG chạy lại, không bootstrap, không tạo project khác.** Web Admin0.2.8 giữ nguyên, không cần upload lại.

## Thứ tự thực hiện

1. Trong SQL Editor của **project Keepit đang dùng**, chạy `004_usage_enforcement.sql` **một lần**. Migration cộng thêm bảng/functions và mặc định `active=false`; không đổi catalog, dữ liệu hay quyền đã cấp. Nếu migration báo lỗi thì dừng, không chạy activation.
2. Tạo/deploy Supabase Edge Function tên chính xác **`keepit-usage`**. Dùng nội dung `keepit-usage/index.ts`. Với Supabase CLI, đặt file vào `supabase/functions/keepit-usage/index.ts`; deploy `supabase functions deploy keepit-usage --no-verify-jwt`. Với editor, tắt **Verify JWT / legacy JWT** ở gateway của riêng function mới. Function tự kiểm JWT bằng `/auth/v1/user` và email xác minh trước khi đụng quota/provider; không phải endpoint dùng ẩn danh. Không thay cấu hình hai function Drive đang hoạt động.
3. Chỉ dùng các biến built-in có sẵn `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. **Không** copy service-role key vào extension, mã client hay chat. Không thêm/đổi Google OAuth/Drive secrets. Nếu env built-in chưa sẵn, dừng kiểm tra cấu hình project; không bật policy để thử may rủi.
4. Cập nhật đè extension3.5.727 trên cùng ID rồi reload. Vào **Cài đặt → Nâng cấp → Làm mới gói**: phải thấy thông báo backend **chưa kích hoạt**, quyền/gói/quà cũ vẫn đọc được.
5. Sau khi function deploy thành công, chạy `ACTIVATE-after-deploy.sql`. Kết quả phải có `version:1`, `active:true`, `timezone:UTC`. Làm mới gói trong extension, kiểm chính sách active.
6. Nghiệm thu tài khoản thật theo checklist bên dưới. Nếu có lỗi, chạy `ROLLBACK-disable-only.sql`; đừng reset/gỡ extension/xóa Drive/ledger hay cài lại001–003.

## Sau khi active

- Free không đồng bộ; Pro dữ liệu, không tệp gốc; Ultra cả hai. Không xóa local/Drive khi hạ gói. Pro đang có tệp gốc ON: tắt riêng tệp gốc rồi sync dữ liệu; không đổi preference của user qua refresh.
- Thao tác có quota cần đăng nhập. Mất mạng/server chưa xác nhận thì tạm dừng thao tác mới, vẫn đọc/chỉnh local và nội dung đã lưu.
- Quota ngày/tháng dùng **UTC**, không đồng hồ máy. Holds15phút được tính vào lượng đang giữ chỗ; lỗi engine/provider nhả hold, committed không client-refund được.
- PDF tính một bản xuất sẵn sàng download/print; app không biết người dùng có hủy Print của hệ điều hành hay không. OCR retries nội bộ cùng trang không trừ thêm; đợt nhận dạng vùng cùng trang tính một lượt. Sửa OCR tay/xem kết quả không trừ.
- Dictation/Shadowing tách quota. Cùng nguồn/mode/ngày UTC mở lại không trừ thêm; kiểm toàn thời lượng bài theo catalog, không tự cắt bài dài hay xóa tiến độ.
- Dịch/TTS có request mới qua Edge; server đo ký tự và chốt quota. Cache đọc lại không tính thêm, lỗi quota không fallback thẳng provider. Ngân sách quà giới hạn toàn entitlement, không được cộng vào paid.
- **Chấm AI thật chưa được triển khai trong extension.** Không tạo tính năng giả, không trừ phút AI cho Hỏi AI panel/nhận dạng giọng nói/chấm transcript cục bộ. Ledger có cap AI để endpoint tin cậy sau này sử dụng; Edge hiện chỉ nhận translate/tts.

## Nghiệm thu hosted cần làm

- Free/Pro/Ultra: sync tay, Auto, tệp gốc; hạ gói khi có lịch/đang đồng bộ. Local/Drive vẫn nguyên, không có upload mới ngoài quyền.
- PDF, OCR, dịch/TTS, bắt đầu bài học: đăng xuất, offline, đúng ngưỡng/ngưỡng+1, lỗi/hủy/retry. Cùng account2profile chạy gần ngưỡng phải không vượt tổng.
- Quà: budget còn lại, hết budget trước khi hết hạn; Ultra hữu hạn nối đuôi không kéo dài paid sai; revoke/expiry phản ánh khi kiểm quyền mới.
- Google Translate/TTS từ Edge có thể bị upstream hạn chế theo IP/vùng; **chưa kiểm hosted**, không bảo đảm chỉ test offline là provider thật đã chạy. Nếu lỗi provider, rollback trước thay vì mở fallback không đo quota.
- Native1512/390 sáng-tối bằng nút app + chi tiết4×, console/pageerror, About→Xuấtlog. Các số PASS tự động là HTTP/SQLWASM/mock-provider, không thay nghiệm thu native/hosted.

## Dữ liệu và giới hạn bảo vệ

Ledger local chỉ lưu metadata/fingerprint. Online result (bản dịch/audio) có thể lưu private để replay; API replay tối đa24giờ, xóa cơ hội khi account reserve lần kế tiếp. `CLEANUP-optional.sql` có thể lên lịch hằng ngày bằng database-owner để xóa output cũ chặt hơn; không xóa counters/grants. Không log token hay nội dung provider.

Đây không phải DRM: client local đã sửa mã có thể bỏ UI/khai báo local work. Server không chứng minh được số trang CPU đã xử lý. Google Drive vẫn thuộc người dùng; migration không thu hồi grant/token cũ hay khóa các bản extension cũ. API trả phí phải chạy server-side như proxy mới, không tin client tự báo chi phí/phút AI.
