# Google Drive sync — hướng dẫn kỹ thuật722

## 1. Phạm vi

722 tách account success khỏi Drive: verified Supabase confirmed Google identity→atomic session+private pending→name/initial/success/popup close. Shared background preparation→server verify Google sub/email/appData→short access hoặc Sync-only reason; identity/drive stamps chặn callbacks muộn, durable pending tiếp tục sau worker restart. Không có access giả; lỗi Drive không đăng xuất account. Network retry sau60s; terminal permission/account/expired cần reconnect do user. Dashboard714 giữ visual Auto+originals ON khi setup, chờ Drive ready trước PREPARE/RUN và chỉ bật lịch sau safe result. SQL/Edge/scopes không đổi, không cần redeploy. Ảnh Google tải optional sau close, host-restricted bounded data URI; lỗi ảnh dùng initial.

720 bật [vault grant Supabase](supabase/DRIVE_CONNECTION.md) sau user xác nhận SQL/secrets/Edge/JWT OFF; chưa independently nghiệm thu backend/Google thật. Edge giữ refresh mã hóa theo verified Google sub/owner; client chỉ access ngắn hạn, logout giữ grant, disconnect xóa/revoke. Không đổi PREPARE/RUN, scope/owner/library/Auto714 hay payload.

Settings→Đồng bộ dưới Tài khoản dùng Google/Supabase+Drive REST. Manual giữ nguyên; 714/731 mỗi Google login thành công chỉ bật defaults mà gói cho phép, kể cả trước OFF; vẫn giữ backend owner/merge guards. Tệp gốc OFF vẫn truyền metadata, OCR đã lưu, notes/highlights, progress/lifecycle/web/favorites/learning; chỉ bỏ binary. Thiếu original giữ cả family chờ, không tạo Blob giả/orphan. Settings/auth/cache/drafts/auto-config/cache ảnh local; thumbnail URL portable.

## 2. Điểm vào

| File | Vai trò |
|---|---|
| `background/auth.js` | Verified account+private pending atomic; Drive chuẩn bị riêng, token không qua UI. |
| `background/drive-sync.js` | Manual PREPARE/RUN/CANCEL/ATTACH; internal automatic dùng cùng transport/busy gate. |
| `background/drive-auto-sync.js` | Alarms, grant local, batching/retry/pause; không OAuth/implicit consent. |
| `dashboard/drive-sync.js` | Card/direct-sync/manual progress và toggle/status auto qua messages/storage events. |
| `core/local-outbox.js` | DIRTY không payload sau transaction complete, không phát khi abort; scheduling lỗi không ảnh hưởng commit. |
| `background/sync-library.js` | Capture/receive/export/recover/family waiting/conflict. |

Đường dẫn trong bảng thuộc `js/`; nhãn chỉ `languages.js`, thêm permission `alarms`. Cùng module/order qua Chromium importScripts và Firefox background.scripts; chưa nghiệm thu Firefox Auth.

## 3. Luồng và định dạng

691 identity+appData một OAuth;707 mọi Google click/reconnect dùng offline+consent/select_account để nhận refresh grant. Không background OAuth.714 Google login thành công gọi Dashboard setup/transfer có guards; Connect/status không tự bật cấu hình OFF. Token ở KeepitAuth; refresh gần hạn qua [Edge Function cùng project](supabase/DRIVE_REFRESH.md), verify email/appData/save với epoch fence/singleflight. Server700 không đổi; không client secret trong extension. Thiếu grant/hết hạn phải reconnect một lần, không kéo dài token giả. Logrefresh enum/status phân biệt missing/HTTP/network/response/verify/ok, không raw credentials.

707 access hợp lệ từ Google/Connect/DriveStatus→recoverAccess: đợi flight ngoài queue, chỉ configON+paused do access, verify đúng account/dataset/epoch/originals approval rồi lên lịch, không transfer ngay. OFF/review/data pauses giữ nguyên; generation fence chống logout/disable.

Manual PREPARE kiểm local owner trước network, list namespace, dataset+nonce≤5phút. Adoption unbound hoặc originals ON chưa duyệt cho account/dataset/epoch vẫn đòi RUN confirmed:true ở backend. UI703 coi click Sync now/bật Auto là chấp thuận, chuyển thẳng PREPARE→RUN không mở hộp Đồng bộ ngay; 714 login thành công cũng duyệt setup này; mở card/status/reload không tự bật. ON thành công mới lưu `keepitDriveFilesConsent` local. RUN kiểm lại nonce/account/scope/list, verify envelopes trước adoption/apply. Fresh cùng deterministic dataset; nhiều dataset/sai chủ failclosed.694 lọc accountId ở cả hai list (escape quote/backslash); response/body owner fences vẫn giữ. Không sửa/nhận/gán lại gói thiếu/khác owner.

Auto: `keepitDriveAutoV1` lưu schema/enabled/accountId/datasetId/datasetEpoch; `keepitDriveAutoStateV1` lưu mode/error/sequence/dirtyAt/nextAt/failures/completedAt. AUTO_STATUS/SET chỉ Dashboard đúng sender; DIRTY Dashboard/Documents hoặc internal. SET cần bound/current identity/Drive access/matching originals approval. UI tái dùng setAutomatic: driveConsent→execute/PREPARE→RUN→SET lại nếu sạch; lỗi/review giữOFF. autoRequested704 hiển thịON/OFF ngay, giữ qua progress/storage, finally/auth-change xóa pending.

714 Dashboard `signInGoogle` chỉ sau verified result/current authUiGeneration gọi Settings facade→Drive `afterLogin(profileId)`, không hook auth STATUS/CONNECT. Đợi controls rảnh→intent cảhai ON/khóa controls→SET(false,waitForIdle:true)→save originals→verify Drive status→execute PREPARE/RUN→SET(true) nếu không lỗi/conflict/blocked. Dùng lại nonce/confirmed/account/dataset/files-consent cũ; không thay scheduler/backend/wire. Login revision+profile ID kiểm sau awaits/trước RUN; logout/pagehide hủy continuation, backend tiếp tục fence nonce/identity. Lỗi storage rollback originals chưa lưu; lỗi/review giữ AutoOFF. Refresh không ghi đè UI trong setup; auth notification own-login không xóa intent; ordinary refresh/reload không bật lại. Tắt trong phiên vẫn được; lần login kế tiếp bật lại bất kể lựa chọn trước.

705 đổi originals khi AutoON: UI giữ intentON/khóa controls→SET(false,waitForIdle:true)→lưu preference→setAutomatic(true). Handler đợi flight cũ sau setEnabled(false), ngoài serial queue để flight cleanup không deadlock. Hủy old grant trước đổi preference; backend không tự duyệt originals trong alarm. Approval thiếu chạy execute không dialog, thành công mới resume; lỗi giữOFF/lựa chọn đã lưu, storage lỗi trả lựa chọn trước. AutoOFF chỉ lưu preference, khôngtransfer. Không OAuth/đổi owner/guard bypass.

DIRTY gom30giây, tối đa120giây từ edit đầu; sau upload tự động có minimum gap120giây để giảm số gói mới; sequence giữ edit trong lượt để lên lượt tiếp. FOREGROUND từ Dashboard/Documents visible+focused kiểm trên mở/quay lại và heartbeat30s. Scheduler rate-limit bền theo lastAttemptAt/completedAt30s, chỉ accelerate clean scheduled; không dirty/retry/pause/initial enable hoặc thêm consent. Alarm periodic2phút nền/dự phòng missed wake. One-shot theo deadline bền vững; mọi worker load/startup dựng lại missing alarms, không mở network ngay.701 rút deadline poll sạch cũ còn tối đa2phút; giữ nguyên dirty/retry deadlines. Thời gian thực do browser/sleep quyết định, đóng browser không chạy. Chỉ một flight scheduler và busy gate transport, giữ gate xuyên prepare+run; proposal manual chưa hết hạn được ưu tiên. Auto chỉ bound, requiresConsent=false, RUN confirmed:false, không auto adopt/duyệt originals.

Mạng/rate retry1/2/4/8/16/32/60phút, tối đa60; edit không rút ngắn backoff. Busy đợi60giây. Lỗi access/owner/format/dataset/quota/limit/consent hoặc conflict/blocked pause, xóa alarms; sửa bằng manual rồi off/on để resume. Missing originals không tự biến thành consent. Config/files changes invalidates active guard; fence abort request và checks trước bước tiếp. Tắt/đăng xuất/ngắt kết nối dừng lịch; đã commit giữ nguyên, không whole-run rollback. Không background OAuth hoặc tự xin quyền mới.

692: immutable GET/POST appData, không patch/delete. Envelope4byte big-endian header-length+JSON `{schema:3,packet,files,requires}`+Blob, packet/event schema2. `requires` là contentHash DAG leaves; topo trước receive, missing/cycle failclosed. Đọc envelope1/2 cũ,691 không đọcschema3. Checkpoint `drive-transport-v1` replica meta v1≤256entries theo scope, ghi sau commit/POST; revision-CAS. Skip khi hash/packetId/bytes+version/md5 khớp, ON đòi đủ local binary. Không fingerprint hoặc đổi thì tải+verify. Listing hiện hành quyết định coverage, mất cloud packet thì republish an toàn.

Delta chỉ events/binary mới; hydrate document event/descriptor. Không-change không upload. 700 exchange(packets) capture/receive/apply/export cùng source snapshot/locks; checkpoint sau commit; retry/restart idempotent. ATTACH chỉ Dashboard/Documents/documentId hợp lệ, bound/current, local-only replay; không OAuth/network/upload, lỗi không undo import. Original exact-hash mới attach; repair689 giữ genuine conflicts, không xóa history. [Library](sync-library.md).

UI chọn latest manual/auto result, autoRevision chống stale fetch. Dot theo semantic palette sáng/tối: ok xanh, busy/attention vàng, lỗi đỏ, neutral xám. Không hộp xác nhận sync; Connect/Disconnect/Google OAuth giữ.

## 4. Giới hạn

1000events/8MiB JSON/128MiB originals,64MiB/file; envelope≤138MiB/header≤9MiB,≤256remote packets/512MiB/lượt, request90s. Source snapshot chỉ một lần/lượt Drive, Blob hash WeakMap theo đúng Blob bất biến; thay Blob vẫn hash lại, không cache theo ID/size. Tránh một export lặp khi không hydrate. Vẫn full-history RAM, có thể chạm cap: pause chứ không compaction/cleanup. Gap upload chỉ giảm phát sinh, không giảm số gói đã có. Chưa chunk/full conflict UI/E2EE/account partition/subscription. OFF vẫn tải mixed envelope mới để đọc metadata. PREPARE/RUN list riêng để race-check. Keepalive chỉ trong transfer, không giữ worker chạy liên tục. Giữ backup riêng.

## 5. Xác minh

714: login149+setup214+AuthUI65+schedulerVM130+relayVM39+merge96+position98+library81+family95+Drive223+diagnostic158+refresh82+authlog48+mobile38=1516PASS0FAIL/errors[]. Login handler thật/syntheticOAuth, heldRUN cho cảhaiON, reloginoverrideOFF, status/reconnect/reload giữOFF, actualscopedconsent/exactoriginal+notes, network/storage/review/logout/account guards và originals storage events. Syntax4app+3QA PASS. Không nghiệm thu native/Google/MV3/ảnh.713 user đã xác nhận readingposition «ok rồi»; regression giữ nguyên latest-reading/history/note/OCR.

712: ngay sau exchange/identityguard, optional `LHN_ERROR_LOGGER.summarizeReview(all)` tạo `diagnostic.review`, try/catch không ảnhhưởng sync. `status` needs-review/waiting-originals/clean độc lập `outcome` transport; counts conflicts/blocked/waiting/distinctItems/overlap,≤20items vàomitted. Map rawentitykey chỉRAMcụcbộ để ghép cùngconflict/block/waiting thành itemordinal1..n; ordinal reset mỗilượt, khôngdùng resolve hoặc correlategiữacáclượt. Samples kind/mergeReason/blockReason/fields fixedallowlists, heads/variants counts/hasBase bool; khôngrecord/candidatevalues/key/name/email/hash/URL/token. Unknown enums→other, fieldpathđộngbỏ; append/export safeReview lọclại. Capturekểcả khônggóimới vì exchangevẫnchạy; sharedmanual/auto, không thêmDB/network hoặc đổiresponse/merge/scheduler/UI. Loguser711 thiếu review nên không suy đoán mụcconflict từđó.

Giới thiệu→Xuất log format2/appVersion/ring200, không clear. Drive PREPARE/RUN stage/reason/outcome/HTTP/counters/timing, thêm boolean automatic698; scheduler preflight lỗi cũng log an toàn. Không token/email/ID/hash/content/URL/stack. Sanitizer kép; logger lỗi không đổi outcome.693 owner-mismatch và694 query filter giữ tại history.

QA: production modules/IDB/WebLocks hai HTTPpeers+mockOAuth/REST/relay/alarms, schedulerVM; Dashboard1512/390 sáng-tối en/vi/ko.707 simulated51/102phút và access-recovery/fences. User manual694/auto698/UI699 cơ bản xác nhận. Chưa native unpacked/Google>50phút/MV3/Firefox/ảnh/crop4×, active/sleep timing; mocks không thay nghiệm thu thật.

### Kiểm quyền khi pause730
Auto đã enabled nhưng pause vì usageSyncData/usageSyncOriginals/usageSignIn chỉ retryeligibility theo foreground sau cooldown5phút `rightsCheckAt` trong STATE hiệncó, không alarm mới. Giữ generation/configfence và OFF. Đây chỉ giảm retry khi đang bị chặn; actual transfer vẫn fresh server rights tại các boundary cũ, không đổi lịch sync dữliệu/tokens/DriveRPC.

### Reconcile theo snapshot731
Accountsnapshot đãverified ở worker gọi applyPlan trước trảbadge: Free thật sự lưuAutoOFF và originalsOFF/clearalarms; Pro lưuoriginalsOFF, giữdataAutoONnếuđãbật, nếupauseusageSyncOriginals thì tựscheduledataonly. Generation fence ngăn flight/completioncũ bật lại. Upgrade không khôi phục ON cũ; explicituserenable/login được phép vẫn đi guards/setEnabled/setup cũ. UIkhôngcòn exceptionProđượctắtoriginalsON, luônOFF/disabledtheogói và không hỏi usertắt. Không xóa consent/connection/notes/originals/packets; không chạmconfig của accountkhác hay clearsettings khi accountRPCfailed. Đây vẫn clientenforcement trên Driveuser, không phảiDRM.
