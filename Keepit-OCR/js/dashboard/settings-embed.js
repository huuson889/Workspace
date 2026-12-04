/* v3.5.768: Cài đặt mở ngay trên trang web — js/content/settings-popup.js nhúng chính Bảng quản lý vào khung
   (?settingsEmbed=<mã>), chỉ hiện hộp Cài đặt (cùng markup / CSS / code, cùng responsive, kéo xuống & bấm nền để đóng).
   Nạp trong <head>: bị nhúng thì ẩn cả trang ngay; chỉ hiện hộp thoại khi background xác nhận mã do chính tab này
   xin (trang web khác tự nhúng Bảng quản lý → trống, không bấm lừa được). */
(() => {
  if (window.top === window) return;
  const root = document.documentElement, token = new URLSearchParams(location.search).get("settingsEmbed") || "";
  root.classList.add("kp-settings-embed");
  // v3.5.770: bỏ ngay lớp "chờ giao diện" (nền #000 + color-scheme:dark). Lớp này chỉ được gỡ sau 2 requestAnimationFrame,
  // mà khung ẩn trên trang web bị trình duyệt hãm vẽ → lớp ở lại → color-scheme khác khung chứa → Chrome tô nền khung đen kín cả trang.
  root.classList.remove("dashboard-theme-pending");
  if (!/^[\w-]{20,80}$/.test(token)) return;
  let approved = false;
  const post = (event, rect) => { try { parent.postMessage({ type:"keepit-settings", event, token, ...(rect ? { rect } : {}) }, "*"); } catch {} };   // chỉ báo mở/đóng + khung hình hộp, không kèm dữ liệu
  // v3.5.774: kính của hộp Cài đặt không làm mờ được trang web nằm ngoài khung → báo vị trí/cỡ/bo góc của hộp (chỉ hình học)
  // để trang chứa làm mờ ĐÚNG phần dưới hộp, như trên Bảng quản lý; phần còn lại chỉ phủ ::backdrop nhạt như Bảng quản lý
  let lastRect = "", tracking = false;
  const track = () => {
    const dialog = document.getElementById("dashboardSettingsDialog");
    if (!dialog?.open) { tracking = false; if (lastRect) { lastRect = ""; post("rect", { x:0, y:0, w:0, h:0, r:"0px" }); } return; }
    const box = dialog.getBoundingClientRect(), rect = { x:Math.round(box.left), y:Math.round(box.top), w:Math.round(box.width), h:Math.round(box.height), r:getComputedStyle(dialog).borderRadius };
    const key = JSON.stringify(rect);
    if (key !== lastRect) { lastRect = key; post("rect", rect); }
    requestAnimationFrame(track);
  };
  const startTracking = () => { if (!tracking) { tracking = true; track(); } setTimeout(() => { if (lastRect === "") track(); }, 120); };
  document.addEventListener("keepit:dashboard-ready", async () => {
    const result = await globalThis.LHN_MESSAGING?.sendMessage({ type:"KEEPIT_SETTINGS_EMBED_CHECK", token }).catch(() => null);
    if (!result?.ok) return;
    approved = true; root.classList.add("kp-settings-embed-ok");
    const dialog = document.getElementById("dashboardSettingsDialog");
    dialog?.addEventListener("close", () => post("closed"));
    post("ready");
  }, { once:true });
  addEventListener("message", event => {
    const data = event.data;
    if (!approved || event.source !== parent || data?.type !== "keepit-settings" || data.token !== token || data.cmd !== "open") return;
    const tabs = globalThis.LHN_CONFIG?.DASHBOARD_SETTINGS_TABS || [], direct = tabs.includes(data.tab);
    globalThis.openDashboardSettings?.(direct ? data.tab : "account", false, direct && data.targeted === true);   // như Dashboard: nút Cài đặt = danh sách, lối tắt = vào thẳng mục
    let sent = false; const opened = () => { if (!sent) { sent = true; startTracking(); post("opened"); } };
    requestAnimationFrame(() => requestAnimationFrame(opened)); setTimeout(opened, 120);   // v3.5.769: khung bị trình duyệt hãm vẽ vẫn báo được
  });
})();
