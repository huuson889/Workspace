# Storage learning data — owner và intent local

## 1. Mục đích và phạm vi

678 nối học/yêu thích storage.local vào pending local. Allowlist: lhnFavorites/lhnFavoriteNotes/lhnFavoriteVideos, dictation:session-index:v1 và dictation:<sourceId>. Không settings/favorite voices/theme/shortcuts/auth/cache/UI state.682 thêm incoming capability nội bộ, chưa runtime receiver, UI hoặc Drive.

## 2. File chính và điểm vào

| File | Điểm vào/symbol | Vai trò |
|---|---|---|
| `js/core/local-data.js` | `LHN_LOCAL_DATA.ready/get/set/remove` | Explicit runtime client, không fallback ghi thẳng. |
| `js/background/storage-data.js` | `handle/recover/set/withSync` | Queue/lock, intent/replay/catalog. |
| `js/core/local-outbox.js` | `mark/receive` | Revision/pending và incoming checkpoint CAS. |
| `js/background/sync-batch.js` | `KeepitSyncBatch` | Snapshot/offer/ACK680, không runtime caller. |
| `js/background/sync-sources.js` | `KeepitSyncSources` | Incoming capability qua withSync; [contract](../sync-library.md). |

## 3. Luồng chính

1. Owner serialize recovery→reconcile→base/diff→durable intent→storage source→atomic IDB catalog/outbox/receipt/deleteintent. Không giả atomic storage.local+IDB.
2. Runtime writers Dashboard/Overlay truyền snapshot trước sửa. Favorites diff từng member; session chỉ purge rõ ràng mới tạo delete, omission do cap500 không xóa lesson. Lesson diff top-level/base; cùng field khác base từ chối, nested atomic.
3. Baseline/discovery dùng getKeys allowlist hoặc get(null) rồi bỏ ngay non-learning. Catalog chỉ identity/hash/source hint; không rewrite source lúc seed. onChanged gom dirty keys; startup/full recovery quét đủ.
4. withSync recover/fullreconcile dưới owner lock trước callback(db,incoming). Incoming682 chỉ capability nội bộ, không action message mới. Source adapter truyền một key/before/target/expected native state/checkpoint/current context.
5. Incoming kiểm whole-key before, diff chỉ entity đích; ghi intent có expected state/checkpoint. Apply kiểm before hoặc target; finish catalog+local-outbox.receive+receipt/xóa intent cùng IDB transaction. Không tạo echo pending cho dữ liệu nhận.

## 4. Hợp đồng và quy tắc cần giữ

- DB keepit-storage-data v1: intents/catalog/receipts/conflicts và hai outbox stores; source annotations2; Documents6 từ683 cho protocol lifecycle, storage1 không đổi. Settings không vào journal. Không monkeypatch browser.storage; writer mới đi qua owner.
- Intent tạm giữ before/after để retry, hoàn tất xóa payload. Diverged source giữ candidate ở conflicts, trả conflict và giải phóng pending slot, không overwrite. Stale local base cũng giữ candidate; chưa UI conflict.
- Incoming auth đổi trước source apply thì quarantine; source đã là target có thể finish metadata, không apply lại sau logout. Fresh context retry qua library API. Context là scope ticket, không token/provider credential hoặc quyền mạng. Không transaction chung auth/storage/IDB.
- Incoming checkpoint trong STATE cũ chứa portable record/heads/scope; đây là JSON base mới của682, không phải catalog hay binary copy. Native state CAS; incoming đổi source tăng revision/xóa pending cũ chỉ sau local events đã bền trong replica. Không là cloud ACK; replica giữ/export history. Local edit sau import vẫn tạo pending/capture bình thường.
- Recent receipt cap256 chống retry phản hồi thất lạc, không dedupe vô hạn hoặc remote receipt trust. Replica marker accountnull; source checkpoint bound scope, không tự nhận account/partition/hide/reset dữ liệu. Settings giữ storage API cũ.
- Lesson/index vẫn hai intent riêng; Speaking/optimistic Trash và source webhash32 còn giới hạn. Incoming adapter không áp cap loại dữ liệu; aliases/collision block. Legacy tombstone web thiếu URL cần migration. Direct/phiên cũ không hợp tác chỉ được reconciliation hỗ trợ, không hứa atomic.

## 5. Kiểm tra và xác minh

QA682 ngoài source chạy owner production với real IDB/WebLocks và storage/runtime/auth mocks trên HTTP. Hồi quy136storage,106outbox,212lifecycle,134viewer; tổng cuối tại PROJECT. Test incoming có full-member preservation, schema exclusions, native lesson/web/session, checkpoint abort sau storage source, replay không echo và auth quarantine.

Chưa native Chrome storage/MV3 termination/Firefox/CSP/quota/performance/ảnh1512/390/crop4×/hai thiết bị/YouTube Nói-Chép thực/Drive. HTTP và reload trang không thay nghiệm thu extension. Các open notes giữ ở [pending](../pending-notes.md).
