# Portable batch và ACK — Hướng dẫn kỹ thuật

## 1. Mục đích và phạm vi

680 nối việc tạo gói đọc dữ liệu nguồn thật với chốt xác nhận đúng revision; chỉ nội bộ/offline, không runtime route, lịch gửi, transport, Drive hoặc remote apply. Chưa caller production gửi/ACK; xác nhận trong QA là phản hồi giả lập, không chứng minh cloud đã lưu.

## 2. File chính và điểm vào

| File | Điểm vào/symbol | Vai trò |
|---|---|---|
| `js/core/sync-payload.js` | `KeepitSyncPayload.project/hash/digest` | Allowlist schema1, canonical JSON/SHA256; không đọc kho. |
| `js/background/sync-batch.js` | `KeepitSyncBatch.prepare/acknowledge` | Snapshot nguồn, dependency Blob, kiểm receipt/context và điều phối ACK. |
| `js/core/local-outbox.js` | `offer/acknowledge` | CAS trong transaction nguồn, hash offer bền và checkpoint nhỏ. |
| `js/background/storage-data.js` | `withSync`, source hint | Recovery/reconcile+queue/WebLock, nguồn học/yêu thích; giữ URL định danh web khi xóa mới. |
| `js/background/sync-scope.js` | `validate` | Context đã bind rõ ràng ở679; hiện không UI/caller bind. |

## 3. Luồng chính

1. `prepare(context, options)` chỉ nhận context scope hợp lệ. Dữ liệu local chưa bind không tự nhận account. Nạp Background sau lifecycle/storage/Auth/scope; không đổi HTML/UI.
2. IDB snapshot lấy source+marker+state trong cùng readonly transaction; dùng lifecycle lock và recover trước, journal pending thì chặn. Không tạo/upgrade library chưa dùng. Storage snapshot qua owner lock/reconcile rồi chỉ đọc key học được chọn; không giả IDB và storage.local atomic với writer cũ không hợp tác.
3. Project annotation/review/anchor, metadata/file, legacy notes, OCR đã lưu, favorites từng mục, lesson tiến độ/điểm/notes/thống kê và session. Document source là documentId, không extension-origin/sourceKey. Web dùng URL đầy đủ chuẩn hóa bỏ fragment, không hash32bit; URL credential/query nhạy cảm bị chặn. Cache/thumbnail/settings/auth/AI/model và field ngoài schema không được sao chép. Giới hạn dữ liệu thì block, không cắt nội dung.
4. File gốc trả Blob riêng + SHA256/bytes/mime; không base64/nhân đôi binary bền. Mỗi operation có identity/revision/opId/hash/dependencies/references. `localBaseRevision` chỉ là mốc local, không common base remote. Trước trả gói, ghi `$offer` hash/scope bằng CAS nguồn; cùng opId đổi body thì block, kể cả sau reload.
5. ACK đòi đúng receipt đã phát: opId/revision/replica/hash và mọi binary dependency. Kiểm toàn bộ receipt đầu vào trước mutate; đọc lại source/hash. Helper chỉ xóa pending đúng revision+offer và ghi `$ack` cùng transaction; sửa/xóa/Undo mới hơn không bị xóa. State/tombstone/source vẫn còn. Lỗi transaction rollback; retry idempotent.

## 4. Hợp đồng và quy tắc cần giữ

- 680 dùng annotations2/Documents5/storage1;683 nâng Documents6 để fence protocol journal incoming, không đổi stores hoặc batch contract. State thêm khóa `['$offer',type,id]`, `['$ack',type,id]`, chỉ ID/hash/scope, không payload/token. Marker accountnull giữ nguyên; không auto-bind hoặc xóa hàng chờ lúc prepare.
- Batch ở RAM, tối đa16, TTL≤5phút; sau restart tạo lại từ pending+offer bền. Context mới không ACK batch cũ. Giới hạn1–200marker/kho, mặc định50; cursor là scan, không checkpoint/xóa. Budget operation JSON mặc định4MiB, tối đa8MiB; blob hash đọc tối đa64MiB/file vào RAM, chưa benchmark/chunk streaming.
- Entity unsafe/missing source/file/offer đổi body/collision cùng trang scan giữ pending và có blocked reason. Tombstone web cũ thiếu URL, favorite liên kết extension và alias xuyên trang scan còn cần migration/normalization; không đoán identity hay báo đã đồng bộ. Field ngoài schema bị loại, cần bổ sung schema trước khi hỗ trợ định dạng mới.
- ACK độc lập từng entity/DB, không all-or-nothing xuyên DB. Context không là quyền mạng; chưa atomic auth/source commit, GoogleDrive account match, parent/dependency publish ordering, transport download/apply (682 có [adapter nguồn nội bộ](sync-library.md)), opt-inUI hay hoàn tất pha A. Xem [scope](sync-scope.md). Settings luôn local.

## 5. Kiểm tra và xác minh

QA ngoài source `qa-keepit-680`: production serializers/source writers/snapshot/offer/ACK, realIDB/WebLocks, actual reload và owner thứ hai; runtime/storage/auth/receipts giả lập. Có exclusion/nested schemas, binary hashes/dedupe, stale edit/delete/Undo, offer/checkpoint abort, durable hash chống đổi body, TTL/eviction/cursor/unsafe URL/missing file. Hồi quy storage/outbox/lifecycle/scope/Viewer chạy riêng; kết quả cuối ở PROJECT và release-validation.

Chưa native extension/MV3 termination/OAuth/Firefox/quota/latency/ảnh1512/390/crop4×/hai thiết bị/Drive. Không dùng HTTP/mock thay nghiệm thu native hoặc nói đã upload.
