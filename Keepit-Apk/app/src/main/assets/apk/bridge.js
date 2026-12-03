// Keepit APK: the extension APIs (browser.* / chrome.*) on top of the native app.
// Runs at document start in every frame (and in the background page) before any page or content script.
// Called by native code as bridge(CFG): { base, id, bg, manifest, swPath }.
(function (CFG) {
  "use strict";
  if (globalThis.__keepitApkBridge) return;
  const N = globalThis.KeepitNative;
  if (!N || typeof N.postMessage !== "function") return;
  Object.defineProperty(globalThis, "__keepitApkBridge", { value: true });
  try { delete globalThis.KeepitNative; } catch {}

  const BASE = CFG.base, ORIGIN = BASE.slice(0, -1), ID = CFG.id, BG = !!CFG.bg;
  const EXT = location.origin === ORIGIN;
  const TOP = window.top === window;
  // Sites with Trusted Types (YouTube: require-trusted-types-for 'script') block innerHTML for page scripts.
  // In the browser the extension's content scripts run in their own world and are not affected; here they share the page,
  // so give them the same freedom with a pass-through default policy, created before any page script runs.
  if (!EXT && !BG) {
    try {
      const tt = globalThis.trustedTypes;
      if (tt && typeof tt.createPolicy === "function" && !tt.defaultPolicy) tt.createPolicy("default", { createHTML: s => s, createScript: s => s, createScriptURL: s => s });
    } catch {}
  }
  const FT = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const pend = new Map();
  let seq = 0;

  const post = o => { o.f = FT; try { N.postMessage(JSON.stringify(o)); } catch (e) { console.error("Keepit bridge", e); } };
  const err = m => new Error(String(m || "Unknown error"));
  function call(op, a) {
    return new Promise((resolve, reject) => {
      const i = ++seq;
      pend.set(i, { resolve, reject });
      post({ i, o: op, a: a === undefined ? null : a });
    });
  }
  // The page's video player (Keepit Overlay Rạp) on a phone: screen.orientation.lock like Chrome (WebView has none),
  // and LHN_DEVICE = the phone's media volume / screen brightness for the overlay's swipe gestures.
  if (!EXT && !BG && TOP) {
    try {
      const so = screen.orientation;
      if (so) {
        Object.defineProperty(so, "lock", { configurable: true, writable: true, value: o => call("dev.orient", { o: String(o || "any") }).then(() => undefined) });
        Object.defineProperty(so, "unlock", { configurable: true, writable: true, value: () => { call("dev.orient", { o: "none" }).catch(() => {}); } });
      }
    } catch {}
    const dev = { vol: 1, bri: -1, sys: 0.5 }, sent = { vol: null, bri: null };
    const sync = () => call("dev.get").then(v => { if (v) { dev.vol = +v.vol; dev.bri = +v.bri; dev.sys = +v.sys; } }).catch(() => {});
    const send = (k, op, v) => { const r = Math.round(v * 100) / 100; if (sent[k] === r) return; sent[k] = r; call(op, { v: r }).catch(() => {}); };
    Object.defineProperty(globalThis, "LHN_DEVICE", { value: Object.freeze({
      sync,
      volume: () => dev.vol,                                    // 0..1
      setVolume: v => { dev.vol = Math.max(0, Math.min(1, +v || 0)); send("vol", "dev.vol", dev.vol); },
      brightness: () => (dev.bri >= 0 ? dev.bri : dev.sys),     // what the screen shows now, 0..1
      setBrightness: v => { dev.bri = v < 0 ? -1 : Math.max(0.01, Math.min(1, +v || 0)); send("bri", "dev.bri", dev.bri); } // < 0 = the phone's own
    }) });
  }
  const parse = s => (s === undefined || s === null ? undefined : JSON.parse(s));
  const enc = v => (v === undefined ? undefined : JSON.stringify(v));

  // ---- events --------------------------------------------------------------------------------
  const EV = {};
  function event(name) {
    const list = [];
    const ev = {
      addListener(f, filter) { if (typeof f === "function" && !list.some(x => x.f === f)) list.push({ f, filter }); },
      removeListener(f) { const i = list.findIndex(x => x.f === f); if (i >= 0) list.splice(i, 1); },
      hasListener(f) { return list.some(x => x.f === f); },
      hasListeners() { return list.length > 0; },
      _list: list
    };
    EV[name] = ev;
    return ev;
  }
  function navMatch(filter, details) {
    const rules = filter && Array.isArray(filter.url) ? filter.url : null;
    if (!rules || !rules.length) return true;
    let u; try { u = new URL(details && details.url); } catch { return false; }
    return rules.some(r => {
      if (r.hostSuffix && !("." + u.hostname).endsWith(r.hostSuffix.startsWith(".") ? r.hostSuffix : "." + r.hostSuffix) && u.hostname !== r.hostSuffix) return false;
      if (r.hostEquals && u.hostname !== r.hostEquals) return false;
      if (r.hostContains && !u.hostname.includes(r.hostContains)) return false;
      if (r.hostPrefix && !u.hostname.startsWith(r.hostPrefix)) return false;
      if (r.urlPrefix && !u.href.startsWith(r.urlPrefix)) return false;
      if (r.urlContains && !u.href.includes(r.urlContains)) return false;
      if (r.urlEquals && u.href !== r.urlEquals) return false;
      if (r.urlMatches && !new RegExp(r.urlMatches).test(u.href)) return false;
      if (r.pathPrefix && !u.pathname.startsWith(r.pathPrefix)) return false;
      if (r.pathContains && !u.pathname.includes(r.pathContains)) return false;
      if (r.pathEquals && u.pathname !== r.pathEquals) return false;
      if (Array.isArray(r.schemes) && !r.schemes.includes(u.protocol.slice(0, -1))) return false;
      return true;
    });
  }
  function fire(name, args) {
    const ev = EV[name]; if (!ev) return;
    for (const x of ev._list.slice()) {
      if (x.filter && !navMatch(x.filter, args[0])) continue;
      try { x.f(...args); } catch (e) { console.error(e); }
    }
  }

  // ---- incoming messages (runtime.onMessage) -----------------------------------------------------
  const onMessage = event("runtime.onMessage");
  function deliver(k, m, sender) {
    const list = onMessage._list.slice();
    if (!list.length) { post({ o: "ack", a: { k, h: false, w: false } }); return; }
    let done = false, will = false;
    const reply = v => {
      if (done) return; done = true;
      post({ o: "reply", a: { k, v: enc(v) === undefined ? null : enc(v) } });
    };
    for (const x of list) {
      let r;
      try { r = x.f(m === undefined ? undefined : JSON.parse(JSON.stringify(m)), sender, reply); }
      catch (e) { console.error(e); continue; }
      if (r && typeof r.then === "function") {
        will = true;
        r.then(reply, e => { if (!done) { done = true; post({ o: "reply", a: { k, e: String((e && e.message) || e) } }); } });
      } else if (r === true) will = true;
    }
    post({ o: "ack", a: { k, h: true, w: will || done } });
  }

  // ---- native → page ---------------------------------------------------------------------------
  let onTts = () => {};
  N.addEventListener("message", ev => {
    let d; try { d = JSON.parse(ev.data); } catch { return; }
    if (d.t === "r") {
      const p = pend.get(d.i); if (!p) return;
      pend.delete(d.i);
      if (d.ok) p.resolve(d.v); else p.reject(err(d.e));
    } else if (d.t === "ev") {
      if (d.n === "storage.onChanged") {
        const p = (Array.isArray(d.a) ? d.a[0] : d.a) || {};
        const changes = {};
        for (const [key, c] of Object.entries(p.c || {})) {
          const x = {};
          if (c.o !== undefined && c.o !== null) x.oldValue = JSON.parse(c.o);
          if (c.n !== undefined && c.n !== null) x.newValue = JSON.parse(c.n);
          changes[key] = x;
        }
        fire("storage.onChanged", [changes, p.a]);
        fire("storage." + p.a + ".onChanged", [changes]);
      } else fire(d.n, d.a || []);
    } else if (d.t === "msg") {
      deliver(d.k, parse(d.m), d.s);
    } else if (d.t === "tts") onTts(d);
  });

  // ---- helpers ------------------------------------------------------------------------------------
  const swBase = BASE + (CFG.swPath || "");
  function resolveUrl(u) {
    if (u === undefined || u === null || u === "") return u;
    u = String(u);
    const ext = u.match(/^(?:chrome|moz)-extension:\/\/[^/]*\/(.*)$/i);
    if (ext) return BASE + ext[1];
    try { return new URL(u, BG ? swBase : location.href).href; } catch { return u; }
  }
  function matchPattern(p, url) {
    if (p === "<all_urls>") return /^(https?|file|ftp):/.test(url);
    const m = /^(\*|https?|file|ftp|wss?):\/\/([^/]*)(\/.*)?$/.exec(p);
    if (!m) return false;
    const esc = s => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    const scheme = m[1] === "*" ? "https?" : esc(m[1]);
    const host = m[2] === "*" ? "[^/]*" : m[2].startsWith("*.") ? "(?:[^/]*\\.)?" + esc(m[2].slice(2)) : esc(m[2]);
    const path = esc(m[3] || "/").replace(/\*/g, ".*");
    return new RegExp("^" + scheme + "://" + host + "(?::\\d+)?" + path + "$").test(url);
  }
  const A = fn => function (...a) {
    const last = a[a.length - 1];
    if (typeof last === "function") {
      a.pop();
      Promise.resolve().then(() => fn.apply(this, a)).then(v => { try { last(v); } catch (e) { console.error(e); } }, e => {
        API.runtime.lastError = { message: String((e && e.message) || e) };
        try { last(); } catch (x) { console.error(x); } finally { API.runtime.lastError = undefined; }
      });
      return;
    }
    return Promise.resolve().then(() => fn.apply(this, a));
  };

  // ---- storage ---------------------------------------------------------------------------------
  function area(name) {
    return {
      QUOTA_BYTES: name === "session" ? 10485760 : 10485760,
      get: A(async keys => {
        let list = null, defaults = null;
        if (typeof keys === "string") list = [keys];
        else if (Array.isArray(keys)) list = keys.map(String);
        else if (keys && typeof keys === "object") { defaults = keys; list = Object.keys(keys); }
        const raw = await call("st.get", { a: name, k: list });
        const out = {};
        if (defaults) for (const [k, v] of Object.entries(defaults)) out[k] = v;
        for (const [k, v] of Object.entries(raw || {})) out[k] = JSON.parse(v);
        return out;
      }),
      set: A(async items => {
        const o = {};
        for (const [k, v] of Object.entries(items || {})) { const s = enc(v); if (s !== undefined) o[k] = s; }
        await call("st.set", { a: name, items: o });
      }),
      remove: A(async keys => { await call("st.remove", { a: name, k: (Array.isArray(keys) ? keys : [keys]).map(String) }); }),
      clear: A(async () => { await call("st.clear", { a: name }); }),
      getKeys: A(async () => call("st.keys", { a: name })),
      getBytesInUse: A(async keys => call("st.bytes", { a: name, k: keys === undefined || keys === null ? null : (Array.isArray(keys) ? keys : [keys]).map(String) })),
      setAccessLevel: A(async () => {}),
      onChanged: event("storage." + name + ".onChanged")
    };
  }

  // ---- tabs / windows --------------------------------------------------------------------------
  async function queryTabs(q = {}) {
    const all = await call("tabs.all", null);
    const cur = await call("win.current", null);
    return all.filter(t => {
      if (q.active !== undefined && t.active !== q.active) return false;
      if (q.highlighted !== undefined && t.highlighted !== q.highlighted) return false;
      if (q.currentWindow === true && t.windowId !== cur.id) return false;
      if (q.currentWindow === false && t.windowId === cur.id) return false;
      if (q.lastFocusedWindow === true && t.windowId !== 1) return false;
      if (Number.isInteger(q.windowId) && q.windowId >= 0 && t.windowId !== q.windowId) return false;
      if (q.windowId === -2 && t.windowId !== cur.id) return false;
      if (q.status && t.status !== q.status) return false;
      if (q.title && t.title !== q.title) return false;
      if (q.url) { const ps = Array.isArray(q.url) ? q.url : [q.url]; if (!ps.some(p => matchPattern(p, t.url || ""))) return false; }
      if (q.windowType && t._type !== q.windowType) return false;
      return true;
    });
  }
  const tabs = {
    TAB_ID_NONE: -1,
    query: A(queryTabs),
    get: A(async id => call("tabs.get", { id })),
    getCurrent: A(async () => (BG ? undefined : call("tabs.current", null))),
    create: A(async (p = {}) => call("tabs.create", { url: resolveUrl(p.url) || "", active: p.active !== false })),
    update: A(async (id, p) => {
      if (id && typeof id === "object") { p = id; id = null; }
      p = p || {};
      return call("tabs.update", { id: Number.isInteger(id) ? id : null, url: p.url === undefined ? null : resolveUrl(p.url) });
    }),
    remove: A(async ids => { await call("tabs.remove", { ids: Array.isArray(ids) ? ids : [ids] }); }),
    reload: A(async id => { await call("tabs.reload", { id: Number.isInteger(id) ? id : null }); }),
    sendMessage: A(async (tabId, message, options) => {
      const r = await call("tabs.send", { t: tabId, m: enc(message) ?? "null", fr: options && Number.isInteger(options.frameId) ? options.frameId : null });
      return r && r.v !== undefined && r.v !== null ? JSON.parse(r.v) : undefined;
    }),
    getZoom: A(async id => call("tabs.getZoom", { id: Number.isInteger(id) ? id : null })),
    setZoom: A(async (id, z) => {
      if (typeof id === "number" && z === undefined) { z = id; id = null; }
      await call("tabs.setZoom", { id: Number.isInteger(id) ? id : null, z: Number(z) || 0 });
    }),
    onUpdated: event("tabs.onUpdated"),
    onRemoved: event("tabs.onRemoved"),
    onActivated: event("tabs.onActivated"),
    onCreated: event("tabs.onCreated"),
    onReplaced: event("tabs.onReplaced"),
    onHighlighted: event("tabs.onHighlighted")
  };
  const windows = {
    WINDOW_ID_NONE: -1, WINDOW_ID_CURRENT: -2,
    get: A(async (id, o) => call("win.get", { id: id === -2 ? null : id, p: !!(o && o.populate) })),
    getAll: A(async o => call("win.all", { p: !!(o && o.populate) })),
    getCurrent: A(async o => call("win.get", { id: null, p: !!(o && o.populate) })),
    getLastFocused: A(async o => call("win.get", { id: 1, p: !!(o && o.populate) })),
    create: A(async (p = {}) => {
      const url = Array.isArray(p.url) ? p.url[0] : p.url;
      return call("win.create", { url: resolveUrl(url) || "about:blank" });
    }),
    update: A(async (id, p) => call("win.get", { id: id === -2 ? null : id, p: false })),
    remove: A(async id => { await call("win.remove", { id }); }),
    onCreated: event("windows.onCreated"),
    onRemoved: event("windows.onRemoved"),
    onFocusChanged: event("windows.onFocusChanged"),
    onBoundsChanged: event("windows.onBoundsChanged")
  };

  // ---- alarms (background only) ------------------------------------------------------------------
  const alarmTimers = new Map();
  const onAlarm = event("alarms.onAlarm");
  const alarms = {
    create: A(async (name, info) => {
      if (name && typeof name === "object") { info = name; name = ""; }
      name = String(name || ""); info = info || {};
      const old = alarmTimers.get(name); if (old) { clearTimeout(old.t); clearInterval(old.i); }
      const delay = info.when ? Math.max(0, info.when - Date.now()) : Math.max(0, (info.delayInMinutes ?? info.periodInMinutes ?? 0) * 60000);
      const period = info.periodInMinutes ? info.periodInMinutes * 60000 : 0;
      const rec = { name, scheduledTime: Date.now() + delay, periodInMinutes: info.periodInMinutes };
      const ring = () => { rec.scheduledTime = Date.now() + period; fire("alarms.onAlarm", [{ name, scheduledTime: Date.now(), periodInMinutes: info.periodInMinutes }]); if (!period) alarmTimers.delete(name); };
      rec.t = setTimeout(() => { ring(); if (period) rec.i = setInterval(ring, period); }, delay);
      alarmTimers.set(name, rec);
    }),
    clear: A(async name => { name = String(name || ""); const r = alarmTimers.get(name); if (!r) return false; clearTimeout(r.t); clearInterval(r.i); alarmTimers.delete(name); return true; }),
    clearAll: A(async () => { for (const r of alarmTimers.values()) { clearTimeout(r.t); clearInterval(r.i); } alarmTimers.clear(); return true; }),
    get: A(async name => { const r = alarmTimers.get(String(name || "")); return r ? { name: r.name, scheduledTime: r.scheduledTime, periodInMinutes: r.periodInMinutes } : undefined; }),
    getAll: A(async () => [...alarmTimers.values()].map(r => ({ name: r.name, scheduledTime: r.scheduledTime, periodInMinutes: r.periodInMinutes }))),
    onAlarm
  };

  // ---- the API object ----------------------------------------------------------------------------
  const runtime = {
    id: ID,
    lastError: undefined,
    getURL(p) { return BASE + String(p || "").replace(/^\//, ""); },
    getManifest() { return JSON.parse(JSON.stringify(CFG.manifest)); },
    sendMessage: A(async (...a) => {
      if (a.length > 1 && typeof a[0] === "string" && a[0] === ID) a.shift();
      const r = await call("rt.send", { m: enc(a[0]) ?? "null", u: location.href });
      return r && r.v !== undefined && r.v !== null ? JSON.parse(r.v) : undefined;
    }),
    getPlatformInfo: A(async () => ({ os: "android", arch: "arm64", nacl_arch: "arm" })),
    setUninstallURL: A(async () => {}),
    reload() { location.reload(); },
    onMessage,
    onInstalled: event("runtime.onInstalled"),
    onStartup: event("runtime.onStartup"),
    onSuspend: event("runtime.onSuspend"),
    onConnect: event("runtime.onConnect"),
    onMessageExternal: event("runtime.onMessageExternal")
  };
  const API = {
    runtime,
    storage: { local: area("local"), session: area("session"), onChanged: event("storage.onChanged") },
    tabs,
    windows,
    alarms,
    identity: { getRedirectURL(path) { return "https://" + ID + ".chromiumapp.org/" + String(path || "").replace(/^\//, ""); } },
    extension: { isAllowedFileSchemeAccess: A(async () => false), getURL: runtime.getURL },
    i18n: { getUILanguage() { return navigator.language || "en"; } },
    webNavigation: {
      onBeforeNavigate: event("webNavigation.onBeforeNavigate"),
      onCommitted: event("webNavigation.onCommitted"),
      onCompleted: event("webNavigation.onCompleted"),
      onErrorOccurred: event("webNavigation.onErrorOccurred"),
      onDOMContentLoaded: event("webNavigation.onDOMContentLoaded"),
      onHistoryStateUpdated: event("webNavigation.onHistoryStateUpdated")
    },
    scripting: {
      executeScript: A(async (o = {}) => {
        const target = o.target || {};
        const args = JSON.stringify(Array.isArray(o.args) ? o.args : []);
        let code;
        if (typeof o.func === "function") code = "(function(){try{var r=(" + o.func.toString() + ").apply(null," + args + ");if(r&&typeof r.then==='function')return {p:1};return {v:r===undefined?null:r};}catch(e){return {e:String(e&&e.message||e)}}})()";
        const r = await call("exec", { t: target.tabId, code: code || null, files: Array.isArray(o.files) ? o.files.map(f => String(f).replace(/^\//, "")) : null });
        let v = r; try { v = JSON.parse(r); } catch {}
        if (v && v.e) throw err(v.e);
        return [{ frameId: 0, result: v && "v" in v ? v.v : undefined }];
      })
    }
  };
  Object.defineProperty(globalThis, "browser", { value: API, writable: true, configurable: true });
  if (!(globalThis.chrome && globalThis.chrome.runtime && globalThis.chrome.runtime.id)) {
    Object.defineProperty(globalThis, "chrome", { value: API, writable: true, configurable: true });
  }

  post({ o: "hello", a: { url: location.href, top: TOP, bg: BG } });
  if (globalThis.LHN_DEVICE) globalThis.LHN_DEVICE.sync();
  addEventListener("pagehide", e => { if (!e.persisted) post({ o: "bye", a: null }); });

  // ---- background page: native fetch for cross-origin requests without CORS --------------------------
  const b64 = buf => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  const unb64 = s => { const bin = atob(s || ""); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  if (EXT && typeof globalThis.fetch === "function") {
    const origFetch = globalThis.fetch.bind(globalThis);
    const nativeFetch = async req => {
      const body = /^(GET|HEAD)$/i.test(req.method) ? null : b64(await req.arrayBuffer());
      const headers = {}; req.headers.forEach((v, k) => { headers[k] = v; });
      const job = call("fetch", { url: req.url, m: req.method, h: headers, b: body, c: req.credentials === "include", r: req.redirect });
      const sig = req.signal;
      const r = await (sig ? Promise.race([job, new Promise((_, no) => {
        if (sig.aborted) no(new DOMException("The operation was aborted.", "AbortError"));
        sig.addEventListener("abort", () => no(new DOMException("The operation was aborted.", "AbortError")), { once: true });
      })]) : job).catch(e => { if (e && e.name === "AbortError") throw e; throw new TypeError("Failed to fetch"); });
      const h = new Headers(); for (const [k, v] of Object.entries(r.h || {})) { try { h.append(k, v); } catch {} }
      const nobody = [101, 204, 205, 304].includes(r.s) || /^HEAD$/i.test(req.method);
      const resp = new Response(nobody ? null : unb64(r.b), { status: r.s, statusText: r.st || "", headers: h });
      Object.defineProperty(resp, "url", { value: r.u });
      Object.defineProperty(resp, "redirected", { value: !!r.r });
      return resp;
    };
    globalThis.fetch = async function (input, init) {
      let req;
      try { req = new Request(input, init); } catch { return origFetch(input, init); }
      let u; try { u = new URL(req.url); } catch { return origFetch(input, init); }
      if (u.origin === ORIGIN || !/^https?:$/.test(u.protocol)) return origFetch(input, init);
      const tts = u.hostname === "translate.google.com" && u.pathname.startsWith("/translate_tts");
      if (!tts) {
        try { return await origFetch(req.clone()); }
        catch (e) { if ((req.signal && req.signal.aborted) || (e && e.name === "AbortError")) throw e; }
      }
      return nativeFetch(req);
    };
  }
  if (BG) return;

  // ---- sheets: Android Back closes the open sheet on top ---------------------------------------------
  let sheetApi;
  const sheets = [];
  Object.defineProperty(globalThis, "LHN_SHEET", {
    configurable: true, enumerable: true,
    get() { return sheetApi; },
    set(v) {
      if (sheetApi || !v || typeof v.attach !== "function") { if (!sheetApi) sheetApi = v; return; }
      const forget = el => { const i = sheets.findIndex(s => s.el === el); if (i >= 0) sheets.splice(i, 1); };
      sheetApi = Object.freeze(Object.assign({}, v, {
        attach(el, o, ...rest) { forget(el); sheets.push({ el, o }); return v.attach.call(v, el, o, ...rest); },
        detach(el) { forget(el); return v.detach.call(v, el); }
      }));
    }
  });
  const sheetOpen = s => { try { return s.el.isConnected && !!s.o.isOpen(); } catch { return false; } };
  const onTop = el => {
    try {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false;
      const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), y = Math.min(Math.max(r.top + Math.min(r.height / 2, 60), 0), innerHeight - 1);
      const root = el.getRootNode(); const hit = (root && root.elementFromPoint ? root : document).elementFromPoint(x, y);
      return !!hit && (hit === el || el.contains(hit));
    } catch { return false; }
  };
  if (TOP) Object.defineProperty(globalThis, "__keepitApkBack", {
    value() {
      const open = sheets.filter(sheetOpen);
      if (!open.length) return false;
      const s = open.slice().reverse().find(x => onTop(x.el)) || open[open.length - 1];
      try { s.o.close(); } catch (e) { console.error(e); }
      return true;
    }
  });

  // ---- web pages: content scripts that run at document idle are added by the app ---------------------------
  if (!EXT && TOP) {
    const ready = () => post({ o: "domReady", a: { url: location.href } });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready, { once: true }); else ready();
  }

  // ---- downloads (blob:/data: links) → Android save dialog -------------------------------------------
  const saveLink = a => {
    const href = a.href, name = a.getAttribute("download") || "download";
    fetch(href).then(r => r.blob()).then(async blob => {
      await call("file.save", { name, mime: blob.type || "application/octet-stream", b64: b64(await blob.arrayBuffer()) });
    }).catch(e => console.error("Keepit save", e));
  };
  const isSaveLink = a => a && a.hasAttribute && a.hasAttribute("download") && /^(blob|data):/i.test(a.href || "");
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (isSaveLink(this)) { saveLink(this); return; } return origClick.call(this); };
  document.addEventListener("click", e => {
    const a = e.target && e.target.closest ? e.target.closest("a[download]") : null;
    if (isSaveLink(a) && !e.defaultPrevented) { e.preventDefault(); saveLink(a); }
  }, true);

  // ---- speechSynthesis with the device voices (Android WebView has none) -------------------------------
  if (!("speechSynthesis" in globalThis)) {
    let voices = [], loading = null, queue = [], cur = null, paused = false, ttsSeq = 0;
    const live = new Map();
    const synth = new EventTarget();
    class Utterance extends EventTarget {
      constructor(text) {
        super();
        this.text = text === undefined ? "" : String(text);
        this.lang = ""; this.voice = null; this.volume = 1; this.rate = 1; this.pitch = 1;
        this.onstart = this.onend = this.onerror = this.onpause = this.onresume = this.onboundary = this.onmark = null;
      }
    }
    const fireU = (u, type, extra) => {
      const e = new Event(type);
      Object.assign(e, { utterance: u, charIndex: 0, charLength: 0, elapsedTime: 0, name: "" }, extra || {});
      try { if (typeof u["on" + type] === "function") u["on" + type].call(u, e); } catch (x) { console.error(x); }
      u.dispatchEvent(e);
    };
    const loadVoices = (tries = 0) => {
      if (loading) return loading;
      loading = call("tts.voices", null).then(list => {
        voices = (list || []).map(v => Object.freeze({ voiceURI: v.name, name: v.name, lang: v.lang, localService: true, default: !!v.def }));
        if (!voices.length && tries < 10) { loading = null; setTimeout(() => loadVoices(tries + 1), 1000); return; }
        const e = new Event("voiceschanged");
        try { if (typeof synth.onvoiceschanged === "function") synth.onvoiceschanged(e); } catch (x) { console.error(x); }
        synth.dispatchEvent(e);
      }).catch(() => { loading = null; });
      return loading;
    };
    const next = () => {
      if (cur || paused || !queue.length) return;
      cur = queue.shift();
      const id = String(++ttsSeq); live.set(id, cur);
      const u = cur;
      call("tts.speak", { u: id, text: u.text, lang: (u.voice && u.voice.lang) || u.lang || document.documentElement.lang || "", voice: (u.voice && u.voice.name) || "", rate: Number(u.rate) || 1, pitch: Number(u.pitch) || 1, volume: u.volume === null || u.volume === undefined ? 1 : Number(u.volume) })
        .catch(() => onTts({ u: id, e: "error" }));
    };
    onTts = d => {
      const u = live.get(d.u); if (!u) return;
      if (d.e === "start") { fireU(u, "start"); return; }
      live.delete(d.u);
      if (cur === u) cur = null;
      fireU(u, d.e === "error" ? "error" : "end", d.e === "error" ? { error: "synthesis-failed" } : null);
      next();
    };
    const stopCurrent = () => { const u = cur; cur = null; live.clear(); call("tts.cancel", null).catch(() => {}); return u; };
    synth.onvoiceschanged = null;
    Object.defineProperties(synth, {
      speaking: { get() { return !!cur; } },
      pending: { get() { return queue.length > 0; } },
      paused: { get() { return paused; } },
      getVoices: { value() { if (!voices.length) loadVoices(); return voices.slice(); } },
      speak: { value(u) { if (!(u instanceof Utterance)) throw new TypeError("Failed to execute 'speak': parameter 1 is not a SpeechSynthesisUtterance."); queue.push(u); next(); } },
      cancel: { value() { queue = []; paused = false; const u = stopCurrent(); if (u) fireU(u, "end"); } },
      pause: { value() { if (!cur || paused) return; paused = true; const u = stopCurrent(); queue.unshift(u); fireU(u, "pause"); } },
      resume: { value() { if (!paused) return; paused = false; if (queue[0]) fireU(queue[0], "resume"); next(); } }
    });
    Object.defineProperty(globalThis, "speechSynthesis", { value: synth, configurable: true, writable: true });
    Object.defineProperty(globalThis, "SpeechSynthesisUtterance", { value: Utterance, configurable: true, writable: true });
  }
})
