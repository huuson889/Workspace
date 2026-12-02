# Background — Hướng dẫn kỹ thuật

## 1. Mục đích và phạm vi

Background điều phối runtime messages, annotations, usage, TTS, cache, YouTube, Dashboard và Auth. AI panel thuộc [Ask AI](ask-ai.md). Drive700 dùng transport thủ công và scheduler auto opt-in, nhận theo nhóm tài liệu qua coordinator hiện có.

## 2. File chính và điểm vào

| File | Điểm vào/symbol | Vai trò |
|---|---|---|
| `js/background/background.js`, `manifest.json` | Router/importScripts/background.scripts | Entry Chromium/Firefox, listeners, startup, TTS. |
| `js/background/drive-auto-sync.js`, `drive-sync.js` | `KeepitDriveAuto`, `KeepitDriveSync` | [Alarms/opt-in/batching/backoff và transport dùng chung](../drive-sync.md). |
| `js/background/auth.js` | `LHN_AUTH` | PKCE/session/identity; [vault722 enabled](../supabase/DRIVE_CONNECTION.md) + encrypted grant/CAS/explicit reconnect consent retry, account-first/Drive background; user xác nhận deploy, [refresh707](../supabase/DRIVE_REFRESH.md), [Auth](../google-auth-test.md). |
| `js/background/annotations.js` | `LHN_ANNOTATIONS` | IDB annotations/review/import/export/notify. |
| `js/background/sync-library.js`, `sync-sources.js` | `KeepitSyncLibrary`, `KeepitSyncSources` | Adapter nguồn683; [contract](../sync-library.md), caller là transport Drive. |
| `js/background/sync-inbox.js` | `KeepitSyncInbox.open` | Replica riêng681; [contract](../sync-inbox.md). |
| `js/background/sync-batch.js`, `sync-scope.js` | `KeepitSyncBatch`, `KeepitSyncScope` | [Snapshot/offer/ACK](../sync-batch.md) và [unbound scope/CAS/context](../sync-scope.md). |
| `js/background/storage-data.js` | `LHN_STORAGE_DATA` | Intent/replay học/yêu thích; [contract](storage-data.md). |
| `js/background/document-lifecycle.js`, `js/dashboard/documents-store.js` | Lifecycle coordinator | Cross-DB saga local/incoming683, DB6 protocol fence; [library](../sync-library.md). |
| `js/background/entitlements.js` | `LHN_ENTITLEMENTS.create` | Policy readiness, sync rights, frame/session-fenced local holds and online proxy. [Deployment](../supabase/USAGE_ENFORCEMENT.md). |
| `js/background/usage-limits.js` | `LHN_USAGE_LIMITS.create` | Account RPC catalog/cache/session fences/explicit gift claim; no usage enforcement. |
| `js/ask-ai/service.js` | `handleAskAIMessage` | AI message dispatch. |

## 3. Luồng chính

1. Chromium importScripts và Firefox background.scripts nạp cùng thứ tự; outbox trước annotations/Documents/storage, Auth trước scope, payload/batch trước merge/inbox. Listeners đăng ký đồng bộ.
2. Installed/startup dọn AI request hết hạn, cấu hình DNR/context menu/usage; storage/lifecycle recovery theo owner. Inbox/library không tự mở DB/chạy job.
3. Router giữ vị trí Auth/AI; AI dispatch không await trước user gesture. Annotation thay đổi phát `ANNOTATIONS_CHANGED`.
4. TTS trả base64 vì Chrome message không hỗ trợ ArrayBuffer; Chromium DNR9001 đặt Referer Google TTS.
5. Sync prepare/ACK và isolated receive chỉ được gọi rõ ràng qua API; chưa runtime route/scheduler/caller production hoặc upload; library API682 có live apply khi gọi rõ ràng.

## 4. Hợp đồng và quy tắc cần giữ

- Catalog725: `USAGE_STATUS`/`ACCOUNT_REFRESH` chỉ Home/Dashboard cùng extension; `ACCOUNT_CLAIM_GIFT` chỉ Dashboard. Auth giữ bearer trong credential IDB, fixed RPC `keepit_v1_account` và `keepit_v1_claim_gift`, POST omit/no-store/no-redirect/15s, mapping lỗi có allowlist. Không mở RPC tùy ý hay truyền credentials ra UI.
- `usage-limits` đọc 10 quota, sync flags, source/expiry/pending gift và block từ SQL001–003 hiện có. Kiểm schema/server-relative expiry; cache chỉ RAM30s và phân account/session epoch. Logout/switch/late reply không phục hồi quyền cũ. Unknown khi lỗi, không suy thành Free cho signed-in. Consume translate/googleTts vẫn cho phép và trả `quotaEnforced:false`; local key prototype không còn cấp quyền. Không sửa sync gating, toggle/defaults hay usage server.

- Lifecycle sender exact bundled Dashboard/Documents + extensionID, không content. Shared WebLock/transaction pending guard; journal prepare→annotations→finish/replay, không atomic xuyên DB. Child ownership marker riêng; chặn sửa/restore/purge child dưới parenttrash. Undo TTL6s, timer best-effort+lazy cleanup. Thiếu WebLocks thì cross-DB fail closed.
- Outbox source+marker cùng transaction từng DB, không copy payload. Storage owner allowlisted học/yêu thích, sender đúng Dashboard/content topframeHTTP(S); durable intent/source/catalog/completion, divergent candidates giữ lại. Settings không journal. Xem contracts thay vì coi pending là đã sync.
- Auth722: `/user` confirmed Google identity/email/sub→session+private drivePending atomic→profile success/close; không đợi Drive. Candidate credential riêng bền qua worker restart; driveAccess dùng shared prepare flight, xác minh qua Edge720, replace short access hoặc persist reason (network60s, terminal needs user). Guard account epoch/drive stamp trước/sau await/save; logout clear3records nhưng giữ remote grant, Disconnect clear+stop/tombstone/revoke. Ordinary login không mở consent sau success; explicit reconnect giữ một retry428 cùng account. No secrets/messages/local settings. Optional Google photo từ verified metadata, HTTPS exact lh3 host, no cookies/referrer/redirect, timeout5s/128KiB/MIME+signature; guarded session-only avatar data write không rotate identity epoch, không chặn Drive. Public PROFILE_VIEW name/username only.
- Auth popup/callback/PKCE routes giữ691/710. Account success vẫn cần verified Auth+durable session, không provisional/unverified identity. Drive error chỉ Sync và không xóa verified account. Auth refresh/write rotate epoch/block identity; Drive-only/image writes dùng queue không làm account mất hiệu lực. LocalIdentity chờ queue captured và kiểm epoch/block/expiry (không reject chỉ vì Drive write nối queue). Backend unchanged, không redeploy. 714 setup chờ readiness riêng, passive status không force defaults.
- Popup mở about:blank trước crypto/network, căn giữa sender-window hoặc last-focused, giữ tọa độ âm/thu nhỏ dưới520×680; lookup lỗi dùng browser placement. Owned callback chuyển bundled auth-completing display-only trước verify; sau verified DB/profile tự đóng Google window, không ACKticket/fallback. Duplicate join flight; close/timeout5phút/logout hủy;20s presence check không phục hồi verifier sau worker crash.
- Scope không partition/ẩn/đổi chủ live data. Library683 nhóm parent/children, conflict fence toàn nhóm; journal prepare→annotation CAS/replay→finish dùng coordinator cũ, chấp nhận Trash/Restore/causal Undo, invalidates token cũ khi thay state. Chưa auth-source transaction; alias/legacy thiếu dependency vẫn block. Hash không sender authentication; settings local.
- Không đọc body/title/clipboard/credentials website hoặc mở rộng DNR. Arena disabledWebsites seed một lần, không thêm lại sau user xóa. OPEN_HOME dùng tabs.update about:home/chrome:newtab, không lưu dữ liệu.

## 5. Kiểm tra và xác minh

681: production-module HTTP tests với real IDB/WebLocks/replica/iframe/reload, API/auth/storage mocks; kết quả tại PROJECT/release-validation. Hồi quy batch/scope/storage/outbox/lifecycle/viewer chạy riêng.

Lịch sử Auth665–673 VM/mock và router11listeners nằm PROJECT/changelog, không là native acceptance. Chưa native Google/MV3 termination/Firefox/quota/latency/ảnh1512/390/crop4×/Drive. Cần QA unpacked cho login/callback/OS placement/restart, highlight/TTS/Dashboard/AI; không dùng HTTP/mock chứng minh UI hoặc tốc độ thật.

### Chính sách thực thi727
- `KeepitEntitlements` là tầng quyền riêng với catalog reader: policy anonymous chỉ chứa readiness, dữ liệu riêng vẫn authenticated. MissingRPC PGRST202/inactive giữ rollout cũ, network/invalid không suy thành inactive. Active yêu cầu verified login/quota từ server, không local allowance.
- Manual/auto Drive kiểm quyền trước prepare/run/download/merge/upload, giữ config và dữ liệu; foreground có thể resume một config đã enabled bị pause do gói sau khi quyền hợp lệ lại, không bật OFF. `USAGE_CONSUME` chỉ là compatibility cũ, các entrypoint mới không dựa vào allowed của nó.
- Dịch/TTS online qua fixed Edge proxy, Edge đo/chốt qua service-only SQL; local OCR/PDF/lesson reserve/settle ràng session+sender. AI scoring chưa có endpoint, không trừ nhầm HỏiAI/speech recognition. Rollout SQL004 mặc định tắt; cần deployment mới, không sửa2EdgeDrive.

### Chi phí metadata730
- Account catalog cacheRAM5phút dùng chung worker, singleflight account/session, cắt TTL tại entitlementexpiry theo clockserver tương đối; passivefailure backoff60s không giữ paidrights giả. ManualRefresh/claim bypass cache; không persist credential/cache ra storage.local.
- Policypublic cacheRAM5phút/singleflight; `rights(false)` là UI cached, `sync` luôn `rights(true)`/accountfresh online ở các biên transport cũ. OCR/PDF/lesson reserve và onlineproxy vẫn RPC thật mỗi yêu cầu; cachedinactive phải kiểm policy mới trước bypass rollout. Không dùng cachebadge quyết định chi phí.
- Auto pause do quyền lưu rightsCheckAt vào STATE hiệncó, tối đa1eligibility/5phút trênforeground, sống qua workerrestart; không thêmalarms/push/Realtime hay bật preferenceOFF.

### Áp dụng gói731
`KeepitAccount.status` chỉ sau parse snapshot hợp lệ → await `KeepitDriveAuto.applyPlan(rights,isIdentityCurrent)` → kiểm identity lại → publishcache/badge. `applyPlan` tắt thật keepitDriveIncludeFiles nếu khôngđược, Free đặt configAutoOFF/stateOFF và clearalarms; genfence hủyflight cũ. Pro dataAutoON pause chỉ vì originals thì rescheduledataonly. Không bật lạiOFF khiupgrade. Không đợi scheduler serialqueue vì statusfresh có thể được gọi ngay trong eligibility đang giữqueue; dùng restrictivewrites+identity/accountguard. Snapshotforeign/malformed/unavailable không mutate config.
`auth.js` map usage_rate_limit→nhãn3ngônngữ. Policy/quota vẫn server-authoritative, displaycache730 không cấp quyền; SQL005/Edgeupdateseparate.

Khi verifiedentitlement thayđổi (kểcả freshcheck do actualSync), worker phát `KEEPIT_PLAN_CHANGED` accountIdonly sau persist/cache, không awaitlistener. Dashboard/Home chỉ nhận ownsender/backgroundURL rồi rereadcache; Dashboard đối chiếu accountId, samepageflight coalesce. Không gửi quyền qua event làm authority, không tăng poll/serverRealtime; unchangedfreshsnapshot không phát lại. Không đợi event khi publish để tránh vòng accountflight→UIflight.
