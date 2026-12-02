# Local outbox — Hướng dẫn kỹ thuật

## 1. Mục đích và phạm vi

682 thêm trusted `receive` CAS/checkpoint nguồn cho [library adapter](../sync-library.md), không transport/UI.677 tạo chỉ mục pending cục bộ trong IndexedDB cho annotations (gồm review), Documents/legacy notes/OCR;678 thêm [owner học/yêu thích storage.local](storage-data.md).680 thêm durable offer/hash và primitive ACK đúng phiên bản, được dùng bởi [portable batch](../sync-batch.md). 683 Documents DB6 fence protocol journal mới; group commit/replay dùng primitive cũ. Không transport/quyền Drive; incoming chỉ caller nội bộ được kiểm.

## 2. File chính và điểm vào

| File | Điểm vào/symbol | Vai trò |
|---|---|---|
| `js/core/local-outbox.js` | `KeepitLocalOutbox.upgrade/stores/mark/seed/offer/acknowledge` | State/revision/pending và CAS offer/checkpoint. |
| `js/background/annotations.js` | Source writers/migration/lifecycle | Source+mark cùng tx, annotationsDB2. |
| `js/dashboard/documents-store.js` | Import/metadata/OCR/purge/Undo | Source+mark cùng tx, DocumentsDB5. |
| `js/background/storage-data.js` | `LHN_STORAGE_DATA` | Durable intent storage.local, catalog/source identity hints, DB1. |
| `js/background/sync-batch.js` | `KeepitSyncBatch` | Chụp source/revision/hash/context và kiểm trusted receipt trước primitive ACK. |

## 3. Luồng chính

Mỗi DB có `keepit-sync-state` và `keepit-sync-outbox`, keyPath `key`. Khóa entity `[type,id]`; state chứa replica/opId/revision/previousOpId/lastDeletedRevision/parentId/deleted. Marker pending gộp bản mới nhất, `baseRevision` là mốc local trước lần pending đầu, không common base remote. `mark` nhiều lần cùng key/tx có queue để không mất revision.

Upgrade seed dữ liệu cũ bằng cursor, không rewrite source/blob. Outbox helper nạp trước source writers; source write và mark cùng transaction, lỗi một phía abort cả hai. Storage.local dùng intent/replay riêng, không giả atomic giữa API storage và IDB.

Soft-delete giữ record, là upsert có deletedAt/parent state. Purge có tombstone; Undo tạo upsert revision mới, giữ lastDeletedRevision. Replay lifecycle không đánh dấu lại source đã áp dụng. Translation cache/thumbnail-only patch không tạo marker.

680 `offer(tx, expected, checkpoint)` CAS đúng marker+state, lưu khóa `['$offer',type,id]` trong STATE: scope/replica/revision/opId/hash nhỏ. Cùng opId khác hash/scope thì không thay offer. Chưa xóa pending.

`acknowledge` chỉ chấp nhận marker+state+offer khớp đúng bản đã chuẩn bị: ghi `['$ack',type,id]` và xóa pending cùng tx. Row source, state và tombstone không bị xóa. Sai/stale receipt không xóa bản sửa mới; checkpoint khớp cho retry idempotent. Caller phải chờ transaction complete, không chỉ Promise request.

## 4. Hợp đồng và quy tắc cần giữ

- Checkpoint682 `['$incoming',type,nativeId]` thêm portable JSON record/heads/scope làm base, không Blob. Incoming-source và checkpoint cùng tx, expectedState CAS; local events bền trong replica trước xóa pending bị thay thế, không cloud ACK.
- Marker không chứa nội dung/cache/settings/token/binary.680 sourceURL hint chỉ là định danh web để tombstone mới còn portable; catalog cũng có hint. File/OCR vẫn ở source, không nhân đôi binary bền. Offer/checkpoint chỉ ID/hash/scope.
- Replica UUID riêng DB, không phải globaldevice/account identity. Marker accountId vẫn null. [Scope679](../sync-scope.md) và offer/checkpoint ghi scope riêng, không tự nhận/chuyển dataset hoặc sửa source account ownership.
- Primitive không tự xác minh upload: caller kiểm context/issued batch/receipt/dependency/payloadhash, recovery và chụp source+revision nhất quán trước gọi. Không expose qua runtime; chưa production caller gửi/ACK.
- Không clear/drain/GC tombstone vô điều kiện; không coi coalesced index là immutable log, backup hoặc remote field-base. Không hydrate/ACK source khi lifecycle/intents còn pending.
- ACK local từng entity/DB, không crossDB/auth atomicity hoặc merge protocol. Chưa transport trust/accountGoogleDrive match/remote ACK/dependency publication/download/opt-inUI; chưa fullphaA.

## 5. Kiểm tra và xác minh

QA680 ngoài source:106outbox regression và150batch checks, kèm storage/lifecycle/scope/Dashboard regression (số cuối PROJECT). Có migrate1200row abort/retry, source+marker rollback, coalescing/concurrent writer/purge/Undo/cache exclusions, offer/checkpoint abort+retry, exact/stale/duplicate ACK và actual reload giữ pending/hash. RealIDB/WebLocks; API/storage/auth/remote receipts tổng hợp trên HTTP.

Chưa native extension/MV3/CSP/Firefox/OS/quota/kho lớn/ảnh1512/390/crop4×/thiết bị thật/Drive. Mock hoặc HTTP reload không thay cổng nghiệm thu đó.
