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
  const post = event => { try { parent.postMessage({ type:"keepit-settings", event, token }, "*"); } catch {} };   // chỉ báo mở/đóng, không kèm dữ liệu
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
    let sent = false; const opened = () => { if (!sent) { sent = true; post("opened"); } };
    requestAnimationFrame(() => requestAnimationFrame(opened)); setTimeout(opened, 120);   // v3.5.769: khung bị trình duyệt hãm vẽ vẫn báo được
  });
})();
