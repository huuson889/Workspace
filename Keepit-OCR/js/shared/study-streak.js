// v3.5.796: study streak in the shared header (Dashboard + Keepit home). Extension pages only:
// the file is not part of any content script, so web pages never read the study days.
(() => {
  "use strict";
  const KEY = "keepit-study-days:v1";
  const pad = n => String(n).padStart(2, "0");
  const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  // Pure: days = local "YYYY-MM-DD" keys. A streak survives until today ends without study.
  function compute(days, now = new Date()) {
    const set = new Set((Array.isArray(days) ? days : []).filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day)));
    const today = dayKey(now), studiedToday = set.has(today);
    let current = 0;
    for (let d = studiedToday ? now : shift(now, -1); set.has(dayKey(d)); d = shift(d, -1)) current++;
    let longest = 0, run = 0, previous = null;
    for (const day of [...set].sort()) {
      const [y, m, dd] = day.split("-").map(Number), date = new Date(y, m - 1, dd);
      run = previous && dayKey(shift(previous, 1)) === day ? run + 1 : 1;
      longest = Math.max(longest, run); previous = date;
    }
    const last7 = Array.from({ length:7 }, (_, i) => { const d = shift(now, i - 6); return { day:dayKey(d), date:d, studied:set.has(dayKey(d)), today:i === 6 }; });
    return { total:set.size, current, longest:Math.max(longest, current), studiedToday, last7 };
  }
  // v3.5.798: the real 🔥 emoji (colour on every OS); grey state = CSS grayscale.
  const flame = '<span class="kp-fire" aria-hidden="true">\u{1F525}</span>';
  const markup = () => `<button id="headerStreakToggle" class="kp-header-icon kp-streak" type="button" data-state="off" aria-haspopup="dialog" aria-controls="headerStreak" aria-expanded="false" hidden>${flame}<span class="kp-streak-count">0</span></button>`;
  const panelMarkup = () => `<section id="headerStreak" class="kp-notifications kp-streak-panel" popover="auto" role="dialog" aria-labelledby="headerStreakTitle" hidden>
      <div class="kp-streak-hero"><span class="kp-streak-flame" aria-hidden="true">${flame}</span><div><strong id="headerStreakTitle"></strong><span class="kp-streak-big"></span></div></div>
      <p class="kp-streak-hint" role="status"></p>
      <div class="kp-streak-stats"><div><span data-streak-label="current"></span><b data-streak-value="current"></b></div><div><span data-streak-label="longest"></span><b data-streak-value="longest"></b></div></div>
      <div class="kp-streak-week-title" data-streak-label="week"></div>
      <ol class="kp-streak-week"></ol>
      <button type="button" class="kp-streak-review" data-streak-review></button>
      <small class="kp-streak-rule"></small>
    </section>`;
  // v3.5.798: emoji/digit glyphs sit differently per OS font (Segoe UI Emoji vs Noto vs Apple).
  // Measure the real ink box and nudge it onto the button's vertical centre, like the bell icon.
  let measure;
  // `ink` (px): also scale the glyph so its drawn height matches, e.g. Noto's flame is ~1.2em, Segoe's ~0.9em.
  function centre(el, ink = 0) {
    if (!el?.isConnected || !el.textContent) return;
    el.style.fontSize = ""; el.style.lineHeight = ""; el.style.height = "";
    const cs = getComputedStyle(el); let size = parseFloat(cs.fontSize); if (!size) return;
    measure ||= document.createElement("canvas").getContext("2d");
    measure.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`;
    let m = measure.measureText(el.textContent);
    if (!m.fontBoundingBoxAscent || !(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)) return;
    const line = parseFloat(cs.lineHeight) || size;
    if (ink) {
      const k = Math.max(.7, Math.min(1.3, ink / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)));
      if (Math.abs(k - 1) > .03) { size *= k; el.style.fontSize = size.toFixed(2) + "px"; el.style.lineHeight = el.style.height = line + "px"; measure.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`; m = measure.measureText(el.textContent); }
    }
    const base = (line - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
    const shift = line / 2 - (base + (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2);
    // v3.5.799: horizontal too — Segoe UI Emoji draws 🔥 right of its advance centre.
    const across = el.classList.contains("kp-fire") ? m.width / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2 : 0;
    const ok = v => Math.abs(v) >= 0.25 && Math.abs(v) <= size / 2 ? v : 0, x = ok(across), y = ok(shift);
    el.style.transform = x || y ? `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)` : "";
  }
  const isExtensionPage = () => { try { return location.href.startsWith(globalThis.browser.runtime.getURL("")); } catch { return false; } };
  function attach(root, { t, openReview, lang = () => document.documentElement.lang || "en", onOpen = () => {} }) {
    const button = root.querySelector("#headerStreakToggle"), panel = root.querySelector("#headerStreak");
    if (!button || !panel || !isExtensionPage() || !globalThis.browser?.storage?.local) return { close() {}, dispose() {} };
    let days = [], disposed = false, midnight = 0;
    const fill = (key, n) => t(key).replace("{n}", n);
    const paint = () => {
      const s = compute(days);
      button.hidden = s.total === 0;
      button.dataset.state = s.studiedToday ? "on" : "off";
      button.querySelector(".kp-streak-count").textContent = s.current;
      centre(button.querySelector(".kp-fire"), 19); centre(button.querySelector(".kp-streak-count"));
      const label = fill("streakAria", s.current) + (s.studiedToday ? "" : " · " + t("streakKeepHint"));
      button.title = label; button.setAttribute("aria-label", label);
      panel.dataset.state = button.dataset.state;
      panel.querySelector("#headerStreakTitle").textContent = t("streakTitle");
      panel.querySelector(".kp-streak-big").textContent = fill("streakDays", s.current);
      panel.querySelector(".kp-streak-hint").textContent = t(s.studiedToday ? "streakDoneToday" : "streakKeepHint");
      panel.querySelector('[data-streak-label="current"]').textContent = t("streakCurrent");
      panel.querySelector('[data-streak-label="longest"]').textContent = t("streakLongest");
      panel.querySelector('[data-streak-value="current"]').textContent = fill("streakDays", s.current);
      panel.querySelector('[data-streak-value="longest"]').textContent = fill("streakDays", s.longest);
      panel.querySelector('[data-streak-label="week"]').textContent = t("streakLast7");
      let weekday; try { weekday = new Intl.DateTimeFormat(lang(), { weekday:"narrow" }); } catch { weekday = new Intl.DateTimeFormat("en", { weekday:"narrow" }); }
      const long = (() => { try { return new Intl.DateTimeFormat(lang(), { weekday:"long", day:"numeric", month:"numeric" }); } catch { return new Intl.DateTimeFormat("en", { weekday:"long", day:"numeric", month:"numeric" }); } })();
      panel.querySelector(".kp-streak-week").innerHTML = s.last7.map(d => `<li class="${d.studied ? "is-on" : ""} ${d.today ? "is-today" : ""}" title="${long.format(d.date)}"><i>${d.studied ? flame : ""}</i><span>${weekday.format(d.date)}</span></li>`).join("");
      centre(panel.querySelector(".kp-streak-flame .kp-fire"), 26);
      for (const fire of panel.querySelectorAll(".kp-streak-week .kp-fire")) centre(fire, 15);
      const review = panel.querySelector("[data-streak-review]"); review.textContent = t("streakReviewNow"); review.hidden = typeof openReview !== "function";
      panel.querySelector(".kp-streak-rule").textContent = t("streakRule");
    };
    const close = (focus = false) => {
      if (panel.matches(":popover-open")) panel.hidePopover();
      panel.hidden = true; button.setAttribute("aria-expanded", "false");
      if (focus) button.focus({ preventScroll:true });
    };
    const place = () => {
      if (panel.hidden) return;
      const gap = 12, box = button.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = innerHeight;
      const width = Math.min(288, vw - gap * 2); panel.style.width = width + "px";
      const x = matchMedia("(orientation: portrait)").matches && vw < 600 ? (vw - width) / 2 : box.right - width;
      panel.style.left = Math.max(gap, Math.min(x, vw - gap - width)) + "px";
      const anchor = button.closest("#dashboardSharedTopbar,.home-profile-row") || button;
      const top = Math.min(anchor.getBoundingClientRect().bottom + 8, vh - gap - 120);
      panel.style.top = Math.max(gap, top) + "px"; panel.style.maxHeight = Math.max(0, vh - gap - Math.max(gap, top)) + "px";
    };
    const open = event => {
      if (!panel.hidden) { close(); return; }
      onOpen(); paint(); panel.hidden = false;
      if (typeof panel.showPopover === "function") panel.showPopover();
      place(); button.setAttribute("aria-expanded", "true");
      if (event.detail === 0) panel.querySelector("[data-streak-review]:not([hidden])")?.focus({ preventScroll:true });
    };
    const click = event => { if (event.target.closest("[data-streak-review]")) { close(); openReview?.(); } };
    const toggle = event => { if (event.newState === "closed" && !panel.matches(":popover-open")) { panel.hidden = true; button.setAttribute("aria-expanded", "false"); } };
    const key = event => { if (event.key === "Escape" && !panel.hidden) { event.preventDefault(); close(true); } };
    const outside = event => { const path = event.composedPath(); if (event.currentTarget === document && root.host && path.includes(root.host)) return; if (!path.includes(panel) && !path.includes(button)) close(); };
    const scroll = event => { if (!event.composedPath().includes(panel)) close(); };
    const changed = (changes, area) => { if (area === "local" && changes[KEY]) { days = Array.isArray(changes[KEY].newValue?.days) ? changes[KEY].newValue.days : []; if (!disposed) paint(); } };
    const visible = () => { if (document.visibilityState === "visible" && !disposed) paint(); };
    const scheduleMidnight = () => { const now = new Date(), next = shift(now, 1); midnight = setTimeout(() => { if (disposed) return; paint(); scheduleMidnight(); }, next - now + 1000); };
    button.addEventListener("click", open); panel.addEventListener("click", click); panel.addEventListener("toggle", toggle);
    root.addEventListener("keydown", key); root.addEventListener("pointerdown", outside); root.addEventListener("scroll", scroll, true);
    if (root !== document) { document.addEventListener("pointerdown", outside); document.addEventListener("keydown", key); }
    window.addEventListener("resize", close); document.addEventListener("visibilitychange", visible);
    browser.storage.onChanged.addListener(changed); scheduleMidnight();
    panel.hidden = true; paint();
    document.fonts?.ready.then(() => { if (!disposed) paint(); }).catch(() => {});
    browser.storage.local.get(KEY).then(got => { if (disposed) return; days = Array.isArray(got[KEY]?.days) ? got[KEY].days : []; paint(); }).catch(() => {});
    // Background folds in cards reviewed on other synced devices and the one-time backfill.
    LHN_MESSAGING.sendMessage({ type:"STUDY_DAYS_GET" }).then(r => { if (!disposed && r?.ok && Array.isArray(r.days)) { days = r.days; paint(); } }).catch(() => {});
    return {
      close,
      dispose() {
        disposed = true; clearTimeout(midnight); close();
        button.removeEventListener("click", open); panel.removeEventListener("click", click); panel.removeEventListener("toggle", toggle);
        root.removeEventListener("keydown", key); root.removeEventListener("pointerdown", outside); root.removeEventListener("scroll", scroll, true);
        if (root !== document) { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key); }
        window.removeEventListener("resize", close); document.removeEventListener("visibilitychange", visible);
        browser.storage.onChanged.removeListener(changed);
      }
    };
  }
  globalThis.LHN_STUDY_STREAK = Object.freeze({ KEY, compute, markup, panelMarkup, attach, flame });
})();
