# Account/dataset scope — Hướng dẫn kỹ thuật

## 1. Mục đích và phạm vi

679 thêm nền hàng rào nội bộ cho tác vụ đồng bộ tương lai. Bộ dữ liệu local mặc định chưa gán chủ, đăng nhập không tự nhận dữ liệu. 687 có UI/caller Drive thủ công xác nhận adoption qua proposal; xem [Drive](drive-sync.md). Module scope không tự chạy transport/apply. Không phân vùng hoặc ẩn học liệu local theo tài khoản; giao diện hiện tại vẫn dùng cùng dữ liệu như trước.

## 2. File chính và điểm vào

| File | Điểm vào/symbol | Vai trò |
|---|---|---|
| `js/background/sync-scope.js` | `KeepitSyncScope.inspect/proposeBinding/confirmBinding/capture/validate` | Owner scope/CAS/context; Drive caller giữ route và consent. |
| `js/background/auth.js` | `LHN_AUTH.localIdentity/isIdentityCurrent` | Chỉ ID Supabase, expiry và sessionEpoch; không token/profile/email, không refresh mạng. |
| `js/background/background.js`, `manifest.json` | Background loaders | Scope nạp sau Auth, cả service worker và Firefox scripts. |
| `js/core/local-outbox.js` | `KeepitLocalOutbox` | Marker nguồn vẫn per-DB replica/account null; không rewrite khi scope được tạo/gán. |

## 3. Luồng chính

1. Owner tạo DB riêng `keepit-sync-scope` v1/store `scope`, row `local`: installationId và datasetId UUID, datasetEpoch1, accountId null, bindingRevision0. Không đọc/ghi học liệu/settings hay quét source DB.
2. `inspect` lấy identity local, báo signed-out/unbound/bound/account-mismatch; transportEnabled luôn false. Phiên hết hạn coi là signed-out mà không cần UI poll.
3. Sau khi UI687 giải thích adoption và người dùng đồng ý, Drive caller mới confirm proposal. `proposeBinding(targetDatasetId?)` chỉ chọn lại dataset lúc unbound, giữ installationId và source dữ liệu; không đổi chủ đã bind. Proposal gắn account/session/dataset/revision/boot và nonce, TTL tối đa5phút. Confirm kiểm lại trong transaction; bind đầu tiên tăng revision1, không API đổi chủ/reset/unbind.
4. `capture` chỉ cấp context cho phiên hiện tại đúng chủ dataset đã bind; `validate` kiểm lại auth, scope bền, boot/nonce/TTL và toàn bộ trường. Không chấp nhận sửa hoặc tự dựng context.
5. Auth write/refresh đổi sessionEpoch trước await, logout chặn identity ngay trước đọc DB/mạng. Ghi credential lỗi giữ identity blocked cho đến ghi thành công mới. Worker mới có boot khác và không giữ context/proposal cũ.

## 4. Hợp đồng và quy tắc cần giữ

- Scope chỉ lưu ID Supabase; auth687 xác minh provider Drive cùng Supabase ID và email trước giữ token riêng. Đăng xuất/đổi account không xóa, gán lại hoặc sửa source/outbox/settings.
- WebLock serialize liên-context, IDB CAS là chốt bind; nếu không WebLocks vẫn có CAS. Record sai schema/trường/ID/mất row thì failclosed, không tự reset thành unbound. DB bị xóa hoàn toàn sẽ có ID mới; context cũ không dùng được.
- Proposal/context chỉ ở RAM, tối đa128mỗi loại, TTL≤5phút; eviction/refresh/restart có thể yêu cầu tạo lại. Không là credential hay quyền upload.
- Context không khóa auth và source DB chung transaction.680 đã có [snapshot/offer/exact-revision ACK](sync-batch.md) và kiểm context trước thao tác; transport/apply tương lai vẫn cần guard trước gửi/commit; helper này **chưa** bảo đảm atomic commit hoặc hủy request mạng đang chạy. Không bật transport chỉ vì validate trả true.
- 687 thêm opt-in UI và kiểm cloud dataset; chưa đổi dataset đã bind/rebase/khôi phục/reset, namespaces per-account hoặc ACK nguồn bằng transport. `transportEnabled:false` chỉ có nghĩa scope không cấp quyền network. Chưa hoàn tất pha A. Settings luôn local.

## 5. Kiểm tra và xác minh

Harness ngoài source tại `qa-keepit-679`: chạy full production Auth/scope với IDB/WebLocks thật, network/runtime tổng hợp; actual document reload, hai owner cạnh tranh bind, stale/tampered proposal/context, account A→B→A, refresh/expiry/logout, abort bind/auth write, corrupt row, bounded eviction. Kiểm cú pháp và hồi quy storage/outbox/lifecycle/Dashboard riêng; số cuối ở PROJECT/release-validation ngoài source.

Chưa native OAuth/MV3 worker termination/Firefox/quota/latency, hai thiết bị/Drive hoặc ảnh extension1512/390/crop4×. HTTP reload không thay native worker acceptance. User đã xác nhận678 ổn;679 cần nghiệm thu tiếp.
