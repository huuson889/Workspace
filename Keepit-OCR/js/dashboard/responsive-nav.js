// Responsive navigation for the Dashboard (phone < 600px, tablet portrait 600–899px).
// UI only: every action clicks an existing Dashboard control, so view switching, settings and study keep
// their own logic. No storage or messaging here. Layout lives in css/dashboard/responsive.css.
(() => {
  "use strict";
  const PHONE = matchMedia("(max-width: 599.98px)");
  const NOTES_SINGLE = matchMedia("(aspect-ratio < 1/1)");
  const RAIL = matchMedia("(min-width: 600px) and (max-width: 899.98px)");
  const TEXT = {
    en:{ overview:"Overview", review:"Review", notes:"Notes", dictation:"Dictation", more:"More", settings:"Settings", account:"Account", back:"Back", close:"Close"},
    vi:{ overview:"Tổng quan", review:"Ôn tập", notes:"Ghi chú", dictation:"Chính tả", more:"Thêm", settings:"Cài đặt", account:"Tài khoản", back:"Quay lại", close:"Đóng"},
    ko:{ overview:"개요", review:"복습", notes:"노트", dictation:"받아쓰기", more:"더보기", settings:"설정", account:"계정", back:"뒤로", close:"닫기"}
  };
  const lang = () => { const value = String(document.documentElement.lang || "vi").slice(0, 2).toLowerCase(); return TEXT[value] ? value : "en"; };
  const tr = key => TEXT[lang()][key] || TEXT.en[key] || key;
  const SVG = {
    more:'<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
    back:'<path d="m15 18-6-6 6-6"/>',
    user:'<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  };
  const svg = (inner, viewBox = "0 0 24 24") => `<svg viewBox="${viewBox}" aria-hidden="true">${inner}</svg>`;
  const sidebar = document.getElementById("dashboardSidebar");
  const scroller = document.getElementById("dashboardScroller");
  if (!sidebar || !scroller) return;
  const navItem = selector => sidebar.querySelector(selector);
  const iconOf = selector => navItem(selector)?.querySelector(".reference-nav-icon svg")?.outerHTML || "";
  const click = element => element?.dispatchEvent(new MouseEvent("click", { bubbles:true, cancelable:true, view:window }));
  const TABS = [
    { id:"overview", sel:'[data-dashboard-view="overview"]' },
    { id:"review", sel:'[data-dashboard-action="flashcards"]' },
    { id:"notes", sel:'[data-dashboard-view="highlights-notes"]' },
    { id:"dictation", sel:'[data-dashboard-view="dictation"]' },
    { id:"more" }
  ];

  // ---------- bottom tab bar (phone) ----------
  const tabbar = document.createElement("nav");
  tabbar.className = "rn-tabbar"; tabbar.setAttribute("aria-label", "Keepit");
  tabbar.innerHTML = TABS.map(tab => `<button type="button" class="rn-tab" data-rn-tab="${tab.id}"><span class="rn-ico">${tab.sel ? iconOf(tab.sel) : svg(SVG.more)}${tab.id === "review" ? '<span class="rn-badge" hidden></span>' : ""}</span><span class="rn-lb"></span></button>`).join("");
  document.body.appendChild(tabbar);

  // ---------- sheet (Thêm) ----------
  const backdrop = document.createElement("div"); backdrop.className = "rn-backdrop";
  const sheet = document.createElement("div"); sheet.className = "rn-sheet"; sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true");
  const tip = document.createElement("div"); tip.className = "rn-tip"; tip.setAttribute("aria-hidden", "true");
  document.body.append(backdrop, sheet, tip);
  function renderSheet() {
    const themeText = document.getElementById("dashboardSidebarThemeText")?.textContent || "";
    const themeIcon = document.querySelector("#dashboardSidebarThemeToggle .reference-nav-icon")?.innerHTML || "";
    sheet.innerHTML = `<div class="rn-grab"></div>
      <div class="rn-sh-head"><span class="rn-logo"><svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="kpLogoNav" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#kpLogoNav)" stroke="none"/><g transform="translate(32 0) scale(-1 1)"><g transform="translate(-4.187 -2.393) scale(0.299065)"><path fill="#fff" stroke="none" d="M 35 32 C 34 32 33.5 34 33.2 37 C 31.3 51 34.3 65 42 74 C 48.5 81.5 57 84.6 67 84.5 C 77.5 84.4 84.2 80.3 89.7 73.4 C 92.5 77.3 94.3 81.5 95.4 86.8 C 95.9 89.6 97.8 90.9 99.9 90.2 C 102.1 89.5 102.9 87.5 101.8 84.7 C 98.6 75.9 93.3 69.4 85.4 65.1 C 79.7 62 72.9 61.1 66.1 59.6 C 58.9 58 53.1 54.9 51.6 49.4 C 55.3 52.8 60.2 54.8 67.5 55.8 C 78.7 57.3 87.7 58.3 94.7 65 C 97.3 54.1 92 44.5 82.5 39.9 C 75.4 36.4 68 36.8 59.7 37.6 C 48.6 38.8 41.9 38.6 36.5 32.8 C 36 32.3 35.5 32 35 32 Z"/></g></g></svg></span><span>Keepit</span><button type="button" class="rn-x" data-rn="close" aria-label="${tr("close")}">×</button></div>
      <button type="button" class="rn-row" data-rn="documents">${iconOf('[data-dashboard-view="documents"]')}<span>${globalThis.LHN_LANGUAGES.t("docs_title", {}, lang())}</span></button>
      <button type="button" class="rn-row" data-rn="settings">${globalThis.LHN_ICONS.render("settings")}<span>${tr("settings")}</span></button>
      <button type="button" class="rn-row" data-rn="theme">${themeIcon}<span>${themeText}</span></button>
      <button type="button" class="rn-row" data-rn="account">${svg(SVG.user)}<span>${tr("account")}</span><span class="rn-sub">${document.getElementById("profileMenuToggleName")?.textContent || ""}</span></button>`;
  }
  function openSheet() { renderSheet(); sheet.classList.add("open"); backdrop.classList.add("open"); }
  function closeSheet() { sheet.classList.remove("open"); backdrop.classList.remove("open"); sheet.style.transform = ""; }
  backdrop.addEventListener("click", closeSheet);
  sheet.addEventListener("click", event => {
    const action = event.target.closest("[data-rn]")?.dataset.rn;
    if (!action) return;
    closeSheet();
    if (action === "documents") click(navItem('[data-dashboard-view="documents"]'));
    else if (action === "settings") click(document.getElementById("dashboardSidebarSettings"));
    else if (action === "account") click(document.querySelector('#profileMenu [data-profile-menu-action="account"]'));
    else if (action === "theme") click(document.getElementById("dashboardSidebarThemeToggle"));
  });
  // drag the sheet down to close
  let dragY = null;
  sheet.addEventListener("touchstart", event => { dragY = sheet.scrollTop <= 0 ? event.touches[0].clientY : null; }, { passive:true });
  sheet.addEventListener("touchmove", event => { if (dragY === null) return; const dy = event.touches[0].clientY - dragY; if (dy > 0) sheet.style.transform = `translateY(${dy}px)`; }, { passive:true });
  sheet.addEventListener("touchend", event => { if (dragY === null) return; const dy = event.changedTouches[0].clientY - dragY; dragY = null; sheet.style.transform = ""; if (dy > 90) closeSheet(); });

  tabbar.addEventListener("click", event => {
    const id = event.target.closest("[data-rn-tab]")?.dataset.rnTab;
    if (!id) return;
    if (id === "more") { openSheet(); return; }
    closeNotesDetail(false);
    click(navItem(TABS.find(tab => tab.id === id).sel));
    showTabbar();
  });

  function relabel() {
    TABS.forEach(tab => { const label = tabbar.querySelector(`[data-rn-tab="${tab.id}"] .rn-lb`); if (label) label.textContent = tr(tab.id); tabbar.querySelector(`[data-rn-tab="${tab.id}"]`)?.setAttribute("aria-label", tr(tab.id)); });
    document.querySelectorAll(".rn-back, .rn-set-back").forEach(button => button.setAttribute("aria-label", tr("back")));
  }
  function syncActive() {
    const view = sidebar.querySelector("[data-dashboard-view].is-active")?.dataset.dashboardView || "overview";
    const id = { overview:"overview", "highlights-notes":"notes", dictation:"dictation", documents:"more" }[view] || "overview";
    tabbar.querySelectorAll("[data-rn-tab]").forEach(button => button.classList.toggle("is-active", button.dataset.rnTab === id));
    if (view !== "highlights-notes") closeNotesDetail(false);
  }
  function syncBadge() {
    const due = parseInt(document.getElementById("overviewDueCount")?.textContent || "0", 10) || 0;
    const badge = tabbar.querySelector(".rn-badge");
    if (badge) { badge.hidden = due <= 0; badge.textContent = due > 99 ? "99+" : String(due); }
  }

  // ---------- hide the tab bar while scrolling down ----------
  let lastTop = 0, travel = 0;
  function showTabbar() { tabbar.classList.remove("rn-hide"); travel = 0; }
  document.addEventListener("scroll", event => {
    if (!PHONE.matches) return;
    const target = event.target === document ? document.scrollingElement : event.target;
    if (!target || target.nodeType !== 1 || !scroller.contains(target) && target !== scroller) return;
    const top = target.scrollTop, delta = top - lastTop; lastTop = top;
    if (Math.abs(delta) > 400) { travel = 0; return; }            // view switch / restore jump
    if ((delta > 0) !== (travel > 0)) travel = 0;
    travel += delta;
    if (top < 8 || target.scrollHeight - target.clientHeight - top < 4) showTabbar();
    else if (travel > 14) tabbar.classList.add("rn-hide");
    else if (travel < -14) showTabbar();
  }, { capture:true, passive:true });

  // ---------- Highlights & Notes: list → detail (portrait) ----------
  const notesHeader = document.getElementById("notesHeader");
  if (notesHeader) {
    const back = document.createElement("button");
    back.type = "button"; back.className = "rn-back icon-button"; back.innerHTML = svg(SVG.back);
    back.addEventListener("click", () => closeNotesDetail(true));
    notesHeader.prepend(back);
  }
  let notesDetailState = false, notesSourceScrollTop = 0;
  function openNotesDetail() {
    if (!NOTES_SINGLE.matches || document.body.classList.contains("rn-hn-detail")) return;
    notesSourceScrollTop = scroller.scrollTop;
    document.body.classList.add("rn-hn-detail");
    const workspace = notesHeader.closest(".workspace");
    const cover = document.getElementById("dashboardSharedTopbar")?.getBoundingClientRect().height || 0;
    scroller.scrollTop = Math.max(0, scroller.scrollTop + workspace.getBoundingClientRect().top - scroller.getBoundingClientRect().top - cover - 12);
    const cards = document.getElementById("notesList"); if (cards) cards.scrollTop = 0;
    showTabbar();
    try { history.pushState({ rnDetail:true }, ""); notesDetailState = true; } catch { notesDetailState = false; }
  }
  function closeNotesDetail(viaBack) {
    if (!document.body.classList.contains("rn-hn-detail")) return;
    if (viaBack && notesDetailState) { history.back(); return; }   // popstate finishes the close
    document.body.classList.remove("rn-hn-detail"); notesDetailState = false;
    if (sidebar.querySelector('[data-dashboard-view].is-active')?.dataset.dashboardView === "highlights-notes") scroller.scrollTop = notesSourceScrollTop;
  }
  document.getElementById("sourceList")?.addEventListener("click", event => { if (event.target.closest(".source-item")) openNotesDetail(); });
  document.getElementById("sourceList")?.addEventListener("keydown", event => { if ((event.key === "Enter" || event.key === " ") && event.target.closest(".source-item")) openNotesDetail(); });

  // ---------- Settings (docs/ui-layout.md): dọc + điện thoại ngang = sheet từ đáy; điện thoại dọc = danh sách → trang con; còn lại = 2 cột ----------
  // sheet từ đáy (vuốt xuống để đóng): dọc + điện thoại ngang (cao < 500px)
  const SHEET = matchMedia("(orientation: portrait), (orientation: landscape) and (max-height: 499.98px)");
  const PUSH = matchMedia("(orientation: portrait) and (max-width: 699.98px)");
  const COARSE = matchMedia("(pointer: coarse)");
  const syncCoarse = () => document.documentElement.classList.toggle("kp-coarse", COARSE.matches);
  syncCoarse(); COARSE.addEventListener?.("change", syncCoarse);
  // cảm ứng + có chuột/bàn phím (tablet có bàn phím, laptop cảm ứng): trang Cử chỉ có thêm nút chuyển sang Phím tắt
  const ANYFINE = matchMedia("(any-pointer: fine)");
  const syncFine = () => document.documentElement.classList.toggle("kp-anyfine", ANYFINE.matches);
  syncFine(); ANYFINE.addEventListener?.("change", syncFine);
  // tên mục đang mở = phần chữ đang hiện (mục Phím tắt có 2 tên: Phím tắt / Cử chỉ)
  const navLabel = item => [...(item?.querySelectorAll(":scope > span") || [])].filter(span => getComputedStyle(span).display !== "none").map(span => span.textContent.trim()).join(" ");
  const settingsDialog = document.getElementById("dashboardSettingsDialog");
  // Settings inside the Keepit bar sheet (?openSettings=1&sheet=1): the outer sheet handles dragging
  const SHEET_EMBED = window.top !== window && new URLSearchParams(location.search).get("sheet") === "1";
  const SETTINGS_POPUP = matchMedia("(orientation: landscape) and (min-height: 500px)");
  let settingsPanelState = false, ignorePop = false;
  const settingsSearch = settingsDialog?.querySelector(".settings-search");
  const settingsInput = settingsDialog?.querySelector("#settingsSearch");
  const settingsTitle = document.createElement("span");
  settingsTitle.className = "rn-set-title";
  if (settingsDialog) {
    const nav = settingsDialog.querySelector(".settings-window-nav");
    const topbar = settingsDialog.querySelector(".settings-window-topbar");
    let back = topbar?.querySelector(".rn-set-back");
    if (!back) { back = document.createElement("button"); back.type = "button"; back.className = "rn-set-back"; topbar?.prepend(back); }
    back.innerHTML = svg(SVG.back);
    // ‹: trang con (điện thoại dọc) = về danh sách; trang danh sách / 2 cột trong sheet (điện thoại, máy tính bảng dọc) = đóng Cài đặt, về Bảng quản lý
    // (sheet trong thanh Keepit: sheet_embed.js bắt trước → về menu ☰)
    back.addEventListener("click", () => { if (PUSH.matches && settingsDialog.classList.contains("rn-set-panel")) setSettingsPanel(false, true); else settingsDialog.close(); });
    settingsDialog.querySelector(".settings-window-title")?.appendChild(settingsTitle);
    // v3.5.779: bấm mục ở sidebar không cuộn sidebar (mục vừa bấm đang nằm trong tầm nhìn)
    nav?.addEventListener("click", event => { if (event.target.closest("[data-settings-tab]")) setSettingsPanel(true); });
    settingsInput?.addEventListener("input", syncSettingsSearch);
    // Cử chỉ | Phím tắt
    // máy tính: cũng có Cử chỉ | Phím tắt như máy tính bảng, nhưng mở mục là vào Phím tắt trước; cảm ứng: Cử chỉ trước
    const modeTabs = [...settingsDialog.querySelectorAll(".settings-shortcut-mode [data-kp-mode]")];
    const setKeysMode = mode => {
      settingsDialog.classList.toggle("kp-show-keys", mode === "keys");
      modeTabs.forEach(other => { const on = other.dataset.kpMode === mode; other.classList.toggle("is-selected", on); other.setAttribute("aria-selected", String(on)); });
    };
    const isCoarse = () => document.documentElement.classList.contains("kp-coarse");
    const defaultKeysMode = () => setKeysMode(isCoarse() ? "gestures" : "keys");
    modeTabs.forEach(tab => tab.addEventListener("click", () => setKeysMode(tab.dataset.kpMode)));
    defaultKeysMode();
    let wasCoarse = isCoarse();   // đổi chuột ↔ cảm ứng (html.kp-coarse) → về mục mặc định của thiết bị
    new MutationObserver(() => { if (isCoarse() !== wasCoarse) { wasCoarse = isCoarse(); defaultKeysMode(); } }).observe(document.documentElement, { attributes:true, attributeFilter:["class"] });
    nav?.addEventListener("click", event => { if (event.target.closest('[data-settings-tab="shortcuts"]')) defaultKeysMode(); });
    placeSettingsSearch();
    // 2 cột: ô tìm dính đầu cột nội dung; chỉ khi nội dung cuộn xuống dưới nó mới hiện nền (không lồng blur trong kính → không rung, trong sheet cũng đúng)
    const settingsContent = settingsDialog.querySelector(".settings-window-content");
    settingsContent?.addEventListener("scroll", () => settingsContent.classList.toggle("kp-scrolled", settingsContent.scrollTop > 2), { passive:true });
    SETTINGS_POPUP.addEventListener?.("change", placeSettingsSearch);
    PUSH.addEventListener?.("change", () => { placeSettingsSearch(); if (!PUSH.matches) settingsDialog.classList.remove("rn-set-panel", "rn-set-searching"); else syncSettingsSearch(); });
    settingsDialog.addEventListener("keepit:settings-navigate", navigateSettings);
    new MutationObserver(() => {
      // mở: focus vào chính hộp thoại (không phải nút ‹ / ✕ / phóng to → không hiện viền focus đen); Tab vẫn đi tiếp như thường
      if (settingsDialog.open) { if (settingsDialog.querySelector('[data-settings-tab="shortcuts"].is-active')) defaultKeysMode(); navigateSettings(); settingsDialog.tabIndex = -1; requestAnimationFrame(() => { if (settingsDialog.open && !settingsDialog.contains(document.activeElement) || document.activeElement?.closest?.(".settings-window-actions, .rn-set-back")) settingsDialog.focus({ preventScroll:true }); }); }
      else { settingsDialog.classList.remove("rn-set-panel", "rn-set-searching"); if (settingsPanelState) { settingsPanelState = false; ignorePop = true; try { history.back(); } catch { ignorePop = false; } } }
    }).observe(settingsDialog, { attributes:true, attributeFilter:["open"] });
    // Nội dung cuộn native; kéo xuống ở mọi vị trí trong sheet để đóng như sheet chính (danh sách đang cuộn thì về đầu trước).
    globalThis.LHN_SHEET?.attach(settingsDialog, { isOpen:() => settingsDialog.open && SHEET.matches && !SHEET_EMBED, close:() => settingsDialog.close(), watch:settingsDialog,
      nativeScroll:true, dragHandles:() => [settingsDialog.querySelector(".settings-window")] });
    // A cold-start URL can finish Dashboard's async load before this script installs its observer.
    if (settingsDialog.open) navigateSettings();
  }
  // Reuse the sheet's structure: fixed controls are siblings of, not overlays
  // inside, the scrolling content. Unwrap on exit so sheet DOM stays unchanged.
  function placeSettingsSearch() {
    if (!settingsSearch) return;
    const win = settingsDialog.querySelector(".settings-window"), content = settingsDialog.querySelector(".settings-window-content");
    const sidebar = settingsDialog.querySelector(".settings-window-sidebar"), profile = sidebar?.querySelector(".settings-window-profile");
    let column = settingsDialog.querySelector(".settings-window-column"), list = sidebar?.querySelector(":scope > .settings-sidebar-scroll");
    if (SETTINGS_POPUP.matches && !SHEET_EMBED && !document.documentElement.classList.contains("kp-embed")) {
      if (!column) { column = document.createElement("div"); column.className = "settings-window-column"; content.before(column); column.append(content); }
      if (settingsSearch.parentElement !== column) column.prepend(settingsSearch);
      if (!list && sidebar && profile) {
        list = document.createElement("div"); list.className = "settings-sidebar-scroll";
        for (const child of [...sidebar.children]) if (child !== profile) list.append(child);
        sidebar.append(list);
        list.addEventListener("scroll", () => list.classList.toggle("kp-scrolled", list.scrollTop > 2), { passive:true });
      }
      revealSettingsTab();
      return;
    }
    if (PUSH.matches) { if (settingsSearch.parentElement !== win) settingsDialog.querySelector(".settings-window-topbar")?.after(settingsSearch); }
    else if (settingsSearch.parentElement !== content) content?.prepend(settingsSearch);
    if (column) column.replaceWith(content);
    if (list) list.replaceWith(...list.childNodes);
    revealSettingsTab();
  }
  // Reveal only the navigation scroller: never scroll the page or pinned profile/search.
  // v3.5.779: chỉ cuộn khi mục đang chọn bị khuất (mở thẳng vào một mục), và chỉ vừa đủ để thấy — không kéo ra giữa.
  function revealSettingsTab() {
    requestAnimationFrame(() => {
      if (!settingsDialog?.open || PUSH.matches) return;
      const item = settingsDialog.querySelector(".settings-nav-item.is-active");
      const sidebar = settingsDialog.querySelector(".settings-window-sidebar");
      const list = sidebar?.querySelector(":scope > .settings-sidebar-scroll") || sidebar;
      if (!item || !list || !item.getClientRects().length || !list.clientHeight) return;
      const bounds = list.getBoundingClientRect(), rect = item.getBoundingClientRect();
      const scale = bounds.height / list.offsetHeight || 1;
      const top = bounds.top + list.clientTop * scale, bottom = top + list.clientHeight * scale, pad = 8 * scale;
      let delta = 0;
      if (rect.top < top) delta = (rect.top - top - pad) / scale;
      else if (rect.bottom > bottom) delta = (rect.bottom - bottom + pad) / scale;
      if (!delta) return;
      list.scrollTop = Math.max(0, Math.min(list.scrollTop + delta, list.scrollHeight - list.clientHeight));
    });
  }
  function navigateSettings(event) {
    if (!settingsDialog?.open) return;
    settingsDialog.classList.remove("rn-set-searching");
    // v3.5.764: mở thẳng vào một mục khi sheet đang đóng → trang mục đó nằm sẵn, chỉ còn hiệu ứng sheet trượt lên
    if (event?.detail?.opening) { settingsDialog.classList.add("rn-set-instant"); requestAnimationFrame(() => requestAnimationFrame(() => settingsDialog.classList.remove("rn-set-instant"))); }
    setSettingsPanel(settingsDialog.dataset.settingsTargeted === "true", false, true);
    revealSettingsTab();
  }
  function syncSettingsSearch() {
    if (!settingsDialog) return;
    const on = PUSH.matches && !!settingsInput?.value.trim();
    settingsDialog.classList.toggle("rn-set-searching", on);
    if (on) settingsDialog.classList.add("rn-set-panel"); else if (!settingsPanelState) settingsDialog.classList.remove("rn-set-panel");
  }
  function setSettingsPanel(on, viaBack = false, initial = false) {
    if (!settingsDialog) return;
    if (!PUSH.matches) { settingsDialog.classList.remove("rn-set-panel", "rn-set-searching"); return; }
    if (!on && settingsInput?.value) { settingsInput.value = ""; settingsInput.dispatchEvent(new Event("input", { bubbles:true })); }
    if (!on && viaBack && settingsPanelState) { history.back(); return; }
    settingsDialog.classList.toggle("rn-set-panel", on);
    if (on) settingsTitle.textContent = navLabel(settingsDialog.querySelector(".settings-nav-item.is-active"));
    if (on && !initial && !settingsPanelState) { try { history.pushState({ rnSettings:true }, ""); settingsPanelState = true; } catch {} }
    if (!on) settingsPanelState = false;
    const scrollBox = on ? settingsDialog.querySelector(".settings-window-content") : settingsDialog.querySelector(".settings-window-sidebar");
    if (scrollBox) scrollBox.scrollTop = 0;
  }
  window.addEventListener("popstate", () => {
    if (ignorePop) { ignorePop = false; return; }
    if (settingsPanelState || settingsDialog?.classList.contains("rn-set-panel") && settingsDialog.open) { settingsPanelState = false; settingsDialog.classList.remove("rn-set-panel"); return; }
    if (document.body.classList.contains("rn-hn-detail")) closeNotesDetail(false);
  });

  // ---------- Review: tap the card to reveal the answer (phone) ----------
  document.getElementById("studyCard")?.addEventListener("click", event => {
    if (!PHONE.matches || event.target.closest("button, a, input, textarea, select, label, [contenteditable]")) return;
    const reveal = document.getElementById("studyRevealBtn");
    if (reveal && reveal.offsetParent !== null && !reveal.disabled) click(reveal);
  });

  // ---------- tablet rail tooltips (hover + long press) ----------
  let pressTimer = 0, hideTimer = 0;
  function labelFor(element) { return element.querySelector(".nav-label")?.textContent?.trim() || element.getAttribute("aria-label") || element.title || ""; }
  function showTip(element) {
    const text = labelFor(element); if (!text) return;
    tip.textContent = text;
    const rect = element.getBoundingClientRect();
    tip.style.top = `${Math.round(rect.top + rect.height / 2 - 14)}px`;
    tip.classList.add("show");
  }
  function hideTip() { tip.classList.remove("show"); }
  sidebar.addEventListener("mouseover", event => { if (!RAIL.matches) return; const item = event.target.closest(".reference-nav-item, .reference-footer-button"); if (item) showTip(item); });
  sidebar.addEventListener("mouseout", event => { if (!RAIL.matches) return; if (!event.relatedTarget || !sidebar.contains(event.relatedTarget) || !event.relatedTarget.closest(".reference-nav-item, .reference-footer-button")) hideTip(); });
  sidebar.addEventListener("touchstart", event => {
    if (!RAIL.matches) return;
    const item = event.target.closest(".reference-nav-item, .reference-footer-button"); if (!item) return;
    clearTimeout(pressTimer); clearTimeout(hideTimer);
    pressTimer = setTimeout(() => { showTip(item); hideTimer = setTimeout(hideTip, 1500); }, 420);
  }, { passive:true });
  ["touchend", "touchmove", "touchcancel"].forEach(type => sidebar.addEventListener(type, () => clearTimeout(pressTimer), { passive:true }));

  // ---------- keep in sync ----------
  new MutationObserver(syncActive).observe(sidebar, { subtree:true, attributes:true, attributeFilter:["class"] });
  new MutationObserver(relabel).observe(document.documentElement, { attributes:true, attributeFilter:["lang"] });
  const due = document.getElementById("overviewDueCount");
  if (due) new MutationObserver(syncBadge).observe(due, { childList:true, characterData:true, subtree:true });
  const onLayoutChange = () => { hideTip(); closeSheet(); if (!NOTES_SINGLE.matches) { closeNotesDetail(false); showTabbar(); } };
  PHONE.addEventListener("change", onLayoutChange); RAIL.addEventListener("change", onLayoutChange); NOTES_SINGLE.addEventListener("change", onLayoutChange);
  document.addEventListener("keydown", event => { if (event.key === "Escape" && sheet.classList.contains("open")) closeSheet(); });
  relabel(); syncActive(); syncBadge();
})();
