(function initLhnErrorLogger() {
  if (globalThis.LHN_ERROR_LOGGER) return;

  const STORAGE_KEY = "lhnDiagnosticErrorLogV1";
  const MAX_ENTRIES = 200;
  let writeQueue = Promise.resolve();

  function componentName() {
    if (typeof document === "undefined") return "background";
    try {
      const path = new URL(location.href).pathname;
      if (path.endsWith("/dashboard.html")) return "dashboard";
      if (path.endsWith("/popup.html")) return "popup";
    } catch {}
    return "content";
  }

  function errorCode(values, severity) {
    const hint = values.map(value => {
      if (typeof value === "string") return value;
      if (value && typeof value === "object") return `${value.name || ""} ${value.message || ""}`;
      return "";
    }).join(" ").toLowerCase();
    if (/mymemory/.test(hint)) return "translation.mymemory";
    if (/google.?translate|translate\.googleapis/.test(hint)) return "translation.google";
    if (/translate|translation|dictionary/.test(hint)) return "translation";
    if (/tts|speech|speak|voice/.test(hint)) return "speech";
    if (/storage|cache|persist|save|read|write/.test(hint)) return "storage";
    if (/highlight|annotation|note/.test(hint)) return "notes";
    return severity === "error" ? "app.error" : "app.warning";
  }

  function appVersion() {
    try { return browser.runtime.getManifest().version; } catch { return null; }
  }

  function safeAuthDiagnostic(value) {
    if (!value || typeof value !== "object") return null;
    const stages = ["start", "popup", "tab", "authorize", "navigation", "callback", "exchange", "user", "drive", "persist", "complete"];
    const outcomes = ["pending", "observed", "ok", "authUnsupported", "authRedirect", "authPopup", "authTimeout", "authCancelled", "authFailed", "authNetwork", "authExpired", "authStorage", "scope-signed-out", "driveBusy", "driveAccount", "drivePermission", "driveExpired", "driveNetwork"];
    if (!stages.includes(value.stage)) return null;
    const clean = { operation:"login", stage:value.stage, outcome:outcomes.includes(value.outcome) ? value.outcome : "other" };
    // Public installation ID only; never accept a supplied URL, even from stored log data.
    if (typeof value.extensionId === "string" && /^[a-p]{32}$/.test(value.extensionId)) {
      clean.extensionId = value.extensionId;
      clean.expectedRedirect = `https://${value.extensionId}.chromiumapp.org/`;
    }
    if (["edge", "chrome", "firefox", "other"].includes(value.browserFamily)) clean.browserFamily = value.browserFamily;
    if (["google", "supabase", "expected-callback", "other-callback", "localhost", "other"].includes(value.target)) clean.target = value.target;
    for (const key of ["mobile", "reconnect", "redirectMatchesId", "navigationFailed", "hasRefreshToken"])
      if (typeof value[key] === "boolean") clean[key] = value[key];
    if (Number.isSafeInteger(value.httpStatus) && value.httpStatus >= 100 && value.httpStatus <= 599) clean.httpStatus = value.httpStatus;
    return clean;
  }

  const REVIEW_KINDS = ["annotation", "document", "document-note", "ocr", "study-lesson", "study-session", "favorite-page", "favorite-media", "favorite-note"];
  const MERGE_REASONS = ["unresolved-common-base", "concurrent-create", "delete-edit", "concurrent-restore", "field-conflict", "incompatible-fields"];
  const BLOCK_REASONS = ["conflict", "family-conflict", "source-write", "incoming-binary", "incoming-document-has-children", "incoming-document-lifecycle", "incoming-document-trash", "incoming-document-undo", "incoming-family-conflict", "incoming-lifecycle-incomplete", "incoming-lock-required", "incoming-native-alias", "incoming-parent-lifecycle", "incoming-portable-alias", "incoming-projection-migration", "incoming-recovery-pending", "incoming-source-bound-elsewhere", "incoming-source-file", "incoming-stale-context", "incoming-stale-source", "incoming-untracked-source"];
  // Names only, never dynamic map keys, paths or values from record.data.
  const REVIEW_FIELDS = ["parentId", "quote", "note", "contextNote", "title", "hostname", "prefix", "suffix", "color", "tags", "createdAt", "updatedAt", "deletedAt", "pageOrder", "dictionaryOnly", "review", "thumbnailUrl", "documentAnchor", "source", "parentDeleted", "name", "type", "image", "format", "bytes", "pages", "at", "opened", "imported", "width", "height", "scan", "file", "documentId", "page", "kind", "segments", "schema", "engine", "result", "version", "titleUpdatedAt", "current", "solved", "totalCount", "progressByMode", "notes", "lessonNote", "unifiedScores", "wrongWordStats", "speakingWrongWordStats", "currentIndex", "solvedCount", "status", "channel", "addedAt"];
  const reviewCount = value => Number.isSafeInteger(value) && value >= 0 && value <= 10000;
  function safeReview(value) {
    if (!value || typeof value !== "object" || !["conflicts", "blocked", "waiting", "distinctItems", "overlap", "omitted"].every(key => reviewCount(value[key]))) return null;
    const clean = {};
    for (const key of ["conflicts", "blocked", "waiting", "distinctItems", "overlap", "omitted"]) clean[key] = value[key];
    clean.status = clean.conflicts || clean.blocked ? "needs-review" : clean.waiting ? "waiting-originals" : "clean";
    clean.items = [];
    for (const item of (Array.isArray(value.items) ? value.items.slice(0, 20) : [])) {
      if (!item || !reviewCount(item.item) || item.item < 1) continue;
      const row = { item:item.item, kind:REVIEW_KINDS.includes(item.kind) ? item.kind : "other" };
      for (const key of ["conflict", "blocked", "waiting", "hasBase"]) if (typeof item[key] === "boolean") row[key] = item[key];
      if (item.mergeReason !== undefined) row.mergeReason = MERGE_REASONS.includes(item.mergeReason) ? item.mergeReason : "other";
      if (item.blockReason !== undefined) row.blockReason = BLOCK_REASONS.includes(item.blockReason) ? item.blockReason : "other";
      if (Array.isArray(item.fields)) row.fields = [...new Set(item.fields.slice(0, 64).filter(name => REVIEW_FIELDS.includes(name)))];
      for (const key of ["heads", "variants"]) if (reviewCount(item[key])) row[key] = item[key];
      clean.items.push(row);
    }
    return clean;
  }

  // Convert an already-computed library result; no extra reads/writes or merge decisions.
  // The key map is ephemeral for this invocation. Only its ordinal leaves this function.
  function summarizeReview(value) {
    const conflicts = Array.isArray(value?.conflicts) ? value.conflicts : [];
    const blocked = Array.isArray(value?.blocked) ? value.blocked : [];
    const waiting = Array.isArray(value?.waiting) ? value.waiting : [];
    const rows = new Map();
    const item = key => {
      if (!Array.isArray(key) || key.length !== 2 || typeof key[0] !== "string" || typeof key[1] !== "string") return null;
      const token = JSON.stringify(key);
      if (!rows.has(token)) rows.set(token, { item:rows.size + 1, kind:key[0], conflict:false, blocked:false, waiting:false });
      return rows.get(token);
    };
    for (const conflict of conflicts) {
      const row = item(conflict?.key); if (!row) continue;
      Object.assign(row, { conflict:true, mergeReason:conflict.reason, fields:conflict.fields, hasBase:!!conflict.base });
      if (Array.isArray(conflict.heads)) row.heads = conflict.heads.length;
      if (Array.isArray(conflict.candidates)) row.variants = conflict.candidates.length;
    }
    for (const block of blocked) { const row = item(block?.key); if (row) Object.assign(row, { blocked:true, blockReason:block.reason }); }
    for (const id of waiting) { const row = item(["document", id]); if (row) row.waiting = true; }
    const items = [...rows.values()];
    return safeReview({ conflicts:conflicts.length, blocked:blocked.length, waiting:waiting.length,
      distinctItems:items.length, overlap:items.filter(row => row.conflict && row.blocked).length,
      omitted:Math.max(0, items.length - 20), items:items.slice(0, 20) });
  }

  function safeDiagnostic(value) {
    if (!value || typeof value !== "object") return null;
    const operations = ["prepare", "run", "refresh"];
    const stages = ["access", "listing", "checkpoint", "downloading", "decoding", "dependencies", "binding", "receiving", "exporting", "delta", "encoding", "uploading"];
    const reasons = ["list.response", "list.row", "envelope.size", "envelope.hash", "header.length", "header.json", "header.fields", "dependency.fields", "packet.hash", "binary.fields", "binary.descriptor", "binary.hash", "envelope.trailing", "list.duplicate", "dependency.missing", "dependency.cycle", "delta.original", "input.files", "upload.response", "auth.drive-missing", "auth.refresh-missing", "auth.refresh-http", "auth.refresh-network", "auth.refresh-response", "auth.refresh-verify", "auth.refresh-ok"];
    const outcomes = ["ok", "driveFormat", "driveExpired", "driveQuota", "driveRate", "drivePermission", "driveNetwork", "driveDataset", "driveLimit", "driveConsent", "driveFailed", "scope-account-mismatch", "scope-signed-out", "authExpired", "authCancelled", "driveAccount"];
    if (!operations.includes(value.operation) || !stages.includes(value.stage)) return null;
    const clean = { operation:value.operation, stage:value.stage, outcome:outcomes.includes(value.outcome) ? value.outcome : "other" };
    if (reasons.includes(value.reason)) clean.reason = value.reason;
    for (const name of ["automatic", "namespaceFiltered", "hasAccount", "validAccount", "hasFiles", "incompleteSearch", "includeFiles", "validId", "hasProperties", "accountMatches", "validDataset", "validPacket", "validHash", "validSize", "datasetMatches", "epochMatches", "packetMatches"]) {
      if (typeof value[name] === "boolean") clean[name] = value[name];
    }
    for (const name of ["page", "row", "remotePackets", "pendingPackets", "downloaded", "cached", "httpStatus", "envelopeSchema", "packetSchema", "events", "binaries", "requires", "requests", "downloadBytes", "downloadPackets", "uploadBytes", "listBytes", "elapsedMs"]) {
      if (Number.isSafeInteger(value[name]) && value[name] >= 0 && value[name] <= Number.MAX_SAFE_INTEGER) clean[name] = value[name];
    }
    const review = safeReview(value.review);
    if (review) clean.review = review;
    if (value.phaseMs && typeof value.phaseMs === "object") {
      clean.phaseMs = {};
      for (const name of ["checking", "downloading", "merging", "preparing", "uploading"]) {
        if (Number.isFinite(value.phaseMs[name]) && value.phaseMs[name] >= 0) clean.phaseMs[name] = Math.min(86400000, Math.round(value.phaseMs[name]));
      }
    }
    return clean;
  }

  // Rust/WASM core engine (core-engine.js): function names, counters and error codes only.
  function safeCoreDiagnostic(value) {
    if (!value || typeof value !== "object" || !["mismatches", "rustErrors"].includes(value.kind)) return null;
    const token = (v, re) => typeof v === "string" && re.test(v) ? v : null;
    const path = token(value.path, /^[a-z]{1,16}(?:\.[A-Za-z]{1,40})?$/);
    if (!path) return null;
    return { kind:value.kind, path, count:Number.isSafeInteger(value.count) && value.count > 0 ? value.count : 1,
      mode:token(value.mode, /^(?:js|shadow|rust)$/), jsCode:token(value.jsCode, /^[A-Za-z0-9_.-]{1,64}$/),
      rustCode:token(value.rustCode, /^[A-Za-z0-9_.-]{1,64}$/), version:token(value.version, /^\d{1,5}(?:\.\d{1,5}){1,3}$/) };
  }

  function safeCoreReport(value) {
    if (!value || typeof value !== "object") return null;
    const n = v => Number.isFinite(v) && v >= 0 ? Math.round(v * 1000) / 1000 : 0;
    const byFunction = {};
    for (const [path, f] of Object.entries(value.byFunction || {}).slice(0, 32)) {
      if (!/^[a-z]{1,16}(?:\.[A-Za-z]{1,40})?$/.test(path) || !f || typeof f !== "object") continue;
      byFunction[path] = { calls:n(f.calls), mismatches:n(f.mismatches), rustErrors:n(f.rustErrors), timed:n(f.timed), jsMs:n(f.jsMs), rustMs:n(f.rustMs) };
    }
    return { version:/^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(value.version) ? value.version : null,
      mode:["js", "shadow", "rust"].includes(value.mode) ? value.mode : null,
      calls:n(value.calls), mismatches:n(value.mismatches), rustErrors:n(value.rustErrors), byFunction };
  }

  function safeEntry(entry) {
    const allowedComponents = new Set(["background", "content", "dashboard", "popup"]);
    const allowedSeverities = new Set(["error", "warning", "info"]);
    const allowedCodes = new Set(["translation.mymemory", "translation.google", "translation", "speech", "storage", "notes", "app.error", "app.warning", "sync.drive", "auth.google", "core.engine"]);
    if (!entry || !allowedComponents.has(entry.component) || !allowedSeverities.has(entry.severity) || !allowedCodes.has(entry.code)) return null;
    if (entry.severity === "info" && !["sync.drive", "auth.google"].includes(entry.code)) return null;
    const timestamp = typeof entry.timestamp === "string" && Number.isFinite(Date.parse(entry.timestamp)) ? new Date(entry.timestamp).toISOString() : new Date().toISOString();
    const clean = { timestamp, component: entry.component, severity: entry.severity, code: entry.code };
    if (typeof entry.appVersion === "string" && /^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(entry.appVersion)) clean.appVersion = entry.appVersion;
    if (entry.code === "core.engine") {
      const diagnostic = safeCoreDiagnostic(entry.diagnostic);
      if (!diagnostic) return null;
      clean.diagnostic = diagnostic;
      return clean;
    }
    if (entry.code === "sync.drive") {
      const diagnostic = safeDiagnostic(entry.diagnostic);
      if (!diagnostic) return null;
      clean.diagnostic = diagnostic;
    }
    if (entry.code === "auth.google") {
      const diagnostic = safeAuthDiagnostic(entry.diagnostic);
      if (!diagnostic) return null;
      clean.diagnostic = diagnostic;
    }
    return clean;
  }

  async function exportData() {
    await writeQueue;
    const stored = await browser.storage.local.get([STORAGE_KEY, "keepitCoreEngineReport"]);
    const entries = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY].slice(-MAX_ENTRIES).map(safeEntry).filter(Boolean) : [];
    const data = { formatVersion:2, appVersion:appVersion(), exportedAt:new Date().toISOString(), entries };
    const coreEngine = safeCoreReport(stored.keepitCoreEngineReport);
    if (coreEngine) data.coreEngine = coreEngine;
    return data;
  }

  function append(entry) {
    const clean = safeEntry({ ...entry, appVersion:appVersion() });
    if (!clean || !globalThis.browser?.storage?.local) return Promise.resolve();
    writeQueue = writeQueue.then(async () => {
      try {
        const stored = await browser.storage.local.get(STORAGE_KEY);
        const entries = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY].slice(-MAX_ENTRIES).map(safeEntry).filter(Boolean) : [];
        entries.push(clean);
        await browser.storage.local.set({ [STORAGE_KEY]: entries.slice(-MAX_ENTRIES) });
      } catch {}
    }).catch(() => {});
    return writeQueue;
  }

  function record(values, severity) {
    const entry = { component: componentName(), severity, code: errorCode(values, severity) };
    if (entry.component === "background") {
      void append(entry);
      return;
    }
    try { void LHN_MESSAGING.sendMessage({ type: "LHN_ERROR_LOG", entry }).catch(() => {}); } catch {}
  }

  globalThis.LHN_ERROR_LOGGER = { append, exportData, summarizeReview };

  for (const severity of ["error", "warning"]) {
    const method = severity === "error" ? "error" : "warn";
    const original = console[method].bind(console);
    console[method] = (...values) => {
      try { record(values, severity); } catch {}
      return original(...values);
    };
  }

  if (componentName() !== "content") {
    globalThis.addEventListener?.("error", event => { if (event?.error || event?.message) record([event.error || event.message], "error"); });
    globalThis.addEventListener?.("unhandledrejection", event => { if (event?.reason) record([event.reason], "error"); });
  }
})();
