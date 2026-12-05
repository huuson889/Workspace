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
      <div class="kp-streak-hero"><span class="kp-streak-flame" aria-hidden="true"><span class="kp-fire-wrap">${flame}</span></span><div><strong id="headerStreakTitle"></strong><span class="kp-streak-big"></span><span class="kp-streak-tier"></span></div></div>
      <p class="kp-streak-hint" role="status"></p>
      <div class="kp-streak-next"><div class="kp-streak-next-row"><b></b><span></span></div><div class="kp-streak-bar"><i></i></div><ol class="kp-streak-ladder"></ol></div>
      <div class="kp-streak-stats"><div><span data-streak-label="current"></span><b data-streak-value="current"></b></div><div><span data-streak-label="longest"></span><b data-streak-value="longest"></b></div></div>
      <div class="kp-streak-week-title" data-streak-label="week"></div>
      <ol class="kp-streak-week"></ol>
      <button type="button" class="kp-streak-review" data-streak-review></button>
      <small class="kp-streak-rule"></small>
    </section><div class="kp-streak-burst" popover="manual" role="status" aria-live="polite" hidden></div><div class="kp-streak-celebrate" popover="manual" role="dialog" aria-modal="true" hidden></div>`;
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
  const FX = "keepit-streak-fx:v1";
  // v3.5.803 (demo Keepit-OCR-Demo/streak-milestones-demo-v3.html): TikTok-style tiers — the flame changes
  // colour at 30/100/200/365/500/1000 days (full celebration card); smaller milestones get a chip + flame rain.
  const TIERS = [1, 30, 100, 200, 365, 500, 1000], TIER_COLOR = ["#f97316", "#ef4444", "#d946ef", "#3b82f6", "#eab308", "#ec4899", "#a78bfa"];
  const UPGRADES = TIERS.slice(1), SMALL = { 3:"streakMs3", 7:"streakMs7", 10:"streakMs10", 14:"streakMs14", 50:"streakMs50", 150:"streakMs150", 250:"streakMs250", 300:"streakMs300", 400:"streakMs400", 600:"streakMsN", 700:"streakMsN", 800:"streakMsN", 900:"streakMs900" };
  const MARKS = [...new Set([...Object.keys(SMALL).map(Number), ...UPGRADES])].sort((a, b) => a - b);
  const tierOf = n => { let t = 1; TIERS.forEach((min, i) => { if (n >= min) t = i + 1; }); return t; };
  const markOf = n => UPGRADES.includes(n) ? "up" : SMALL[n] || (n > 1000 && n % 100 === 0) ? "small" : "";
  const nextMark = n => MARKS.find(m => m > n) || (Math.floor(n / 100) + 1) * 100;
  const PALETTE = { 1:["#f97316", "#fb923c", "#facc15"], 2:["#ef4444", "#f97316", "#fca5a5"], 3:["#d946ef", "#a855f7", "#f472b6"], 4:["#3b82f6", "#60a5fa", "#22d3ee"], 5:["#eab308", "#facc15", "#fde68a"], 6:["#f472b6", "#a78bfa", "#60a5fa", "#34d399", "#facc15"], 7:["#ffffff", "#f472b6", "#a78bfa", "#60a5fa", "#34d399", "#facc15"] };
  function confetti(canvas, tier) {
    const r = canvas.getBoundingClientRect(), dpr = devicePixelRatio || 1, c = canvas.getContext("2d"); if (!c || !r.width) return;
    canvas.width = r.width * dpr; canvas.height = r.height * dpr; c.scale(dpr, dpr);
    const colors = PALETTE[tier] || PALETTE[1], bits = Array.from({ length:90 }, (_, i) => ({ x:r.width / 2, y:150, vx:(Math.random() - .5) * 9, vy:-Math.random() * 9 - 3, s:4 + Math.random() * 5, a:Math.random() * 6, va:(Math.random() - .5) * .4, c:colors[i % colors.length], strip:Math.random() < .5 }));
    const t0 = performance.now();
    const frame = now => {
      const k = (now - t0) / 2600; c.clearRect(0, 0, r.width, r.height); if (!canvas.isConnected) return;
      for (const p of bits) { p.vy += .22; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va; c.save(); c.globalAlpha = Math.max(0, 1 - k); c.translate(p.x, p.y); c.rotate(p.a); c.fillStyle = p.c; if (p.strip) c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); else { c.beginPath(); c.arc(0, 0, p.s / 2.4, 0, 7); c.fill(); } c.restore(); }
      if (k < 1) requestAnimationFrame(frame); else c.clearRect(0, 0, r.width, r.height);
    };
    requestAnimationFrame(frame);
  }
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
    const burst = root.querySelector(".kp-streak-burst"), cel = root.querySelector(".kp-streak-celebrate"), wrap = button.querySelector(".kp-fire-wrap"), count = button.querySelector(".kp-streak-count");
    const fill = (key, n) => t(key).replace("{n}", n);
    const paint = () => {
      const s = compute(days);
      button.hidden = s.total === 0;
      button.dataset.state = s.studiedToday ? "on" : "off";
      const tier = tierOf(Math.max(1, s.current)); button.dataset.tier = panel.dataset.tier = tier;
      if (!rolling) count.textContent = s.current;
      centre(button.querySelector(".kp-fire"), 19); if (!rolling) centre(count);
      const label = fill("streakAria", s.current) + (s.studiedToday ? "" : " · " + t("streakKeepHint"));
      button.title = label; button.setAttribute("aria-label", label);
      panel.dataset.state = button.dataset.state;
      panel.querySelector("#headerStreakTitle").textContent = t("streakTitle");
      panel.querySelector(".kp-streak-big").textContent = fill("streakDays", s.current);
      panel.querySelector(".kp-streak-tier").innerHTML = `${flame}<span>${escapeHtml(t("streakTier" + tier))}</span>`;
      const next = nextMark(s.current), prev = [0, ...MARKS].filter(m => m <= s.current).pop() || (s.current > 1000 ? Math.floor(s.current / 100) * 100 : 0);
      const nextTier = UPGRADES.includes(next) ? tierOf(next) : 0;
      panel.querySelector(".kp-streak-next-row b").textContent = fill("streakNextAt", next) + (nextTier ? " · " + t("streakTier" + nextTier) : "");
      panel.querySelector(".kp-streak-next-row span").textContent = fill("streakDaysLeft", next - s.current);
      const bar = panel.querySelector(".kp-streak-bar i");
      bar.style.width = Math.max(4, Math.min(100, (s.current - prev) / Math.max(1, next - prev) * 100)).toFixed(1) + "%";
      bar.style.background = `linear-gradient(90deg,${TIER_COLOR[tier - 1]},${TIER_COLOR[tierOf(next) - 1]})`;
      panel.querySelector(".kp-streak-ladder").innerHTML = TIERS.map((min, i) => `<li data-tier="${i + 1}" class="${s.current >= min && s.current ? "" : "is-lock"} ${i + 1 === tier && s.current ? "is-cur" : ""}" title="${escapeHtml(t("streakTier" + (i + 1)))}"><i>${flame}</i><span>${min}</span></li>`).join("");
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
      for (const fire of panel.querySelectorAll(".kp-streak-week .kp-fire,.kp-streak-ladder .kp-fire")) centre(fire, 15);
      centre(panel.querySelector(".kp-streak-tier .kp-fire"), 11);
      const review = panel.querySelector("[data-streak-review]"); review.textContent = t("streakReviewNow"); review.hidden = typeof openReview !== "function";
      panel.querySelector(".kp-streak-rule").textContent = t("streakRule");
      effects(s);
    };
    const shown = () => !button.hidden && button.getClientRects().length > 0 && document.visibilityState === "visible";
    // Small milestone: a chip with a short flame rain, randomly next to the flame or centred under the header.
    function milestone(n) {
      if (!burst || typeof burst.showPopover !== "function") return;
      const near = Math.random() < .5, box = button.getBoundingClientRect(), vw = document.documentElement.clientWidth;
      const anchor = (button.closest("#dashboardSharedTopbar,.home-profile-row") || button).getBoundingClientRect();
      const width = near ? 240 : Math.min(720, vw - 24), mid = near ? box.left + box.width / 2 : (anchor.left + anchor.right) / 2;
      const text = SMALL[n] ? fill(SMALL[n], n) : fill("streakMsLegend", n);
      burst.dataset.tier = tierOf(n); burst.classList.toggle("is-near", near); burst.classList.toggle("is-centre", !near);
      burst.innerHTML = `<span class="kp-streak-chip">${escapeHtml(text)}</span>`;
      burst.style.width = width + "px"; burst.style.left = Math.max(8, Math.min(mid - width / 2, vw - width - 8)) + "px";
      burst.style.top = (near ? box.bottom + 8 : anchor.bottom + 14) + "px";
      burst.hidden = false; burst.showPopover();
      if (!still()) for (let i = 0; i < (near ? 14 : 18); i++) {
        const f = document.createElement("span"); f.className = "kp-streak-rain"; f.innerHTML = flame;
        f.style.left = (6 + Math.random() * 88) + "%"; f.style.setProperty("--r", (Math.random() * 80 - 40).toFixed(0) + "deg"); f.style.animationDelay = Math.floor(Math.random() * 400) + "ms";
        if (near) f.style.fontSize = (11 + Math.random() * 7).toFixed(0) + "px";
        burst.append(f);
      }
      setTimeout(() => { if (burst.matches(":popover-open")) burst.hidePopover(); burst.hidden = true; burst.replaceChildren(); }, 3100);
    }
    // Tier upgrade (30/100/200/365/500/1000): full card — number rolls up, old flame shakes, flashes into the new colour.
    let celTimers = [];
    function uncelebrate() {
      celTimers.forEach(clearTimeout); celTimers = [];
      if (!cel) return; if (cel.matches(":popover-open")) cel.hidePopover(); cel.hidden = true; cel.replaceChildren();
    }
    function celebrate(n, s) {
      if (!cel || typeof cel.showPopover !== "function") return;
      uncelebrate();
      const from = tierOf(n - 1), to = tierOf(n), nextMin = TIERS.find(min => min > n), motion = !still();
      const nums = []; for (let i = Math.max(0, n - 8); i <= n; i++) nums.push(i);
      const nextText = nextMin ? t("streakNextLevel").replace("{tier}", t("streakTier" + tierOf(nextMin))).replace("{n}", nextMin) : t("streakTopLevel");
      cel.dataset.tier = motion ? from : to; cel.classList.toggle("is-up", !motion); cel.classList.toggle("is-done", !motion);
      cel.innerHTML = `<div class="kp-cel-card"><canvas class="kp-cel-confetti" aria-hidden="true"></canvas>
        <span class="kp-cel-ribbon">${escapeHtml(t("streakBadgeUp"))}</span>
        <div class="kp-cel-stage" aria-hidden="true"><div class="kp-cel-rays"></div><div class="kp-cel-flash"></div><span class="kp-cel-flame"><span class="kp-fire-wrap">${flame}</span></span></div>
        <div class="kp-cel-slot" aria-label="${escapeHtml(fill("streakDays", n))}"><div class="kp-cel-col">${(motion ? nums : [n]).map(x => `<div>${x}</div>`).join("")}</div></div>
        <h3 class="kp-cel-reveal">${escapeHtml(t(`streakUp${n}T`))}</h3>
        <p class="kp-cel-reveal">${escapeHtml(t(`streakUp${n}S`))}</p>
        <div class="kp-cel-stats kp-cel-reveal"><div><b>${s.current}</b>${escapeHtml(t("streakStatStreak"))}</div><div><b>${s.total}</b>${escapeHtml(t("streakStatTotal"))}</div><div><b>${s.longest}</b>${escapeHtml(t("streakStatLongest"))}</div></div>
        <div class="kp-cel-next kp-cel-reveal">${escapeHtml(nextText)}</div>
        <button type="button" class="kp-cel-ok kp-cel-reveal">${escapeHtml(t("streakGreat"))}</button></div>`;
      cel.hidden = false; cel.showPopover();
      const fire = () => cel.querySelector(".kp-cel-flame .kp-fire"); centre(fire(), 80);
      cel.querySelector(".kp-cel-ok").focus({ preventScroll:true });
      if (!motion) return;
      const col = cel.querySelector(".kp-cel-col");
      requestAnimationFrame(() => requestAnimationFrame(() => { col.style.transform = `translateY(-${(nums.length - 1) * 56}px)`; }));
      const later = (ms, fn) => celTimers.push(setTimeout(() => { if (!disposed && cel.matches(":popover-open")) fn(); }, ms));
      later(900, () => cel.querySelector(".kp-cel-flame .kp-fire-wrap").classList.add("is-shake"));
      later(1250, () => cel.querySelector(".kp-cel-slot").classList.add("is-land"));
      later(1400, () => {
        cel.querySelector(".kp-cel-flash").classList.add("is-go"); cel.dataset.tier = to; cel.classList.add("is-up");
        const w = cel.querySelector(".kp-cel-flame .kp-fire-wrap"); w.classList.remove("is-shake"); void w.offsetWidth; w.classList.add("is-born");
        confetti(cel.querySelector(".kp-cel-confetti"), to);
      });
      later(1750, () => cel.classList.add("is-done"));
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
        const kind = markOf(s.current), hit = kind ? `${s.current}:${today}` : "";
        if (hit && fx.milestone !== hit) { fx.milestone = hit; setTimeout(() => !disposed && (kind === "up" ? celebrate(s.current, s) : milestone(s.current)), motion ? 450 : 0); }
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
    const celClick = event => { if (event.target === cel || event.target.closest(".kp-cel-ok")) uncelebrate(); };
    const toggle = event => { if (event.newState === "closed" && !panel.matches(":popover-open")) { panel.hidden = true; button.setAttribute("aria-expanded", "false"); } };
    const key = event => {
      if (event.key === "Escape" && cel && !cel.hidden) { event.preventDefault(); uncelebrate(); return; }
      if (event.key === "Escape" && !panel.hidden) { event.preventDefault(); close(true); }
    };
    const outside = event => { const path = event.composedPath(); if (event.currentTarget === document && root.host && path.includes(root.host)) return; if (!path.includes(panel) && !path.includes(button)) close(); };
    const scroll = event => { if (!event.composedPath().includes(panel)) close(); };
    const changed = (changes, area) => { if (area === "local" && changes[KEY]) { days = Array.isArray(changes[KEY].newValue?.days) ? changes[KEY].newValue.days : []; if (!disposed) paint(); } };
    const visible = () => { if (document.visibilityState === "visible" && !disposed) paint(); };
    const scheduleMidnight = () => { const now = new Date(), next = shift(now, 1); midnight = setTimeout(() => { if (disposed) return; paint(); scheduleMidnight(); }, next - now + 1000); };
    button.addEventListener("click", open); panel.addEventListener("click", click); panel.addEventListener("toggle", toggle); cel?.addEventListener("click", celClick);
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
        disposed = true; clearTimeout(midnight); close(); uncelebrate(); seen?.disconnect(); cel?.removeEventListener("click", celClick);
        button.removeEventListener("click", open); panel.removeEventListener("click", click); panel.removeEventListener("toggle", toggle);
        root.removeEventListener("keydown", key); root.removeEventListener("pointerdown", outside); root.removeEventListener("scroll", scroll, true);
        if (root !== document) { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key); }
        window.removeEventListener("resize", close); document.removeEventListener("visibilitychange", visible);
        browser.storage.onChanged.removeListener(changed);
      }
    };
  }
  globalThis.LHN_STUDY_STREAK = Object.freeze({ KEY, compute, markup, panelMarkup, attach, flame, tierOf, markOf, nextMark });
})();
