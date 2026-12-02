# Nhận gói và merge cục bộ — Hướng dẫn kỹ thuật

## 1. Mục đích và phạm vi

681 thêm replica riêng; bản thân inbox không ghi thư viện.682 có [library adapter](sync-library.md) gọi rõ ràng để áp dụng vào nguồn. caller production Drive dùng library adapter, inbox không network/UI. Settings luôn local. Hash không xác thực sender.

## 2. File chính và điểm vào

| File | Điểm vào/symbol | Vai trò |
|---|---|---|
| `js/core/sync-payload.js` | `validate` | Schema1 chính xác qua allowlist; giữ `project/hash/digest`680. |
| `js/core/sync-merge.js` | `evaluator` | DAG/common-base, frontier và projection/conflict. |
| `js/background/sync-inbox.js` | `open` | Replica IDB, nhận/ghi/xuất/recovery. |
| `js/background/sync-scope.js` | `validate` | Fence account/dataset/session; không quyền mạng. |

## 3. Luồng chính

1. `open(slot, context, {deferredFiles:false})` đòi scope đã bind/current và WebLocks; tạo `keepit-sync-replica:<slot>` v1. Không mở thư viện. Owner cố định scope, replica UUID/revision/sequence.
2. `receive(packet, blobs, context)` chụp input trước await. Kiểm schema2 packet/event, scope, SHA256 canonical, op/sequence collision, ancestry/baseHash/intent, schema record và binary trước ghi. Strict mặc định vẫn reject thiếu binary; library opt-in deferred chỉ giữ descriptor khi binary vắng, không bỏ kiểm supplied binary sai. Export deferred thêm `missingFiles`; duplicate receipt có thể hydrate verified binary atomic/revision-CAS, không thêm event.
3. Tính final plan theo causal order; parent cùng entity, document còn tồn tại cho child;683 chỉ giữ delete/edit history khi parent/descriptor đã xác minh (binary deferred chờ hydrate), live group vẫn block đến resolution. Không phụ thuộc thứ tự wire hoặc đồng hồ. Chạm giới hạn thì từ chối, không cắt lịch sử.
4. 692 thêm driveState/rememberDrive: ledger meta v1,≤256entries, owner-scope/events/files validation và revision-CAS; chỉ sau durable receive/POST. Không thay schema DB. Transaction prepare lưu verified files+inbox intent; transaction completion ghi history/entity/conflict/receipt, tăng revision và xóa intent cùng lúc. Recovery dưới lock đọc lại/revalidate/replan. Receipt chống áp dụng lặp, không là cloud ACK.
5. `write/writeMany` đòi exact `expectedHeads`; conflict cần intent `resolve`, tombstone cần `restore`. `read/state/export/recover/close` chỉ làm việc với replica. Export local vẫn toàn history; Drive692 lọc delta bên ngoài, chưa compaction.
6. `seed680(prepared, context)` kiểm hash/schema/dependency của batch680; import thành roots với sourceHash. `localBaseRevision/previousOpId` không đủ chứng minh common ancestor; khác dữ liệu thành conflict, không overwrite.

## 4. Hợp đồng và quy tắc cần giữ

- Event hash phủ scope và event; parents đã xác minh cùng entity, baseHash phủ `{record,conflict}`. Sequence tăng theo ancestry; không dùng thời gian chọn thắng. Module không xác thực transport/sender hoặc chống kẻ có quyền ghi trực tiếp DB.
- Common ancestor thực cho three-way merge cấp trường trên cùng. Nested maps/arrays atomic; khác giá trị cùng trường, delete–edit, restore đồng thời hoặc base chưa giải quyết giữ đầy đủ candidates. Conflict giữ bản local tốt hiện có; projection deterministic giữa peers. Resolve có chủ đích vẫn giữ history.
-688: document IDs là SHA-256 và descriptors giống nhau cho phép coalesce independent import metadata; tên tệp chọn canonical, timestamp bỏ. Custom title/progress chỉ thắng default từ pristine root; divergent titles/pages, deliberate reset, metadata scan khác hoặc lifecycle edit đối nghịch vẫn conflict. Trash chỉ vượt pristine independent import, không vượt local edit. Resolution rõ ràng từ687 còn được nhận khi exact baseHash khớp evaluator cũ; không nới ordinary edit/hash validation.
- Timestamp chẩn đoán `updatedAt/opened/titleUpdatedAt` khác nhau đồng thời bị bỏ khỏi projection, không quyết định nội dung. Merge tổ hợp sai schema thành conflict. Ngoạilệ713 ởhelper riêng documentPositionResolution (khôngđổievaluator): userduyệt maxopened cho at-only/sharedbase active-document, tạo resolveeventmới/exactHeads; timestampthiếu/tie-khácpage vẫnconflict. [Library](sync-library.md).
- DB gồm meta/events/entities/files/inbox/receipts/conflicts, không đổi schema/source writers cũ. Binary dedupe theo hash, retained cho history; không GC/quota policy.
- Replica tối đa1000 events,8MiB event JSON,128MiB file khai báo;64MiB/file;10000 receipts;64 heads, causal depth256 và conservative frontier bound256. Giữ exportability theo cùng packet budget. Đầy thì block trước durable write; chưa compaction/pagination/streaming. Hash Blob toàn RAM, snapshot toàn history.
- WebLock+revision CAS bảo vệ các caller hợp tác; auth/source không chung transaction. Không account partition hay live apply; Drive/library riêng kiểm account và nhận vào nguồn.

## 5. Kiểm tra và xác minh

QA ngoài source: production modules, real IDB/WebLocks và reload HTTP; auth/runtime/storage giả lập. Thử merge/conflict/delete/resolve/restore, malformed hashes/schema/base/parents, binary thiếu/hỏng, staged/completion abort+retry, capacity/depth và input mutation. Kết quả cuối tại PROJECT/release-validation.

Chưa native extension/MV3 termination/Firefox/quota/performance/ảnh1512/390/crop4×/hai thiết bị/Drive. HTTP không thay nghiệm thu UI/native. Xem [batch680](sync-batch.md) và [scope](sync-scope.md).
