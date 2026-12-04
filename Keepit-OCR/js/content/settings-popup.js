/* v3.5.768: Cài đặt mở NGAY trên trang web đang xem (như popup Đăng nhập, js/content/sign-in-popup.js), không chuyển
   sang Bảng quản lý. Khung = chính Bảng quản lý ở chế độ nhúng (js/dashboard/settings-embed.js): cùng hộp Cài đặt,
   cùng responsive, kéo xuống / bấm nền để đóng. Kính mờ trong khung không làm mờ được trang bên dưới → lớp làm mờ
   vẽ ở đây, sau khung. background.js chuyển OPEN_DASHBOARD_SETTINGS từ trang web sang đây (KEEPIT_SETTINGS_POPUP);
   không mở được (trang chặn, quá 6 giây) → Bảng quản lý như cũ.
   Khung giữ lại sau khi đóng → lần sau mở ngay; chạm/rê vào nút Cài đặt là nạp trước (prewarm). */
(() => {
  if (window.top !== window || !/^https?:$/.test(location.protocol) || !globalThis.LHN_MESSAGING) return;
  const API = globalThis.browser, ORIGIN = new URL(API.runtime.getURL("")).origin;
  let host = null, frame = null, shade = null, token = "", loading = null, markReady = null, wanted = null, revealTimer = 0;

  function teardown() { host?.remove(); host = frame = shade = null; token = ""; loading = null; wanted = null; }
  function build() {
    host = document.createElement("keepit-settings");
    // v3.5.769: ẩn bằng opacity, KHÔNG visibility:hidden — Chrome ngừng vẽ / requestAnimationFrame của khung khác nguồn bị
    // visibility:hidden (ThrottleDisplayNoneAndVisibilityHiddenCrossOriginIframes) → hộp Cài đặt trong khung không bao giờ báo "opened"
    host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none;opacity:0;transition:opacity .2s ease;";
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) host.style.transition = "none";
    const root = host.attachShadow({ mode:"closed" });
    shade = document.createElement("div");
    // v3.5.774: chỉ làm mờ phần nằm dưới hộp Cài đặt (khung báo vị trí), cùng độ mờ kính của Bảng quản lý; trước đây mờ 14px cả trang → nặng hơn hẳn Bảng quản lý
    shade.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;opacity:0;-webkit-backdrop-filter:blur(24px) saturate(1.6);backdrop-filter:blur(24px) saturate(1.6);transition:opacity .2s ease;";
    frame = document.createElement("iframe");
    frame.title = "Keepit"; frame.setAttribute("allowtransparency", "true");
    frame.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0;margin:0;padding:0;background:transparent;color-scheme:normal;";
    frame.src = `${API.runtime.getURL("pages/dashboard.html")}?settingsEmbed=${encodeURIComponent(token)}`;
    root.append(shade, frame);
    document.documentElement.appendChild(host);
  }
  function load() {
    if (loading) return loading;
    loading = (async () => {
      const r = await LHN_MESSAGING.sendMessage({ type:"KEEPIT_SETTINGS_EMBED_TOKEN" }).catch(() => null);
      if (!r?.token) throw new Error("settingsEmbedUnavailable");
      token = r.token; build();
      await new Promise((resolve, reject) => { markReady = resolve; setTimeout(() => reject(new Error("settingsEmbedTimeout")), 6000); });
    })();
    loading.catch(teardown);
    return loading;
  }
  // trang web tự xoá khung (SPA) → gắn lại sẽ nạp lại trang nhúng → làm lại từ đầu
  const alive = () => host?.isConnected && frame?.contentWindow;
  function show() {
    clearTimeout(revealTimer);
    if (!host) return;
    host.style.opacity = "1"; host.style.pointerEvents = "auto";
    requestAnimationFrame(() => { if (shade) shade.style.opacity = "1"; });
    frame.focus();
  }
  function hide() {
    clearTimeout(revealTimer);
    if (!host) return;
    if (shade) shade.style.opacity = "0";
    host.style.pointerEvents = "none";
    host.style.opacity = "0";
  }
  async function open(tab, targeted) {
    if (host && !alive()) teardown();
    wanted = tab || "account";
    try { await load(); } catch { return false; }
    if (!alive()) return false;
    frame.contentWindow.postMessage({ type:"keepit-settings", cmd:"open", tab:wanted, targeted:targeted === true, token }, ORIGIN);
    revealTimer = setTimeout(show, 350);   // v3.5.769: khung chưa kịp báo "opened" (máy chậm) → vẫn hiện, không để bấm Cài đặt mà không thấy gì
    return true;
  }
  addEventListener("message", event => {
    const data = event.data;
    if (!frame || event.source !== frame.contentWindow || event.origin !== ORIGIN || data?.type !== "keepit-settings" || data.token !== token) return;
    if (data.event === "ready") markReady?.();
    else if (data.event === "opened") show();
    else if (data.event === "closed") hide();
    else if (data.event === "rect" && shade) {
      const { x, y, w, h, r } = data.rect || {};
      if (![x, y, w, h].every(Number.isFinite)) return;
      Object.assign(shade.style, { left:`${x}px`, top:`${y}px`, width:`${Math.max(0, w)}px`, height:`${Math.max(0, h)}px`, borderRadius:/^[\d.\spx%]{1,60}$/.test(r || "") ? r : "0px" });
    }
  });
  LHN_MESSAGING.onMessage.addListener(message => {
    if (message?.type !== "KEEPIT_SETTINGS_POPUP") return;
    return open(message.settingsTab, message.targeted).then(ok => ({ ok }), () => ({ ok:false }));
  });
  globalThis.LHN_SETTINGS_POPUP = Object.freeze({ prewarm:() => { if (host && !alive()) teardown(); void load().catch(() => {}); } });
})();
