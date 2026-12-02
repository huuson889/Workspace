# Shared — Hướng dẫn kỹ thuật

## 1. Mục đích và phạm vi

Helper chung: selection, sheets, theme, font, search, favicon, thumbnail; Reader/Notes/AI tái dùng, không tạo bản riêng. Context tệp: [documents](../documents.md). `drive-activity.js` chỉ trên Dashboard/Documents đúng origin gửi FOREGROUND khi visible/focused, rate-limit30s phía trang; scheduler quyết định opt-in/network.

## 2. File chính và điểm vào

| File | Điểm vào/symbol | Vai trò |
|---|---|---|
| [`selection-toolbar.js`](../../js/shared/selection-toolbar.js) | `LHN_SELECTION_TOOLBAR.build/installTouchSelectionBridge` | Một định nghĩa actions/style/logo và bridge Android selection. |
| [`selection-toolbar.css`](../../css/shared/selection-toolbar.css) | cờ layout/labels/collapsible | Kiểu toolbar dùng chung web, preview, Documents. |
| [`heart-effects.js`](../../js/shared/heart-effects.js) | `LHN_HEART_EFFECTS` | Nhịp, tim bay, burst và hướng dẫn chung cho Overlay và Full Dictionary; consumer tự hủy khi đóng. |
| [`sheet-kit.js`](../../js/shared/sheet-kit.js) | `LHN_SHEET.attach/sync/locked/detach` | Khóa scroll, drag/grow/snap và scroll chaining trong sheet. |
| [`theme-tokens.js`](../../js/shared/theme-tokens.js) | `LHN_THEME` | Màu kính, scrollbar và CSS token chung. |
| [`custom-font.js`](../../js/shared/custom-font.js), [`icons.js`](../../js/shared/icons.js) | font setting, `LHN_ICONS` | Font web và icon. Không viết lại font file gốc. |
| [`search.js`](../../js/shared/search.js) | `LHN_INDEX_SEARCH`, `LHN_SEARCH` | Index/ranking/debounce/highlight. |
| [`site-icons.js`](../../js/shared/site-icons.js), [`site-brands.js`](../../js/shared/site-brands.js) | `LHN_SITE_ICONS`, `LHN_SITE_BRANDS` | Favicon origin/cache và icon nhãn hiệu/fallback. |
| [`thumbnails.js`](../../js/shared/thumbnails.js) | `LHN_THUMBNAILS` | Thumbnail URL an toàn, load/fallback dùng chung. |
| [`profile-menu.js`](../../js/shared/profile-menu.js), [`profile-menu.css`](../../css/shared/profile-menu.css) | `LHN_PROFILE_MENU` | Một markup, avatar, plan badge và CSS cho menu Dashboard/Trang chủ; Home attach/dispose, Dashboard giữ controller hiện có. |
| [`auth-popup.js`](../../js/shared/auth-popup.js) | `LHN_AUTH_POPUP` | Popup/sheet đăng nhập chuẩn. |

## 3. Luồng chính

- 717 pointer fix: Home root kín retarget pointerdown ở document thành `#keepit-home`, path ngoài không chứa menu/nút. Classify internal events tại ShadowRoot; document bỏ qua path chứa root.host và chỉ dismiss ngoài host. Root vẫn dismiss vùng Home ngoài menu/nút. Cả root/document pointerdown listeners được detach khi render lại. Không preventDefault/stopPropagation/delay hoặc thay click/action/router/auth/CSS. Không dùng `.click()` đơn lẻ làm bằng chứng pointer hoạt động; regression phải đi qua pointerdown/up/click (mouse/touch) và thao tác browser trusted.


- 716: Dashboard thay hai mount bằng `markup()/trigger()` trước dashboard.js; Home dùng cùng hàm trong ShadowRoot, stylesheet cục bộ dùng chung. `render(root,profile,t)` giữ một danh sách mục, identity, guest/signed visibility; plan() chỉ vẽ badge theo USAGE_STATUS, không quyết định entitlement. Registry icons.profile giữ nguyên cả keys/gesture SVG. Dashboard controller/settings/sync/plan vẫn là nguồn hành động.
- Home status/logout chỉ từ URL extension chính xác, không gọi Google/Drive connect. Status không hook afterLogin; logout dùng Auth thật và scheduler.stop hiện có. Các mục mở Dashboard Settings allowlist account/appearance/shortcuts/backup/about, cùng tab mới/cũ; Login mở luồng Account thật. Mở menu chỉ đọc trạng thái, không Sync/opt-in. Refresh có revision/dispose và listener cleanup khi đổi ngôn ngữ/theme; Escape/outside/resize/scroll/blur đóng.
- Thanh Thêm chỉ lấy KEEPIT_AUTH_PROFILE_VIEW: tên/username từ session còn hạn, không email/accountID/token; mở/visible đọc lại, không refresh mạng và không ghi storage. Avatar initial/data-image dùng chung helper; text escape, ảnh chỉ data:image allowlist. Thiếu ảnh dùng chữ đầu như Dashboard.


1. Consumers nạp helper trước khi gọi. Selection toolbar có guard nạp lại; web nạp sớm cho bridge của Keepit bar, Documents nạp cùng module. Preview chỉ dựng markup, không cài bridge.
2. `build({actions,style,logoAction,t})` chỉ dựng tính năng bật, gắn `data-kp-slot`. Style là dữ liệu; CSS không đọc số dạng. Logo action tắt thì chuyển sang tool bật đầu tiên.
3. `installTouchSelectionBridge()` là implementation duy nhất, chuyển selection sau nhấc tay thành mouseup. Giữ settle 900 ms, contextmenu 60 ms, chặn lúc đang chạm, chống lặp theo text/rect. Web truyền callback bỏ qua host; Documents dùng cùng bridge, không có cử chỉ copy.
4. Consumers gắn sheet qua `LHN_SHEET.attach`. Notes setup grow/scroll nằm ở `LHN_SIDEBAR.attachTouchSheet`; AI sheet ở `LHN_AI_SHEET`. Không viết drag handler thay thế trong file viewer.
5. Site icons resolve trên origin thật và cache vào storage; thumbnails dùng nguồn đã lưu/YouTube/fallback. Search chuẩn hóa, xếp hạng và tô chỗ khớp mà không sửa dữ liệu gốc.

## 4. Hợp đồng và quy tắc cần giữ

- Script thường đăng ký global `LHN_*`; guard bảo vệ nạp lặp. Public API thêm phải giữ callers cũ và thứ tự manifest/home/Dashboard.
- Style 0 chỉ logo; 1–8 là cờ radial/bar, nhãn và hover. Giữ slot trái/dưới/phải, logo default, master filters và idSuffix. Không tạo markup chọn chữ riêng cho từng surface.
- Bridge touch không mở giữa lúc kéo selection handles, không ghi đè bridge APK hay cài hai lần trên cùng document.
- Sheet quyết định một lần khi vượt slop: caret/range/horizontal scroll giữ native, list đang cuộn trả về đầu trước; phần còn lại drag/grow. Dùng sheet CSS zoom để chuẩn hóa tọa độ. Không khóa html bằng overflow:hidden.
- `attach` cùng element chỉ cập nhật options, không nhân listener. Chỉ khi sheet mở mới khóa touch/wheel/scroll keys; `ctrl+wheel`/pinch và editor vẫn hoạt động. Đóng/removed phải nhả lock/timer.
- Favicon chỉ request chính origin, không dịch vụ favicon ngoài; thumbnail data URL ảnh được phép, nội dung tệp không gửi tới máy chủ để tạo ảnh.
- `custom-font` bỏ website disabled; theme đổi ở token chung. File original do renderer quyết định font/hình học.

- `tool-translate/read/word-class/notes/ai/ocr` là nguồn glyph chung cho toolbar Documents (`applyIcons`) và thanh/main sheet (`render` qua alias). Nạp icons trước keepit-bar; thay glyph tại đây, giữ kích thước/stroke theo control native, không copy path về consumer.

- `file-kind-pdf/docx/pptx/image` giữ đúng glyph đã duyệt trong demo nhãn v5 option3, kể cả PDF scale88% và ảnh núi ngắn. `render` trả SVG thuần; consumer Documents sở hữu màu đặc, nền nhạt, kích thước và nhãn i18n, không đặt màu toàn cục cho mọi lucide.

## 5. Kiểm tra và xác minh

Kiểm syntax/refs/guard; Chromium thật kiểm toolbar, touch, sheets, Reader/source isolation trên web/homepage/Documents. Mô phỏng không thay Firefox/Edge Android thật; QA chưa xác nhận giữ trong `PROJECT.md`.
