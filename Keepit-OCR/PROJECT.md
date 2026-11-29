# Keepit - Hồ sơ dự án

## 1. Trạng thái hiện tại
- **Nguồn nháp 3.5.661, chưa phát hành; bản GitHub đã phát hành vẫn3.5.660.** Settings dùng nền tĩnh RAM, bitmap1/4 viewport/tối đa640×480; làm mờ xấp xỉ24px+saturate1.6 một lần, không backdrop sống ở nền chính/ô tìm khi cuộn. Chụp không khả dụng/quá350ms thì nền popup gần đục; resize/theme/ẩn trang bỏ ảnh, lần mở kế tiếp mới chụp lại.
- Account giữ nguyên UI656 phục hồi660: ảnh/tên/username/email/provider/đăng xuất/vùng xóa. Không thay HTML, vị trí/nút hoặc native form; async open chỉ trì hoãn prepare/show và các entry phụ thuộc tới sau capture, hủy không chạy tiếp Drive/auth.
- Auth/Drive659 vẫn mô phỏng RAM, không OAuth/upload/backup thật; form/eyes/terms giữ nguyên. `ban@example.com` / `keepit123` chỉ là tài khoản thử, không dùng mật khẩu thật. Luồng Drive tùy chọn và bảo vệ savedlocalprofile giữ nguyên.
- QA nháp661: controller/canvas/lifecycle bằng API fixture, A/B cuộn trên Dashboard HTTP và đối chiếu Account/Drive; xem bản ghi661 và báo cáo ngoài source. Chưa kiểm captureVisibleTab/ảnh/CSP trên extension thật; Chrome công cụ không mở được chrome://extensions. Không coi fixture là ảnh chụp thật hoặc FPS phần cứng.
- DOCX658 đã được người dùng xác nhận; các file Documents/Reader/OCR/parser/store và nhãn giữ nguyên. Chưa tạo ZIP661 hoặc đổi main/ZIP660. Deploy key đã được người dùng cấp lại và SSH push dry-run thành công; chỉ lưu nguồn nháp tại `draft/settings-static-glass-3.5.661`, không coi là nghiệm thu/phát hành.

## 2. Việc đang mở / Tiếp theo (sửa đè)
### OCR — chặn nghiệm thu
- Cần người dùng thử bản 3.5.660: sidebar/popup, cuộn OCR và scan/khung trên PDF gây lỗi trong extension thật; HTTP đã đo nhưng chưa có nghiệm thu bằng ảnh/video extension. Cần unpacked thật kiểm CSP/worker/model/permission; Chrome công cụ chặn chrome://extensions.
- Cần PNG extension634 1512/390 sáng/tối, crop 4× và so pixel/trạng thái với demo; mới có DOM/số đo HTTP. Kiểm lại hai lỗi HTTP Documents/OCR trong môi trường extension thật.
- Kiểm profile/thiết bị/tệp thực, PDF xoay/mật khẩu/lớn/hỏng, clipboard, note anchors cũ/mới, dịch/TTS/AI và fidelity Office phức tạp và picker/OS drag extension634; người dùng đã xác nhận632 kéo thả bình thường, không còn coi632 là lỗi chặn. Mẫu ảnh Việt/Hàn tổng hợp đã chạy; Hàn còn lỗi đọc giống demo trên cùng byte PNG.
- Bản test được đóng gói theo xác nhận của người dùng; chỉ nâng trạng thái nghiệm thu sau khi kiểm đủ unpacked/ảnh, không dùng phép đo HTTP thay ảnh/pixel.
### Cần người dùng xác nhận
- 651: thử cuộn Tổng quan lặp lại trên thiết bị thật;652vệtxanhPDFđượcngườidùngkhen/xácnhận,songchưaQAOSclipboard/unpacked.
- ScrollTàiliệu641: thửHome→Documents,resize/cuộnđáy,mở/đóngfile trên extensionthật;HTTPđãcoframeđúnglibrary,chưaunpacked/ảnhpixel. 644thayquyếtđịnhđáy640:Keepitoverlaymọitabkhôngđẩyfooter,cầnuserxácnhậnextensionthật;chưahardware/crop4×.
- Nền638: kiểm tab Tài liệu đồng bộ vùng trên khi đổi tab/theme trên extension thật; HTTP đã đối chiếu màu, chưa ảnhcrop4×.
- Chú thích636: kiểm hover/chạm/kéo, sáng-tối và vị trí trên extension thật; HTTP mới là kiểm UI có fixture, chưa ảnh/crop4×.
- DOCX658 đã được người dùng xác nhận; tiếp tục kiểm font/layout phức tạp, chọn chữ + notes cũ/mới, dịch/TTS/AI trên extension thật; HTTP đã qua nhưng chưa có ảnh/crop4×/CSP/OS drop.
- Home/dashboard: giữ hay tắt popup giới thiệu thanh; Documents 3.5.503: thử lại mở/nhập/bôi đen để đóng lỗi 3.5.483–502; kéo-thả: xác nhận lại 3.5.491+.
### Tiếp theo
- Settings661 nháp: kiểm chụp thật Chrome/Firefox top-level, iframe fallback, ảnh1512/390 sáng/tối/crop4×/màu và độ trễ mở/cuộn thiết bị thật; deploy key đã cấp lại, chỉ lưu nhánh nháp riêng trước khi nghiệm thu. Chưa phát hành snapshot/ZIP.
- Account660/Drive659: thử UI Tài khoản phục hồi656 và luồng đã duyệt trên extension thật; vẫn chỉ RAM mô phỏng. Triển khai thật cần OAuth/ID ổn định, version/merge/tombstone/conflict, tệp gốc tùy chọn, auto60s/5phút và kiểm cài lại/2thiếtbị/Drive thật; xem `docs/pending-notes.md`.
- Speaking vào danh sách Thùng rác sau Dictation; Documents Batch 3 bỏ VIEWPORT/đo cao, thêm OPEN_RESULT và chuyển entry sang dashboard.
### Các việc mở cũ khác
- Kiểm Documents 3.5.597–611, UI 3.5.593, popup 3.5.586 và Dictation thực; giữ toàn bộ điều kiện cũ tại `docs/pending-notes.md`.
- Highlight ẩn/điều hướng ↑↓ chưa triển khai; LICENSE/PRIVACY chưa đủ điều kiện phát hành công khai.
## 3. Ràng buộc & quyết định
- **Áp dụng demo:** chỉ giữ bố cục/luồng đã duyệt. Reader, chọn chữ, Ghi chú, từ điển và Hỏi AI phải dùng module UI/controller/dữ liệu hiện có của app, theo cài đặt chung; không bê các công cụ mô phỏng thành bộ riêng.
- Giữ nguyên UI, layout, văn bản hiện có. Chỉ thêm mới khi được yêu cầu.
- Khi phát hiện tên file/đường dẫn sai hoặc không nhất quán, báo người dùng và nêu rõ phạm vi trước khi sửa; nếu chỉ yêu cầu đổi tên, giữ nguyên logic bên trong.
- Mọi API dùng browser.* (đã có polyfill).
- Chromium dùng `side_panel`/`sidePanel`; Firefox build qua `scripts/build_firefox.py` bỏ các key Chrome-only và dùng `sidebar_action`. Popup và Dashboard giữ entry hiện tại.
- Thư mục nguồn là nguồn duy nhất; Firefox manifest là build output bên ngoài repo; zip do Arena đóng gói vào D:\Keepit.
- AGENTS.md và PROJECT.md nằm trong zip và được commit vào Git. Trước khi nộp store, người dùng tự xóa hai file này khỏi zip.
- Thay đổi lớn nêu rõ trong commit message.
- Khoảng trắng dưới thanh trên Claude (Chromium) là header riêng của Claude; người dùng chọn không xử lý.
- Tuyệt đối không đặt ZIP, test, log, file tạm trong `Keep-it`; test chỉ chạy ngoài repo.

## 4. Cấu trúc và kiến trúc dự án

Settings661 nháp: `settings-ui.js:staticGlass` mở bất đồng bộ qua `SETTINGS_UI.openSettings`; browser.tabs chụp duy nhất own top-level Dashboard đã kiểm current/active/window/URL, token/lifecycle hủy race. Bitmap RAM/Blob URL, blur CPU một lần trên ảnh nhỏ, CSS pseudo không backdrop sống; fallback gần đục, không thêm quyền/router/storage/network. Các entry Backup/auth/Documents chờ kết quả mở. Account660 dùng lại nguyên section/render656; review profile edits chỉ RAM, không đổi storageAPI. Sign-in/Drive659: form gốc + shared `auth-popup.js` → RAM bridge trong `settings-ui.js:drive()`; `dashboard.js` giữ native entry/form/profile presentation; link Drive độc lập identity, generation token hủy việc cũ. Không nối OAuth/backend/storage. Xem `docs/modules/dashboard.md`.

DOCX: `documents-renderers.office()` → parser local `vendor/office/docx-preview-keepit.mjs` + `documents-docx.mjs:createDocxLayout`; secure detached DOM/CSS → measurement/layout → app `.para/.en`. Xem `docs/documents.md` cho lifecycle/guard/limits.

Chú thích Loại từ: `js/word-class/legend.js:LHN_WORD_CLASS_LEGEND.create` dùng chung cho `page.js` và `documents.js`; owner giữ tokens/đóng-mở/settings, component giữ shadow UI/tooltip/drag/storage. Documents thêm bounds dưới vBar và ResizeObserver.

### 4.1. Bản đồ file
```text
Keepit - Test/
├── manifest.json                  # Manifest source cho Chromium
├── scripts/
│   └── build_firefox.py           # Tạo Firefox build, bỏ permission/key Chrome-only (không dùng cho phát hành từ v3.5.136: một ZIP chung)
├── pages/
│   ├── ai-panel.html               # AI panel chung (Chromium side panel + Firefox sidebar): toolbar + provider iframe + lớp phủ đăng nhập
│   ├── dashboard.html             # Giao diện Dashboard (Overview/Dictation/Highlights & Notes, sidebar và ô tìm Settings)
│   ├── highlights-notes.html      # Bản HTML độc lập của giao diện Highlights & Notes
│   ├── dictation-stats-popup.html # Popup thống kê Dictation trong iframe cục bộ
│   └── popup.html                 # Popup toolbar
├── js/
│   ├── core/                      # defaults, browser-polyfill, config, languages, messaging, settings, cache, shortcuts
│   ├── background/                # background.js (entry, router; nạp ask-ai/service.js), annotations, usage-limits
│   ├── ask-ai/                    # AI panel ChatGPT/Gemini/Claude (Grok ẩn)
│   │   ├── providers.js           # Registry + selector/URL theo AI, panelRoute/planPanelNavigation, pickSelectedProvider
│   │   ├── service.js             # Background AI: panel lifecycle, provider, mapping, link, Alt+X, DNR 9002
│   │   ├── prompt-format.js       # Nhãn + URL + prompt formatting (background + trang AI)
│   │   ├── toolbar.js             # Toolbar AI panel: source link, tabs, auto-send
│   │   ├── panel/panel.js         # Panel controller chung (iframe cả hai trình duyệt, Chat mới, lớp phủ đăng nhập)
│   │   └── page/                  # composer.js (editor bridge), send-flow.js (send/link/mapping), chatgpt-link-marker.js, grok-google-auth.js
│   ├── content/                   # Page interaction content scripts
│   │   ├── sidebar.js             # Page sidebar tabs and search tools
│   │   ├── keepit-bar.js          # Thanh Keepit + ☰ mọi thiết bị: cuộn ẩn/hiện, vuốt thanh lùi/tới/sang tab, cử chỉ trang (vuốt trái dịch đoạn, chạm 2 ngón dịch trang), nhấn giữ bôi chữ; nhãn ở languages.js (bar_<tên>)
│   │   ├── keepit-bar-css.js      # CSS thanh + ☰ (LHN_BAR_CSS), màu kính qua var(--kp-…)
│   │   └── note-composer.js       # Note form and record normalization
│   ├── reader/                    # bilingual-reader, reader-css (CSS Reader), TTS engine, reader voice flags
│   ├── translate/                 # translate (chạy nền), dictionary, study translation
│   ├── dashboard/                 # Dashboard routes, settings, account, backup, stats; responsive-nav.js = điều hướng điện thoại/tablet
│   ├── overlay/                   # Shared Video/Web overlay, Study engine/activities and View modes
│   │   ├── overlay-controller.js  # Lifecycle, source/activity routing and bootstrap
│   │   ├── ui/                    # Giao diện overlay (demo v18): overlay-ui.js, overlay-css.js (nhãn: khoá `ov_*` trong languages.js)
│   │   ├── source/                # YouTube captions/timing and Reader cues
│   │   ├── study/                 # study-score, learning-rules, session-index (chấm điểm, luật, chỉ mục cho Dashboard)
│   │   ├── overlay-engine.js      # Cài đặt, chế độ xem/phụ đề, hàng đợi dịch phụ đề, yêu thích (từ view/ cũ, v3.5.195)
│   ├── popup/                     # popup.js (entry)
│   └── shared/                    # theme-tokens (màu kính sáng/tối --kp-…), custom-font, icons, search (LHN_INDEX_SEARCH + LHN_SEARCH), heart-effects (tim Overlay/Từ điển), sheet-kit, selection-toolbar, site-icons, thumbnails
├── css/
│   ├── content/                   # CSS của content script
│   ├── dashboard/                 # CSS Dashboard; `overview.css` cho Overview, `dictation.css` cho route Dictation, `responsive.css` cho điện thoại/tablet (nạp cuối)
│   ├── popup/                     # CSS popup toolbar
│   └── shared/                    # theme tokens, theme và flags
├── assets/
│   ├── icons/                     # Biểu tượng extension
│   ├── images/                    # Ảnh đóng gói (web-thumbnail-lofi.webp, ảnh mặc định thẻ nguồn web; khai trong web_accessible_resources)
│   └── fonts/                     # Font cục bộ
├── vendor/readability/            # Mozilla Readability cho Alt+R/Alt+A
├── licenses/                      # Văn bản giấy phép bên thứ ba
├── docs/
│   ├── INDEX.md                   # Mục lục tài liệu kỹ thuật nội bộ
│   ├── modules/                   # Hướng dẫn cho từng module first-party cấp cao nhất trong js/
│   ├── changelog/                 # Nhật ký cũ (chuyển nguyên văn từ PROJECT.md), chỉ đọc khi cần tra lịch sử
│   └── supabase/                  # SUPABASE_SYNC.md + supabase-schema.sql (cloud chưa nối)
├── DATA-INVENTORY.md, STORE-LISTING.md  # Nội bộ: bảng kê dữ liệu, nội dung cửa hàng (bỏ khỏi ZIP phát hành)
└── AGENTS.md, PROJECT.md, README.md, OPT-ARENA.md, PRIVACY-POLICY.md, THIRD_PARTY_NOTICES.md
```

`manifest.json` ở gốc repo dùng chung Chromium và Firefox (khóa của trình duyệt kia bị bỏ qua; `browser_specific_settings.gecko` giữ id, Firefox ≥147 và `data_collection_permissions`); phát hành một ZIP chung. `scripts/build_firefox.py` vẫn còn nhưng không dùng cho phát hành. Thứ tự script trong manifest và HTML là thứ tự nạp cần giữ.

Có 6 entry `content_scripts`: base `document_start`/`all_frames` nạp browser API/messaging/font; app chính chạy `document_idle` ở top frame; `grok-google-auth.js` chỉ kiểm tra frame `accounts.google.com` cùng ancestor origins; ChatGPT link marker chạy sớm; một entry `document_start` trên host ChatGPT/Gemini/Claude nạp `providers.js`, `prompt-format.js`, `toolbar.js`, `page/composer.js` (editor bridge); một entry `document_idle` nạp `page/send-flow.js` (pipeline Send/link/mapping chung: chèn URL lúc Send, chỉ submit khi Keepit auto-send được opt-in, báo mapping sau confirmed send). Firefox panel toolbar chỉ hiện khi marker hợp lệ và sidebar đang mở. Generic fill không tự submit và không lưu/restore composer draft.

### Tài liệu cục bộ

- `pages/documents.html`/`documents.css` chỉ giữ thư viện và original-file surfaces; không còn `#player`, `#sel`, `#dict`, Notes/AI pane riêng.
- Danh sách bố cục và zoom viewer dùng `LHN_ICONS.createFlowSelect` trên select gốc, menu tự giới hạn theo vùng hiển thị và rộng theo nội dung; iframe Dashboard cho phép viewer toàn màn hình; phím mũi tên trong điều khiển không kích hoạt phím tắt đọc. Cài đặt Tài liệu ở dashboard và viewer đồng bộ qua `lhnDocumentsFlow`/`lhnDocumentsPager`/`lhnDocumentsCompactTop`; viewer giữ grid trang gốc riêng với chế độ Đọc. Viewer gửi ngữ cảnh một trang khi mở cài đặt, không đổi giá trị flow đã lưu; icon Cài đặt dùng `LHN_ICONS`.
- `documents.js` + `documents-context.js` cung cấp source identity/blocks/page anchors/layout cho `content.js` và `bilingual-reader.js` gốc; adapter lấy queue block theo target double-click, đặt speaker trên overlay không scale theo cuối paragraph và ánh xạ hover PDF spans về icon tương ứng. Web không có host phải giữ đường cũ; Source URL chỉ owned Dashboard document UUID.
- Blob/metadata/progress ở `keepit-documents`. Notes/Flashcards mới ở annotations chung; legacy v314 migration giữ nội dung/ngày/anchor, idempotent và không tái tạo note đã xóa. JSON backup có Notes nhưng không blob; import rewrite đúng owned extension origin.
- `LHN_SELECTION_TOOLBAR.installTouchSelectionBridge` là bridge touch duy nhất. `LHN_SIDEBAR.attachTouchSheet` dùng chung setup grow/scroll/drag. `js/ask-ai/sheet.js` là AI sheet đã chuyển nguyên component từ web bar, dùng cho web và Documents; parent Dashboard chuyển message top-frame cho source active.
- `LHN_READER_API` chỉ facade của Reader gốc: không queue/UI khác; host cung cấp chữ tệp/chuyển trang/vị trí native card, pager nhường khi bar mở. AI dùng native panel/sheet và Send policy hiện có, không upload/read toàn bộ file tự động.
- Floating selection anchor: Documents context.selectionRects(range) optional cung cấp glyph-only rects cho Original PDF; content positionTranslateIcon dùng hook hoặc raw Range fallback, không sửa selection source.
- Thumbnail: renderer thumbnail(page,bounds) raster PDF/text Office theo backing resolution; library mặc định960×1320, ảnh không upscale. documents.js quản lý lazy cache-version2/queue upgrade và rail theo DPR/resize/scroll, không schema migration.
- Gợi ý theo tệp/trang: OCR controller gộp officeHint/imageHint vào notice/bulb chung, không còn vBanner strip trong viewer. Body OCR chỉ hiện khi needsOcr; CTA Office là Thu gọn, CTA ảnh/PDF thiếu chữ là Nhận dạng chữ; hint/reset có gate selectedFile đúng ID.
- Nhãn loại tệp Documents dùng `fileLabel(type)` → `LHN_ICONS.render(file-kind-*)`; bốn glyph option3 demo v5 dùng chung cho thư viện/viewer/import, token màu scoped trong documents.css. Viewer gọi `fileLabel(type,true)` chỉ hiện icon với aria-label/title; supported types giữ pills chữ622.
- Trash `dashboard-trash.js` dùng chung `file-kind-pdf/docx/pptx/image`; `file-kind-web/note/dictation/speak` là SVG B từ demo v1. `trash.css` giữ ô34px và icon22px, màu scoped; note lấy `kind` thay vì annotation `type`. Không thêm Speaking store hoặc thay luồng khôi phục/xoá.
- Documents main sheet đặt Dịch/Đọc to ở footer cố định cạnh Cài đặt qua `LHN_DOCUMENTS_MAIN_ACTIONS`; callbacks chia sẻ handler với viewer topbar. Điều khiển Ẩn/Hiện thanh không hiện riêng ở sheet này. OCR là tile trong lưới Công cụ, dùng facade `ocr/ocrAvailable/ocrLabel/ocrOn` gọi nút native; chỉ có khi viewer đang mở. Sáu glyph `tool-*` chia sẻ từ `LHN_ICONS` với toolbar.
- Renderer/vendored licences/giới hạn v314 giữ nguyên; details ở `docs/documents.md` và trang module tương ứng.

### 4.2. Luồng tương tác giữa các module
```text
Popup ── yêu cầu mở Dashboard / gửi thao tác tab ──┐
Dashboard ── annotations, bilingual translate, usage ┤
Content ── annotations, highlight, mở Dashboard ─────┼──> core/messaging
Reader ── bilingual translate / nhận diện ngôn ngữ ──┤         │
TTS engine ── tải audio Google TTS ──────────────────┘         ▼
                                                     Background service worker
                                                       ├── Translate + cache
                                                       ├── Google TTS + audio cache
                                                       ├── Annotations + IndexedDB
                                                       ├── Usage limits
                                                       └── mở tab/đi tới highlight

Reader ── Readability ──> chọn nội dung chính của trang
Content ── Highlighter / Note Composer / Highlight Sidebar ──> giao diện trên trang
AI panel toolbar ── provider selection per window + last choice ──> Background session/local state ──> provider iframe trong pages/ai-panel.html (Chromium + Firefox)
Content/commands ── OPEN_AI_PANEL / Alt+X / context menu ──> `ask-ai/service.js` lấy exact tab URL + selection tường minh; AI đang chọn quyết định key mapping; prompt giống nhau cho mọi AI; draft không có URL tới lúc Send; `page/composer.js` điền, `page/send-flow.js` gửi/chèn URL/báo `AI_LINK_RESULT`.
Content/commands ── AI provider route workflow ──> Background exact-URL mapping lookup for ChatGPT/Gemini/Claude. Auto-send defaults off for new installs and honors saved explicit preferences. Gemini/Claude drafts keep the URL absent until send; every manual Send, including mapped-source and hand-typed prompts, adds localized label + exact current URL only after stable exact-editor verification. Failed verification sends nothing and cannot save a mapping; successful mapping requires confirmed send. URL-only and page-complete source events refresh the selected provider context; mapped context routes in Chromium/Firefox and unmapped context returns to provider start. User-written prompts are never auto-sent and their bodies are not persisted. Opt-in explicit Keepit auto-send uses `?q=` for ChatGPT; Gemini/Claude use the shared send flow. Same URL: Alt+X only reopens and focuses the composer when explicitly invoked; Ask AI on a mapped source sends only the selection + instruction (same for all three). No passive prompt/send; no page body/title/clipboard; legacy clipboard/body-text path remains unused.
Content selection ── generic page ──> popup/dictionary unchanged; video overlay ── primary transcript only ──> translation/Full Dict
Dashboard ── Overview / Dictation / Highlights & Notes (LR) / Documents / Flashcards / Settings / Account / Backup ──> giao diện quản lý
Browser PDF tab (`file:`/HTTP(S) `.pdf`, kể cả URL nguồn bọc trong viewer) ──> Background đặt badge `PDF` + inject iframe overlay (20px dưới viewer bar) và action popup card ──> X thu icon/mở lại; cả hai CTA gửi `OPEN_DASHBOARD_DOCUMENTS` với source URL ──> Dashboard Documents fetch/import/mở PDF; local file cần Allow access to file URLs và picker fallback; không redirect tab
Documents main sheet ── `doc:translate` / `doc:read` / `doc:ocr` ──> `LHN_DOCUMENTS_MAIN_ACTIONS` ──> same `setPanel('translation')` / `startNativeReader()` / native OCR button used by viewer topbar
Dictation title observer ──> debounced session-index title update ──> popup bridge storage listener ──> live `context-source` refresh; popup fixed-height body scrolls at 3px
Dictation detailed-stats button ──> same-origin popup bridge ──> local Dictation schema v3 (per-attempt category + example context) ──> approved v7 global / critical / per-web views
Highlights & Notes + Dictation stats popup ──> shared/site-icons.js (LHN_SITE_ICONS) ──> origin-based browser.storage.local favicon cache
Overlay Web + YouTube title bar ──> shared/site-icons.js (LHN_SITE_ICONS) ──> same origin favicon, 22×22 toolbar slot
Dictation YouTube/Web + Dashboard Dictation + Highlights & Notes sources ──> shared/thumbnails.js (LHN_THUMBNAILS) ──> shared URL/fallback/load logic
Dashboard sidebar: mặc định mở 220px; nút pin chuyển 220px/56px trong flex layout để vùng nội dung trượt theo; nút pin hiện khi hover lúc menu thu gọn, avatar popover và hai nút theme giữ luồng hiện có
Dashboard shared header648: avatar32px chung renderer/sidebar; một `#profileMenu` cũ, `toggleDashboardProfileMenu` chọn anchorheader/sidebar. Headerportalbody/fixed/clampviewport, resize/cuộn/đổitabđóng;Settings plan.set đồngbộnhãnSVGgóitrongmenu,649dùngchungCSSbadgeSettingsởbênphảiidentity/thaycloud. Khôngthêmaccountstore/menu/authhandlerkhác.
Dashboard Settings ── `SETTINGS_UI.openSettings` → own-tab capture/blur RAM một lần hoặc nền nhẹ → prepare/showModal; close/resize/theme/pagehide revoke Blob URL. Ô tìm (`initSettingsSearch`) ──> shared/search (`LHN_INDEX_SEARCH`, debounce 200 ms)
                      └──> chỉ bật/tắt class tạm (`is-searching`, `has-search-match`, `settings-search-hidden`)
                           trên hàng/nhóm/tab và bọc kết quả trong `mark.lhn-search-match` (cùng kiểu tô sáng Dashboard/sidebar);
                           không đổi `hidden` hay state; Esc, đổi tab, đóng hộp thoại thì gỡ mark và xóa class
Dashboard Settings (`dualSubtitlesShortcut` Alt+E / `dictationShortcut` Alt+F) ── storage ──> Content keydown ── `lhn-youtube-dual-subtitles-toggle` / `lhn-youtube-dictation-toggle` ──> `js/overlay/overlay-controller.js` ──> shared overlay cho YouTube hoặc Web
`lhnSettings.language` storage change ──> `refreshSubtitleLanguageSettings` ──> overlay labels + open Dictation labels
Reader (`LHN_READER_MAIN_SOURCE.getTextBlocks({forceRefresh:true})`) ──> `js/overlay/source/web.js` (`sourceType: web`) ──> content-hash sentence cues: same-document memory snapshot + `WEB_STUDY_CUE_CACHE_GET/SAVE/TOUCH` (7-day sliding TTL) ──> lazy `LHN_TTS`/`BILINGUAL_TRANSLATE` existing caches + `LHN_THUMBNAILS` ──> Overlay/Study Dictation UI/engine; reload/URL change refreshes Reader source, unchanged source can reuse persistent cues; YouTube cache stays separate. `view/cc-mode.js` applies cue-language default (same→primary; different/unknown→bilingual; manual choice wins). Reader stop/start exclusivity, shortcuts, controls and Ambient behavior unchanged
Web TTS (`source/web.js`) ──> `overlay-controller.js` playback controls (`startWebTtsInViewMode`, `syncReadingAudioControls`; từ `study/shadowing/shadowing.js`, v3.5.196) ──> existing `LHN_TTS` chunk callbacks + retained Audio/SpeechSynthesis handle; live speed update and same-position Pause/Play; YouTube and Reader consumers unchanged
Video source (`js/overlay/source/video.js`: `state.allCues`, `sourceLanguage`, video-specific transcript/cache) ──> `overlay-controller.js` / View
  └── `overlay-controller.js` (`LHN_OVERLAY_API`, `LHN_STUDY` activity routing; `LHN_DICTATION` compatibility alias) ──> tab Nói/Chép của `unified/unified-ui.js` (panel Study cũ đã xoá ở v3.5.196)
                                  ├── BILINGUAL_TRANSLATE → câu VI chỉ sau khi đúng
                                  └── browser.storage.local → solved / notes / bản dịch theo source+câu + thống kê từ sai theo video/từ/vị trí
Popup / Reader (chọn giọng) / Dashboard Settings (chọn ngôn ngữ, ô tìm) ── dùng chung ──> shared/search
```

Sidebar trang giữ tab Highlight; Alt+X mở/toggle browser-native AI panel; Hỏi AI mở hoặc giữ panel mở. Provider selection lưu theo window trong `storage.session` và lựa chọn gần nhất trong `storage.local`, đọc qua `pickSelectedProvider` chung; visible tabs chỉ là ChatGPT, Gemini, Claude, còn Grok hidden nhưng registry/auth code không bị xóa. Chromium giữ provider trong iframe; Firefox dùng sidebar native và chuyển provider top-level. Gemini/Claude dùng exact source→conversation mapping, localized prompt, URL injection lúc Send trên source chưa map (gồm prompt tự gõ; source đã map không thêm URL như ChatGPT) và shared opt-in auto-send cho explicit Keepit actions. ChatGPT/Gemini/Claude dùng một pipeline: iframe `page/composer.js` báo `KEEPIT_AI_PANEL_CONVERSATION`, `panel/panel.js` áp `planPanelNavigation()` stay/reload/load, route session (`AI_PANEL_ROUTE_CONTEXT`) mở lại đúng chat cho cả ba AI. User-written prompts không bao giờ auto-send; mapping chỉ sau confirmed send. Riêng ChatGPT chỉ khác ở dữ liệu `?q=` + early marker. Grok embedded sign-in legacy handler chỉ giữ origin validation; không hiện Grok tab/button. Không đọc page body/title/clipboard, không lưu/khôi phục unsent draft. Tab/source context đổi dùng debounce 2 giây; đóng panel hủy timer/request. Không dùng global last-chat URL. Toolbar geometry giữ nguyên; auto-send hiện với ChatGPT/Gemini/Claude. DNR rule 9002 chỉ nhắm subframe trên allowlist provider; không thêm Google auth vào DNR. Manifest không cấp clipboard permission.

Các mũi tên qua `core/messaging` là runtime messages. Settings giao diện được đọc/ghi trực tiếp qua `browser.storage`; không phải mọi luồng đều đi qua Background. Trong Dashboard, `dashboard.js` điều phối Overview, Dictation và Highlights & Notes dưới một `#dashboardScroller`, shared theme và topbar; mỗi route giữ content/logic riêng, vị trí cuộn được lưu độc lập theo tab và restore cùng route cuối sau reload. Highlights & Notes chạy trong cùng document qua event bus nội bộ, nhận snapshot annotations/favorites từ Dashboard; mọi ghi/xuất/review/action quay lại handler hiện có, không thêm API/backend hoặc nguồn lưu annotation thứ hai. Dictation dùng route `dictation`; phiên và tiến độ lấy từ `js/overlay/study/shared/session-index.js`, được đối soát với record thật `dictation:<sourceId>` để phục hồi mục thiếu; YouTube/Web sessions giữ source ID và URL tương ứng, thống kê lỗi đọc từ dữ liệu đã lưu, còn tab hiển thị empty state khi chưa có dữ liệu. Hai route dự phòng Grammar/Library và code riêng chỉ phục vụ chúng đã bị xóa; các route còn lại không đổi.

### OCR responsive — module trình bày dùng chung

`ocr-controller.mjs` giữ engine/state, nhập `ocr-controls.mjs` (mặt nhập số trên input gốc + createFlowSelect, danh sách đầu ra) và `documents-sheets.mjs` (sheet/portal/grip/scrim/cử chỉ/rail dọc). `documents.js` vẫn sở hữu docking, điều hướng, bản dịch, rail ngang và các công cụ thật. `documents-responsive.css` chỉ trình bày các mặt đã duyệt, dùng token chung `theme-tokens.js`. Không có engine, viewer hay storage giả. `drafts` trong OCR controller chỉ là Map theo trang của tài liệu đang mở, xóa khi reset/chuyển tệp; không ghi store trước Áp dụng.

### OCR clean rebuild — ranh giới module mới

`documents.js` → getter host `KeepitOcrDocumentHost` → `ocr-controller.mjs`; canvas dùng `ocrCanvas` trên renderer hiện tại, không viewer/file-store song song. `vendor/ocr` chứa Tesseract worker/core/data, preprocessing demo và PDF exporter deps. `ocr-localize.mjs` dùng catalogue `languages.js`; theme theo setting app. Store `ocr` trong DB Documents v3; purge theo index document. Lớp `.para`/`.en` quay lại controller app. CSS demo scope dưới `.keepitOcr`; chặn root ẩn bắt pointer, reset xung đột `.row`/`.vbanner`, thanh viewer dọc cao 52px theo demo. Không bê toolbar/Reader/Notes giả của demo. Tesseract retry trang lỗi một lần rồi đi tiếp; kết quả một phần đếm đúng lượt hiện tại. Đóng tài liệu đợi PDF export cleanup và chặn tải muộn; ảnh OCR tối đa 16 megapixel. Harness, bằng chứng và script tạm ngoài source. Từ 3.5.615: `.layer` chữ vẫn ở native page units; `.ocrVisualSurface` giãn kích thước và inverse-scale theo `--source-scale` để scan/word/hover/region được vẽ bằng display pixels. `.ocrWordBox` lấy rect chuẩn hóa, không outline text span đã transform; không style nested `.en`. Overlay reset padding/min-width của `.paper` app. Reverse hover khớp cụm geometry/text trước fallback offset để không sai sau vùng append. Từ 3.5.616: host `goTo` riêng OCR truyền `smooth` vào `setPage`; `scrollToPage` giữ đích tạm trong hai flow cuộn, bỏ lệnh trùng cùng đích/pixel, retarget khi resize đổi hình học. Scroll observer không đổi current về trang đi ngang qua; input người dùng nhả đích. `sizePages` không gán scrollTop đè native animation. Điều hướng khác và kiểu xem rời giữ mặc định auto.

### Office trực tiếp — ranh giới renderer630

`documents-renderers.js` sở hữu PDF/DOCX/ảnh và preflight ZIP, lazy-import `documents-pptx.mjs` cho PPTX. Module nhận ZIP đã kiểm, hooks và callback attachBlocks, trả contract pages/render/thumbnail/dispose cũ. XML→SVG/chữ do first-party tạo bằng DOM API, không nới sanitizer của HTML Office. Metadata/text order và render dùng cùng traversal; images theo relationship từng part, cache có giới hạn. `documents.js`, context, Reader, tools, annotation store và OCR không bị thay renderer/UI giả. Font Pangolin có face riêng và OFL trong licenses. Giới hạn/fidelity/anchor cũ xem docs/documents.md.

### UI vùng kéo thả632 — lấy nguồn630 trực tiếp

`watchDashboardDocumentDropUi` trong dashboard.js chỉ observe trạng thái gốc, clone nội dung sang bản sao trình bày inert/pointer-events:none và đo header/sidebar/viewport. Không adopt/move/drop target gốc và không nhận drag/drop/FileList. documents.js cùng toàn bộ renderer/store/HTML/i18n giữ nguyên byte630. CSS chỉ ẩn paint gốc khi có mirror, giữ node/event path; trong fullscreen hiển thị gốc. Không đưa pipeline xử lý tệp631 vào bản632. Baseline/audit chi tiết ngoài app: `/home/user/qa-keepit-632/baseline630.json`.

## 5. Nhật ký

Nhật ký cũ: `docs/changelog/ocr-clean-base-history.md`.

**2026-11-26 | v3.5.661 | Arena sửa:**

- Tóm tắt: BẢN NHÁP CHƯA PHÁT HÀNH. Người dùng chấp nhận nền Settings tĩnh để ưu tiên cuộn. Chụp own top-level Dashboard trước showModal, không chụp iframe/host; kiểm active tab/window/URL trước/sau và hủy khi activation/navigation/focus/Escape/resize/theme/pagehide. Bitmap1/4/tối đa640×480; Gaussian xấp xỉ ba box-pass CPU+saturate/dim một lần, chỉ Blob URL RAM, revoke khi đóng/invalidated. Timeout350ms/lỗi/không hỗ trợ/popup handoff chưa focus dùng nền gần đục, không quay về blur sống. Nền chính và search không backdrop sống; search band đục tránh chữ chạy xuyên qua. Không đổi Account656/layout/nút; native auth/Drive/Documents entry chờ mở xong và dừng nếu hủy.
- File: `js/dashboard/settings-ui.js`, `js/dashboard/dashboard.js`, `css/dashboard/settings.css`, manifest661, PROJECT và `docs/modules/dashboard.md`; chuyển nguyên bản ghi630 sang archive, giữ30mục. Không sửa HTML/nhãn/DOCX/Reader/OCR/storage/backend/quyền.
- Kiểm tra: QA chi tiết tại `/home/user/qa-static-glass-661/REPORT.md` (ngoài ZIP): controller/canvas API fixture, blur tham chiếu độc lập, Account A/B204check/12mẫu1512/390×sáng/tối×vi/en/ko, auth/Drive47check1512sángvi fallback +47check390tốiko capture-fixture, deferred entry15check, A/B scroll12trial và kiểm mode/geometry. Có timeout trong fixture tải nặng: dự phòng nhẹ đúng thiết kế, không tuyên bố mọi lần đều có ảnh. HTTP/synthetic capture/focus/protocol-iframe bypass KHÔNG kiểm được captureVisibleTab/permission/CSP/ảnh extension thật/crop4×/GPU/phần cứng/Firefox. Chromium source có nhánh cho own-extension capture, chưa phải kiểm runtime. Deploy key đã cấp lại và push dry-run SSH thành công; commit/push chỉ nhánh `draft/settings-static-glass-3.5.661`, không main/ZIP vì snapshot chưa nghiệm thu unpacked; bản đã phát hành vẫn660. Không phát hành lại live-detached661 đã bị loại.

**2026-11-26 | v3.5.660 | Arena sửa:**

- Tóm tắt: người dùng xác nhận tab Tài khoản657 bị thay sai; khôi phục nguyên section/template và nhánh render từ656, không dựng UI mới. Bỏ preview Account/email-provider/Drive summary/Sync chèn vào657–659, CSS/controller liên quan; đầy đủ ảnh hồ sơ/tên/username/email/Google linked/đăng xuất/vùngxóa. Bỏ ép displayName review cố định để native đổi tên có hiệu lực. Giữ luồng auth+optionalDrive659 và DOCX658; profile review edit chỉRAM, bảo vệ savedlocalprofile; avatar async/undo không chạy sang phiên khác.
- File: `pages/dashboard.html`, `js/dashboard/dashboard.js`, `js/dashboard/settings-ui.js`, `css/dashboard/settings.css`, `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`; chuyển nguyên bản ghi629 sang archive giữ30mục.
- Kiểm tra: 204check A/B với mã656 thật:1512/390×sáng/tối×vi/en/ko,guest/signedin markup exact,computedstyle+geometry mọi node Account khớp,đủhàng/nút,đổitên/username/email,avatar dialog,deleteaccordion/confirmcancel,logout/savedprofile bảo toàn;47check native auth/optionalDrive659 hồi quy390vi+sauđóavatar import/remove/undo/logoutguard,savedprofile không đổi,errors[]. Toànsection HTML+nhánhrender Account nguyênbyte656,17file Documents/DOCX nguyênbyte659/658,509ID unique/khôngthêmnhãn,221asset hash đúng;node syntax2JS/git diff --check,10workspace tests PASS. Đã nhìn browserHTTP1280 Account phục hồi; chưa ảnhextension/crop4×. ZIP/source/hash kiểm riêng sau đóng gói. Không khẳng định pixel/unpacked/CSP/ảnhextension/crop4×/OS/device acceptance; chưa có backend Google/Drive hoặc backup thật.

**2026-11-26 | v3.5.659 | Arena sửa:**

- Tóm tắt: áp dụng demo v4 đã duyệt, khôi phục form đăng nhập/đăng ký gốc657 đã bỏ qua. Email→Google chooser→Drive grant; Google→basic profile→Enable/Later→Drive grant dùng lại identity hoặc đổi tài khoản. Để sau/từ chối giữ Keepit; link RAM nhớ qua logout, Autooff/reconnect, cài mới kiểm/khôi phục remote trước merge/upload, tệp gốc mặc định tắt. Sáu kịch bản review, offline/conflict, hủy khi đổi tab/đóng/logout/pagehide; Account email/provider/Drive summary. Một notice review rõ ràng, không auth/network/backup thật; localprofile cũ không bị ghi đè bởi phiên thử. Giữ nguyên DOCX658 và tính năng không liên quan.
- File: `pages/dashboard.html`, `css/dashboard/settings.css`, `js/dashboard/dashboard.js`, `js/dashboard/settings-ui.js`, `js/core/languages.js`, `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`; lưu nguyên bản ghi628 vào changelog giữ30mục. Form/shared validator/eyes/terms giữ handler hiện có; nội dung privacy/terms khớp RAM.
- Kiểm tra: 492 check nativeDashboard HTTP+APIfixture trên12tổhợp1512/390×sáng/tối×vi/en/ko;11check guestSync→formgốc/khôngloginlần2/đổitàikhoản/đóngSettings/logoutcancel/giữlink/optionaloriginals/disconnectcancel,errors[]. Geometry modal/form sau animation nằm trongviewport; progress rgb(120,99,223);17file Documents/DOCX nguyên byte658,221asset hash đúng;53flowkeys đủ3ngônngữ,HTMLrefs đúng/khôngthêmduplicateID (SignOut trùng template có sẵn). Node syntax3JS/git diff --check,10workspace unit tests; ZIP/source/hash kiểm riêng sau đóng gói. HTTP fixture không phải unpacked hay bằng chứng Google auth/backup; chưa ảnhextension1512/390/crop4×/CSP/OS/hardware/cài lại2thiếtbị thật. Harness đã sửa boot chờ responsive-nav và chờ hết animation trước đo; không sửa app để né kết quả test.

**2026-11-26 | v3.5.658 | Arena sửa:**

- Tóm tắt: tái hiện HR cùng byte mẫu; auto1200/240=5 bị v4 dựng thành line-height795px, đẩy HR/REPORT khỏi bìa xanh xuống nội dung. Chỉ xấp xỉ1.2 như v1 khi auto>1.2 và linebox vượt cả khung/chữ thường; giữ exact/atLeast/auto còn vừa. Không dispatch theo file/hash hoặc bê worker v1 vào app; giữ selectable HTML/width/tracking/wrap. Không sửa Drive/Reader/tools/store/CSS/parser.
- File: `js/dashboard/documents-docx.mjs`, `manifest.json`, `PROJECT.md`, `docs/documents.md`; chuyển nguyên bản ghi627 sang archive để giữ30mục.
- Kiểm tra:84check HTTP actualrenderer trước/sau5DOCX (HR4/Annual5/Book3/Small6/Weekly3) + fixture6kiểu giãn dòng; chữ/count/remount/Range-selection,4mẫu khác geometry trang1 nguyên vẹn. Worker v1 thật đối chiếu enhanced:true; native Documents yHR-30.82/REPORT97.96 giống worker trên cùng môi trường (font bounding box không phải mép mực).14check nativecontroller+API/protocolshim import/tênđổi/trùng/chọnchữ/page2→1/Gốc→Đọc→Gốc/1280-390 sáng-tối; errors[]. Harness ban đầu Blob khác realm, phép đo Range chứa inlinebox và stable-worker flagfalse gây kết quả sai; đã sửa harness, không sửa app né test. Node syntax/git diff --check sạch;221asset hash đúng,10/10 workspace tests. ZIP kiểm manifest/entry/hash riêng sau đóng gói. Chưaunpacked/CSP/ảnh/crop4×/device/OSpicker/notes/translateTTS-AI thật/pixel acceptance.635 chỉ là mốc tích hợp, chưa tái hiện visually bản635 riêng.

**2026-11-26 | v3.5.657 | Arena sửa:**

- Tóm tắt: theo lựa chọn mô phỏng qua ask_user, nối native Dashboard Sign in (Account/menu/header/openAccount/Google nút cũ) với chooser mẫu ban.demo@example.com→consent Bật đồng bộ/Để sau. Chọn mẫu chỉ tạo phiên RAM, không tự kết nối; Later/đóng giữ phiên nhưng Driveoff. Enable dùng native Backup tab, mở detail đúng portrait, chạy ngay một luồng; lần đầu hiển thị kiểm tra backup cũ/khôi phục sample trước phases cũ. Sync/menuSync tái dùng phiên, không picker lặp; tệp gốc mặc địnhoff. Disconnect giữ phiên, Signout reset phiên+Drive/timer. Template Account mẫu đọc-only có notice, giữ nguyên guest/signed-in template cũ; không ghi/xóa hồ sơ local trước đó, reload bỏ sample và phục hồi localprofile nếu có. UI nav preference tabcuối vẫn hoạt động bình thường; không OAuth/Drive/realdata.
- File: `pages/dashboard.html`, `css/dashboard/settings.css` (chỉ thêm consent/session styles, Drive656 block nguyên byte), `js/dashboard/settings-ui.js`, `js/dashboard/dashboard.js` (bridge/native entry/session render/navigation), `js/core/languages.js`10keys×3, `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`, `docs/pending-notes.md`.
- Kiểm tra:567 HTTP checks actualDashboardSettings/API/protocol/topframeshim;5width1512/994/650/390/283×760 sáng/tối×vi/en/ko chooser/consent translated/focus/fit/noOverflow/cancel/Later/reuse/samplelabels/storageequal/signout,3lang Enable/firstremotecheck/samplerestore/options/filesphase/disconnect/staletimer/menu/nativeexport/import/reload/noOAuthrequests/errors[].115 thêm18mobilecases650/390/283×2theme×3lang consent→nativeBackupdetail/title/progress/completion,headerclosedSettings/cancelpendingconsent/preservedseedlocalprofile→sample→signout→reload. Trustedpointer994dark SignIn/Escape/reopen/sample/Enable và browserviewconsent/progress. Node syntax/gitdiffcheck;6521nhãn cũkhôngđổi+30nhãnmới;Backup panel/Drive656CSS/oldauthmarkup+sharedauth/localaccountmodule/defaults/settings/backup/overview/documents/bar/icons/logo byte-exact. QA reload shim ban đầu reset RAM storage, đã sửa backing sessionStorage chỉ trong harness và chạy lại; không đưa shim vào app. Chưaunpacked/CSP/PNGcrop4×/pixel/device/nativeDrive; không claim backup thật hay UI acceptance từ HTTP.

**2026-11-26 | v3.5.656 | Arena sửa:**

- Tóm tắt: sau ảnh31/32 và yêu cầu làm đúng demo, dựng lại Drive block từ markup/rules demo v2. Thêm account-row flex bao cả account/disconnect, avatar G/B32px, status grid5px/dot7px (neutral/busy/green done), Sync tách class action chung để giữ nền tím/theme, progress track/fill DIV4px cùng ARIA. Scope CSS riêng để không bị global button/form/heading/theme ghi đè; dùng typography/padding/material demo. Giữ nhãn simulation, không thay nội dung thành báo backup thật; không thêm conflict flow ngoài yêu cầu. Modal655 và local Xuất/Nhập không đổi.
- File: `pages/dashboard.html`, `css/dashboard/settings.css`, `js/dashboard/settings-ui.js` (chỉ render avatar/dot/fill+ARIA), `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`.
- Kiểm tra: 1921/1921 A/B HTTP computed styles+hình học card/account/disconnect/status/dot/Sync/SVG ở disconnected/completed; 600/600 intro/logo/title/options/row/text/switch/scope style và kích thước; 460/460 hồi quy modal/chọn sample/progress/auto/files/disconnect/cancel/tabcancel/staletimer/storageequal/localexport/import/errors[]. Ma trận5width1512/994/650/390/283×760, sáng/tối, vi/en/ko. Demo reference dùng nguyên source, harness chuẩn hóa card/section width, text/lang và tải cùng Inter (offline demo không font-face; app có Inter GoogleFonts sẵn); không so toàn cửa sổ/layout parent. Live browser view994sáng thấy completedB/disconnectcùnghàng/núttím/dotxanh. Byte-exact ngoàiBackupHTML, modal655, local/options/scope/disclosure markup, backup/defaults/settings/i18n/overview/documents/bar/icons/logo; simulationlogic unchanged except visual render; manifest chỉversion; node/gitdiffcheck. Chưaunpacked/CSP/PNGcrop4×/pixel/device/OSpicker/realDrive; không claim extension/pixel acceptance.

**2026-11-26 | v3.5.655 | Arena sửa:**

- Tóm tắt: sửa hai lệch so với demo v2 được người dùng chỉ ra: progress native xanh→ép appearance:none/track/value tím brand Chromium+khai báo Firefox; modalconnect bỏ styleauthglass400, dùng demo510px/padding24/radius18/nềnđặc light#f4f4f9/dark#232329/avatarB32px, tiêu đề khôngsuffix, tài khoản mẫu/email2dòng, footer cấpquyền/khôngnhậpmậtkhẩu. Disclosuremôphỏng vẫntrênmodalvàcard;nativefocus/Escape/backdropvàluồng654khôngđổi;portraitsheetnhưdemo.
- File: `css/dashboard/settings.css`, `pages/dashboard.html`, `js/core/languages.js` vi/en/ko, `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`;controller/backup/localexportimport/defaults/quyềnmanifestkhôngđổi.
- Kiểm tra:91progressHTTPchecks5width×2theme(active/explicitnativeCSSOM/tokenpurple/geometry/completion/overflow/errors;Firefoxchỉsourcekhôngruntime);460modal+regressionHTTPchecks5width×2theme×3lang(size/material/avatar/footer/focus/overflow/nativebuttons) vàconnect/progress/options/files/disconnect/tabcancel/storageequal/import/export/errors. Thấyvàđãsửacontaminationglobalformgrid14px→scopedblock,gap0,buttonfont400. Chưaunpacked/CSP/PNGcrop4×/pixel/device/OAuthDrive;khôngclaimpixel-identicalvớiảnhngườidùng.

**2026-11-26 | v3.5.654 | Arena sửa:**

- Tóm tắt: người dùng yêu cầu bấm như demo và chọn phương án mô phỏng qua ask_user. Bật Sync mở native modal tài khoản mẫu ban.demo@example.com, progress3phase(+files), toggleauto/tệpgốc, confirm/canceldisconnect. Nhãn mô phỏng luôn hiển thị/cảprogress/success;khôngGooglelogin/Drive/network/userdata/storage. StateRAM,khôngautoscheduler;busylock,timercancelđổitab/đóngSettings/pagehide;giữXuất/Nhập thật.
- File: `pages/dashboard.html`, `css/dashboard/settings.css`, `js/dashboard/settings-ui.js` (tái dùng init/sync previews), `js/core/languages.js` vi/en/ko, `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`, `docs/pending-notes.md`.
- Kiểm tra:340/340 actualDashboardSettings HTTP/API/protocol/topframeshim,5size1512/994/650/390/283×760 sáng/tối ×3lang modalfit/focus/disclosure/localbuttonstyle/markup;3langsampleconnect/progress/repeatclicklock/options/filesphase/canceldisconnect/disconnect/tabcancel/staletimer/storageequal;nativeexportoptions/importhandler/errors[]. Trustedpointer994darkSync/modal/Escape/reopen/sampleclick. Sourceexistingpreviewsbyte-exacttrừinit/syncwiring;controllers/backup/defaults/settings/PDF/overview/bar/icons/logo byte-exact;manifestchỉversion;node/gitdiffcheck. Chưaunpacked/CSP/PNGcrop4×/pixel/device/OSpicker/OAuthDrive;hoàntấtmôphỏngkhôngcónghĩasaolưuthật.

**2026-11-26 | v3.5.653 | Arena sửa:**

- Tóm tắt: tích hợp UI demo Google Drive v2 đã duyệt vào tab Sao lưu hiện có; đúng PNG Drive offline, card account/status, một nút Đồng bộ và hai công tắc. Chỉ UI: disabled/off, hiển thị chưa triển khai và nhắc xuất cục bộ; không tài khoản giả/giả success/timer demo/OAuth/network/storage. Xuất/Nhập native nguyên markup/handlers. Dịch vi/en/ko; không tạo tab mới.
- File: `pages/dashboard.html`, `css/dashboard/settings.css`, `assets/icons/google-drive.png`, `js/core/languages.js`, `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`, `docs/pending-notes.md`.
- Kiểm tra:571/571 actualDashboardSettings HTTP/API/protocol/topframeshim,1512/994/650/390/283×760 sáng/tối ×vi/en/ko:route/overflow/material/labels/logo/disabled/localexportmarkup-style-options/importhandler/privacyreachable/errors[]. Manual994dark trustedpointer mở menuXuất. Source ngoài Backupbyte-exact,controllers/backup/settings/defaults/overview/PDFCSS/bar/icons byte-exact,manifest chỉversion,logo byte-exactdemo;nodecheck/gitdiffcheck. Chưaunpacked/CSP/PNGcrop4×/pixel/device;chưaOSfilepicker/import-exportfileendtoend/OAuth/Drive/sync;khôngtuyênbốđồngbộhoạtđộng.

**2026-11-26 | v3.5.652 | Arena sửa:**

- Tóm tắt: theo yêu cầu bỏ vệt xanh bên mép PDF khi chọn chữ. Tái hiện bằng PDF.js vendored/CSS thực/PDF tổng hợp: BR hasEOL absolute không tọa độ sinh hộp chọn x=mép trang. Ẩn BR hết vệt nhưng mất newline nên loại; chỉ BR::selection transparent không đủ. Thêm parent `.pdfTextLayer::selection{background:transparent}`, giữ span/.en::selection tím và BR trong DOM; không đổi JS/renderer/toolbar/dữ liệu.
- File: `css/dashboard/documents.css`, `manifest.json`, `PROJECT.md`, `docs/documents.md`.
- Kiểm tra:177/177 actualDocuments HTTP/API/protocol/topframeshim, native fileinput/import/store/render PDF fixture,1512/994/390/283×696 sáng/tối; chọn nhiều dòng xuôi/ngược/một dòng, selectedtextbyte-equalbaseline(4newlinegiữ),BRcount/displaygiữ,rangegeometrykhôngđổi,purpleselectiongiữ,parenttransparent,deselect/errors[]. Browser994dark nhìn thấy hết vệt xanh, chữ tím vẫn chọn, trusted pointer drag kiểm hiển thị. CSSexactonlyruleaddition/gitdiffcheck;khôngđổiJSnhưngchưatestactionDịch/AIexternal/ghiannotationendtoend. Chưaunpacked/CSP/PNGcrop4×/pixel/OSclipboard/userPDF/hardware;khôngdùngHTTPthaynghiệmthuextension.

**2026-11-26 | v3.5.651 | Arena sửa:**

- Tóm tắt: xử lý báo cáo Tổng quan luôn giật khi vuốt sau tải, các tab khác bình thường. Chẩn đoán A/B trên cùng Dashboard sau reveal ổn định: bỏ blur cải thiện, bỏ riêng will-change/transform không cải thiện; chỉ bỏ 4 khai báo backdrop-filter blur16/saturate180% của card sáng/tối. Giữ opacity/màu/border/shadow/reveal, header/todaycard/Keepitbar glass, icon650 và các route/controller.
- File: `css/dashboard/overview.css`, `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`.
- Kiểm tra:171/171 actualDashboard HTTP/API/protocol/topframeshim,5size1512/994/650/390/283×696 sáng/tối:10cardblur→0, cardgeometry/materialkhácthuộctínhblurkhôngđổi,headerblur12/todaycardblur5/barstylegiữ,1outerroot/scrollđầuđáy/footerinvariant/reveal/routes/errors[]. Manual994 chuột trusted20events xuốngđáy793/lênđầu0/errors[]. Chẩnđoán12lượtCSSon/off; đo product/baseline6lượt3vòngđảothứtự:354framemỗinhánh,frame>25ms43→10,>40ms12→0; p95mỗilượtbảnmới16.8ms vs33.3–50msbảncũ. ChỉlàsandboxrAFvớiHTTPemptydata,khôngđồngnghĩaFPSthiếtbị. SourceexactCSSonly4linesdeleted/gitdiffcheck. Chưaunpacked/CSP/PNGcrop4×/pixel/hardware/useracceptance.

**2026-11-26 | v3.5.650 | Arena sửa:**

- Tóm tắt: userảnh26muốncáciconTổngquanbằngiconMởbảngquảnlý. Chỉthayglyph`nav-overview`trongsharediconsbằng4rect7×7/rx1đúngSVGnútpopup`#dashboard`;sidebarDashboard,KeepitbarDashboard/Homevàfallbacknavtựđọctừnguồnchung. KhôngđổiiconDashboardtoolkhác,khôngCSS/size/stroke/color/label/handler/layout/storage/auth.
- File: `js/shared/icons.js`, `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`;chuyểnnguyênvănbảnghi619sanghistorygiữ30mục. Diffcủasharediconsxácnhậnchỉglyphnav-overviewđổi,cácglyphkhácnguyênbyte;popup/barcontrollers/responsivenav/header/menuplan/Notes/Documentsgiữnguyênbyte.
- Kiểm tra:122/122actualDashboard+Home+barHTTP/API/protocol/topframeshim,5size1512/994/650/390/283×696sángtối. FetchSVGpopupthậtđốichiếustructuralrectattributes4vịtrísidebar/fallback/Dashboardbar/Homebar;baseline649khácđúng,650khớp. Soexactcomputedwidth/height/stroke/fill/display/padding/margin/radiustrước-sau,các5navglyphkhácgiữnguyên. Clickbar/fallback/sidebarvẫnvềOverview,errors[];khôngtestHomeAPIopenrealtabvìshim.
- Kiểm tra:trustedpointer994darkclicksidebarTổngquan→routeOverview,đãxembrowsercảsidebar/bar4ôđều. `qa-keepit-650/ui-final.json`, `pointer-overview.json`, `preserved.json`ngoàiapp;node/diffchecks. Chưaextensionunpacked/CSP/device/PNGcrop4×,khôngcoiHTTPshimlànghiệmthuảnhextension.

**2026-11-26 | v3.5.649 | Arena sửa:**

- Tóm tắt: theo ảnh25, bỏ cloud ở đầu menu tài khoản và chuyển nhãn gói sang vị trí bên phải cloud cũ, không còn dưới email. Dùng cùng mộtmenu648choheader/sidebar, khôngclone. Giữ mục Đồng bộ dữ liệu và các accountactions;khôngđổiauth/license/storage.
- File: `pages/dashboard.html` di chuyển badge thành sibling identitycopy, `.kp-plan-badge` và SVGshield mặcđịnh; `dashboard.js` xóa rendercloud/noderefs, đánhdấuguestidentity; `settings-ui.js` PLAN.set renderSVG+labelmenu giốngSettings; `css/dashboard/settings.css` mởrộngchínhselectorbadgeSettingssangidentitymenu(kểcảguest/free/trial/Pro/Ultra/dark),khôngchéppalette/ruleriêng. `dashboard.css` xóa CSScloud/nhãnmenu cũ; manifest/PROJECT/module docs. Chuyểnnguyênvănbảnghi618sanghistorygiữ30mục.
- Kiểm tra:654/654 actualDashboardHTTP/API/protocol/topframeshim.5size1512/994/650/390/283×696sángtối,80biếnthểkháchfree/signedfree/trial/keyA/keyB×header/sidebar(trênphonekhôngtestsidebarẩn). MỗibiếnthểbắtcloudDOM/CSSnodekhôngcòn,badgeparent/vịtríbênphảicănggiữahàng,soexactcomputedstylesvàSVG/labelvớiSettings,height21/viewport/authactions/toggle;en-vi-ko vẫnSVG/actionsettings/errors[]. Profile/planhookschỉserverresponse,khôngauth/license/storageacceptance.
- Kiểm tra: trustedpointer994dark mởheader→menu nhãnbênphải/tênemailkhôngcloud, bấmsidebar→cùngmenuvịtrímới;browserviewđãxem,mẫusốđobadgeCSSkhớpSettings. `qa-keepit-649/ui-final.json`, `pointer-header.json`, `pointer-sidebar.json`, `preserved.json`ngoàiapp. Node/diffcheck;Notes647/responsivenav/CSS/layout/bar/Documents/accountstoregiữnguyênbyte. Chưaextensionunpacked/CSP/device/PNGcrop4×/realprofile/license.

**2026-11-26 | v3.5.648 | Arena sửa:**

- Tóm tắt: userảnh24 và chốt chỉavatar32 trênheader,nhãmgóitrongmenu. Bỏheaderlocaldatapill/logicstatus/CSSriêng;thêmavataricon-onlycótitle/ariaen-vi-ko,syncchungrenderProfileMenuvớisidebar(ảnh/chữcái/khách). GiữnguyênexportAllslot/menu và dữliệuthuộctab;≤360pxchỉẩnnhãnDữliệuKeepittrangNotesđểkhôngtràn,khôngẩnexportbutton.
- Tóm tắt: mộtmenu`#profileMenu`cũ,khôngclone;headeropenportalbody/fixed,dướiavatar,clampleft/top/heightvàscrollmenu;sidebarrestoreparent/anchorcũ. ARIAexpandedđồngbộhaibutton;clickngoài/Escape/route/scroll/resize/blurđóng;keyboardopenfocusaction,Escapereturntrigger. Export/avatarđónglẫnnhau. Menu hiệntên/email/góithựctừSettingsplancontroller;kháchMiễnphí,khônghardcodeKeepitPro,khôngđổiauth/license/schema/storage.
- File: `pages/dashboard.html`, `js/dashboard/dashboard.js`, `js/dashboard/settings-ui.js`, `css/dashboard/dashboard.css`, `overview.css`, `responsive.css`, manifest/PROJECT/module docs. Headerclassavatar táidùngmaterial/img/glyphsidebar;khôngđổiNotes647/ownernoteactions/CRUD/keepitbar/Documents/responsivenav. Chuyểnnguyênvănbảnghi617sanghistorygiữ30mục. Userđãxácnhậnlayout645tốt,gỡpendingtrùng.
- Kiểm tra:709/709actualDashboardHTTP/API/protocol/topframeshim5tab×5size1512×900,994/650/390/283×696sángtối:avatar32/noheaderpill/icononly/label/viewport/guestfree/signedinitial/image/removeimage/menuidentityplan/action/aria/Escape/clickoutside/route/sidebar/headerheight/retainedexport4formats/en-vi-ko/scroll/resize/errors[]. 25/25bổsung trênsourcecuối4size:export↔avatarmutualclose/keyboardfocus/Escape/nativeauthpopup(no submit).247/247Notes647hồiquychạyvớisource648. Header709chạytrước3bổsungmenuintegration,25checksaunàychạysourcecuối. Profile/planhookschỉappendserverresponseđểkiểmpresentation,khônglogin/license/storageacceptance.
- Kiểm tra: trustedpointer390HTTPclickavatar→menuhiệnHusonQA/email/Miễnphí,khôngtên/planngoàiheader;Escape→Enterreopen. LượtQAđầubắtwidth31.85dođangreveal,đãđợianimationsettle(khôngsửaapp);lượtkếbắtNotes283tràn18pxđãsửaresponsivehideinfobadgenarrow. Reports`qa-keepit-648/header-matrix.json`, `menu-integration.json`, `notes-regression-247.json`, `pointer-observed.json`, `preserved.json`ngoàiapp. Node/diffchecks;chưaextensionunpacked/CSP/device/PNGcrop4×/realauth. FixturekhôngcommitZIP.

**2026-11-26 | v3.5.647 | Arena sửa:**

- Tóm tắt: user ảnh22–23 sửa yêu cầu bộ lọc; màu chỉ có số lượng, bỏ mẫu/tổng. Yêu thích và màu là lựa chọn loại trừ nhau, không giao hai điều kiện như646; active/aria-pressed đồng nhất. Chọn Yêu thích clear màu; chọn màu/Tất cả clear Yêu thích; chọn nguồn reset về Tất cả, cả nhánh snapshot/toolbar tự đổi selection. Snapshot cùng nguồn không reset. Thay ký tự♥ bằng SVGheart cùngmodule, dùng classlucidesmall13px có sẵn, không CSSmới/không đổi icon khác.
- File: `js/dashboard/highlights-notes.js`, `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`; chuyển nguyên văn bản ghi615 cũ sang history đã thực hiện646, lần647 chuyển616 để giữ30bản ghi. Layout/cuộn645/barfooter644/sourceCSS642/Documents/Dashboardowner/CRUD/storage/Settings nguyênbyte.
- Kiểm tra:247/247 actualDashboardHTTP/API/protocol/top-frame shim,650/283/1238×696 và800×1100 sáng/tối. Baseline646 tái hiện2active/favoritequa trang/fraction/textheart;647 countsonly/exclusiveactive/notesđúngmàuhoặcfavorite/resetmàu+favoritekhiđổinguồn/snapshotcùngnguồngiữ/khácnguồnreset/globalpagefavorite/localemptykhôngmấtnguồn/real37→0→37/Back/en-vi-ko/errors[]. Lượtđầuharnessclickselectorallkhôngscopechọnnhầmnútngoàinotes,đãlưufailurevàscope#noteColorFilters,khôngsửaappvìlỗiharness.
- Kiểm tra: pointer thật650dark chọnĐỏ3→Yêuthích2 chỉfavoriteactive,hiện2notekhácmàu;Back→nguồnB tựTấtcả1/favorite0khôngactive;đãxembrowserHTTP. Artifacts `qa-keepit-647/ui-final.json`, `pointer-favorite-replaces-red.json`, `pointer-source-reset.json`, `preserved.json` ngoàiapp;SHA2JSONgốc/copynguyênbyte,chỉQA/khôngcommitZIP. Node/diffchecks;chưaunpacked/CSP/device/crop4×/importer/storageacceptance.

**2026-11-26 | v3.5.646 | Arena sửa:**

- Tóm tắt: sửa lỗi ảnh19–21; ♥ Yêu thích trong hàng màu là bộ lọc notes cục bộ giống màu, không phải lọc trang. Gỡ `favoriteNotes` khỏi `filteredRecords()` và `favoriteVideoPages()`; màu/♥ gọi `refreshSelectedNotes()` chỉ render selected notes. Giữ giao màu+favorite trong `renderSelected()`, empty cục bộ khi0kết quả, header/URL/metadata/selection/library không mất; global page favorites không đổi.
- File: `js/dashboard/highlights-notes.js`, `manifest.json`, `PROJECT.md`, `docs/modules/dashboard.md`. Không sửa CSS/layout645 đã được user xác nhận, bar/footer644, Documents, Dashboard owner/CRUD/storage/Settings.
- Kiểm tra: 227/227 actual Dashboard HTTP+API/protocol/top-frame shim, 650/283/1238×696 và800×1100 sáng/tối. Baseline645 tái hiện mất nguồn khi♥0;646 giữ source DOM identity,37→0→37, không mutation khi lọc; hai nguồn/6notes màu giao favorite, snapshot0, toolbar page favorites/video0notes, bỏ favorite cuối, Back, en/vi/ko/errors[]. Test optimistic bỏ favorite cuối chặn bridge fixture từ shim trước owner (ID không trong DB), rồi inject authoritative snapshot; không gọi đây là storage acceptance. Harness đầu chặn bridge quá muộn gây owner gửi snapshotDB rỗng, đã lưu failure và sửa shim QA, không sửa app vì lỗi harness.
- Kiểm tra: pointer browser thật650 bật♥0 vẫn ByeTOEIC/URL/37metadata/chip/library1, tắt khôi phục37 không Back; `qa-keepit-646/ui-final.json`, `pointer-empty.json`, `pointer-restored.json`, `preserved.json` ngoài app. SHA2uploadgốc/copy nguyên byte; responsive645/bar644/Dashboard/Documents/sourceCSS giữ nguyên. `node --check`, `git diff --check`; chưa unpacked/CSP/device/ảnhpixel4×, JSON injection không phải importer. Dữ liệu riêng không commit/ZIP.

**2026-11-26 | v3.5.645 | Arena sửa:**

- Userảnh17:Backlộtrênngangpháheader do644thêmclassicon-button(ruleIDdisplayinline-flexthắng.rn-backdisplaynone). Guard`#dashboardHighlightsNotesView #notesHeader > .rn-back`displaynone!important,chỉportraitbody.rn-hn-detailshowgrid!important. Khôngbỏstyleicon/Backdọc.
- Userảnh18:ý"vuốtlêntrêncủatabGhi chúgiốngTrangnguồn"làcầnintro/stats/search/topbarvẫnởtrênchitiết;644chỉsửaouter-scrollnhưngvẫnhideupperlàsaiý. Gỡẩn4upperkhốivàdetailrootgrid2hàng/workspacehàng1/footerhàng2,giữgridnormalintro1/stats2/toolbar3/workspace4/footer5.ChỉswapSource/Notes;openanchortớiworkspacedướisharedheader,chophépcuộnlênĐẦUTABvẫndetail,Backrestorelistpos.
- Giữ644baroverlayfootermọitabkhôngdịch,notesouterpage/observer,khôngđổisource642/landscapecolumns/Docs641/CRUD/Settings. Phạmvi2logicfiles+manifest/docs. QA645:184/184HTTP/API/protocolshim,6viewport1238/994/696vuông/650/283×696và800×1100,sángtối,3dataempty/1/37notes. Backẩnsource/ngang/empty,showchỉdetaildọc;upperrowsgiữcontentY(trừstickyportal),mởworkspacekèmscrollclampởpagebottomkhionenotengắn,scrolltop0thấyintro/statsvẫndetail,searchreachable/filter0/clear,37lastnote,footercontentYinvariantbarfold/show,Backrestore/rotate,errors[]. QAassertanchor≤topbar+50đượcchỉnhđểchấpnhậnpagebottomclampởsinglenote;khôngthêmpaddinggiảvàoroot.
- PointerHTTP650real37notes18trustedwheel:clickdetail→vuốtlênstats→đầutab(pageTop0,introY91,all4upperdisplayed,bodyvẫnrn-hn-detail)→cuộnxuốngsearchthấyởtrênnotespanelkhôngBack. ui-final.json,pointer-stats-in-detail.json,pointer-tab-top-in-detail.json,pointer-search-above-detail.jsonởqa645. SHA2uploadgốcnguyênbyte;keepit-bar644/dashboard641/highlightsNotesJS+CSS642byteunchanged. Chưaunpacked/CSP/device/crop4×;privateJSONchỉcopylocalQA.

**2026-11-26 | v3.5.644 | Arena sửa:**

- Userảnh14/15/16vàchốtfooterMỌITAB:barẩnhiệnkhôngđẩyfooter,nestedscrollNotesdetailkhócchịu/phảivuốttranggiốngchưabấmvào. GỡtoànbộsyncDashboardBottom/clearancevar/gắnheightvớibar/preservebottomlastTop;baroverlaykhônglayoutsideeffect,scrollpadding/paddingphoneKeepit0cốđịnh. KhôngchỉváfooterNotes. Fallbackrnnavgiữreserve72cốđịnhvìkhôngphảiKeepitbar.
- DọcNotesdetailroot/workspace/panel/cardlistheightauto,notesListoverflowvisible/flexnone,header/filtercuộncùngouterdashboardScroller. Giữwraptitle643 vàgridautofit,Backdùngicon-buttonchungthaynềnbluegeneric;khôngđổisource642/ngang/CRUD/storage/Settings. NotesrevealrootdashboardScrollertheoviewportđúngkhicuộntrang;ngangvẫntínhnotesListclipping.
- QA644:201/201global(1baseline+200checks5routeOverview/Dictation/Notes/Documents/Trash×650/283/518/994×sángtối),actualbarfold/show/repeatedfold;scrollHeight/rootheight/padding/footercontentYinvariant.Trashkhôngcófooterđượcđoshell,Documentsđofooteriframe;tail1200pxQAngoàimainđểđiềukhiểnbartrênshortview,khôngđổiapp.76/76detail(baseline643nestedscroll+real1/37notes),650/283/518×696và800×1100sángtối;outerheadercuộnkhuất/vềtop,lastnotereveal/backsourceposition/grid-list/empty,errors[]. InitassertscrollHeight==clientHeightbắtvisualrevealtransform+5pxtrênoverflowvisible,khôngphảinestedscroll;đổitiêuchíđúngoverflowvisible+scrollTop0vàthửcuộnouter,cũngbỏoverflowhiddennotespanelđểfocuskhôngtạoinnerscrollcontainer. Global201phầnpassedđượclưuriêngtrướcrundetail76.
- PointerHTTP650real37notes:54trustedwheel,cảtrangcuộn0→2592→0,cardlisttop0,headerY17→-2575→17;barshid→bbarfootercontentY3254.4375,height3288,pad0khôngđổi,errors[].global-201.json,detail-final.json,pointer-folded/shown/top.jsonởqa644;JSONgốcSHAnguyênbyte,chỉcopylocalQA/khôngGitHub/package.Chưaunpacked/CSP/device/crop4×.

**2026-11-26 | v3.5.643 | Arena sửa:**

- User650×696: Trangnguồn642đẹp, bấmchi tiết headerbịcắtvàkhungnotesngắn. Repro642titley=-2/header17..108/metabottom126; headerflexco91pxgiữakhung456. Chỉportraitdetail: gridheaderback/actions hàng1/sourceinfohàng2fullwidth,flexnone,URLellipsis/meta/titlewrap; cardgridauto-fitmin240giữcôngtắcgrid/list, khôngéphaicộthẹp. Detailfullviewporttrừclearancebar/fallback;notesflexscroll/footerđáy;backkhôiphụcscrollnguồn.
- Fixture650×950bắtlỗimới: notesList>=nửaheightđượcthanhKeepitcoilàmain;thanhfoldđổiclearance→viewportnotesgiãn/clampscroll→lastTopcũcoilàcuộnlên→barhiệnlại vànotechótbịkhuất. Thêmnotes-onlypreservebottom/re-readlastToptrongsync/onScroll;giữđường640Dashboardscroller/webkhôngđổi.
- Phạmvi:responsive.css,responsive-nav.js,keepit-bar.js(notesdetailintegration),manifest,docs. CSSnguồn642,highlights-notes.js,Documents641giữnguyên;khôngCRUD/storage/Settings/PHONE/RAIL.
- QA:401/401focusedChromiumHTTP+API/protocol/topframeshim:650/641/518/283×696,800×1100,650×950,sángtối,longtitle/clippingbaseline,sourcegeometryexact,header/buttons/filtersnotoverlap,fillviewport,internalbottomstable/grid-list/colorfilter/Back/Enter/rotation;2realJSON(1+37annotations)192checksriêng:exactcount,reachlastnote,noouterjump,exportmenu,back.18/18smoke:omitKeepitbarJSfixturechỉserver→fallback283/rail650/footer,5routevàDocumentsframe1125=ceil1124.906.162/162Documents641rerun:resize/bottom/theme/route/idle/growfixture/importDOCX/viewer/filter;errorsparent/child[]. KhôngcoiHTTPshimgiốngunpacked/CSP/device/crop4×.
- PointerHTTP650:longtitleđủ3dòngsauclick;dùng37notethật40trustedwheel→lastnotefullyvisible,notesListscrollTop2573=max2573,barfoldbottom0/panel636,headergiữy,backvềnguồn,errors[]. Artifactui-final-401.json,smoke-18.json,documents-regression-162.json,pointer-long-title.json,pointer-user37-bottom/back.jsontrongqa643. LượtQAđầusettingsthemecậpnhậttrướcsnapshotbịinitxóafixture→đợiloadrồiinject;khôngphảilỗiapp. Lượt950bắtbarfeedbackthậtđãfix;khôngchỉnớiassertion.2fileuploadđốichiếuSHAnguyênbyte,chỉcopylocalQA/khôngGitHub/package.

**2026-11-26 | v3.5.642 | Arena sửa:**

- Tóm tắt: bỏ minimum650 và stacked panels dưới680 của Highlights & Notes; ngang hai cột co giãn bằng cao, dọc cao>rộng dùng list→detail nhất quán. Workspace clamp360–560px theo100dvh-240px. Nguồn rỗng/lọc không kết quả hiện thông báo dịch sẵn, giữa vùng thoáng; note list rỗng không chiếm khoảng trước empty state. Giữ cuộn bên trong và notes detail display:flex; footer detail luôn sau workspace.
- Phạm vi: CSS embedded/responsive, controller Notes trong responsive-nav, renderSources, manifest và docs. Không đổi shared PHONE/RAIL, Settings, Documents641/Keepitbar640, storage hay CRUD.
- Kiểm tra:209/209ChromiumHTTPactualDashboard+API/protocol/topframeshim,8viewport1238×696/641×696/518×696/283×696/800×1100/994×696/696×696/518×400,sángtối,rỗng/150fixture/filteredempty/nhãnen-vi-ko/list→detail→back/Enter/xoayngang;notesoverflowauto,sourceoverflowauto,equalheight,footerdướidetail,errors[]. MediaorientationportraitcònbaoquátvuôngnênNotesdùngaspect-ratio<1/1đúngquyướccao>rộng;Settingskhôngđổi. Pointer641bấmnguồn,cuộn8wheelsteps từhighlight29→9 (chờrevealhiện),header/panelkhôngdiđộng,backvềlist,errors[]. Bắtfooterauto-placementnhảylêntrướcworkspacekhiẩncácpanelđầu,đãđặtgrid-row1workspace/2footerchỉdetail. TestfootercầnscopetrongH&NthayvìfooterOverviewẩn. Documents641/bar640sourcebyte-identical. KhôngcoiHTTPshimlànghiệmthuunpacked/CSP/thiếtbị/crop4×.

**2026-11-26 | v3.5.641 | Arena sửa:**

- Userảnhimage7/8:HomevàoDocumentscuộntrốngkéo dài. Baseline640đo544lúcđầuscrollổn1125px,khôngtáihiệntăngvôhạnsimple-scroll;283→544thìroot/iframe1870pxtrongkhilibrary1124.906px,dư745pxkhôngco. Nguyênnhânroot.scrollHeight>=viewporthiệntạicủaiframe. Đổiđoceil(body>.app.getBoundingClientRect.height),chỉflowlibrarykhôngfixedoverlay;ROtheolibrarythayroot/body,gộpwritequaRAF/cancelrebind. Giữviewer/hiddenbranch. KhôngsửaCSS,keepitbar640,docxrender/import/store/router.
-162/162HTTPactualDashboard+child+bar/API/protocol/topframeshim:544/283/398/710/994→544×696sángtối,4scrolltobottom/lượt,theme/tab/idle;heightframe=ceilapp,footerchừađúngpaddingtheowidthiframe(khôngdùngouterwidth994khicósidebar220). Fixturegrow1600vàremovevềoldheight;realDOCXimportviewer696→vềlibrary;filter/clear và5route. Errorsbaseline/parent/childcuối[]. LượtđầufixcóROdeliverywarnings,đãđưawritequarAFchạylạihết;khônghidewarnings.
- RealpointerHTTPHome544→bấmbarTàiliệu(location.assigndashboard)→283→544→wheelđáy:frame1319/app1318.422(vìcó1DOCXQA),scrollTop=max695,footerbottom671.422/696,barshid,errorsparent/child[]. Đãviewbrowserảnhfooterđúngcuốikhôngkéo dài. Manualwheels[]vìeventnằmiframecon,khôngclaimđếmtrusted. Chưaunpacked/CSP/device/safearea/pixelcrop4×. QAui-final-162.json+baseline-stale-height-1870.json+real-pointer-home-documents.json. Userđãkhen/xácnhận640 trướcảnhDocumentsmới;khôngrevivebugđáy640.

**2026-11-26 | v3.5.640 | Arena sửa:**

- User gửi thêmảnh Overview710/580/398/283 vàyêucầufix sau639khôngtrúng. Sửa shellchung: khihtml.keepit-bar-on, scrollerbottompadding/scrollpadding dùng --keepit-dashboard-bottom từkeepitbar. applyOff gọi syncDashboardBottom chỉDASHBOARD, px đo(baroffsetheight+computedbottom)/UIzoom khi shown/narrow,0khi folded/off/keyboard/fullscreen/yield/docsviewer. Khôngsửafooter từngtab; fallback rnnav vẫn72+safearea. Preserve bottomvà lastTop sau thaypadding đểkhôngbarfeedback; onScroll đọc lạiactualscrollTop chỉDashboardscroller,web giữđườngcũ.
- Bỏ bodyminwidth320 choriêngDashboard(minwidth0,width100%), body/scroller100dvh với100vhfallback; rootcanvas dùngsharedDashboardtoken cóspecificitythắng darkui-theme. Ở283 root/body/scroller cùngnền,khôngtrànroot. Khôngđổilayoutcard/JSrouter/DOCX/OCR hoặcfooterlabel.639flexshort vẫnnguyên.
-215/215HTTPChromium actualDashboard+actualbarcontroller quaAPI/protocol/topframe shim chỉserver, khôngforceclassbar:5width710/580/398/283/994×696 sángtối,Overview/Dictation scrollfold/show vàsharedcontract5route. Baseline639foldedvẫn72pxreserve,6400px;footergap25–30pxmobile/20desktop. Bodyfit/height696/canvas3lớp/theme/idlefeedback/routeactive;errorsbaseline/after[]. Darkroot testlầnđầu bắtui-themeghiđèroot#0b1120,đãsửaspecificityrồichạylại215PASS.
- Realpointer283×696:60trustedwheel xuốngđáy→shid,pad0,scrollTop=max2012,footerbottom665.734/canvas3lớprgb233,237,244/errors[];wheelup→barhiện,pad76/errors[]. Browserview screenshotHTTP283khôngcònmảngkhácmàuhoặckhoảng72cũ. QA ui-final-215.json+real-pointer-folded/shown.json. Chưaunpacked/CSP/thiếtbị/safearea phầncứng/pixelcrop4×,khôngtuyênbốnghiệmthuảnhextensionthật.

**2026-11-26 | v3.5.639 | Arena sửa:**

- User yêu cầu fix footer responsive qua ảnh533×696 và994×696. Sửa chuỗi flex chỉ khi activeDictation bằng :has; portal flexnone, route flexgrow, root/app/content flexgrow minheight0 thay100% qua chaauto, margin content0auto, footer giữ auto-top/normal flow. Thêm route[hidden] explicit do display!important. Không thay nav/theme/layoutcards/JS.
-162/162HTTP Chromium actualDashboard+API/protocolshim:5size533×696/994×696/390×844/768×1024/1512×850 ×sángtối ×normal/short/longQAfixture; footer gap=routepadding+navpadding, khôngfixed, khôngtrànngang/page-root scroll, short khôngscrollthừa, long thựcscrollvàfootertheo,5route displaybaseline/1active. Errorsbaseline/after[]. Test đầu phát hiện thiếu hidden rule đã sửa; testtrash expectationblock sai vìtrash vốnflex, đốichiếu baseline thật thay épblock.
- Đo short ở533:baselinegap554→97px;994:577→20px. **Normal/long của baseline/fixed hầu như cùng gap**;533/390 vẫnnavreserve72px +routepadding25px≈97px. Không loại khoảngtrống mobile khi thanh Keepit cuộnthu thànhvạch như ảnhuser; không tuyên bố162check là nghiệmthuảnh/đãfixmọihiệntượng. Đãbáo chat còn72pxnavreserve. Chưa extensionunpacked/CSP/thiếtbị/pixelcrop4×. QA `/home/user/qa-keepit-639/results.json`.

**2026-11-26 | v3.5.638 | Arena sửa:**

- Theo ảnh image9, tab Tài liệu còn nền tím cũ không đồng bộ nền trên mới. Baseline637HTTP đo shellscroller rgb233,237,244 (#e9edf4), route+html/bodyiframe rgb245,245,255 (#f5f5ff). Thêm token `--lhn-dashboard-page-bg` sáng#e9edf4/tối#000 trong shared/ui-tokens.css; --dash-page-bg và scroller dùng token đó, embedded Documents html/body cũng dùng token. Host route đã dùng --dash-page-bg nên tự đồng bộ; bỏ comment cũ sai màu. Chỉ đổi paint, không đổi geometry/JS hoặc standalone/viewer.
-123/123check Chromium HTTP nguồn thật+API/protocol shim:1512/390 sáng-tối,Documents/Overview/Dictation/H&N/Trash/quay lại Documents, cùng màu scroller/route/root/bodyframe, header/card/scroll và propagation token. Parenterrors[]; child ghi2ResizeObserver deliverywarnings khi resize, không xoá/giấu rawwarnings hoặc sửaJS ngoài phạm vi. QA lần đầu thiếu GET_BATCH shim khiến dashboard annotations error; đã trả emptyitems đúng contract trong QA, không sửa app, lỗi đó không còn ở kết quả cuối.
- Đã nhìn browser thật trang HTTP sáng1280×813 sau đóng intro, không còn đường cắt nền như ảnh; chưa so pixel/crop4×/unpacked/CSP/thiết bị thật. `/home/user/qa-keepit-638/results.json` và baseline637.json. Nút637 trên SlidesCarnival đã được người dùng xác nhận bình thường; không tái mở lỗi đó.

**2026-11-26 | v3.5.637 | Arena sửa:**

- Tóm tắt: theo ảnh SlidesCarnival nút cạnh bị kéo dài, thêm min-width/max-width20px và min-height/max-height40px `!important` vào rule gốc #lhn-sidebar-edge-toggle. Bảo vệ kích thước khỏi min/max của website thay vì chỉ width/height; không sửa theo hostname, không đổi button website, SVG/màu/hover/vị trí/controller hoặc DOCX/chú thích636.
- File: css/content/content.css (chỉ4declaration), manifest637, PROJECT và docs/modules/content.md. Không đổi JS runtime.
- Kiểm tra:76/76HTTP Chromium: baseline636+CSS min-width220/min-height64 tái hiện220×64,637giữ20×40; hostile normal/important/logical min-size/max-size/native ở1512/390,3class trạng thái, nút site giữ kích thước. Controller nguồn thật qua API/protocol shim: nút mở/đóng Notes/sidebar, aria/right offset và theme app sáng-tối, settingẩn; errors[]. Lượt test đầu khi Documents đóng đo nút0×0 do chính sách inactive, đã mở DOCX thật trước kiểm, không sửa app để né. Chưa bắt rule CSS thực trên SlidesCarnival hoặc kiểm extension unpacked/ảnh/crop4×/touch-device/CSP; không gọi fixture là nghiệm thu website thật. QA `/home/user/qa-keepit-637`.

**2026-11-26 | v3.5.636 | Arena sửa:**

- Tóm tắt: theo hai ảnh người dùng, thay panel chú thích Documents riêng bằng component dùng chung với web. Tách nguyên CSS/markup/tooltip/drag web635 sang legend.js; web gọi cùng component, không đổi tagging/model code ngoài khối UI. Documents dùng cùng title wc_legend, row style và định nghĩa en/vi/ko, close, kéo/lưu vị trí; đặt dưới vBar/clamp theo viewer, theo ResizeObserver khi thu hẹp. Bỏ markup/CSS/handler legend cũ và ngăn repaint mở lại sau×; auto-show theo setting, vẫn mở tay được. Không sửa nhãn dưới từ, renderer DOCX635 hoặc bố cục nội dung.
- File: js/word-class/legend.js+page.js, js/dashboard/documents.js, pages/documents.html, css/dashboard/documents.css, manifest636 và PROJECT/docs/documents/docs/modules/word-class/docs/INDEX. Cờ model/core/importer/store/OCR/PDF/PPTX/Trash không đổi.
- Kiểm tra: syntax3JS/diff-check; CSS legend byte-identical web635 và phần page.js ngoài block tách UI nguyên vẹn.41/41check nguồn UI thật HTTP+API/protocol/top-frame shim:1512/390 sáng-tối nút app,112computed properties mỗi trạng thái app/web, label/definition/live en-vi-ko, X/menu/repaint/off/auto-show/close file. POS outputs deterministic fixture để kiểm UI, chưa chạy accuracy/model. Chuột thật hover Prep hiện định nghĩa, kéo panel từ(888,60)→(688,130) và storage nhận tọa độ chuẩn hóa; log cuối rỗng. Chưa ảnh/unpacked/CSP/crop4×/thiết bị touch/Firefox hay pixel extension; công cụ vẫn chặn chrome://extensions. 19/19 hồi quy controller import/Original/Read/reopen IndexedDB cũng qua HTTP+shim, errors[]. QA `/home/user/qa-keepit-636` ngoài source.

**2026-11-26 | v3.5.635 | Arena sửa:**

- Tóm tắt: theo yêu cầu apply demo DOCX v4 đã duyệt vào Keepit; dùng chung quy tắc cho mọi tệp, không kiểm tên/hash, không PDF thay DOCX. Thêm parser ESM local và layout factory riêng; alpha/theme/roundRect/run scaling/tracking/textbox, group/anchor/cột/bảng/clip/phân trang giữ từ v4. Lọc library HTML/CSS detached/in-place để giữ ánh xạ XML; first-party DrawingML tạo bằng DOM API. CSS tách số đo source khỏi dashboard; block textbox nối `.para/.en` và giữ geometry sau wrap. Không thay importer/store/OCR/PDF/PPTX/controllers/Trash.
- File: documents-renderers.js, documents-docx.mjs, vendor/office/docx-preview-keepit.mjs+README, Carlito/OFL, documents.css, manifest635, PROJECT/docs/documents/docs/INDEX/THIRD_PARTY_NOTICES và asset lock. Không copy shell hoặc dữ liệu mẫu vào app. Nền634, không hồi sinh633.
- Kiểm tra: syntax3JS/diff-check;107/107renderer HTTP thật (Weekly3/Annual5/Book3/Quarterly6/HR4, native text/block/navigation/thumbnail, fixtures, DTD/traversal/external/oversize và PDF/PPTX/ảnh);19/19controller/store thật qua HTTP+API shim/protocol-gate bypass chỉ ở QA (import/Original/Read/close-reopen,1512/390 sáng/tối nút app); console/pageerror lượt cuối rỗng. Chuột thật chọn Weekly trả insideAppBlock=true. Lượt đầu shim thiếu getManifest, đã sửa shim/chạy lại, không sửa app né lỗi. chrome://extensions bị công cụ chặn; chưa unpacked/CSP/permission/ảnh/crop4×/OS drop/picker/notes migration/persistence/live dịch-TTS-AI, không coi HTTP là nghiệm thu extension/pixel. QA ngoài source `/home/user/qa-keepit-635`.

**2026-11-26 | v3.5.634 | Arena sửa:**

- Tóm tắt: áp dụng phương án B người dùng đã chọn từ demo Trash icon v1; file silhouette màu/glyph trắng cho web/note/dictation/speak. PDF/Word/PPT/Ảnh tái dùng nguyên SVG đã duyệt; icon22px trong ô34px, tint/màu demo sáng/tối. Sửa ánh xạ note theo `kind` để annotation `type:highlight` không hiện nhầm PDF. Chỉ icon UI, không thêm Speaking trash, không sửa import/open/drag/drop/layout/restore/delete.
- File: `js/shared/icons.js`, `js/dashboard/dashboard-trash.js`, `css/dashboard/trash.css`, manifest634, PROJECT và `docs/modules/dashboard.md`. Nền632 được người dùng xác nhận kéo thả bình thường (thử nhầm trước đó);633 đã gỡ khỏi cây/main theo yêu cầu. QA cũ đã xoá theo yêu cầu, không tái tạo các thư mục cũ.
- Kiểm tra: node syntax2file, git diff-check; đối chiếu4glyph file giữ nguyên byte và4glyph B đúng demo.22check Dashboard source thật trên HTTP+API shim/fixture đạt:7loại hiện hữu,22/34px, màu note/không tràn ngang1512/390 sáng/tối (bật bằng nút app), chọn/khôi phục fixture và Speaking vẫn pending. Quan sát browser HTTP sáng; không coi là ảnh nghiệm thu extension. HTTP có2pageerror `LHN_DOCUMENT_CONTEXT is not defined` ở documents.js:915 và `reading source` ở ocr-controller.mjs:12, các file này không đổi; chưa kết luận nguyên nhân. Chưa unpacked634/CSP/profile/ảnh1512/390/crop4×/console-empty/OS drag, không chứng nhận nghiệm thu extension thật.

**2026-11-26 | v3.5.632 | Arena sửa:**

- Tóm tắt: theo yêu cầu dứt khoát của người dùng, giải nén trực tiếp ZIP630 đã commit, xác minh SHA256902475970664273dc1227dab2d39dd3afb43707adf04d0fc690f5b43f84f41c6/419file; không lấy631 làm nguồn.631 người dùng xác nhận UI đúng nhưng mọi tệp không mở được.632 chỉ sửa UI bằng bản sao trình bày pointer-none/inert ở Dashboard, giữ nguyên phần tử gốc/event path630, không thêm handler drag/drop và không chuyển FileList giữa document.
- File: chỉ runtime UI `dashboard.js`, `documents-host.css`, `documents.css`; manifest632 và tài liệu. Toàn bộ `documents.js`/store/renderers/PPTX/HTML/i18n/vendor giữ nguyên byte630; bỏ CSS/portal631. Audit hash từng file và diff UI so với630 trước đóng gói. Giữ ZIP cũ trên main.
- Kiểm tra: tệp Quarterly Performance người dùng gửi có PK/ZIP DOCX thật,262475byte SHA1ed57730…; renderer630 đọc1trang có “Executive summary”. QA52 kiểm tra HTTP+API/protocol shim qua; browser.upload vào input gốc mở đúng DOCX/ảnh, original DOM identity/presentation-only,1512/900/390 sáng/tối, sidebar/scroll và drop từ context của iframe mở tệp thật ở library/viewer. Phân biệt lỗi fixture File khác realm: JSZip630 từ chối ArrayBuffer của realm khác; không thay parser để né lỗi. Log có2 ResizeObserver notification theo luồng resize630, không gọi error-free; JS syntax/tools10test/vendor220hash qua. Chưa chứng nhận OS Downloads drag/unpacked/extension screenshots/crop4×/CSP/fullscreen/live AI/notes; không tuyên bố lỗi thực đã nghiệm thu. Xem `/home/user/qa-keepit-632`.

**2026-11-26 | v3.5.631 | Arena sửa:**

- Tóm tắt: khung kéo thả Dashboard phủ toàn bộ bên phải dưới header, chừa sidebar; viewer phủ cả rail/stage/pager, chừa vBar. Portal một dropAll gốc ra body Dashboard same-origin để thoát clipping iframe/lớp công cụ nổi cha (fullscreen giữ tại document gốc), đo vùng visible thay100vh của iframe; viền12px bo24px, icon/nhãn căn giữa, label dropOpen en/vi/ko riêng. Đóng khi drop/leave/dragend/Escape/blur/ẩn trang/đổi route; không đổi importer, Office630/PDF/OCR/controller/store. Deferred iframe resize tránh feedback observer.
- File: `documents.js`, `dashboard.js`, `documents.css`, CSS dùng chung mới `documents-drop.css`, hai HTML entry, `languages.js`, manifest, PROJECT/OPT/docs.
- Kiểm tra:66 kiểm tra HTTP dashboard+viewer mã thật với shim API/protocol và synthetic DragEvents:1512/900/390 × sáng/tối, nested enter/leave, text-only bỏ qua, resize đang kéo, cuộn, sidebar pin, hit-test đáy/thanh nổi, Escape/route change và drop DOCX mở viewer. 32 nhóm Office/PDF hồi quy qua HTTP không lỗi; node syntax3file, vendor220hash, tools10tests và diff-check qua. Final console.error/pageerror rỗng. QA `/home/user/qa-keepit-631`; không phải drag từ OS/Downloads, chưa unpacked631/extension screenshot/crop4×/pixel/fullscreen acceptance. Các kiểm định Office630 giữ nguyên phạm vi đã ghi, không tuyên bố nghiệm thu extension thật.
