/* v3.5.760: hết lượt khách → popup Đăng nhập hiện NGAY trên trang web đang mở (không chuyển sang Bảng quản lý).
   Cùng markup (js/shared/auth-popup.js) và CSS (css/dashboard/settings.css, khối "Popup Đăng nhập") với Dashboard,
   đặt trong shadow root đóng. Đăng nhập Google xong → popup đóng, người dùng ở lại trang.
   background.js promptSignIn() gửi KEEPIT_SIGN_IN_POPUP; trang không chạy được content script → Dashboard như cũ. */
(() => {
  if (window.top !== window || !/^https?:$/.test(location.protocol) || !globalThis.LHN_AUTH_POPUP || !globalThis.LHN_MESSAGING) return;
  const API = globalThis.browser;
  const DARK_Q = matchMedia("(prefers-color-scheme: dark)");
  let settings = {}, host = null, root = null, link = null, dialog = null, popup = null, busy = false, legalDoc = "terms", noticeDialog = null;
  const lang = () => { const c = globalThis.LHN_LANGUAGES?.languageFor?.(settings) || "en"; return ["vi", "en", "ko"].includes(c) ? c : "en"; };
  const t = key => globalThis.LHN_LANGUAGES?.t?.(key, {}, lang()) || key;
  const isDark = () => settings.sidebarTheme === "dark" || (settings.sidebarTheme !== "light" && DARK_Q.matches);
  const $ = id => root?.getElementById(id);

  function showError(text) { const el = $("profileAuthError"); if (!el) return; el.textContent = text; el.hidden = !text; }
  function setLegal(open) { const panel = $("profileLegalPanel"); if (!panel) return; panel.classList.toggle("is-open", !!open); panel.setAttribute("aria-hidden", open ? "false" : "true"); }

  function build() {
    host = document.createElement("keepit-sign-in");
    host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none;";
    root = host.attachShadow({ mode:"closed" });
    link = document.createElement("link");
    link.rel = "stylesheet"; link.href = API.runtime.getURL("css/dashboard/settings.css");
    const ready = new Promise(resolve => { link.onload = link.onerror = resolve; });
    dialog = document.createElement("dialog");
    dialog.id = "profileAuthDialog"; dialog.className = "profile-auth-dialog"; dialog.style.pointerEvents = "auto";
    dialog.innerHTML = globalThis.LHN_AUTH_POPUP.markup(t);
    root.append(link, dialog);
    popup = globalThis.LHN_AUTH_POPUP.attach(dialog, { dark:isDark, coarse:() => matchMedia("(pointer: coarse)").matches });
    dialog.addEventListener("click", event => { if (event.target === dialog) popup.close(); });
    // v3.5.762: đóng thì GIỮ khung trên trang (như Dashboard) — gỡ ra rồi gắn lại thì CSS nạp lại, popup hiện trước khi có CSS → mất hiệu ứng
    dialog.addEventListener("close", () => setLegal(false));
    $("profileAuthForm").addEventListener("submit", event => { event.preventDefault(); showError(t("authGoogleOnly")); });
    $("profileGoogleLogin").addEventListener("click", event => { if (event.isTrusted) void signIn(globalThis.LHN_AUTH_POPUP.anchor(event)); });
    for (const button of root.querySelectorAll("[data-legal]")) button.addEventListener("click", () => {
      const terms = button.dataset.legal === "terms"; legalDoc = terms ? "terms" : "privacy";
      $("profileLegalTitle").textContent = t(terms ? "profileTermsLink" : "profilePrivacyLink");
      $("profileLegalBody").textContent = t(terms ? "profileTermsBody" : "profilePrivacyBody");
      setLegal(true);
    });
    $("profileLegalClose").addEventListener("click", () => setLegal(false));
    $("profileLegalFull").addEventListener("click", () => { void LHN_MESSAGING.sendMessage({ type:"OPEN_LEGAL", doc:legalDoc }).catch(() => {}); });
    return ready;
  }

  async function open(reason = true) {
    settings = (await globalThis.LHN_SETTINGS?.get?.().catch(() => null)) || {};
    const fresh = !dialog;
    let ready = fresh ? build() : Promise.resolve();
    if (!host.isConnected) {
      // trang web tự xoá khung (SPA): gắn lại và đợi CSS nạp lại xong rồi mới mở, để còn hiệu ứng
      if (!fresh) ready = new Promise(resolve => { link.addEventListener("load", resolve, { once:true }); link.addEventListener("error", resolve, { once:true }); setTimeout(resolve, 400); });
      document.documentElement.appendChild(host);
    }
    await ready;
    popup.sync();
    if (!dialog.open) dialog.showModal();
    showError(reason ? t("usageGuestLimit") : "");
    if (!matchMedia("(pointer: coarse)").matches) $("profileGoogleLogin").focus(); else document.activeElement?.blur?.();
  }

  async function signIn(anchor = null) {
    if (busy) return;
    busy = true;
    const google = $("profileGoogleLogin"); google.disabled = true; google.setAttribute("aria-busy", "true");
    showError("");
    try {
      const result = await LHN_MESSAGING.sendMessage({ type:"KEEPIT_AUTH_GOOGLE", ...(anchor ? { anchor } : {}) });
      if (result?.ok && result.profile) { popup.close(); if (result.notice) showNotice(result.notice); return; }
      // v3.5.783: locked account → Login popup gives way to the lock notice (same card/sheet, same as the Dashboard)
      if (result?.notice) { popup.close({ immediate:true }); showNotice(result.notice); return; }
      if (result?.error !== "authCancelled") showError(t(result?.error || "authFailed"));
    } catch { showError(t("authNetwork")); }
    finally { busy = false; google.disabled = false; google.removeAttribute("aria-busy"); }
  }

  function showNotice(notice) {
    if (!root) return;
    if (!noticeDialog) {
      noticeDialog = document.createElement("dialog");
      noticeDialog.className = "profile-auth-dialog kp-account-notice-dialog"; noticeDialog.style.pointerEvents = "auto";
      root.append(noticeDialog);
      globalThis.LHN_AUTH_POPUP.attachNotice(noticeDialog);
      // v3.5.786: "Tài khoản đang chờ xoá" after signing in again → [Khôi phục tài khoản] restores (then "Đã khôi phục");
      // [Đăng xuất] or closing leaves the deletion scheduled.
      noticeDialog.addEventListener("close", () => {
        const offer = noticeDialog.dataset.kind === "pending" && noticeDialog.querySelector("#accountStatusNoticeAlt")?.hidden === false;
        if (!offer) return;
        if (noticeDialog.returnValue !== "restore") { void LHN_MESSAGING.sendMessage({ type:"KEEPIT_AUTH_PENDING_SIGN_OUT" }).catch(() => {}); return; }
        void LHN_MESSAGING.sendMessage({ type:"KEEPIT_AUTH_RESTORE" }).then(result => {
          if (result?.ok && result.profile) showNotice({ kind:"restored", at:Date.now() });
          else if (result?.notice) showNotice(result.notice);
          else showNotice({ kind:"pending", at:Date.now(), restoreFailed:true });
        }).catch(() => {});
      });
    }
    if (noticeDialog.open) return;
    noticeDialog.classList.toggle("is-dark", isDark());
    noticeDialog.classList.toggle("is-coarse", matchMedia("(pointer: coarse)").matches);
    const tv = (key, vars = {}) => globalThis.LHN_LANGUAGES?.t?.(key, vars, lang()) || key;
    if (globalThis.LHN_AUTH_POPUP.fillNotice(noticeDialog, notice, tv, lang())) noticeDialog.showModal();
  }

  // v3.5.761: ☰ › Đăng nhập trên trang web (js/content/keepit-bar.js): khách → popup ngay tại trang; đã đăng nhập → Cài đặt › Tài khoản (v3.5.768: ngay tại trang)
  async function account() {
    const r = await LHN_MESSAGING.sendMessage({ type:"KEEPIT_AUTH_PROFILE_VIEW" }).catch(() => null);
    if (r?.ok && !r.profile) return open(false);
    return LHN_MESSAGING.sendMessage({ type:"OPEN_DASHBOARD_SETTINGS", settingsTab:"account" }).catch(() => null);   // v3.5.768: Cài đặt › Tài khoản ngay tại trang (settings-popup.js), lỗi → Dashboard
  }
  // v3.5.768: mở sheet Keepit (khách) → dựng sẵn khung ẩn + nạp CSS trước; bấm Đăng nhập là popup hiện ngay, không chờ CSS
  async function prewarm() {
    if (dialog) return;
    settings = (await globalThis.LHN_SETTINGS?.get?.().catch(() => null)) || {};
    if (dialog) return;
    void build(); document.documentElement.appendChild(host);
  }
  globalThis.LHN_SIGN_IN_POPUP = Object.freeze({ account, prewarm });
  LHN_MESSAGING.onMessage.addListener(message => {
    if (message?.type !== "KEEPIT_SIGN_IN_POPUP") return;
    return open().then(() => ({ ok:true }), () => ({ ok:false }));
  });
})();
