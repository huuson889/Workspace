# Quyền và hạn mức theo gói — 3.5.731

## Phạm vi

- Dùng catalog Free/Pro/Ultra và entitlement của SQL001–003 hiện có. Không sửa số hạn mức/giá/quà/connection/callback Auth/Drive.
- Cùng snapshot account đã xác minh vừa cập nhật badge vừa tắt/khóa tính năng ngoài gói. Free xóa actualAutoON và originalsON; Pro xóa originalsON, dữliệu vẫn dùng được; Ultra cho phép hai tính năng. Không giữ ON ngầm/escapehatch, không yêu cầu user tắt, nâng gói không phục hồi ON cũ. Explicitlogin714 chỉ defaults phần gói cho phép. Lỗi network/unknown chỉ khóa UI, không giả làm snapshotFree để xóa config. Local/Drive data không bị xóa. Chặn tại transport trước prepare/run/receive/merge/upload vẫn onlinefresh.
- PDF: OCR exporter và xuất PDF phụ đề đều giữ chỗ/chốt trước download/print; đóng popup trong khi đợi admission thì hủy trước render/charge. Một yêu cầu tạo bản xuất là một lượt; hệ thống không biết người dùng có bấm Print/Save trong hộp thoại hệ điều hành hay không.
- OCR: một trang trong batch là một lượt, retries nội bộ không tính thêm. Một đợt nhận dạng nhiều vùng cùng trang là một lượt. Không tính sửa chữ bằng tay/xem kết quả cũ. Lỗi engine nhả hold; quota/network denial dừng batch, giữ kết quả đã xử lý.
- Bài học: Dictation/Shadowing tính riêng, mỗi nguồn/mode/ngày UTC một lượt, mở lại cùng ngày không trừ thêm. Kiểm độ dài toàn bài; bài dài hơn `lesson_max_minutes` bị từ chối, không tự cắt hay xóa tiến độ. View/xem nội dung cũ không trừ lượt.
- Dịch: đường Bilingual/Reader/Overlay/Study/Dictionary translation đều qua proxy khi policy active, đếm Unicode code points của chữ thực gửi; chunk/cache/dedupe giữ hoạt động. Cache đã có không phát sinh lượt server. Không dùng lỗi quota làm cớ fallback ra provider trực tiếp. Định nghĩa từ điển, IPA và phát hiện ngôn ngữ không phải dịch văn bản tính quota.
- TTS online Google qua proxy khi active, cache không tính thêm. Giọng đọc offline của hệ điều hành và audio có sẵn không phải dịch vụ TTS online tính quota.
- **Chấm AI bằng dịch vụ AI chưa có trong sản phẩm.** Không tự tạo provider/key/model/giá mới; request `ai` không được Edge chấp nhận từ client. Ledger đã có đơn vị giây và cap phút/ngân sách quà cho endpoint AI tin cậy trong tương lai. Hỏi AI panel và chấm chuỗi transcript của trình duyệt không bị gán nhầm thành phút AI.

## Server và an toàn

`004_usage_enforcement.sql` cài trên project hiện có sau003, **mặc định tắt**. Tạo policy, private RLS ledger, public readiness/usage aggregate/local reserve-settle, service-role-only online reserve/settle/replay. Không chạy lại001–003/bootstrap.

- Account advisory lock dùng cùng lock với grant/claim; kiểm tổng held chưa hết hạn + committed trong transaction. Bucket ngày/tháng UTC từ đồng hồ server. Null cap là unlimited; không reset lượng đã dùng khi đổi gói.
- Hold15phút; failed local work có cancel; expired hold không commit được. Committed không thể bị client refund. Quà còn cap toàn entitlement cho dịch/TTS/AI, không tăng ngân sách paid bằng stacking.
- Edge `keepit-usage` xác minh JWT qua `/auth/v1/user`, email confirmed; user ID từ verified user, không từ body. Server tự đếm ký tự và gọi fixed provider; không nhận amount/URL/service-role key từ client. Chỉ service role chốt online work. Provider fail thì cancel; commit không rõ kết quả thì không refund mù.
- Online request IDs được giữ theo account/content trong RAM worker để retry có thể replay, nhưng không cam kết exactly-once qua worker chết trước khi client giữ được kết quả. Client cache đọc lại không trừ. Không tự retry bằng request ID mới khi commit mơ hồ.
- Ledger chỉ lưu fingerprint/metadata cho thao tác local; online success có thể lưu bản dịch/audio để replay tối đa24giờ qua API, private service-only. Kết quả cũ được xóa cơ hội ở reservation kế tiếp của account. Cần scheduled cleanup nếu muốn giới hạn thời gian lưu vật lý chặt, xem gói triển khai. Không log token/nội dung provider.
- Client chỉ gọi route allowlist, bearer trong private Auth IDB; local ticket ràng account/session + URL/tab/frame/document. Logout/switch chặn ticket cũ. Không có counter local làm nguồn quyết định.

## Đăng nhập, offline, rollout

User chọn: khi policy active, thao tác có quota cần đăng nhập; mất mạng/server không xác nhận thì tạm dừng. Đọc/chỉnh tài liệu, notes và kết quả/cache đã có vẫn local. Không fail-open bằng quyền paid cache cũ. Admin hạ gói/expiry không xóa local/Drive.

Policy inactive (hoặc RPC chưa tồn tại với mã PostgREST PGRST202) giữ hành vi cũ và UI ghi chưa kích hoạt; không gọi đó là đã enforce. Lỗi mạng không được suy ra inactive. Migration, function và extension phải được triển khai trước activation. SQL004/Edge chưa được agent áp dụng hosted.

## Triển khai

**Project hiện tại đã cài/bật004 qua ảnh user105/106:** dùng `Keepit-Backend-Security-005.zip`, chạy **005_manual_plan_security.sql một lần**, deploy lại **chỉ `keepit-usage/index.ts`**, upload Adminweb0.2.9, cập nhật extension3.5.731 cùngID. SQL005 giữ nguyên trạng thái activation/catalog/quota/usage/grants hiện có khi cài, không chạy lại004/ACTIVATE/install/bootstrap hay redeploy hai EdgeDrive. Không cần secret mới; dùng các biến Supabase built-in ở Edge như004, tuyệt đối không đưa service_role vào browser/chat.

005 thêm privateRLS manual_changes cho idempotencyFree, `_set_manual_plan` AAL2+membership+verified+write-role; override legacygrantRPC để webcũ cũng không stack. Free kết thúc manual còn hạn/chưabắtđầu, không xóa paid/trial/gift; nếu các quyền đó còn thì effectivebadge vẫn theo chúng. Mọi thay thế/revoke có audit; stale retry/revoke không undo lựa chọn mới. Trả UUID request/entitlement tùy Free/paidplan, frontend không dùng UUID làm proof quyền. SQL005 không tự sửa hàng entitlement cũ lúc deploy; hành động đổi/thu hồi tiếp theo đóng các manual còn sống trong cùng transaction.

Server reserve online thêm giới hạn account60newjobs/phút (kể cả cancelled) và12heldjobs chưahếthạn; cùngaccountlock với quota/grants. SameIDretry không chiếm slot mới. Index account/time và partialheld tránh quét toànledger cho ratecheck. Đây là rateadmission theo account đã xác minh, không thay giới hạn hạ tầng/Auth hay chống botnet nhiều account. Edge map429 `usage_rate_limit`, đo ký tự/identity từ server, validatebody/reservation/commit state, timeoutAuth/RPC10s và provider18s; ambiguouscommit không refund. Không thêm endpointAI.

**Cài mới từ đầu** vẫn cần001–004 + Edge/extension rồi activation theo quy trình004 riêng;005 không thay baselineinstaller. Không chạy bộ cài mới lên project đã có. Nếu005 báo already_installed, không drop/reset để chạy lại. Kiểm query statusread-only và phiênbản web/extension trước.

## Ranh giới xác minh

- SQLWASM kiểm migration thật/quota/role/idempotency/gift/expiry; production Edge factory được test với JWT/RPC/provider giả lập; Chromium HTTP chạy Dashboard/Documents/Auth/realIDB và OCR/PDF entrypoints, Tesseract giả lập. Native unpacked1512/390 sáng-tối+4×/hostedJWT/Google/TTS thật chưa nghiệm thu.
- Không phải DRM: OCR/PDF/playback chạy trên máy của chủ dữ liệu; một client đã sửa mã có thể bỏ qua UI/khai báo local work. Server chỉ kiểm admission, không chứng minh được số trang CPU thực sự xử lý. Google Drive là của người dùng; token/grant đã cấp và bản extension cũ không bị migration này thu hồi. Muốn bảo đảm chi phí API tuyệt đối, mọi API trả phí phải thực thi ở endpoint server tin cậy, như proxy online mới; không tin client tự báo phút AI.

## Metadata tiết kiệm730 (không cần migration/deploy mới)
Không Realtime/socket hay tín hiệu Admin mới: user chấp nhận trễ để ưu tiên chi phí. Catalog/policy display cacheRAM5phút và singleflight, cachecatalog không vượt knownexpiry; cùng snapshot cập nhật badge và quyềnUI. Accountdisplay lỗi passive backoff60s, forcedrefresh/claim bypass; workerrestart có thể mấtRAMcache. Dashboard poll30s bị bỏ: một timer theo TTL khi Settings/menu visible, knownexpiry mộtlần trên Dashboardvisible; hidden/offline không timerbadge. Home menu chỉ cótimer khi mở. Usage totals chỉ fetch khi Upgrade visible.
Cache này không phải quyền thực thi: Sync accountfresh, localquota RPC reserve/settle và online trustedproxy vẫn online; cachedinactive phải verify mới trước bypass. Actualsync scheduler/Drive traffic vẫn giữ, chỉ pausedrights retry giãn5phút qua STATE để không checkFree30s/lần. Muốn thấy ngay Admingrant/rollback dùng Làm mới gói/reload; thanh toán chưa có checkout, flow thanh toán sau này phải gọi refresh sau xác nhận server. Không đo chi phí/hóađơn hosted từ số PASS mock.

## Xác minh và giới hạn731
QA cục bộ: SQL thật qua PostgreSQLWASM với roleclaims giả, EdgefactoryJWT/RPC/provider giả, browserHTTP productionUI + IDB thật. Đã thử giảUltra/role/user/amount, tokenverifier từchối, cross-accountquota, directprivateaccess, MFA/disabled/support, quota khi downgrade, thaymanual/Free/replay/stale-revoke, paid/trial/giftpreservation và rate60/12. Không phải kiểm chữ kýJWT/gateway/Google hosted, revoked-session tức thì hay nhiều DBconnections thật. Supabase JWT đã ký có vòng đời riêng; không hứa logout thu hồi mọi accesstoken cũ tức thì.
OCR/PDF và Drive của chính user không phảiDRM, sửaclient vẫn có thể bypass tính năng local/directGoogle. Server bảo vệ tài nguyên/privateAPI/quota của Keepit; không chuyển tài liệu user lên server để chống sửaclient. Không có service_role/providersecret trong extension/web.

Khi verifiedentitlement thayđổi (kểcả freshcheck do actualSync), worker phát `KEEPIT_PLAN_CHANGED` accountIdonly sau persist/cache, không awaitlistener. Dashboard/Home chỉ nhận ownsender/backgroundURL rồi rereadcache; Dashboard đối chiếu accountId, samepageflight coalesce. Không gửi quyền qua event làm authority, không tăng poll/serverRealtime; unchangedfreshsnapshot không phát lại. Không đợi event khi publish để tránh vòng accountflight→UIflight.
