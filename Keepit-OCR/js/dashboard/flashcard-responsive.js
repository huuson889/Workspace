// Cài đặt flashcard: hành vi y như Cài đặt dashboard (responsive-nav.js), CSS dùng chung settings.css.
//  · dọc < 700px: danh sách mục → trang (nút ‹); ô tìm nằm dưới thanh tiêu đề, gõ là hiện kết quả
//  · sheet (dọc / ngang thấp): kéo xuống ở mọi chỗ để đóng (sheet-kit.js); chiều cao co theo nội dung, tối đa 96dvh
//  · đóng bằng ‹ / kéo xuống = lưu rồi đóng như bấm ra ngoài (submit #studyShortcutForm, dashboard.js); Esc / ✕ = huỷ như cũ
//  · Phím tắt ↔ Cử chỉ y như Cài đặt (responsive-nav.js setKeysMode)
// CSS: flashcard-responsive.css. Nạp sau dashboard.js, trước responsive-nav.js (nhãn ‹ theo ngôn ngữ: relabel()).
(() => {
  const dialog = document.getElementById("studyShortcutDialog");
  if (!dialog) return;
  const PUSH = matchMedia("(orientation: portrait) and (max-width: 699.98px)");
  const SHEET = matchMedia("(orientation: portrait), (orientation: landscape) and (max-height: 499.98px)");
  const POPUP = matchMedia("(orientation: landscape) and (min-height: 500px)");
  const win = dialog.querySelector(".settings-window"), topbar = dialog.querySelector(".settings-window-topbar"), title = dialog.querySelector(".settings-window-title");
  const layout = dialog.querySelector(".settings-window-layout"), sidebar = dialog.querySelector(".settings-window-sidebar"), content = dialog.querySelector(".settings-window-content");
  const search = dialog.querySelector(".settings-search"), input = dialog.querySelector("#studySettingsSearch");
  const back = document.createElement("button");
  back.type = "button"; back.className = "rn-set-back"; back.setAttribute("aria-label", "Back");
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
  topbar.prepend(back);
  const name = document.createElement("span");
  name.className = "rn-set-title"; title.append(name);
  const save = () => document.getElementById("studyShortcutForm")?.requestSubmit();
  let panelState = false;   // đang ở trang mục (do bấm mục), khác với trang kết quả tìm

  const setPanel = (on, button) => {
    if (!on && input?.value) { input.value = ""; input.dispatchEvent(new Event("input", { bubbles:true })); }
    panelState = !!on && PUSH.matches;
    dialog.classList.remove("rn-set-searching");
    dialog.classList.toggle("rn-set-panel", panelState);
    if (button) name.textContent = [...button.querySelectorAll("span")].find(span => span.getClientRects().length)?.textContent || "";   // cảm ứng: "Cử chỉ"
    (on ? content : sidebar)?.scrollTo(0, 0);
    fitSoon();
  };
  dialog.querySelectorAll("[data-study-settings-tab]").forEach(button => button.addEventListener("click", () => setPanel(true, button)));
  // ‹: trang con = về danh sách; trang danh sách / sheet 2 cột = đóng (giống responsive-nav.js)
  back.addEventListener("click", () => { if (PUSH.matches && dialog.classList.contains("rn-set-panel")) setPanel(false); else save(); });
  // Esc / nút Back của máy khi đang ở trang → về danh sách thay vì đóng
  dialog.addEventListener("cancel", event => { if (dialog.classList.contains("rn-set-panel")) { event.preventDefault(); event.stopImmediatePropagation(); setPanel(false); } }, true);

  // Ô tìm: chỗ đặt y như placeSettingsSearch (responsive-nav.js) — cửa sổ nổi: cột phải; dọc < 700: dưới thanh tiêu đề; còn lại: đầu cột nội dung
  function placeSearch() {
    if (!search) return;
    let column = dialog.querySelector(".settings-window-column");
    if (POPUP.matches) {
      if (!column) { column = document.createElement("div"); column.className = "settings-window-column"; content.before(column); column.append(content); }
      if (search.parentElement !== column) column.prepend(search);
      return;
    }
    if (PUSH.matches) { if (search.parentElement !== win) topbar.after(search); }
    else if (search.parentElement !== content) content.prepend(search);
    if (column) column.replaceWith(content);
  }
  // dọc < 700: có chữ trong ô tìm → hiện trang kết quả (như syncSettingsSearch)
  function syncSearch() {
    const on = PUSH.matches && !!input?.value.trim();
    dialog.classList.toggle("rn-set-searching", on);
    if (on) dialog.classList.add("rn-set-panel"); else if (!panelState) dialog.classList.remove("rn-set-panel");
    fitSoon(260);   // initSettingsSearch lọc sau 200ms
  }
  input?.addEventListener("input", syncSearch);
  input?.addEventListener("keydown", event => {
    if (event.key === "Enter") event.preventDefault();   // ô tìm nằm trong form: Enter không lưu form
    if (event.key === "Escape") requestAnimationFrame(syncSearch);
  });

  // Chiều cao sheet = nội dung (thanh tiêu đề + ô tìm + phần đang hiện), tối đa 96dvh (CSS)
  // chiều cao tự nhiên của một khung cuộn: padding + các khối con (CSS bỏ min-height:100% của trang khi sheet vừa nội dung)
  const natural = pane => {
    const pages = [...pane.querySelectorAll(":scope > .settings-panel-page")].filter(page => page.getClientRects().length);
    pages.forEach(page => page.style.setProperty("min-height", "0", "important"));   // lần đo đầu (chưa có --fr-set-h)
    const cs = getComputedStyle(pane); let h = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    for (const el of pane.children) {
      if (!el.getClientRects().length) continue;
      const c = getComputedStyle(el); if (c.position === "absolute" || c.position === "fixed") continue;
      h += el.offsetHeight + parseFloat(c.marginTop) + parseFloat(c.marginBottom);
    }
    pages.forEach(page => page.style.removeProperty("min-height"));
    return h;
  };
  function fit() {
    if (!dialog.open || !SHEET.matches || dialog.classList.contains("is-maximized")) { dialog.style.removeProperty("--fr-set-h"); return; }
    const chrome = dialog.offsetHeight - layout.offsetHeight;   // thanh tiêu đề, ô tìm (dọc < 700), khoảng kéo
    const side = natural(sidebar), main = natural(content);
    // dọc < 700: trang mục = nội dung trang; danh sách = danh sách; đang tìm: không thấp hơn danh sách (gõ không bị co giật)
    const body = !PUSH.matches || dialog.classList.contains("rn-set-searching") ? Math.max(side, main) : dialog.classList.contains("rn-set-panel") ? main : side;
    const value = Math.ceil(chrome + body) + "px";
    if (dialog.style.getPropertyValue("--fr-set-h") !== value) dialog.style.setProperty("--fr-set-h", value);
  }
  let fitTimer = 0;
  function fitSoon(ms = 0) { clearTimeout(fitTimer); fitTimer = setTimeout(() => requestAnimationFrame(fit), ms); }
  const ro = new ResizeObserver(() => fitSoon());
  [sidebar.querySelector("nav"), ...dialog.querySelectorAll(".settings-panel-page > *")].forEach(el => el && ro.observe(el));
  new MutationObserver(() => {
    if (dialog.open) {
      placeSearch(); fit();
      // focus vào hộp thoại thay vì nút ‹ / phóng to (không hiện vòng focus) — y như Cài đặt (responsive-nav.js)
      dialog.tabIndex = -1; requestAnimationFrame(() => { if (dialog.open && (!dialog.contains(document.activeElement) || document.activeElement?.closest?.(".settings-window-actions, .rn-set-back"))) dialog.focus({ preventScroll:true }); });
      // lần đầu không chạy hiệu ứng chiều cao (chỉ sheet trượt lên); sau đó đổi mục / tìm thì chiều cao trượt mượt
      requestAnimationFrame(() => requestAnimationFrame(() => dialog.classList.add("fr-fit-ready")));
    } else { dialog.classList.remove("rn-set-panel", "rn-set-searching", "fr-fit-ready"); panelState = false; }
  }).observe(dialog, { attributes:true, attributeFilter:["open"] });

  // Sheet (dọc / ngang thấp): kéo xuống ở mọi vị trí để đóng, danh sách đang cuộn thì về đầu trước — y như Cài đặt (responsive-nav.js)
  globalThis.LHN_SHEET?.attach(dialog, { isOpen:() => dialog.open && SHEET.matches, close:save, watch:dialog,
    nativeScroll:true, dragHandles:() => [win] });
  const onMedia = () => { placeSearch(); if (!PUSH.matches) { dialog.classList.remove("rn-set-panel", "rn-set-searching"); panelState = false; } else syncSearch(); fitSoon(); };
  [PUSH, SHEET, POPUP].forEach(media => media.addEventListener?.("change", onMedia));
  placeSearch();

  // Phím tắt (chuột / bàn phím) ↔ Cử chỉ (cảm ứng): y như Cài đặt — cảm ứng mặc định Cử chỉ, chuột mặc định Phím tắt
  const modeTabs = [...dialog.querySelectorAll("[data-kp-mode]")];
  const isCoarse = () => document.documentElement.classList.contains("kp-coarse");
  const setKeysMode = mode => {
    dialog.classList.toggle("kp-show-keys", mode === "keys");
    modeTabs.forEach(tab => { const on = tab.dataset.kpMode === mode; tab.classList.toggle("is-selected", on); tab.setAttribute("aria-selected", String(on)); });
    fitSoon();
  };
  const defaultKeysMode = () => setKeysMode(isCoarse() ? "gestures" : "keys");
  modeTabs.forEach(tab => tab.addEventListener("click", () => setKeysMode(tab.dataset.kpMode)));
  defaultKeysMode();
  let wasCoarse = isCoarse();
  new MutationObserver(() => { if (isCoarse() !== wasCoarse) { wasCoarse = isCoarse(); defaultKeysMode(); } }).observe(document.documentElement, { attributes:true, attributeFilter:["class"] });
  dialog.querySelector('[data-study-settings-tab="shortcut"]')?.addEventListener("click", defaultKeysMode);
})();

// Màn học flashcard (#studyDialog):
//  · sheet (dọc / ngang thấp): kéo xuống ở mọi chỗ để đóng — cùng sheet-kit với Cài đặt
//  · cảm ứng (html.kp-coarse): chạm thẻ = hiện đáp án, chạm 2 lần = phát lại giọng đọc, vuốt trái = Ôn lại, vuốt phải = Tốt
(() => {
  const SHEET = matchMedia("(orientation: portrait), (orientation: landscape) and (max-height: 499.98px)");
  const visible = el => !!el && !el.hidden && el.getClientRects().length > 0;
  function attachStudy(d) {
    if (!d || d.dataset.frStudy) return; d.dataset.frStudy = "1";
    globalThis.LHN_SHEET?.attach(d, { isOpen:() => d.open && SHEET.matches, close:() => d.querySelector("#closeStudy")?.click(), watch:d,
      nativeScroll:true, dragHandles:() => [d.querySelector(".study-session-header")].filter(Boolean) });
  }
  globalThis.FR_STUDY = { attach: attachStudy };
  attachStudy(document.getElementById("studyDialog"));

  // Cử chỉ: nghe ở pha capture trên document (sheet-kit chặn touchmove ngang nhưng touchstart/touchend vẫn tới đây)
  const SKIP = "button, a, input, textarea, select, label, summary, [contenteditable], [role=button], .study-typed-answer";
  let start = null, tapTimer = 0, lastTap = 0;
  const card = target => document.documentElement.classList.contains("kp-coarse") && target.closest?.("#studyDialog[open] .study-card");
  document.addEventListener("touchstart", event => {
    const el = card(event.target);
    start = el && event.touches.length === 1 && !event.target.closest(SKIP) ? { x:event.touches[0].clientX, y:event.touches[0].clientY, t:performance.now(), d:el.closest("#studyDialog") } : null;
  }, { capture:true, passive:true });
  document.addEventListener("touchend", event => {
    if (!start) return;
    const { d } = start, touch = event.changedTouches[0], dx = touch.clientX - start.x, dy = touch.clientY - start.y, dt = performance.now() - start.t; start = null;
    if (getSelection()?.toString()) return;
    const grade = name => d.querySelector(`.study-grade.study-${name}`);
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 700) {   // vuốt ngang: chấm điểm khi đã hiện đáp án
      const button = grade(dx < 0 ? "again" : "good"); if (visible(button)) button.click();
      return;
    }
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10 || dt > 350) return;
    const now = performance.now();
    if (now - lastTap < 300) {   // chạm 2 lần: phát lại giọng đọc (nút loa đầu tiên của mặt đang hiện)
      clearTimeout(tapTimer); lastTap = 0;
      [...d.querySelectorAll(".study-play-button")].find(visible)?.click();
      return;
    }
    lastTap = now;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => { const reveal = d.querySelector("#studyRevealBtn"); if (visible(reveal)) reveal.click(); }, 300);   // chạm 1 lần: hiện đáp án
  }, { capture:true, passive:true });
})();
