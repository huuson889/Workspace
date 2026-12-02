# Nhận vào thư viện — Hướng dẫn kỹ thuật

## 1. Phạm vi

682 nối replica vào nguồn;683 family lifecycle;688 nhận metadata thiếu bản gốc và URL thumbnail. Caller [Drive](drive-sync.md) tách biệt: library không token/network/scheduler. Settings không sync; không account partition hoặc tự đổi chủ học liệu.

## 2. File và API

| File | Vai trò |
|---|---|
| `js/background/sync-library.js` | capture/receive/receiveMany/exchange/export/recover/state/resolve/close; driveState/rememberDrive. |
| `js/background/sync-sources.js` | Snapshot, preflight, commit/commitFamily/reviseThumbnail. |
| `js/core/sync-merge.js` | documentImportResolution/documentPositionResolution: explicit causal repair candidates. |
| `js/core/sync-native.js` | Portable/native mapping, URL/sourceKey máy nhận. |
| `js/dashboard/documents-store.js` | DB6 source/checkpoints/journal và local-import ATTACH. |
| `js/background/document-lifecycle.js` | Coordinator/saga/replay cũ. |
| `js/background/annotations.js` | Annotation phase CAS/idempotent checkpoint. |
| `js/background/storage-data.js`, `js/core/local-outbox.js` | Learning intent/source revision/checkpoint. |

## 3. Luồng

1. Scope bind/current, library WebLock→storage owner→lifecycle; owner init ngoài locks. Không tự nhận/chuyển account.
2. 715 exchange giữ library lock xuyên lượt; source locks chỉ capture→receive topo→apply, sau đó release trước replica-only export. Final export vẫn queue/validate theo replica lock; không source read/write sau unlock. Native edit mới giữ outbox để lượt sau capture; không skip nonce/identity/hash/CAS/journal. No-op capture không có event mới tái dùng verified export đầu cho apply, tránh một full-history export lặp; có input/new event thì refetch. Một source snapshot, không đổi receipt/history/schema. Drive không gọi receiveMany rồi export trên hai source snapshots. receiveMany API cũ vẫn giữ. apply tái dùng pending export nếu không hydrate; source Blob hash WeakMap theo identity, không cache ID/size/revision suy đoán. driveState/rememberDrive chuyển tiếp checkpoint replica; library không network. Library mở inbox `{deferredFiles:true}`. Capture native opId/revision/replica + parents từ checkpoint; event durable trước source checkpoint. Local edit khi conflict nối local branch, không lấy remote làm base.
3. Khi projection cũ chỉ thiếu thumbnail, source/state CAS và outbox.mark tạo revision mới rồi capture; không sửa nội dung event đã hash hoặc tái dùng opId. Chỉ URL HTTP(S) không credential; binary/cache ảnh không export.
4. Inbox giữ packet/history/descriptors dù thiếu Blob. Apply hydrate exact local SHA-256 Blob đã có; supplied binary vẫn phải qua hash/size validation. Group parent+children: conflict chặn cả family; thiếu original cho parent upsert đưa documentId vào `waiting`, chưa tạo native file/annotation/OCR giả.
5. Import local commit/notify xong gửi ATTACH ngoài lock; background recover cùng scope, không mạng. Đúng bytes tự hydrate/áp notes/OCR/progress, không rerun OCR; cùng filename khác bytes không identity. Cùng original import độc lập được coalesce hạn chế, không đè custom title/progress conflict; xem [merge](sync-inbox.md).
6.689: trước family apply, chỉ document đang conflict và đã có verified Blob mới xét `documentImportResolution`. Heads độc lập không common ancestor, SHA/descriptors giống nhau; DOCX chỉ nới width/height/pages/scan do renderer, chọn nguyên tuple canonical. Giữ custom title/page reset/Trash/purge/content conflict. Ghi event mới qua inbox.write exactHeads/baseHash/scope; không đổi evaluator688/hash/event/receipt cũ. Cached conflict từ687 có688-base clean dùng intent edit, còn metadata conflict dùng resolve. Retry không sinh event lặp.
713: cùngloopverifiedBlob, fallback `documentPositionResolution` sauimportrepair. Chỉ at-only field-conflict/commonbase, SHA/descriptors giốngbase, activeupserts/nullparent/noTrash; mỗiat/pages integerinrange vàopenedpositive-safeinteger. Chọnmaxopened; equalmaxkhácat hoặc thiếutimestamp khôngđoán. ScratchMapcopies headrecords normalizechỉat/opened đểevaluatorcũ mergefieldkhác; finalP.validate. GhiresolveexactHeads giữhash/history, khôngđổi evaluator/inboxschema. Cached712conflicts tựxét lạikhi exchange dùkhôngdownloadmới; notes/OCRconflict vẫnblockfamily. Đồnghồthiếtbịlệch ảnhhưởngselection, khônggeneric last-write-wins.

7. Clean family dùng sourceKey máy nhận, parentTrash marker khớp parent; giữ deletedAt/review riêng của note. Documents transaction ghi source/file/notes/OCR/checkpoints+journal pending, annotation phase CAS hoặc idempotent target, finish done bỏ payload. Không transaction xuyên DB. Notification annotations refresh+documents change cập nhật card/view không cần mở bài.
8. Learning/favorites qua owner intent/replay; ordinary annotations commit riêng. Native Undo TTL6s/add-only; real incoming change supersede header opId, duplicate không hủy Undo. Trash giữ binary/children; Restore không hồi sinh note xóa riêng.

## 4. Bất biến và giới hạn

- DB Documents6/annotations2/storage1 không đổi ở689; không reseed/rewrite source. Checkpoint `$incoming` giữ scope/library/heads/portable JSON, không token/binary. Không cloud ACK giả hoặc echo incoming.
- Sau durable prepare, replay hoàn tất accepted plan dù logout; nhận mới vẫn scope fence. Source/auth không chung transaction. Raw source/state diverged failclosed, không overwrite.
- Pending families bền qua reload/relay, không trộn orphan vào native. Conflict một child fence cả family. `resolve` đòi exact heads, chưa UI review. Deleted parent history có verified descriptor; strict inbox vẫn đòi binary, deferred inbox chỉ trì hoãn binary.
- Invalid sourceKey/alias/untracked/schema/dependencies tiếp tục block, giữ candidates. Hạ bản khi journal pending không an toàn. Chưa tất cả migration/purge-remote-child combinations.
- Bounds:1000events/8MiB JSON/128MiB files/64MiB file/10000receipts/depth256/heads64. Export toàn DAG/hash toàn RAM; chưa compaction/GC/streaming/quota/scale. Hash không sender authentication; noncooperative raw writers ngoài contract.

## 5. Xác minh

QA689: tệp Weekly Operations DOCX thật từ repo Uploads, renderer thật zoom1/1.1;688 tái hiện1conflict/2blocked/5waiting,689 nâng cấp nhận performance note, cached687, local replay/no-network, manual-only retry, hai chiều và true content conflict. Bộ hồi quy giữ deferred/binary/OCR/thumbnail/progress/scope/lifecycle/viewer; OAuth/REST/runtime giả lập. Kết quả cuối tại PROJECT/release-validation. User báo native687 hai-profile sync riêng; chưa assistant unpacked/MV3/Firefox/ảnh1512/390/crop4×/hai thiết bị thật. HTTP không thay native acceptance.
