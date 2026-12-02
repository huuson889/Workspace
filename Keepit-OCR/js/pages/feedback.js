/* Trang phản hồi Keepit (feedback) — tích hợp demo v16 vào extension.
   - Mở từ popup toolbar (browser.tabs.create pages/feedback.html).
   - Build subject [KEEPIT <ver>] <LOẠI>[- <TÍNH NĂNG>] - <tiêu đề> và body theo demo v16.
   - Validate: tính năng (bug), ≥1 chi tiết, ≤1500 ký tự, link ảnh+video bắt buộc & hợp lệ.
   - Copy rich/plain/manual, xem trước, mở Gmail soạn thảo (KHÔNG tự gửi, KHÔNG backend, KHÔNG credential).
   - CSP MV3: file ngoài, không inline script; theme/data-theme theo app. */
(() => {
  "use strict";

  const RECIPIENT = "huuson889@gmail.com";
  const FEATURE_IDS = ["translate", "speech", "documents", "notes", "video", "login", "sync", "other"];
  const DETAIL_FIELDS = {
    bug: ["bugFeature", "bugSteps", "bugActual", "bugExpected"],
    idea: ["ideaGoal", "ideaPain", "ideaSuggestion"],
    other: ["otherTopic", "otherDetails"]
  };

  const $ = s => document.querySelector(s);
  // Separate local draft; never part of settings, sync, telemetry or account data.
  const DRAFT_KEY = "keepitFeedbackDraftV1";
  const DRAFT_FIELDS = ["kind", "subject", "bugFeature", "bugFeatureOther", "bugSteps", "bugActual", "bugExpected", "ideaGoal", "ideaPain", "ideaSuggestion", "otherTopic", "otherDetails", "imageLink", "videoLink"];
  let draftTail = Promise.resolve();
  function persistDraft() {
    const draft = Object.fromEntries(DRAFT_FIELDS.map(id => [id, $("#" + id).value]));
    draftTail = draftTail.catch(() => {}).then(() => browser.storage.local.set({ [DRAFT_KEY]: draft })).catch(() => {});
  }
  async function restoreDraft() {
    try {
      const saved = (await browser.storage.local.get(DRAFT_KEY))[DRAFT_KEY];
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
      for (const id of DRAFT_FIELDS) {
        const el = $("#" + id), value = saved[id];
        if (typeof value !== "string") continue;
        if (el.tagName === "SELECT") {
          if ([...el.options].some(o => o.value === value)) el.value = value;
        } else el.value = value.slice(0, el.maxLength > 0 ? el.maxLength : 1500);
      }
    } catch { /* Keep the usable blank form if local storage is unavailable. */ }
  }
  let lang = "en", lastFocus = null, copyTimer = 0, copyPending = false;

  function version() { try { return browser.runtime.getManifest().version; } catch { return "3.5.732"; } }

  async function detectLang() {
    try {
      const s = await globalThis.LHN_SETTINGS?.get?.();
      const l = globalThis.LHN_LANGUAGES?.languageFor?.(s);
      if (["en", "vi", "ko"].includes(l)) return l;
    } catch { /* ignore */ }
    try {
      const u = (browser.i18n?.getUILanguage?.() || "en").slice(0, 2);
      if (["en", "vi", "ko"].includes(u)) return u;
    } catch { /* ignore */ }
    return "en";
  }

  function t(key) { return globalThis.LHN_LANGUAGES.t("feedback_" + key, {}, lang); }

  function applyLanguage() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-t]").forEach(el => {
      const txt = t(el.dataset.t);
      if (txt.endsWith(" *")) {
        el.textContent = txt.slice(0, -1);
        if (!el.querySelector(".req")) { const s = document.createElement("span"); s.className = "req"; s.textContent = "*"; el.appendChild(s); }
      } else { el.textContent = txt; const r = el.querySelector(".req"); if (r) r.remove(); }
    });
    document.querySelectorAll("[data-ph]").forEach(el => { el.placeholder = t(el.dataset.ph); });
    document.querySelectorAll("[data-i18n-title]").forEach(el => { el.title = t(el.dataset.i18nTitle); });
    document.querySelectorAll("[data-i18n-aria-label]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel)); });
    syncDetailGroups();
    if (!$("#previewPanel").hidden) updatePreview();
  }

  function applyTheme() {
    const DARK = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
    let theme = "system";
    const paint = () => {
      const dark = theme === "dark" || (theme !== "light" && !!DARK?.matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      document.documentElement.style.colorScheme = dark ? "dark" : "light";
    };
    paint();
    (async () => { try { const s = await globalThis.LHN_SETTINGS?.get?.(); if (s) theme = ["light", "dark", "system"].includes(s.sidebarTheme) ? s.sidebarTheme : "system"; } catch { /* system */ } paint(); })();
    try { globalThis.LHN_SETTINGS?.subscribe?.(n => { theme = ["light", "dark", "system"].includes(n?.sidebarTheme) ? n.sidebarTheme : "system"; paint(); }); } catch { /* noop */ }
    DARK?.addEventListener?.("change", () => { if (theme === "system") paint(); });
  }

  function featureValue() {
    const key = $("#bugFeature").value;
    if (!FEATURE_IDS.includes(key)) return "";
    if (key === "other") { const custom = $("#bugFeatureOther").value.trim(); return custom ? t("feature_other") + ": " + custom : ""; }
    return t("feature_" + key);
  }
  function currentDetails() {
    return DETAIL_FIELDS[$("#kind").value].map(id => ({
      id,
      label: id === "bugFeature" ? t(id).replace(/\s*\*$/, "") : t(id),
      value: id === "bugFeature" ? featureValue() : $("#" + id).value.trim()
    }));
  }
  function syncFeature() { $("#bugFeatureOtherField").hidden = $("#bugFeature").value !== "other"; refreshDetails(); }
  function detailLength() { return currentDetails().reduce((sum, x) => sum + x.value.length, 0); }
  function refreshDetails() {
    if (!copyPending) resetCopyFeedback();
    $("#count").textContent = detailLength() + " / 1500";
    $("#formError").textContent = ""; $("#formError").hidden = true; $("#status").textContent = ""; $("#status").hidden = true;
    if (!$("#previewPanel").hidden) updatePreview();
    document.querySelectorAll("#feedbackForm [aria-invalid]").forEach(el => el.removeAttribute("aria-invalid"));
  }
  function syncDetailGroups() {
    document.querySelectorAll("[data-detail-group]").forEach(group => { group.hidden = group.dataset.detailGroup !== $("#kind").value; });
    syncFeature();
  }
  function validShareLink(value) {
    try { const u = new URL(value); return ["https:", "http:"].includes(u.protocol) && !!u.hostname && !u.username && !u.password; }
    catch { return false; }
  }
  function validate() {
    let error = "", target = null;
    const details = currentDetails(), bug = $("#kind").value === "bug";
    if (bug && !FEATURE_IDS.includes($("#bugFeature").value)) { error = t("featureRequired"); target = $("#bugFeature"); }
    else if (bug && $("#bugFeature").value === "other" && !$("#bugFeatureOther").value.trim()) { error = t("featureOtherRequired"); target = $("#bugFeatureOther"); }
    else if (!details.some(x => x.id !== "bugFeature" && x.value)) { error = t("required"); target = $("#" + (bug ? "bugActual" : details[0].id)); }
    else if (detailLength() > 1500) { error = t("tooLong"); target = $("#" + details.find(x => x.id !== "bugFeature" && x.value).id); }
    else {
      for (const id of ["imageLink", "videoLink"]) {
        const v = $("#" + id).value.trim();
        if (!v) { error = t("linkRequired"); target = $("#" + id); break; }
        if (!validShareLink(v)) { error = t("badLink"); target = $("#" + id); break; }
      }
    }
    $("#formError").textContent = error; $("#formError").hidden = !error;
    if (target) { target.setAttribute("aria-invalid", "true"); target.focus(); }
    return !error;
  }

  function buildEmail() {
    const kind = t($("#kind").value), title = $("#subject").value.trim(), parts = [kind.toLocaleUpperCase(lang)];
    if ($("#kind").value === "bug") { const fv = featureValue(); if (fv) parts.push(fv.toLocaleUpperCase(lang)); }
    if (title) parts.push(title);
    const subject = "[KEEPIT " + version() + "] " + parts.join(" - ");
    const sections = currentDetails().filter(x => x.value).map((x, i) =>
      (i + 1) + ". " + x.label.toLocaleUpperCase(lang) + "\n" + x.value.split("\n").map(line => "  " + line).join("\n"));
    const evidence = [];
    for (const [id, key] of [["imageLink", "imageShort"], ["videoLink", "videoShort"]]) {
      const v = $("#" + id).value.trim();
      if (v) evidence.push(t(key) + ": " + v);
    }
    if (evidence.length) sections.push(t("evidenceTitle").toLocaleUpperCase(lang) + "\n" + evidence.join("\n"));
    const body = "KEEPIT\n" + t("versionLabel") + ": " + version() + "\n" + t("type") + ": " + kind + "\n\n" + sections.join("\n\n");
    const text = t("to") + ": " + RECIPIENT + "\n" + t("subject") + ": " + subject + "\n\n" + body;
    const gmail = new URL("https://mail.google.com/mail/");
    gmail.searchParams.set("view", "cm"); gmail.searchParams.set("fs", "1");
    gmail.searchParams.set("to", RECIPIENT); gmail.searchParams.set("su", subject); gmail.searchParams.set("body", body);
    return { subject, body, text, gmail: gmail.href };
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }
  function buildRichBody() {
    const esc = escapeHTML;
    const sections = currentDetails().filter(x => x.value).map((x, i) =>
      '<div style="margin:18px 0"><strong>' + esc((i + 1) + ". " + x.label.toLocaleUpperCase(lang)) + '</strong><div style="margin:6px 0 0 18px">' + esc(x.value).replace(/\n/g, "<br>") + "</div></div>");
    const evidence = [];
    for (const [id, key] of [["imageLink", "imageShort"], ["videoLink", "videoShort"]]) {
      const value = $("#" + id).value.trim();
      if (value && validShareLink(value)) evidence.push('<div>' + esc(t(key)) + ': <a href="' + esc(value) + '">' + esc(value) + "</a></div>");
    }
    if (evidence.length) sections.push('<div style="margin:18px 0"><strong>' + esc(t("evidenceTitle").toLocaleUpperCase(lang)) + '</strong><div style="margin:6px 0 0 18px">' + evidence.join("") + "</div></div>");
    return '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6"><strong>KEEPIT</strong><br>' + esc(t("versionLabel")) + ": " + esc(version()) + "<br>" + esc(t("type")) + ": " + esc(t($("#kind").value)) + sections.join("") + "</div>";
  }

  function updatePreview() {
    const data = buildEmail();
    $("#previewText").textContent = data.text;
    $("#manualCopy").value = data.body;
  }
  function openPreview(manual = false) {
    $("#copyStatus").textContent = ""; $("#copyStatus").hidden = true; lastFocus = document.activeElement;
    const data = buildEmail();
    $("#previewText").textContent = data.text; $("#manualCopy").value = data.body;
    $("#previewText").hidden = manual; $("#manualCopy").hidden = !manual;
    $("#previewPanel").hidden = false; $("#previewPanel").scrollIntoView({ behavior: "smooth", block: "nearest" });
    if (manual) { $("#manualCopy").focus(); $("#manualCopy").select(); }
  }
  function closePreview() { $("#previewPanel").hidden = true; if (lastFocus && lastFocus.isConnected) lastFocus.focus(); }

  function status(text) { $("#status").textContent = text; $("#status").hidden = false; }
  function resetCopyFeedback() {
    clearTimeout(copyTimer);
    for (const id of ["copy", "copyPreview"]) {
      const button = $("#" + id); if (!button) continue;
      const label = button.querySelector("[data-t=copy]"); if (label) label.textContent = t("copy");
      button.removeAttribute("data-copy-state"); button.disabled = false; button.removeAttribute("aria-busy");
    }
    for (const id of ["feedbackToast", "previewToast"]) { const el = $("#" + id); if (el) el.hidden = true; }
  }
  function copyFeedback(state) {
    clearTimeout(copyTimer);
    const label = { busy: "copyBusy", success: "copyDone", plain: "copyPlain", manual: "copyManual" }[state];
    for (const id of ["copy", "copyPreview"]) {
      const button = $("#" + id); if (!button) continue;
      const labelEl = button.querySelector("[data-t=copy]"); if (labelEl) labelEl.textContent = t(label);
      button.setAttribute("data-copy-state", state); button.disabled = state === "busy"; button.setAttribute("aria-busy", String(state === "busy"));
    }
    for (const id of ["feedbackToast", "previewToast"]) { const el = $("#" + id); if (el) el.hidden = true; }
    if (state !== "busy") {
      const toast = $("#previewPanel").hidden ? $("#feedbackToast") : $("#previewToast");
      if (toast) { toast.textContent = t({ success: "toastDone", plain: "toastPlain", manual: "toastManual" }[state]); toast.hidden = false; copyTimer = setTimeout(resetCopyFeedback, 5000); }
    }
  }
  function copyStatus(key) { const message = t(key); status(message); $("#copyStatus").textContent = message; $("#copyStatus").hidden = false; copyFeedback({ copied: "success", copiedPlain: "plain", manual: "manual" }[key]); }
  async function copyContent() {
    if (copyPending || !validate()) return;
    copyPending = true; copyFeedback("busy");
    const data = buildEmail();
    try {
      try {
        if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("rich clipboard");
        await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([buildRichBody()], { type: "text/html" }), "text/plain": new Blob([data.body], { type: "text/plain" }) })]);
        copyStatus("copied"); return;
      } catch { /* fall through */ }
      try {
        if (!navigator.clipboard?.writeText) throw new Error("plain clipboard");
        await navigator.clipboard.writeText(data.body); copyStatus("copiedPlain");
      } catch {
        if ($("#previewPanel").hidden) openPreview(true);
        else { $("#previewText").hidden = true; $("#manualCopy").hidden = false; $("#manualCopy").value = data.body; $("#manualCopy").focus(); $("#manualCopy").select(); }
        copyStatus("manual");
      }
    } finally { copyPending = false; }
  }

  function prepareEmail() {
    if (!validate()) return false;
    $("#sendEmail").href = buildEmail().gmail;
    status(t("composeRequested"));
    return true;
  }

  async function init() {
    $("#appVersion").textContent = version();
    applyTheme();
    $("#feedbackForm").inert = true;
    lang = await detectLang();
    await restoreDraft();
    $("#feedbackForm").inert = false;
    globalThis.LHN_SETTINGS?.subscribe?.(next => {
      lang = globalThis.LHN_LANGUAGES.languageFor(next);
      applyLanguage();
    });

    for (const el of document.querySelectorAll("#feedbackForm input, #feedbackForm textarea, #feedbackForm select")) {
      el.addEventListener("input", () => { refreshDetails(); persistDraft(); }); el.addEventListener("change", () => { refreshDetails(); persistDraft(); });
    }
    $("#kind").addEventListener("change", syncDetailGroups);
    $("#bugFeature").addEventListener("change", syncFeature);
    $("#showPreview").addEventListener("click", () => { if (validate()) openPreview(); });
    $("#sendEmail").addEventListener("click", e => { if (!prepareEmail()) e.preventDefault(); });
    $("#feedbackForm").addEventListener("submit", e => { e.preventDefault(); $("#sendEmail").click(); });
    $("#copy").addEventListener("click", copyContent);
    $("#copyPreview").addEventListener("click", copyContent);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#previewPanel").hidden) closePreview(); });
    $("#returnEdit").addEventListener("click", closePreview);
    $("#closePage").addEventListener("click", () => window.close());
    syncDetailGroups();
    applyLanguage();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
