# Core — Hướng dẫn kỹ thuật

> Source code là nguồn sự thật.

## 1. Mục đích và phạm vi

Core cung cấp polyfill, defaults/config, settings, messaging, ngôn ngữ, cache, shortcut, diagnostics và các helper dữ liệu/sync thuần. Không sở hữu giao diện hoặc tự khởi động transport.

## 2. File chính và điểm vào

| File | Điểm vào/symbol | Vai trò |
|---|---|---|
| `js/core/browser-polyfill.js` | `browser` | API WebExtension tương thích. |
| `js/core/defaults.js`, `config.js` | `LHN_DEFAULTS`, `LHN_CONFIG` | Defaults, storage/database keys, limits. |
| `js/core/settings.js` | `LHN_SETTINGS` | Resolve/get/save/subscribe thiết lập. |
| `js/core/messaging.js`, `local-data.js` | `LHN_MESSAGING`, `LHN_LOCAL_DATA` | Runtime wrapper và explicit learning-data client; [owner](storage-data.md). |
| `js/core/languages.js` | `LHN_LANGUAGES` | UI labels en/vi/ko và fallback. |
| `js/core/local-outbox.js` | `KeepitLocalOutbox` | Atomic pending/revision/offer/ACK, dirty wake sau commit698; [contract](local-outbox.md). |
| `js/core/sync-payload.js`, `core-engine.js`, `wasm/` | `KeepitSyncPayload`, `KeepitCoreEngine` | Portable allowlist/canonical/hash680, exact incoming validate681; [batch](../sync-batch.md). Engine định tuyến payload/merge sang lõi Rust (WASM) với JS dự phòng. |
| `js/core/sync-merge.js`, `sync-native.js` | `KeepitSyncMerge.evaluator`, `KeepitSyncNative` | Common-base/conflict và native mappings/owned Trash marker683; [library](../sync-library.md), không clock winner/IO. |
| `js/core/cache.js` | `LHN_CACHE` | Dịch, transcript/cue và TTS cache. |
| `js/core/shortcuts.js`, `error-logger.js` | `LHN_SHORTCUTS`, `LHN_ERROR_LOGGER` | Phím; diagnostics append/exportData/summarizeReview, cùng sanitizer; `core.engine` (lệch/lỗi lõi Rust) và `exportData().coreEngine` (đếm + jsMs/rustMs) chỉ giữ tên hàm/số/mã lỗi. |

## 3. Luồng chính

1. Mỗi context nạp polyfill và helper cần dùng qua manifest/importScripts/HTML. Defaults trước config/settings/consumer.
2. Settings ghép default, giá trị lưu và override theo context; không thêm default thứ hai tại feature module.
3. Feature gọi API chung; xuyên context dùng messaging contract hiện có. Local-data gửi explicit request, không monkeypatch storage/settings.
4. Background dùng cache cho dịch/TTS/transcript/Web Study; language owner resolve labels/fallback.
5. Source writers dùng outbox trong transaction nguồn. Batch dùng payload projection/hash; inbox riêng dùng exact validate và merge evaluator sau khi xác minh ancestry/base.

698: outbox chỉ phát wake không payload sau transaction complete (abort không wake); scheduler fail không ảnh hưởng source commit, lịch5phút dự phòng. Diagnostic thêm boolean automatic cho manual/auto, không thêm ID/token.

Diagnostics693/712: Drive PREPARE/RUN ghi ring200 `lhnDiagnosticErrorLogV1`. Logger `summarizeReview(all)` tạo counts/status/overlap/≤20samples/omitted; itemordinal tạm mỗilượt, kind/reason/fieldnames enums/heads-variantscounts/hasBasebool. Không thaymerge/readDB/network. `append` và `exportData` cùngsanitize, flushqueue/format2/appVersion/no-clear. Giới thiệu→Xuấtlog giữ DOM/tênJSON. Khôngtoken/email/ID/hash/record/content/filename/URL/stack; unknownreason→other, dynamicfieldsbỏ. Storage/summary lỗi khôngđổisync. Contract [Drive](../drive-sync.md).

709 `auth.google`: enum/boolean/status-only sanitizer (710 thêm stage`tab`); publicID32[a-p]→derivedexpectedRedirect. KhôngrawURL/query/hash/email/token/code/PKCE/body/stack. Fire-and-forget, ring200/format2/no-clear; chỉownedlogin-tab/topframe. [Chẩn đoán Edge](../google-auth-test.md).

## 4. Hợp đồng và quy tắc cần giữ

- `KeepitCoreEngine` (chỉ background): chế độ `storage.local.keepitCoreEngine` = `shadow` (mặc định: chạy cả hai, trả kết quả JS, ghi lệch vào `keepitCoreEngineReport` chỉ gồm tên hàm/mã lỗi) · `rust` (trả Rust; lỗi WASM không phải lỗi miền → về JS vĩnh viễn trong phiên) · `js`. JS `sync-payload`/`sync-merge` vẫn là chuẩn; chỉ gọi cấp ngoài cùng được định tuyến. `js/core/wasm/*` là file sinh từ `Keepit-Rust/scripts/sync-extension.sh`, không sửa tay; kiểm bằng `Keepit-Rust/tests/diff/run-all.sh`.
- Giữ defaults là nguồn duy nhất. `LHN_DEFAULTS.youtube` khác settings popup/video. Ask AI `chatGPTAutoSend:false`; prompt summary/ask và localized EN/VI/KO thuộc `chatGPTPrompts`/`LHN_CHATGPT_PROMPTS`, không thay custom prompt của user.
- Config storage/database keys và thứ tự nạp là contract; đổi phải kiểm manifest, importScripts, HTML entry, migration và mọi consumer. Polyfill không bảo đảm mọi browser/context giống nhau.
- Outbox nạp trước annotations/Documents; annotations2/Documents6/storage1 giữ source+marker atomic từng DB. Seed không rewrite source; saga liên DB không thành transaction chung. Offer/ACK exact revision/hash/scope, tombstone còn lại; không tự upload.
- Incoming validate681 chỉ chấp nhận canonical JSON/plain objects qua allowlist, unknown/nested fields và document file descriptor sai bị từ chối. Project680 vẫn bỏ field ngoài source schema. Hash toàn vẹn không phải authentication; URL privacy filter không là chứng minh bảo mật toàn diện.
- Merge evaluator giữ common-base/atomicmaps/conflicts vàhashsemantics. Helper713 riêng chọnmaxopened cho document at-only/sharedbase activeSHA/verifiedBlob; library ghiresolveexactHeads, giữnguyênhistory. Clockthiếu/tie-khácpage vẫnconflict; khôngtimestampwinner cho note/OCR/lifecycle. [Contract](../sync-library.md).
- Web cue cache khóa URL+content fingerprint, TTL7ngày/LRU riêng; đổi splitting phải tăng schema key. Giữ migration/cache tương thích; không nhầm cache với dữ liệu học cần sync.
- Nhãn chỉ trong languages.js đủ en/vi/ko: `bar_`, `ov_`, `off_`; OCR tái dùng `bar_ocr` và controller tooltip. Documents suggestions/bulb dùng docs_suggestions/docs_suggestionsOpen; file hint tái dùng Office/image keys. Không tạo bảng dịch riêng.

## 5. Kiểm tra và xác minh

Static: node --check file sửa, parse manifest, so script order/load references. Kiểm settings thiếu/lưu/override/onChanged, messaging sender/receiver, cache hit/miss/expiry/migration và language fallback.

681 chạy production payload/merge trong HTTP harness với real IDB/WebLocks qua inbox; regression batch/source writers chạy riêng. Kết quả tại PROJECT/release-validation. Lịch sử default-off/custom prompts/cache tests giữ trong changelog. Chưa native MV3/Firefox/quota/latency/ảnh1512/390/crop4×/hai thiết bị/Drive; không dùng HTTP/mock thay nghiệm thu native.
