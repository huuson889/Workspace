# Tài liệu kỹ thuật nội bộ

> Các trang này giúp định hướng khi đọc source; code là nguồn sự thật. Chỉ mở trang liên quan tới yêu cầu.

| Tài liệu | Phạm vi | Đọc khi |
|---|---|---|
| [Quy tắc code](code-rules.md) | Tìm file, cây thư mục, nhãn i18n, màu theme, cấm khối vá `/* v3.5.xxx */`/`legacy`, cách tách file | Thêm/sửa file, nhãn, màu, hoặc tách file. |
| [Nguyên tắc giao diện](ui-layout.md) | Bố cục dọc/ngang, chạm/chuột, dồn nút vào ☰, kiểu menu/popup cho mọi module | Sửa giao diện, bố cục, responsive, thanh Keepit, menu/sheet, popup dịch/từ điển, Overlay, Reader hoặc Dashboard. |
| [Ask AI](modules/ask-ai.md) | AI panel ChatGPT/Gemini/Claude: providers, panel, script trong trang AI, background service | Sửa AI panel, chọn provider, route/mapping, prompt/Send hoặc Alt+X/Hỏi AI. |
| [Background](modules/background.md) | Service worker, runtime router, IndexedDB annotations, account catalog/gifts, TTS | Sửa router message, annotation storage, usage hoặc TTS. |
| [Content](modules/content.md) | Tương tác trang: highlight, note, Sidebar/read-failure715, selection, sync refresh/restore | Sửa luồng website, DOM observer, sidebar trang hoặc annotation UI. |
| [Drive sync](drive-sync.md) | Drive714: successful-login Auto+originals setup; bounded review/conflict diagnostics; offline-consent/refresh/access recovery; originals drain/setup/resume, toggle tức thì, không hỏi lại; foreground30s/background2min, owner/delta/consent | Sửa Connect/Sync now/account check/transport. |
| [Nhận vào thư viện](sync-library.md) | receiveMany692 batch/checkpoint forwarding; source-lock715 final export, latest-reading713/causal repair Word-import, waiting/exact-import/thumbnail, family saga/DB6; caller Drive riêng | Sửa mapping/receive/retry/anti-echo giữa replica và kho nguồn. |
| [Nhận gói/merge thử nghiệm](sync-inbox.md) | Replica IDB/ledger692 durable, causal conflict/recovery; deferred binary opt-in, không live apply | Sửa incoming schema/merge/history/retry trong hai kho giả lập. |
| [Portable batch/ACK](sync-batch.md) | Allowlisted source snapshots, binary dependencies, durable offer/hash và ACKrevision680; không transport | Sửa serializer/source snapshot/receipt hoặc nối transport tương lai. |
| [Account/dataset fence](sync-scope.md) | Identity/proposal/context679+target dataset687; consent ở Drive | Sửa Auth identity, adoption consent hoặc guard tác vụ sync tương lai. |
| [Storage learning owner](modules/storage-data.md) | Intent/replay và pending index storage.local678; loại settings | Sửa học/yêu thích, writer Dashboard/Overlay/import/Trash hoặc recovery. |
| [Local outbox](modules/local-outbox.md) | Chỉ mục pending/revision/tombstone IndexedDB677; chưa sync | Sửa transaction annotations/Documents/OCR hoặc chuẩn bị adapters. |
| [Core](modules/core.md) | Defaults, config, settings, messaging, languages, cache | Sửa nền tảng dùng chung hoặc thứ tự nạp. |
| [Tài liệu cục bộ](documents.md) | PDF/Office/ảnh, IndexedDB, OCR responsive, lỗi724 cùng host Login, công cụ Dịch/TTS/POS/AI | Sửa import, viewer v13, lưu tệp, notes hoặc vòng đời công cụ Tài liệu. |
| [Dashboard](modules/dashboard.md) | Overview, Dictation, Highlights & Notes, Tài liệu, flashcards/settings, avatar direct-detail711/Account entry718 chờ phiên/logout723 đóng ngay; runtime auth và iframe bridge676 | Sửa `pages/dashboard.html`, LR bridge hoặc chức năng Dashboard. |
| [Overlay](modules/overlay.md) | Overlay Video/Web, tab Xem · Nói · Chép · Rạp, chấm điểm và lưu tiến độ Study (gộp `dictation.md` ở v3.5.199) | Sửa overlay, nguồn Video/Web, Nói/Chép, chấm điểm, tiến độ hoặc chế độ hiển thị. |
| [Popup](modules/popup.md) | Popup settings và website controls | Sửa popup, shortcut/settings controls hoặc mở Dashboard. |
| [Reader](modules/reader.md) | Bilingual Reader và TTS | Sửa dịch trên trang, đọc liên tục, voice hoặc audio fallback. |
| [Shared](modules/shared.md) | Custom font, icons, search (index + ranking/highlight), sheet, favicon cache, thumbnails | Sửa helper dùng chung giữa Content/Dashboard/Popup. |
| [Translate](modules/translate.md) | Translation, dictionary, study translation | Sửa provider, cache hoặc từ điển. |
| [Word class](modules/word-class.md) | Loại từ trên trang: mô hình POS trên máy (Transformers.js), ☰ Loại từ / Loại từ đoạn, Alt+G / Alt+J, Cài đặt → Loại từ | Sửa nhãn loại từ, mô hình, tải/xóa mô hình hoặc cách bọc từ. |
| [Video](modules/video.md) | YouTube caption source, transcript, cache và timing | Sửa track selection, caption parsing, transcript cache hoặc cue/playback sync. |
| [Nhật ký cũ](changelog/v3.5.md) | Lịch sử thay đổi đã chuyển khỏi `PROJECT.md`: [v3.5.x](changelog/v3.5.md), [v3.4.x và cũ hơn](changelog/v3.4-va-cu-hon.md) | Chỉ khi cần tra lý do/lịch sử của một version cũ. |
| [Google Auth test](google-auth-test.md) | Account entry718/auth-only; Login714 defaults Auto+originals, AndroidEdge tab710/desktop popup, safe diagnostics, mock/native checklist | Khi thử đăng nhập Google, callback, lưu phiên hoặc đăng xuất. |
| [Supabase](supabase/SUPABASE_SYNC.md) | [Kết nối Drive722 / account-first](supabase/DRIVE_CONNECTION.md): SQL vault service-only + Edge + activation; [refresh707](supabase/DRIVE_REFRESH.md), SQL cloud tương lai riêng | Khi làm đồng bộ cloud. |

## Sửa nhanh: muốn sửa → mở file

Tên file là đường dẫn từ gốc repo. "(nền)" = chạy trong service worker; còn lại chạy trên trang hoặc trang của Keepit.

| Muốn sửa | Mở file |
|---|---|
| Kết nối/đồng bộ Drive thủ công | `js/background/drive-sync.js`, `drive-auto-sync.js`, `js/shared/drive-activity.js`, `js/dashboard/drive-sync.js`, `js/background/auth.js`; [contract](drive-sync.md) |
| Nhận vào kho nguồn, family Trash/Undo và chống echo | `js/background/sync-library.js`, `sync-sources.js`, `js/core/sync-native.js`; [contract](sync-library.md) |
| Nhận gói, conflict và recovery ở replica riêng | `js/background/sync-inbox.js`, `js/core/sync-merge.js`, `js/core/sync-payload.js`; [contract](sync-inbox.md) |
| Gói portable và xác nhận đúng revision | `js/core/sync-payload.js`, `js/background/sync-batch.js`, `js/core/local-outbox.js`; [contract](sync-batch.md) |
| Lõi Rust/WASM cho payload/merge (chế độ js/shadow/rust) | `js/core/core-engine.js`, `js/core/wasm/` (sinh từ `Keepit-Rust/`); [core](modules/core.md) |
| Hàng rào tài khoản/bộ dữ liệu nội bộ | `js/background/sync-scope.js`, `js/background/auth.js`; [contract](sync-scope.md) |
| Đăng nhập Google / Supabase, phiên / đăng xuất | `js/background/auth.js` (nền), `js/dashboard/dashboard.js`; kiểm thử ở [Google Auth](google-auth-test.md) |
| Thanh Keepit, ☰, cuộn ẩn/hiện, nút lên đầu trang | `js/content/keepit-bar.js`; giao diện (CSS) ở `js/content/keepit-bar-css.js` |
| Vuốt thanh lùi/tới, sang tab trái/phải | `js/content/keepit-bar.js` → `SWITCH_TAB` trong `js/background/background.js` (nền) |
| Cử chỉ trên trang: vuốt trái dịch đoạn, chạm 2 ngón dịch trang | `js/content/keepit-bar.js` |
| Dịch đoạn, chọn chữ, popup dịch, full dict | `js/content/content.js`, `js/translate/dictionary.js` |
| Gọi dịch vụ dịch, cache bản dịch | `js/translate/translate.js` (nền) |
| Icon tròn / thanh công cụ khi chọn chữ | `js/shared/selection-toolbar.js` + `css/shared/selection-toolbar.css` |
| Tô sáng, ghi chú, Sidebar trang | `js/content/web-highlighter.js`, `note-composer.js`, `sidebar.js` + `css/content/notes.css`; lưu ở `js/background/annotations.js` (nền) |
| Trang tối (làm tối trang web khi Chủ đề tối) | `js/content/page-dark.js`; ô ☰ trong `js/content/keepit-bar.js`; lưu `lhnPageDark` |
| Cỡ chữ trang (☰ → Giao diện) | trang con `zoom` trong `js/content/keepit-bar.js`; `PAGE_ZOOM_*` trong `js/background/background.js` (`tabs.setZoom`) |
| Sheet kéo xuống để đóng (mọi sheet) | `js/shared/sheet-kit.js` |
| Tìm kiếm, lọc danh sách, tô chỗ khớp | `js/shared/search.js` |
| Reader song ngữ (thanh, giọng, tốc độ) | `js/reader/bilingual-reader.js`; CSS ở `js/reader/reader-css.js`; giọng/âm thanh ở `js/reader/tts-engine.js` |
| Overlay: giao diện Xem · Nói · Chép · Rạp | `js/overlay/ui/overlay-ui.js` + `overlay-css.js` |
| Overlay: mở/đóng, phím tắt, phát/tua, xuất file | `js/overlay/overlay-controller.js` |
| Overlay: phụ đề video / bài viết web | `js/overlay/source/video.js` / `js/overlay/source/web.js` |
| Overlay: chấm điểm, luật giải câu | `js/overlay/study/` |
| Overlay: cài đặt, chế độ phụ đề/xem, hàng đợi dịch phụ đề, yêu thích | `js/overlay/overlay-engine.js` |
| AI panel / mobile sheet dùng chung | `js/ask-ai/` (`service.js`, `providers.js`, `prompt-format.js` chạy nền; `toolbar.js`, `panel/`, `page/`) |
| Trang chủ Keepit / trang offline | `js/home/home-ui.js` + `pages/home.html` + `js/shared/profile-menu.js` (closed-root pointer717) + `css/shared/profile-menu.css` / `js/content/offline-page.js` |
| Icon trang web (Trang chủ + Dashboard) | `js/shared/site-brands.js` (`LHN_SITE_BRANDS`) |
| Công cụ chung cho Tài liệu | `js/dashboard/documents-context.js`; `js/content/content.js`, `sidebar.js`, `note-composer.js`; `js/reader/bilingual-reader.js`; `js/ask-ai/sheet.js` |
| Tài liệu: import/progress hostdialog708 cùng vịtrí Login, dedupe686/Restore685, viewer | `js/dashboard/documents.js`, `documents-store.js`, `documents-renderers.js`, `documents-docx.mjs`, `documents-pptx.mjs`; `pages/documents.html`, `css/dashboard/documents.css`; nối route ở `dashboard.js` |
| Xóa/khôi phục/Undo tài liệu và ghi chú phụ thuộc, replay liên DB | `js/background/document-lifecycle.js`, `js/dashboard/documents-store.js`, `js/background/annotations.js`; [Tài liệu](documents.md) |
| OCR: controller, numeric/list controls và sheet responsive | `js/dashboard/ocr-controller.mjs`, `ocr-controls.mjs`, `documents-sheets.mjs`; `css/dashboard/ocr-demo.css`, `documents-responsive.css`; [hợp đồng](documents.md) |
| Popup PDF tự hiện + toolbar, mở đúng PDF trong Tài liệu | `js/background/background.js`, `pages/pdf-suggestion.html`, `js/popup/pdf-suggestion.js`, `js/popup/popup.js`, `js/dashboard/dashboard.js`, `js/dashboard/documents.js` |
| Dashboard / popup | `js/dashboard/` + `pages/dashboard.html` / `js/popup/popup.js` + `pages/popup.html` |
| Màu kính sáng/tối (thanh, ☰, Reader, sheet overlay khi bật Hiệu ứng nền) | `js/shared/theme-tokens.js` (biến `--kp-…`) |
| Chú thích Loại từ trên web và trong tệp | `js/word-class/legend.js`; lifecycle ở `js/word-class/page.js`, `js/dashboard/documents.js` |
| Nhãn en/vi/ko | `js/core/languages.js` — mọi nhãn ở đây. Khoá: thanh Keepit `bar_<tên>`, overlay `ov_<tên>` (`T('<tên>')` trong `overlay-ui.js`), trang offline `off_<tên>` |
| Cài đặt mặc định, khoá lưu trữ | `js/core/defaults.js`, `js/core/config.js` |
| Thứ tự nạp script | `manifest.json` (`content_scripts`, `background`) |

## Quy ước viết trang module

Đọc mục này trước khi tạo hoặc sửa trang trong `docs/`.

- Mỗi module first-party dưới `js/` (`ask-ai`, `background`, `content`, `core`, `dashboard`, `overlay`, `popup`, `reader`, `shared`, `translate`) có một trang `docs/modules/<slug>.md`; module mới phải thêm trang và thêm dòng vào bảng mục lục ở trên. Không viết tài liệu cho từng file mã nguồn hay cho `vendor/`.
- Trang dùng chung nhiều module đặt ở `docs/<tên>.md` (ví dụ `ui-layout.md`), vẫn phải có trong bảng mục lục. `docs/changelog/`, `docs/supabase/` không theo mẫu trang module và không giới hạn 700 từ.
- Mẫu trang module: một H1 `# <Tên module> — Hướng dẫn kỹ thuật`, rồi đúng 5 H2 theo thứ tự: `1. Mục đích và phạm vi` · `2. File chính và điểm vào` · `3. Luồng chính` · `4. Hợp đồng và quy tắc cần giữ` · `5. Kiểm tra và xác minh`; không thêm H2 khác. Mục tiêu 300–600 từ, tối đa 700 (không thêm chữ để đạt mức tối thiểu; ngắn hơn được nếu module đơn giản).
- Nội dung từng mục: (1) 1–3 câu trách nhiệm và ranh giới; (2) bảng 3–10 dòng `File | Điểm vào/symbol | Vai trò`; (3) 3–8 bước từ điểm vào đến kết quả; (4) 3–10 bullet contract/dữ liệu/invariant/fallback/rủi ro; (5) lệnh static/mock + bước kiểm thử, phân biệt rõ đã chạy với đề xuất.
- Hai bảng ở trên là duy nhất: bảng mục lục 3 cột và bảng `Sửa nhanh` 2 cột — cập nhật cả hai khi thêm, xoá, đổi tên hoặc chuyển file. Chỉ đọc trang liên quan tới yêu cầu.
- Viết tiếng Việt; link Markdown tương đối và symbol trong backticks; không dùng số dòng, không chép code dài, không lặp changelog hay trạng thái của `PROJECT.md`; code là nguồn sự thật khi docs mâu thuẫn.
- Trước khi sửa code chỉ đọc trang module liên quan; cập nhật docs cùng thay đổi nếu đổi ranh giới/điểm vào/luồng/contract/storage/message/invariant/cách kiểm tra; cập nhật bảng mục lục khi thêm/xoá/đổi tên trang.


OCR clean rebuild: xem mục OCR của `docs/documents.md`, `js/dashboard/ocr-controller.mjs`, `ocr-localize.mjs`, `ocr-controls.mjs`, `documents-sheets.mjs`, `css/dashboard/ocr-demo.css`, `documents-responsive.css` và host getter ở `documents.js`.

- [Quyền/hạn mức server và rollout004](supabase/USAGE_ENFORCEMENT.md): activation/rollback, guest/offline, quota UTC, scope/local-client limits, AI scoring chưa triển khai và kiểm thử.
