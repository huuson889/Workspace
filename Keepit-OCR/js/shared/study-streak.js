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
  const markup = () => `<button id="headerStreakToggle" class="kp-header-icon kp-streak" type="button" data-state="off" aria-haspopup="dialog" aria-controls="headerStreak" aria-expanded="false" hidden><span class="kp-fire-wrap">${flame}</span><span class="kp-streak-count">0</span></button>`;
  const panelMarkup = () => `<section id="headerStreak" class="kp-notifications kp-streak-panel" popover="auto" role="dialog" aria-labelledby="headerStreakTitle" hidden>
      <div class="kp-streak-hero"><span class="kp-streak-flame" aria-hidden="true"><span class="kp-fire-wrap">${flame}</span></span><div><strong id="headerStreakTitle"></strong><span class="kp-streak-big"></span></div></div>
      <p class="kp-streak-hint" role="status"></p>
      <div class="kp-streak-stats"><div><span data-streak-label="current"></span><b data-streak-value="current"></b></div><div><span data-streak-label="longest"></span><b data-streak-value="longest"></b></div></div>
      <div class="kp-streak-week-title" data-streak-label="week"></div>
      <ol class="kp-streak-week"></ol>
      <button type="button" class="kp-streak-review" data-streak-review></button>
      <small class="kp-streak-rule"></small>
    </section><div class="kp-streak-burst" popover="manual" role="status" aria-live="polite" hidden></div>`;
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
  // v3.5.801: effects from Keepit-OCR-Demo/streak-effects-demo-v1.html — ignite D (pop + glow + sparks
  // + number roll), grey "breathing", missed days as grey flames, douse + smoke on a lost streak,
  // 7/30/100/365-day milestone chip with a short flame rain. Each runs once (per day / per milestone).
  const FX = "keepit-streak-fx:v1", MILESTONES = [7, 30, 100, 365];
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fxRead = () => { try { return JSON.parse(localStorage.getItem(FX) || "null") || {}; } catch { return {}; } };
  const fxSave = value => { try { localStorage.setItem(FX, JSON.stringify(value)); } catch {} };
  const replay = (el, cls, ms) => { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); };
  function sparks(host, n = 14) {
    for (let i = 0; i < n; i++) {
      const dot = document.createElement("span"), a = Math.PI * 2 * i / n + Math.random() * .4, r = 20 + Math.random() * 14;
      dot.className = "kp-streak-spark" + (i % 3 ? "" : " is-gold");
      dot.style.setProperty("--x", (Math.cos(a) * r).toFixed(1) + "px"); dot.style.setProperty("--y", (Math.sin(a) * r - 5).toFixed(1) + "px");
      host.append(dot); setTimeout(() => dot.remove(), 800);
    }
  }
  function smoke(host) {
    for (let i = 0; i < 3; i++) {
      const puff = document.createElement("span"); puff.className = "kp-streak-smoke";
      puff.style.setProperty("--x", (i - 1) * 8 + "px"); puff.style.animationDelay = i * 120 + "ms";
      host.append(puff); setTimeout(() => puff.remove(), 1400);
    }
  }
  function roll(count, from, to, done) {
    const out = document.createElement("i"), into = document.createElement("i");
    out.textContent = from; into.textContent = to; out.className = "kp-roll-out"; into.className = "kp-roll-in";
    count.classList.add("is-rolling"); count.style.minWidth = Math.max(count.offsetWidth, String(to).length * 9) + "px";
    count.replaceChildren(out, into);
    setTimeout(() => { count.classList.remove("is-rolling"); count.style.minWidth = ""; count.textContent = to; done?.(); }, 470);
  }
  const escapeHtml = v => String(v).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const isExtensionPage = () => { try { return location.href.startsWith(globalThis.browser.runtime.getURL("")); } catch { return false; } };
  function attach(root, { t, openReview, lang = () => document.documentElement.lang || "en", onOpen = () => {} }) {
    const button = root.querySelector("#headerStreakToggle"), panel = root.querySelector("#headerStreak");
    if (!button || !panel || !isExtensionPage() || !globalThis.browser?.storage?.local) return { close() {}, dispose() {} };
    let days = [], disposed = false, midnight = 0, loaded = false, lastToday = null, rolling = false;
    const burst = root.querySelector(".kp-streak-burst"), wrap = button.querySelector(".kp-fire-wrap"), count = button.querySelector(".kp-streak-count");
    const fill = (key, n) => t(key).replace("{n}", n);
    const paint = () => {
      const s = compute(days);
      button.hidden = s.total === 0;
      button.dataset.state = s.studiedToday ? "on" : "off";
      if (!rolling) count.textContent = s.current;
      centre(button.querySelector(".kp-fire"), 19); if (!rolling) centre(count);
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
      // Missed days show a grey flame; today (not yet studied) is an empty pulsing ring.
      const fillToday = lastToday === false && s.studiedToday; lastToday = s.studiedToday;
      panel.querySelector(".kp-streak-week").innerHTML = s.last7.map(d => `<li class="${d.studied ? "is-on" : d.today ? "" : "is-miss"} ${d.today ? "is-today" : ""} ${d.today && fillToday ? "is-fill" : ""}" title="${long.format(d.date)}"><i>${d.studied || !d.today ? flame : ""}</i><span>${weekday.format(d.date)}</span></li>`).join("");
      centre(panel.querySelector(".kp-streak-flame .kp-fire"), 26);
      for (const fire of panel.querySelectorAll(".kp-streak-week .kp-fire")) centre(fire, 15);
      const review = panel.querySelector("[data-streak-review]"); review.textContent = t("streakReviewNow"); review.hidden = typeof openReview !== "function";
      panel.querySelector(".kp-streak-rule").textContent = t("streakRule");
      effects(s);
    };
    const shown = () => !button.hidden && button.getClientRects().length > 0 && document.visibilityState === "visible";
    function milestone(n) {
      if (!burst || typeof burst.showPopover !== "function") return;
      const box = button.getBoundingClientRect(), vw = document.documentElement.clientWidth, width = 260;
      burst.innerHTML = `<span class="kp-streak-chip">${escapeHtml(fill("streakMilestone", n))}</span>`;
      burst.style.width = width + "px"; burst.style.left = Math.max(8, Math.min(box.left + box.width / 2 - width / 2, vw - width - 8)) + "px"; burst.style.top = box.bottom + 8 + "px";
      burst.hidden = false; burst.showPopover();
      if (!still()) for (let i = 0; i < 14; i++) {
        const f = document.createElement("span"); f.className = "kp-streak-rain"; f.innerHTML = flame;
        f.style.left = (6 + Math.random() * 88) + "%"; f.style.setProperty("--r", (Math.random() * 80 - 40).toFixed(0) + "deg"); f.style.animationDelay = Math.floor(Math.random() * 400) + "ms";
        burst.append(f);
      }
      setTimeout(() => { if (burst.matches(":popover-open")) burst.hidePopover(); burst.hidden = true; burst.replaceChildren(); }, 3000);
    }
    function effects(s) {
      if (!loaded || disposed || !s.total || !shown()) return;
      const fx = fxRead(), today = s.last7[6].day, motion = !still();
      if (s.studiedToday && fx.ignited !== today) {
        fx.ignited = today;
        if (motion) {
          replay(wrap, "is-ignite", 800); replay(button, "is-glow", 1000); sparks(button);
          if (s.current > 0) { rolling = true; roll(count, Math.max(0, s.current - 1), s.current, () => { rolling = false; centre(count); }); }
        }
        const hit = MILESTONES.includes(s.current) ? `${s.current}:${today}` : "";
        if (hit && fx.milestone !== hit) { fx.milestone = hit; setTimeout(() => !disposed && milestone(s.current), motion ? 450 : 0); }
      } else if (!s.studiedToday && s.current === 0 && Number(fx.current) > 0 && fx.lost !== today) {
        fx.lost = today;
        if (motion) { replay(wrap, "is-douse", 950); smoke(button); rolling = true; const from = fx.current; setTimeout(() => roll(count, from, 0, () => { rolling = false; centre(count); }), 450); }
      }
      fx.current = s.current; fxSave(fx);
    }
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
    browser.storage.local.get(KEY).then(got => { if (disposed) return; days = Array.isArray(got[KEY]?.days) ? got[KEY].days : []; loaded = true; paint(); }).catch(() => {});
    // The Dashboard top bar and Home each have a header; effects play on whichever becomes visible.
    const seen = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting) && loaded && !disposed) effects(compute(days)); }) : null;
    seen?.observe(button);
    // Background folds in cards reviewed on other synced devices and the one-time backfill.
    LHN_MESSAGING.sendMessage({ type:"STUDY_DAYS_GET" }).then(r => { if (!disposed && r?.ok && Array.isArray(r.days)) { days = r.days; paint(); } }).catch(() => {});
    return {
      close,
      dispose() {
        disposed = true; clearTimeout(midnight); close(); seen?.disconnect();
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
