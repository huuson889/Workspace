# Keepit — Kế hoạch đồng bộ Google Drive ẩn

**Ngày rà soát:** 26/11/2026 · **Baseline:** 3.5.673 · **Tác nhân:** Arena.

**Trạng thái mới nhất:**3.5.683 nối whole-family Trash/Restore/purge/causal Undo qua coordinator/journal hiện có, không engine riêng. Conflict child giữ nguyên parent/file/OCR/cả nhóm cho đến mọi conflict được giải quyết. Documents source/checkpoint+journal prepare→annotation CAS/idempotent→finish/replay; accepted plan hoàn tất sau logout, không nhận request mới. Native Undo giữ TTL6s, token bị supersede khi state mới được chấp nhận; giữ review/note xóa riêng/device-only fields. Documents DB5→6 protocol fence, không thêm store/reseed/rewrite nguồn; document deletedAt:null portable. Chưa UI/caller/transport/Drive/full sync; user đã cho làm toàn lộ trình nhưng chưa nghiệm thu native.

**Kiểm tra683:** 95family +81library +137inbox +150batch +75scope +136storage +106outbox +212lifecycle +134viewer =1126PASS0FAIL/errors[];9JSsyntax. Production modules/source schemas, real IDB/WebLocks/migration5→6/reload; browser/auth/storage mocks HTTP. Chưa unpacked/MV3 termination/Firefox/quota/performance/ảnh/hai thiết bị/Drive. Tiếp native upgrade/crash/Undo acceptance và legacy/dependency fixes trước conflict/opt-inUI/caller; sau đó delta/compaction/chunk/quota, extension Drive OAuth/accountmatch/transport/scheduler/status và hai thiết bị offline/account-switch/settings. Không dùng connector chat làm quyền extension; xin xác nhận trước cấp quyền/tác động tài khoản.

**Giới hạn:** Scope unbound mặc định, không partition/ẩn/đổi chủ dữ liệu; settings local. Fullhistory1000events/8MiBJSON/128MiBfiles/64MiBfile/10000receipts/depth256/heads64, RAM snapshot/hash chưa benchmark; chưa compaction/delta/GC/streaming. Source/storage/auth không chung transaction; raw/noncooperative/legacy/missing dependencies/parent xóa khi child chưa apply còn failclosed. Không downgrade DB6/pending journal. Không Git/push/Drive;678userổn,679–683chưa native acceptance.

## 1. Quyết định đã chốt với người dùng

- Dùng vùng **`appDataFolder` ẩn**; không tạo thư mục Keepit nhìn thấy trong My Drive.
- Đồng bộ hai chiều dữ liệu học, tài liệu PDF/Word/PowerPoint/ảnh gốc và kết quả OCR **đã lưu**. Không thu hẹp sản phẩm cuối thành sao lưu JSON.
- **Quyết định mới nhất: không đồng bộ cài đặt trong phạm vi hiện tại.** Ngôn ngữ, theme, tốc độ đọc, tùy chọn học, phím tắt, bố cục và các thiết lập khác giữ riêng từng máy. Tiến độ/kết quả học và nội dung người dùng vẫn thuộc dữ liệu học được đồng bộ; không nhầm chúng với tùy chọn cách học.
- Dữ liệu trên thiết bị tiếp tục dùng được khi ngoại tuyến. Đăng nhập không đồng nghĩa tự cấp quyền Drive; cần người dùng chủ động kết nối/bật đồng bộ.
- Drive trống/mất dữ liệu không phải yêu cầu xóa dữ liệu máy. Có dấu xóa bền vững, bảo toàn xung đột và xác nhận nội dung tải xong.
- Hỏi người dùng chỉ khi cần chọn dữ liệu để tránh mất mát; không thêm xác nhận cho từng lần đồng bộ bình thường.
- Giữ luồng đăng nhập 673, fixed ID, PKCE, dữ liệu học và giao diện kính đã duyệt. Không cần một website đăng nhập riêng.

### Bổ sung đã chốt — phạm vi phê duyệt ban đầu

Người dùng ban đầu chỉ xác nhận nội dung plan, sau đó điều chỉnh mục 4 thành giữ toàn bộ cài đặt riêng từng máy. Bước ghi plan khi đó không sửa source/version/ZIP/database. Sau đó người dùng đã chọn rõ **Bắt đầu sửa code**; tiến độ triển khai được ghi ở đầu tài liệu và PROJECT.md, không suy từ phê duyệt plan rằng mọi mục dưới đây đã xong.

1. **Theo dõi thay đổi:** ghi nhận operation/base revision để hợp nhất các field sửa độc lập; sửa cùng nội dung thì bảo toàn các bản xung đột. Không lấy timestamp mới nhất làm tiêu chí ghi đè duy nhất.
2. **Liên kết xuyên thiết bị:** nhận diện tài liệu theo ID nội dung và ánh xạ liên kết/anchor sang máy nhận, không bắt người dùng nối lại ghi chú.
3. **Dữ liệu chuẩn và dữ liệu tạo lại:** đồng bộ dữ liệu học, file gốc và OCR đã lưu; không upload binary thumbnail/favicon, cache hoặc summary tính lại được. URL tham chiếu ảnh công khai có thể nằm trong metadata nếu cần; lọc rõ payload để không vô tình kéo theo ảnh nhúng trong object cũ.
4. **Cài đặt giữ riêng từng máy:** loại toàn bộ cấu hình khỏi payload upload/download/apply trong phạm vi hiện tại, kể cả ngôn ngữ/theme/tốc độ đọc/tùy chọn học. Không chia field để đồng bộ một phần ở giai đoạn này, không gửi toàn bộ storage.local. Chỉ cân nhắc đồng bộ cài đặt sau này nếu có yêu cầu riêng; đây không phải hạng mục còn thiếu để nghiệm thu phạm vi hiện tại.
5. **Giảm thông tin nguồn lặp:** đưa vào phạm vi kế hoạch cải thiện cấu trúc, không còn chỉ là ý tưởng bỏ ngỏ. Hướng thiết kế là nguồn trang được lưu chung, ghi chú tham chiếu nguồn; trước triển khai phải đo dữ liệu mẫu, chốt field dùng chung/riêng và migration bảo toàn nội dung, ID, metadata khác biệt và tương thích API cũ. Không khẳng định đã tăng tốc hoặc tiết kiệm thực tế khi chưa đo.

**Quy tắc xóa–khôi phục đã chốt:**

- Thư viện và Thùng rác dùng chung contract/bộ xử lý, không thay giao diện. Chuyển vào Thùng rác giữ nguyên file gốc/OCR; Khôi phục trả lại trạng thái sử dụng mà không import hay OCR lại.
- Xóa vĩnh viễn dọn đầy đủ nội dung tài liệu/OCR/cache liên quan, không để dữ liệu mồ côi. Nếu ghi chú/tô sáng bị xóa kèm thì chúng phải nằm trong cùng phạm vi phục hồi; không tự mở rộng sang các ghi chú độc lập. Phải đặc tả phạm vi phụ thuộc rõ trước khi code.
- Trong thời gian nút Hoàn tác sau xóa vĩnh viễn còn hiệu lực, giữ tạm đủ dữ liệu vừa xóa, bao gồm OCR và ghi chú/tô sáng nếu bị xóa kèm. Hết thời gian thì giải phóng bản tạm. Không bổ sung xóa OCR đơn lẻ mà quên dữ liệu Hoàn tác.
- Khi nối đồng bộ, giữ tombstone/revision nhỏ sau xóa nội dung, Hoàn tác tạo revision phục hồi; không yêu cầu mọi máy online mới được xóa. Quy tắc chống máy lâu ngày làm hồi sinh bản đã xóa vẫn bắt buộc.

Các lựa chọn bảo mật và retention còn cần đặc tả kỹ thuật; không coi phương án chưa xác định là đã chốt ngầm. Phạm vi cài đặt đã chốt rõ: giữ local, không đồng bộ. Baseline lập kế hoạch là3.5.673;674 làm A0a,675 bổ sung A0b liên DB như trạng thái đầu tài liệu; không đánh dấu các cải thiện sync còn lại là đã xong.

## 2. Bản đồ dữ liệu thực tế của 673

Đường dẫn dưới đây tính từ `Workspace/Keepit-OCR/`. Đây là kết quả đọc source, không phải kiểm kê dữ liệu thật trên máy người dùng.

| Nhóm | Nơi lưu / điểm ghi hiện tại | Hệ quả cho đồng bộ |
|---|---|---|
| Ghi chú, tô sáng, tags, review Flashcards, thứ tự trang | IndexedDB `local-highlight-notes`, store `annotations`; `js/core/config.js`, `js/background/annotations.js` | ID UUID có sẵn; `createdAt`, `updatedAt`, `deletedAt`. Cần đọc cả dữ liệu Thùng rác, không dùng mỗi API `getAll/getBatch` đang lọc nó đi. Nội dung và review không nên bị ghi đè cả bản ghi khi hai máy sửa hai phần khác nhau. |
| Tệp gốc và metadata thư viện | IndexedDB `keepit-documents` v3: `meta`, `files`; `js/dashboard/documents-store.js`, `documents.js` | `meta.id` là SHA-256 byte tệp; `files` chứa `{id, blob}`. Có thể tái dùng nhận diện trùng theo nội dung. Giới hạn import hiện tại: tài liệu 50 MB, ảnh 30 MB. |
| Ghi chú tài liệu | Chủ yếu trong `annotations`, mang `documentAnchor.documentId`; store `notes` của Documents còn phục vụ di trú bản cũ | Hoàn tất/đối chiếu di trú, không tải cùng một ghi chú lên hai lần. Giữ anchor và ID, không coi tên tệp là định danh. |
| Liên kết mở tài liệu | `documents.js`: `ensureDocumentKey`, `ownDocumentUrl`; `backup.js`: `parseImportPayload` | `sourceKey` là khóa ngẫu nhiên và URL chứa origin extension. Cùng byte tệp có thể có sourceKey khác trên hai máy. Trên wire dùng doc ID logic; khi nhập ánh xạ sang sourceKey/origin của máy đích, giữ alias cũ nếu cần. Không sao chép mù URL máy A. |
| OCR | Documents store `ocr`; `js/dashboard/ocr-controller.mjs`: `changed` | Row ID `${documentId}:${page}`, có `schema`, engine, `result`, `updatedAt`. Đồng bộ text/boxes/kết quả đã persist; không lấy draft chưa Apply hoặc trạng thái job đang chạy. Sửa OCR cùng trang là đơn vị xung đột cần giữ cả hai phiên bản. |
| Vị trí đọc và trạng thái thư viện | Fields `at`, `opened`, `imported`, tên, loại, số trang trong `meta`; `Store.patch` | Không có revision đồng bộ thống nhất cho mọi lần patch. Tách tiến độ đọc khỏi nội dung tệp; `hl/notes`, thumbnail là dữ liệu suy ra, không nguồn chuẩn. Tránh cứ cuộn là tải lại tệp. |
| Chép/Nói, lesson notes, điểm, thống kê từ sai | `browser.storage.local`: `dictation:<sourceId>`; `js/overlay/ui/overlay-ui.js`: `saveStudyNow` | Dữ liệu chi tiết nằm ở từng lesson, không chỉ card trên Dashboard. Speaking có dữ liệu trong record dù không có kho Thùng rác Speaking độc lập; không tự tạo schema sản phẩm mới. |
| Danh mục phiên học | `dictation:session-index:v1`; `js/overlay/study/session-index.js`, `js/dashboard/dashboard-trash.js` | Index và lesson ghi bằng các thao tác khác nhau. Index tối đa 500 phiên, merge hiện theo timestamp; KHÔNG dùng việc index thiếu phiên làm lệnh xóa lesson trên cloud. Khóa web hiện là hash 32-bit của URL; wire identity cần kèm URL chuẩn/kiểm va chạm, không tin riêng hash ngắn. |
| Yêu thích | `lhnFavorites`, `lhnFavoriteNotes`, `lhnFavoriteVideos` trong storage.local; `config.js`, `backup.js`, Dashboard/Overlay | Đồng bộ add/remove theo từng mục và revision, không lấy một mảng của máy sau đè toàn bộ máy trước. Giữ liên hệ note UUID / video ID / URL. |
| Cài đặt — chỉ local | `lhnSettings`, `lhnBilingualReaderSettings`, các key cấu hình Study/Flashcard, tùy chọn font/Keepit bar; `settings.js`, `defaults.js`, `dashboard.js`, `custom-font.js` | Không đưa vào payload đồng bộ và không áp dụng từ Drive. Giữ toàn bộ thiết lập riêng từng máy, kể cả ngôn ngữ/theme/tốc độ đọc/tùy chọn học. Adapter storage.local chỉ lấy các entity dữ liệu học/yêu thích đã cho phép, không quét cả storage. |
| Credentials | IndexedDB `KeepitAuth/credentials`; `js/background/auth.js` | Chỉ có Supabase session. `verifiedSession` chủ động bỏ Google provider tokens; login chỉ xin `openid email profile`. Phiên đăng nhập hiện tại không phải quyền Drive. Không đưa bất kỳ credential nào vào gói đồng bộ. |
| Nội dung tạo lại được | Translation cache, TTS audio cache (`js/core/cache.js`), `translations` Documents, thumbnail, model OCR/POS | Không đồng bộ mặc định. Summary thống kê Overview được dựng từ dữ liệu học; đồng bộ nguồn chuẩn thay vì các con số đã tính. Không đồng bộ phiên AI, URL chat/session, cookies hoặc local demo profile. |

### Giới hạn của backup và các đường xóa hiện tại

- `js/dashboard/backup.js` tạo JSON gồm annotations và các tập yêu thích; **không chứa toàn bộ file gốc, OCR, lesson chi tiết và settings**. Chỉ tái dùng sanitizer/chuẩn hóa phù hợp, không biến nó thành sync engine.
- Thùng rác annotations giữ 30 ngày nhưng `deleteOne/deletePage/purgeMany/purgeExpiredTrashed` có đường xóa vật lý. `deletedAt` hiện chưa phải tombstone đồng bộ tồn tại sau purge.
- **Baseline673:** Trash có đường purge/snapshot thiếu OCR. **674:** gom payload cùng DB. **675:** frontend gửi token JSON về coordinator, doc journal+payload commit cùng transaction rồi annotations commit riêng và ack; pending replay qua restart/access. Notes sở hữu dùng marker riêng nên restore không sống lại note xóa riêng; purge/Undo khớp documentAnchor chứ không URL. Giữ local header/revision sau dọn snapshotTTL, không có nghĩa outbox toàn entity/chống hồi sinh từ cloud/account fence đã xong.
- Lesson detail, session index và favorites có nhiều nơi ghi trực tiếp storage.local. Chỉ nghe một event thông báo UI không đủ bảo đảm nhật ký đồng bộ không mất thao tác khi worker dừng. Settings cũng ở storage.local nhưng giữ local, không đưa vào nhật ký đồng bộ.

## 3. Drive ẩn: quyền và giới hạn cần tôn trọng

Theo [tài liệu appDataFolder của Google](https://developers.google.com/workspace/drive/api/guides/appdata):

- Xin scope `https://www.googleapis.com/auth/drive.appdata`; không cần quyền đọc toàn bộ My Drive cho thiết kế này. API tạo tệp dùng `parents: ["appDataFolder"]`, truy vấn đúng space và xử lý mọi trang kết quả.
- Nội dung ẩn với Drive UI và ứng dụng Drive khác; người dùng vẫn có thể xóa dữ liệu ứng dụng. **Không cam kết “ẩn nên không mất được”.** Gỡ extension trên máy và xóa ứng dụng/dữ liệu ở Drive là hai việc khác nhau.
- Không share, không chuyển tệp giữa các space, **không trash tệp trong appDataFolder**. Muốn khả năng phục hồi phải có soft-delete/phiên bản do Keepit quản lý; không dựa vào Trash của Drive.
- AppDataFolder không phải mã hóa đầu-cuối. Tài liệu nhạy cảm và PDF có mật khẩu vẫn là nội dung người dùng chủ động chọn tải lên; Keepit không lưu/tải mật khẩu PDF. Nếu cần E2EE phải thiết kế khóa/khôi phục riêng trước khi quảng bá tính năng đó.
- Đích là API của Keepit, không dùng connector Google Drive trong Arena làm backend; audit không đọc danh sách file hay token của tài khoản đang nối Arena.

Upload file gốc dùng binary, không convert thành Google Docs. Ưu tiên resumable upload, kiểm đủ byte/checksum và kiểm download trước khi ghi đè bản local; tham khảo [hướng dẫn upload Drive](https://developers.google.com/workspace/drive/api/guides/manage-uploads). Không đóng gói cả thư viện thành một JSON/base64 khổng lồ.

## 4. Chốt đường cấp quyền trước khi bật upload

Không chỉ thêm scope vào URL rồi coi là xong. Cần xác minh riêng: account thực nhận quyền, access token, expiry, cấp lại/refresh, revoke và worker restart.

**Hướng ưu tiên để thử kỹ thuật trên Chromium:** token provider Drive riêng dùng API identity phù hợp nền tảng, còn Supabase giữ nhiệm vụ đăng nhập Keepit. Có thể khảo sát `identity.getAuthToken` với OAuth client extension đúng fixed ID. Chưa có client đó/`oauth2` config trong manifest hiện tại, chưa thử trên Chrome/Edge/Brave; không được hứa dùng một API là chạy hết Chromium.

- Nếu Chrome chọn tài khoản khác account Keepit, không âm thầm đồng bộ sang nó. So account ID ổn định, hiển thị tài khoản đích và dừng/chờ người dùng xử lý mismatch.
- Nếu phải dùng token Google nhận qua Supabase để có UX/phạm vi nền tảng phù hợp, phải có thiết kế vòng đời Google provider token riêng. Không coi refresh Supabase session là tự refresh quyền Google Drive. Xác minh luồng và nơi giữ secret; **không đặt client secret/service-role key trong extension**. Chưa được phép tự triển khai backend mới.
- Client ID/public configuration không phải credential người dùng. Token Drive chỉ Background đọc, không gửi qua Dashboard/content hoặc export; logout/disconnect dừng job và xóa credentials tương ứng mà không xóa học liệu.
- Các nền tảng sau này cần token provider cùng interface; cùng dữ liệu ẩn phải được kiểm chứng truy cập qua các OAuth client của ứng dụng trước khi hứa đồng bộ đa nền tảng. Không đổi project/client rồi giả định appData vẫn nhìn thấy.
- Khi đến bước cấu hình Google Cloud, hướng dẫn người dùng **một bước rồi chờ**, không thay cấu hình hoặc yêu cầu gửi secret qua chat trong audit.

**Điểm chặn:** chưa có thử nghiệm OAuth/Drive thật và chưa chọn xong provider token chạy được trên các trình duyệt mục tiêu. Có thể phát triển/test engine cục bộ trước, nhưng không bật nút báo kết nối/đồng bộ thật khi điểm này chưa qua.

## 5. Kiến trúc đồng bộ đề xuất

Các thành phần dưới đây là đề xuất, chưa tồn tại trong 673.

### Định danh, journal và transaction

- Mỗi thiết bị có UUID riêng; mỗi dataset có `datasetId` và generation/epoch, gắn account ổn định. Dữ liệu local đang có ban đầu là chưa gán chủ, cần xác nhận khi kết nối đầu; không tự gán lại toàn bộ dữ liệu account A sang B.
- Operation có `opId`, `deviceId`, sequence, loại entity, stable ID, parent/base revisions, payload hash và schema version. Timestamp chỉ để hiển thị, **không phải trọng tài ghi đè**. Phân biệt cùng nội dung tệp với metadata/ngữ cảnh sử dụng của nó.
- Với annotations/Documents, thay đổi dữ liệu và outbox cần commit trong **cùng transaction DB nguồn**, hoặc có durable intent/recovery tương đương. Không giả định transaction có thể bao trùm hai IndexedDB khác nhau.
- Với storage.local, chỉ funnel writer của dữ liệu học/yêu thích được đồng bộ qua một owner có journal intent trước apply, replay idempotent và reconciliation khi khởi động. Settings giữ local, không journal/upload/apply từ xa. Listener `storage.onChanged` là tín hiệu bổ trợ, không duy nhất. Cần chống loop remote-apply → re-upload và phát hiện sửa local trong khi đang pull.
- Không suy ra “đã xóa” từ snapshot thiếu mục; mọi purge/undo/reset/import phải có operation tương ứng. Máy quay lại sau lâu ngày phải rebase theo epoch/checkpoint, không hồi sinh bản đã xóa.

### Dữ liệu trên Drive và an toàn nhiều máy

- Blob file gốc theo checksum, metadata/lesson/annotation/OCR riêng; chỉ tải lại blob khi nội dung mới. Hash là để kiểm toàn vẹn/dedupe, không thay thế xác thực account.
- Đề xuất **batch journal bất biến theo thiết bị** và checkpoint có thế hệ. Không cho hai thiết bị cùng tải xuống/sửa/ghi đè một file manifest trung tâm mà không cơ chế kiểm đồng thời.
- Upload blob/dependency hoàn tất trước khi công bố batch tham chiếu nó. Một batch chỉ được áp dụng khi schema/hash/dependency hợp lệ; nếu máy khác chưa đọc thấy blob thì để pending, không xóa bản local.
- Mỗi retry dùng stable op ID/idempotency; lập kế hoạch file ID và xử lý kết quả upload không chắc chắn, không dựa tên file là duy nhất. Dedupe operation khi pull; không tăng số bản ghi vì retry.
- Checkpoint không được làm mất nhánh concurrent, tombstone hay bản conflict chưa giải quyết. Bản đầu có thể chưa chạy garbage collection tự động. Sau đó mới chốt retention/dung lượng và giao thức device retirement; không xóa tombstone chỉ vì đã quá 30 ngày.
- Lịch auto-sync, mức song song, chunk size và retry/backoff là tham số cần đo/test. Gợi ý cũ 60 giây sau sửa/cuối 5 phút chỉ là thiết kế trước, chưa benchmark. Không hứa chạy khi browser đóng/gỡ extension.

### Khôi phục và xung đột

| Tình huống | Hành vi bắt buộc |
|---|---|
| Cài mới, local trống, cloud có dữ liệu | Pull catalog/data trước; không upload snapshot rỗng ghi đè. Tài liệu hiển thị trạng thái chưa tải, download khi mở. Viewer hiện giả định có blob, phải bổ sung đường này. |
| Hai máy có dữ liệu khác nhau | Hợp nhất theo entity/operation; cùng file hash không tự tạo bản sao file, ghi chú độc lập giữ ID. |
| Hai máy sửa hai field độc lập | Merge nếu base chứng minh độc lập; không đè cả record. |
| Cùng field/note/OCR page hoặc xóa-sửa đồng thời | Giữ cả hai candidate, tạo conflict; hỏi giữ máy/Drive/cả hai khi thích hợp. Không chọn theo đồng hồ máy. Với review schedule/điểm học không cộng/lấy max bừa vì có reset. |
| Drive bị xóa toàn bộ hoặc thiếu checkpoint/blob đã biết | Tạm dừng destructive apply, giữ local; báo mất dữ liệu đồng bộ. Người dùng chọn tái tạo từ máy tạo generation mới; thiết bị cũ phải xác nhận/rebase. |
| Drive lỗi quyền/quota/mạng/parse | Phân biệt lỗi với dataset trống. Giữ outbox/local, retry phù hợp hoặc yêu cầu kết nối lại; không báo đã đồng bộ. |
| Xóa bình thường trong Keepit | Soft-delete và tombstone có revision, đồng bộ tới máy khác. Undo tạo revision phục hồi, không xóa dấu lịch sử mù quáng. |
| Ngắt Drive/đổi account khi upload dở | Hủy logical job bằng generation/account fence, không commit kết quả vào account/dataset mới; giữ bản local. |

Vùng ẩn chứa phiên bản/checkpoint phục hồi do Keepit quản lý, không cần màn chọn lịch sử trong bản đầu. Nếu người dùng xóa **toàn bộ** vùng ứng dụng thì bản dự phòng nằm cùng vùng cũng có thể mất: cần bản local còn tốt hoặc bản export độc lập, không hứa phục hồi vô điều kiện.

## 6. Thứ tự triển khai và cổng nghiệm thu

| Giai đoạn | Công việc | Chỉ qua cổng khi |
|---|---|---|
| A. Nền an toàn cục bộ | Schema portable, stable identity, outbox/intents, tombstone/undo, account fence; adapters cho annotations/Documents/storage.local; chuẩn hóa hai đường purge/OCR | Test synthetic với dữ liệu cũ: migration không mất dữ liệu, crash giữa write/journal, replay/dedupe, offline delete/rejoin; chưa bật upload. |
| B. Kết nối thật | Token provider thử nghiệm, scope appdata, account match, expiry/re-auth/disconnect; API transport | Người dùng tự cấp quyền test; kiểm write/read/delete file thử không chứa dữ liệu thật trong appDataFolder, restart/revoke/quota; không dùng mock thay nghiệm thu. Không tự upload học liệu. |
| C. Engine hai chiều | Batches, base revisions/conflicts, checkpoint/recovery, pagination, retries, worker resume | Hai profile/thiết bị sửa đồng thời, xóa-sửa, lệch đồng hồ, snapshot thiếu/corrupt/Drive trống đều không mất dữ liệu; labels phản ánh đúng pending/failed. |
| D. Tài liệu và OCR đầy đủ | Resumable binary upload, catalog lazy download, hash/dependency/anchor remap, OCR per page | Cài mới mở được file/notes/OCR; cùng file nhập riêng hai máy; file lớn/quota/storage máy đầy/password PDF; interruption và tải lại không phá bản tốt. |
| E. UI/phát hành | Tái dùng Backup/Account hiện có, loại trạng thái mô phỏng khỏi đường thật; status/conflict/reset/opt-in, i18n en/vi/ko, privacy | Extension thật sáng/tối 1512/390 và crop4× theo AGENTS, page errors rỗng; regression login673/OCR/local import-export; hai máy có settings khác nhau vẫn giữ nguyên sau sync/khôi phục; payload không chứa settings; đủ phạm vi dữ liệu đã chốt trước khi gọi là đồng bộ hoàn chỉnh. |

Không gán trước số version cho từng giai đoạn. Khi bắt đầu thay runtime phải tăng manifest và giao ZIP test đúng phạm vi, chỉ giữ một ZIP đã xác minh mới nhất. Không phát hành giai đoạn A/B như thể đã đồng bộ toàn bộ.

## 7. Kết quả đã xác minh và chưa xác minh

**Đã xác minh ở bước rà soát này:**

- Đọc các điểm lưu/ghi/xóa nêu trên; phân biệt mã chạy với UI Drive mẫu và SQL Supabase dự kiến.
- Manifest vẫn **3.5.673**. Đối chiếu SHA-256 **209 file local** với bản đã giao: tất cả byte-identical. ZIP hiện hành vẫn `Keepit - Optimize Test-v3.5.673.zip`, không tạo ZIP mới.
- Bằng chứng baseline: `Keepit-Drive-Sync-Audit-673.json` cạnh tài liệu này, chỉ chứa hash source và scope audit, không dữ liệu học hoặc credentials.
- Không đọc IndexedDB người dùng; không gọi connector đọc/ghi Drive, không tạo file/folder trên Drive, không đổi Google Cloud/Supabase.

**Chưa xác minh:** engine đồng bộ chưa được viết; không có test runtime/Google OAuth/Drive upload, hai thiết bị, hiệu năng, quota hay UI mới. Các số test của 673 trong lịch sử không phải test đồng bộ. Retention/garbage collection và cơ chế token đa trình duyệt còn cần đặc tả/thử kỹ thuật trước khi bật. Cài đặt không thuộc phạm vi đồng bộ hiện tại; không còn hạng mục chờ chốt allowlist field cài đặt.

## 8. Nguồn tham chiếu

- Source local 3.5.673 tại các file trong bảng mục 2; `docs/pending-notes.md` phần Drive là ý tưởng trước, **không phải engine**.
- `docs/supabase/SUPABASE_SYNC.md` và SQL mô tả hướng đồng bộ Supabase cũ chưa nối; không chạy SQL đó cho kế hoạch Drive ẩn. Supabase hiện làm Auth.
- Google: [Store application-specific data](https://developers.google.com/workspace/drive/api/guides/appdata), [Upload file data](https://developers.google.com/workspace/drive/api/guides/manage-uploads).
- Supabase: [Sign in with Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) — tham khảo nền OAuth; lựa chọn provider token Drive trong mục 4 vẫn là việc phải thử, không suy từ việc đăng nhập Keepit thành công.

**Bước thực thi đề xuất tiếp theo:** giai đoạn A (nền dữ liệu/journal/tombstone cục bộ) và đặc tả thử token provider; chưa tải dữ liệu thật hoặc mở rộng quyền âm thầm.
