// Keepit app host: provides the WebExtension APIs (`browser.*` / `chrome.*`) that the
// unchanged extension pages expect, inside the Tauri 2 WebView (desktop + Android).
//
// Layout (no extension runtime exists in a WebView):
//   * every extension page (pages/*.html) is a normal top-level document; this script is
//     injected as its first <script> by scripts/build-frontend.mjs;
//   * the top document owns ONE host: storage mirror, message bus, alarms, ports;
//   * the background scripts (manifest.background.scripts) run in a hidden iframe
//     (host/background.html) — like an MV3 service worker they are restartable and
//     keep their state in storage/IndexedDB;
//   * nested frames (e.g. the Documents viewer iframe) reuse the top host.
// Persistence: Tauri commands kv_* (src-tauri/src/store.rs). Without Tauri (plain browser
// preview / tests) the same code falls back to localStorage, so pages stay testable.
(function () {
  'use strict';
  if (window.browser && window.browser.runtime && window.browser.runtime.id) return;
  window.__KEEPIT_APP__ = true;

  let top0 = null;
  try { if (window.top !== window && window.top.KeepitHost) top0 = window.top.KeepitHost; } catch { /* cross-origin parent */ }
  const host = top0 || (window.KeepitHost = createHost());
  const api = host.api(window);
  window.browser = api;
  window.chrome = api;
  host.patchFetch(window);
  if (!top0) host.start(window);

  function createHost() {
    const tauri = () => window.__TAURI_INTERNALS__ || null;
    const invoke = (cmd, args) => tauri().invoke(cmd, args);
    const ORIGIN = location.origin;
    // The extension's own ID (from manifest.key, injected by build-frontend.mjs): Supabase
    // already allows its identity redirect, and every sender check compares against it.
    const ID = /^[a-p]{32}$/.test('__KEEPIT_EXTENSION_ID__') ? '__KEEPIT_EXTENSION_ID__' : 'keepitapp';
    const BG_PATH = '/host/background.html';
    const BG_URL = ORIGIN + '/js/background/background.js'; // sender.url of the "service worker"
    const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    // Like the browser, data reaches each context as a copy made IN THAT CONTEXT'S realm, so
    // `Object.getPrototypeOf(v) === Object.prototype` checks (sync-payload.js) keep working.
    const cloneIn = (w, v) => { if (v === undefined) return undefined; const text = JSON.stringify(v); try { return w.JSON.parse(text); } catch { return JSON.parse(text); } };
    const log = (...a) => { try { console.debug('[keepit-host]', ...a); } catch { /* ignore */ } };

    // ------------------------------------------------------------ manifest (sync, small)
    let manifest = {};
    try { const x = new XMLHttpRequest(); x.open('GET', '/manifest.json', false); x.send(); manifest = JSON.parse(x.responseText); } catch (e) { log('manifest', e); }

    // ------------------------------------------------------------ listener registries
    const registries = new Map();
    const alive = w => { try { return !w.closed && !!w.document && (w === window || w.frameElement?.isConnected !== false); } catch { return false; } };
    function registry(name) { if (!registries.has(name)) registries.set(name, []); return registries.get(name); }
    function event(name, owner) {
      const list = registry(name);
      return {
        addListener(fn) { if (typeof fn === 'function' && !list.some(r => r.fn === fn)) list.push({ fn, owner }); },
        removeListener(fn) { const i = list.findIndex(r => r.fn === fn); if (i >= 0) list.splice(i, 1); },
        hasListener(fn) { return list.some(r => r.fn === fn); },
        hasListeners() { return list.length > 0; },
      };
    }
    function listeners(name, exceptOwner) {
      const list = registry(name);
      for (let i = list.length - 1; i >= 0; i--) if (!alive(list[i].owner)) list.splice(i, 1);
      return list.filter(r => r.owner !== exceptOwner);
    }
    function emit(name, ...args) {
      for (const r of listeners(name)) { try { r.fn(...args.map(a => cloneIn(r.owner, a))); } catch (e) { console.error(e); } }
    }

    // ------------------------------------------------------------ storage
    const AREAS = ['local', 'sync', 'session', 'managed'];
    const mirror = { local: {}, sync: {}, session: {}, managed: {} };
    let writes = Promise.resolve();
    const lsKey = area => 'keepit-app:storage:' + area;
    const persistArea = (area, op) => {
      if (area === 'managed') return Promise.resolve();
      if (area === 'session') { try { sessionStorage.setItem(lsKey(area), JSON.stringify(mirror.session)); } catch { /* quota */ } return Promise.resolve(); }
      if (tauri()) { const run = writes.then(op, op); writes = run.catch(() => {}); return run; } // keep disk order = call order
      try { localStorage.setItem(lsKey(area), JSON.stringify(mirror[area])); } catch (e) { return Promise.reject(e); }
      return Promise.resolve();
    };
    const ready = (async () => {
      for (const area of ['local', 'sync']) {
        try {
          mirror[area] = tauri() ? (await invoke('kv_load', { area })) || {} : JSON.parse(localStorage.getItem(lsKey(area)) || '{}');
        } catch (e) { log('load', area, e); }
      }
      try { mirror.session = JSON.parse(sessionStorage.getItem(lsKey('session')) || '{}'); } catch { /* ignore */ }
    })();
    function storageArea(area, owner) {
      const changed = (changes) => {
        if (!Object.keys(changes).length) return;
        emit('storage.onChanged', changes, area);
        emit('storage.' + area + '.onChanged', changes);
      };
      return {
        async get(keys) {
          await ready;
          const data = mirror[area];
          let out = {};
          if (keys == null) out = data;
          else if (typeof keys === 'string') { if (keys in data) out[keys] = data[keys]; }
          else if (Array.isArray(keys)) { for (const k of keys) if (k in data) out[k] = data[k]; }
          else if (typeof keys === 'object') { for (const [k, d] of Object.entries(keys)) out[k] = k in data ? data[k] : d; }
          return cloneIn(owner, out);
        },
        async set(items) {
          await ready;
          if (area === 'managed') throw new Error('storage.managed is read-only');
          const changes = {}, plain = clone(items || {});
          for (const [k, v] of Object.entries(plain)) {
            changes[k] = { oldValue: clone(mirror[area][k]), newValue: clone(v) };
            if (changes[k].oldValue === undefined) delete changes[k].oldValue;
            mirror[area][k] = v;
          }
          await persistArea(area, () => invoke('kv_set', { area, items: plain }));
          changed(changes);
        },
        async remove(keys) {
          await ready;
          const list = [].concat(keys ?? []), changes = {};
          for (const k of list) if (k in mirror[area]) { changes[k] = { oldValue: clone(mirror[area][k]) }; delete mirror[area][k]; }
          await persistArea(area, () => invoke('kv_remove', { area, keys: list }));
          changed(changes);
        },
        async clear() {
          await ready;
          const changes = {};
          for (const [k, v] of Object.entries(mirror[area])) changes[k] = { oldValue: clone(v) };
          mirror[area] = {};
          await persistArea(area, () => invoke('kv_clear', { area }));
          changed(changes);
        },
        async getBytesInUse(keys) {
          await ready;
          const data = keys == null ? mirror[area] : Object.fromEntries([].concat(keys).filter(k => k in mirror[area]).map(k => [k, mirror[area][k]]));
          return new TextEncoder().encode(JSON.stringify(data)).length;
        },
        async setAccessLevel() {},
        onChanged: event('storage.' + area + '.onChanged', owner),
        QUOTA_BYTES: area === 'sync' ? 102400 : 10485760,
      };
    }

    // ------------------------------------------------------------ messaging
    let bgFrame = null, bgResolve;
    const bgReady = new Promise(r => { bgResolve = r; });
    const isBackground = w => { try { return w.location.pathname === BG_PATH; } catch { return false; } };
    const senderFor = w => {
      const url = isBackground(w) ? BG_URL : w.location.href;
      return { id: ID, url, origin: ORIGIN, frameId: w === window ? 0 : 1, documentId: url, envType: 'addon_child' };
    };
    // Chrome semantics: every other extension context gets the message; the first
    // listener that answers (promise / sendResponse) provides the response.
    async function dispatch(message, fromWindow, name = 'runtime.onMessage') {
      if (!isBackground(fromWindow)) await bgReady;
      const sender = senderFor(fromWindow), msg = clone(message);
      return new Promise((resolve) => {
        let settled = false, pending = 0;
        const answer = v => { if (!settled) { settled = true; resolve(cloneIn(fromWindow, v)); } };
        const done = () => { if (--pending <= 0 && !settled) { settled = true; resolve(undefined); } };
        const targets = listeners(name, fromWindow);
        if (!targets.length) return resolve(undefined);
        pending = targets.length;
        for (const r of targets) {
          let async = false, responded = false;
          const sendResponse = v => { if (responded) return; responded = true; answer(v); if (async) done(); };
          let out;
          try { out = r.fn(cloneIn(r.owner, msg), cloneIn(r.owner, sender), sendResponse); } catch (e) { console.error(e); done(); continue; }
          if (out && typeof out.then === 'function') out.then(v => { if (v !== undefined) answer(v); done(); }, e => { console.error(e); done(); });
          else if (out === true) { async = true; if (responded) done(); }
          else done();
        }
      });
    }

    // runtime.connect ports between contexts.
    function makePortPair(name, a, b) {
      const mk = (self, peer, owner) => {
        const msgL = [], discL = [];
        const port = {
          name, sender: senderFor(peer),
          onMessage: { addListener: f => msgL.push(f), removeListener: f => { const i = msgL.indexOf(f); if (i >= 0) msgL.splice(i, 1); }, hasListener: f => msgL.includes(f) },
          onDisconnect: { addListener: f => discL.push(f), removeListener: f => { const i = discL.indexOf(f); if (i >= 0) discL.splice(i, 1); }, hasListener: f => discL.includes(f) },
          postMessage: m => { const text = JSON.stringify(m); queueMicrotask(() => port._peer && port._peer._deliver(text)); },
          disconnect: () => { const p = port._peer; port._peer = null; if (p) { p._peer = null; queueMicrotask(() => p._disc()); } },
          _deliver: text => { const m = text === undefined ? undefined : owner.JSON.parse(text); for (const f of [...msgL]) try { f(m, port._peer || port); } catch (e) { console.error(e); } },
          _disc: () => { for (const f of [...discL]) try { f(port); } catch (e) { console.error(e); } },
          _owner: owner,
        };
        return port;
      };
      const pa = mk(a, b, a), pb = mk(b, a, b);
      pa._peer = pb; pb._peer = pa;
      return [pa, pb];
    }

    // ------------------------------------------------------------ alarms
    const alarms = new Map();
    function alarmCreate(name, info = {}) {
      if (typeof name === 'object') { info = name; name = ''; }
      alarmClear(name);
      const now = Date.now();
      const when = info.when ?? now + (info.delayInMinutes ?? info.periodInMinutes ?? 0) * 60000;
      const alarm = { name, scheduledTime: when, periodInMinutes: info.periodInMinutes };
      const fire = () => {
        emit('alarms.onAlarm', { ...alarm });
        if (alarm.periodInMinutes) { alarm.scheduledTime = Date.now() + alarm.periodInMinutes * 60000; alarm.timer = setTimeout(fire, alarm.periodInMinutes * 60000); }
        else alarms.delete(name);
      };
      alarm.timer = setTimeout(fire, Math.max(0, when - now));
      alarms.set(name, alarm);
    }
    function alarmClear(name = '') { const a = alarms.get(name); if (!a) return false; clearTimeout(a.timer); alarms.delete(name); return true; }
    const alarmView = a => a && { name: a.name, scheduledTime: a.scheduledTime, periodInMinutes: a.periodInMinutes };

    // ------------------------------------------------------------ navigation / external links
    const internal = url => { try { return new URL(url, ORIGIN + '/').origin === ORIGIN; } catch { return false; } };
    function openUrl(url, owner) {
      const abs = new URL(url, ORIGIN + '/').href;
      if (internal(abs)) { window.location.assign(abs); return { id: 1, url: abs, active: true }; }
      if (tauri()) invoke('plugin:opener|open_url', { url: abs }).catch(e => log('open', e));
      else (owner || window).open(abs, '_blank', 'noopener');
      return { id: 2, url: abs, active: false };
    }
    const currentTab = () => ({ id: 1, index: 0, windowId: 1, active: true, highlighted: true, url: window.location.href, title: document.title, status: 'complete', incognito: false, pinned: false });

    // ------------------------------------------------------------ sign-in popups (desktop)
    // windows.create({type:'popup'}) / identity.launchWebAuthFlow open a real app window
    // (src-tauri/src/popup.rs). Rust blocks navigations to *.chromiumapp.org, the
    // extension identity redirect, and reports them here as tabs.onUpdated/webNavigation,
    // exactly what the extension's auth.js listens for. The popup gets no IPC access.
    const popups = new Map(); // tabId → popup
    let popupSeq = 0, popupEvents = null;
    const popupTab = p => ({ id: p.tabId, index: 0, windowId: p.windowId, active: true, highlighted: true, url: p.url, title: 'Keepit', status: 'complete', incognito: false, pinned: false });
    const popupWindow = p => ({ id: p.windowId, focused: true, type: 'popup', state: 'normal', width: p.width, height: p.height, tabs: [popupTab(p)] });
    const findPopup = ({ tabId, windowId }) => [...popups.values()].find(p => !p.closed && (p.tabId === tabId || p.windowId === windowId));
    function listenPopups() {
      if (popupEvents || !window.__TAURI__?.event) return popupEvents;
      const byLabel = label => [...popups.values()].find(p => p.label === label);
      popupEvents = Promise.all([
        window.__TAURI__.event.listen('keepit-popup-navigation', ({ payload }) => {
          const p = byLabel(payload.label); if (!p || p.closed) return;
          p.url = payload.url;
          if (p.onCallback) { p.onCallback(payload.url); return; }
          emit('webNavigation.onBeforeNavigate', { tabId: p.tabId, frameId: 0, url: payload.url, timeStamp: Date.now() });
          emit('tabs.onUpdated', p.tabId, { url: payload.url }, popupTab(p));
        }),
        window.__TAURI__.event.listen('keepit-popup-closed', ({ payload }) => {
          const p = byLabel(payload.label); if (!p || p.closed) return;
          p.closed = true; popups.delete(p.tabId);
          if (p.onClosed) p.onClosed();
          emit('tabs.onRemoved', p.tabId, { windowId: p.windowId, isWindowClosing: true });
          emit('windows.onRemoved', p.windowId);
        }),
      ]);
      return popupEvents;
    }
    async function openPopup(url, { width = 520, height = 680 } = {}) {
      if (!tauri()) throw new Error('Sign-in windows need the Keepit app.');
      await listenPopups();
      const n = ++popupSeq, p = { label: 'popup-' + n, tabId: 1000 + n, windowId: 100 + n, url: url || 'about:blank', width, height, closed: false };
      popups.set(p.tabId, p);
      try { await invoke('popup_open', { label: p.label, url: p.url, width, height }); }
      catch (error) { popups.delete(p.tabId); throw new Error(String(error)); }
      return p;
    }
    function closePopup(p) { if (p && !p.closed) invoke('popup_close', { label: p.label }).catch(() => {}); }

    // ------------------------------------------------------------ native core (Rust, async)
    const native = {
      available: () => !!tauri(),
      info: () => invoke('core_info'),
      canonical: v => invoke('core_canonical', { json: JSON.stringify(v) }),
      hash: v => invoke('core_hash', { json: v === undefined ? null : JSON.stringify(v) }),
      project: (type, id, value, options = {}) => invoke('core_project', { ty: JSON.stringify(type), id: JSON.stringify(id), value: value === undefined ? null : JSON.stringify(value), options: JSON.stringify(options) }).then(JSON.parse),
      validate: record => invoke('core_validate', { record: JSON.stringify(record) }).then(JSON.parse),
      mergeProject: (events, ids, sameOriginals = true) => invoke('merge_project', { events: JSON.stringify([...events]), ids: JSON.stringify([...ids]), sameOriginals }).then(JSON.parse),
      documentImportResolution: (events, ids) => invoke('merge_import_resolution', { events: JSON.stringify([...events]), ids: JSON.stringify([...ids]) }).then(JSON.parse),
      documentPositionResolution: (events, ids) => invoke('merge_position_resolution', { events: JSON.stringify([...events]), ids: JSON.stringify([...ids]) }).then(JSON.parse),
    };

    // ------------------------------------------------------------ per-window API
    function api(owner) {
      const ev = name => event(name, owner);
      const noop = async () => undefined;
      const runtime = {
        id: ID,
        getURL: path => ORIGIN + '/' + String(path || '').replace(/^\/+/, ''),
        getManifest: () => cloneIn(owner, manifest),
        getPlatformInfo: async () => ({ os: /android/i.test(navigator.userAgent) ? 'android' : /mac/i.test(navigator.platform) ? 'mac' : /win/i.test(navigator.platform) ? 'win' : 'linux', arch: 'x86-64', nacl_arch: 'x86-64' }),
        sendMessage(...args) {
          const cb = typeof args[args.length - 1] === 'function' ? args.pop() : null;
          const message = args.length > 1 && typeof args[0] === 'string' ? args[1] : args[0];
          const p = dispatch(message, owner);
          if (cb) { p.then(cb, () => cb(undefined)); return undefined; }
          return p;
        },
        connect(...args) {
          const info = args.find(a => a && typeof a === 'object') || {};
          const targets = listeners('runtime.onConnect', owner);
          const [mine, theirs] = makePortPair(info.name || '', owner, targets[0]?.owner || window);
          queueMicrotask(() => { for (const r of targets) try { r.fn(theirs); } catch (e) { console.error(e); } });
          return mine;
        },
        onMessage: ev('runtime.onMessage'),
        onMessageExternal: ev('runtime.onMessageExternal'),
        onConnect: ev('runtime.onConnect'),
        onInstalled: ev('runtime.onInstalled'),
        onStartup: ev('runtime.onStartup'),
        onSuspend: ev('runtime.onSuspend'),
        onUpdateAvailable: ev('runtime.onUpdateAvailable'),
        openOptionsPage: async () => { openUrl('/pages/dashboard.html?openSettings=1', owner); },
        reload: () => window.location.reload(),
        setUninstallURL: noop,
        getContexts: async () => [{ contextType: 'BACKGROUND', documentUrl: BG_URL }],
        lastError: undefined,
      };
      const storage = {
        local: storageArea('local', owner), sync: storageArea('sync', owner),
        session: storageArea('session', owner), managed: storageArea('managed', owner),
        onChanged: ev('storage.onChanged'),
      };
      const tabs = {
        TAB_ID_NONE: -1,
        query: async (q = {}) => (q.url && ![].concat(q.url).some(u => window.location.href.startsWith(String(u).replace(/\*.*$/, '')))) ? [] : [currentTab()],
        get: async id => { if (id === 1) return currentTab(); const p = findPopup({ tabId: id }); if (p) return popupTab(p); throw new Error('No tab with id: ' + id); },
        getCurrent: async () => currentTab(),
        create: async (props = {}) => props.url ? openUrl(props.url, owner) : currentTab(),
        update: async (id, props = {}) => {
          if (typeof id === 'object') props = id;
          const p = typeof id === 'number' && findPopup({ tabId: id });
          if (p) { // a sign-in popup: external pages load in it; extension pages (auth-completing) are not needed there
            if (props.url && !internal(props.url)) { p.url = props.url; await invoke('popup_navigate', { label: p.label, url: props.url }); }
            return popupTab(p);
          }
          if (props.url) return openUrl(props.url, owner);
          return currentTab();
        },
        remove: async ids => { for (const id of [].concat(ids)) closePopup(findPopup({ tabId: id })); }, reload: async () => window.location.reload(),
        sendMessage: async () => undefined, // no content scripts inside the app
        getZoom: async () => 1, setZoom: noop,
        onUpdated: ev('tabs.onUpdated'), onRemoved: ev('tabs.onRemoved'), onActivated: ev('tabs.onActivated'), onCreated: ev('tabs.onCreated'),
      };
      const win = { id: 1, focused: true, type: 'normal', state: 'normal', top: 0, left: 0, width: innerWidth, height: innerHeight, tabs: [currentTab()] };
      const windows = {
        WINDOW_ID_CURRENT: -2, WINDOW_ID_NONE: -1,
        getCurrent: async () => ({ ...win }), getLastFocused: async () => ({ ...win }), getAll: async () => [{ ...win }],
        get: async id => { if (id === 1 || id === -2 || id == null) return { ...win }; const p = findPopup({ windowId: id }); if (p) return popupWindow(p); throw new Error('No window with id: ' + id); },
        create: async (props = {}) => {
          const url = [].concat(props.url || 'about:blank')[0];
          if (props.type === 'popup' && tauri() && !internal(url)) return popupWindow(await openPopup(url, props));
          if (props.url) openUrl(url, owner);
          return { ...win };
        },
        update: async id => { const p = findPopup({ windowId: id }); return p ? popupWindow(p) : { ...win }; },
        remove: async id => closePopup(findPopup({ windowId: id })),
        onFocusChanged: ev('windows.onFocusChanged'), onRemoved: ev('windows.onRemoved'),
      };
      const alarmsApi = {
        create: async (n, i) => alarmCreate(n, i),
        get: async (n = '') => alarmView(alarms.get(n)),
        getAll: async () => [...alarms.values()].map(alarmView),
        clear: async n => alarmClear(n), clearAll: async () => { for (const n of [...alarms.keys()]) alarmClear(n); return true; },
        onAlarm: ev('alarms.onAlarm'),
      };
      const action = {
        setBadgeText: noop, setBadgeBackgroundColor: noop, setBadgeTextColor: noop, setTitle: noop, setIcon: noop, setPopup: noop,
        getBadgeText: async () => '', getPopup: async () => '', getUserSettings: async () => ({ isOnToolbar: true }),
        enable: noop, disable: noop, openPopup: noop, onClicked: ev('action.onClicked'),
      };
      const api = {
        runtime, storage, tabs, windows, alarms: alarmsApi, action,
        i18n: { getMessage: () => '', getUILanguage: () => navigator.language || 'en', getAcceptLanguages: async () => [...(navigator.languages || ['en'])], detectLanguage: async () => ({ isReliable: false, languages: [] }) },
        contextMenus: { create: () => 1, update: noop, remove: noop, removeAll: noop, onClicked: ev('contextMenus.onClicked') },
        sidePanel: { setOptions: noop, setPanelBehavior: noop, getOptions: async () => ({}), open: noop },
        scripting: { executeScript: async () => [], insertCSS: noop, removeCSS: noop, registerContentScripts: noop, unregisterContentScripts: noop, getRegisteredContentScripts: async () => [] },
        declarativeNetRequest: { updateDynamicRules: noop, updateSessionRules: noop, getDynamicRules: async () => [], getSessionRules: async () => [] },
        offscreen: { createDocument: async ({ url } = {}) => { if (document.getElementById('keepit-offscreen')) return; const f = document.createElement('iframe'); f.id = 'keepit-offscreen'; f.hidden = true; f.src = runtime.getURL(url); document.documentElement.appendChild(f); }, closeDocument: async () => document.getElementById('keepit-offscreen')?.remove(), hasDocument: async () => !!document.getElementById('keepit-offscreen') },
        identity: {
          getRedirectURL: (path = '') => `https://${ID}.chromiumapp.org/` + String(path).replace(/^\/+/, ''),
          launchWebAuthFlow: async ({ url } = {}) => {
            const p = await openPopup(url);
            return new Promise((resolve, reject) => {
              p.onCallback = callback => { p.onClosed = null; closePopup(p); resolve(callback); };
              p.onClosed = () => reject(new Error('The user did not approve access.'));
            });
          },
          getAuthToken: async () => { throw new Error('identity.getAuthToken is not available in the Keepit app; use launchWebAuthFlow.'); },
          removeCachedAuthToken: noop, clearAllCachedAuthTokens: noop,
        },
        webNavigation: { onBeforeNavigate: ev('webNavigation.onBeforeNavigate'), onCommitted: ev('webNavigation.onCommitted'), onCompleted: ev('webNavigation.onCompleted'), onErrorOccurred: ev('webNavigation.onErrorOccurred'), getFrame: async () => null, getAllFrames: async () => [] },
        permissions: { contains: async () => true, request: async () => true, remove: async () => false, getAll: async () => ({ permissions: manifest.permissions || [], origins: manifest.host_permissions || [] }), onAdded: ev('permissions.onAdded'), onRemoved: ev('permissions.onRemoved') },
        extension: { isAllowedFileSchemeAccess: async () => true, isAllowedIncognitoAccess: async () => false, getURL: runtime.getURL },
        keepitNative: native,
      };
      return api;
    }

    // ------------------------------------------------------------ CORS-free fetch via Rust
    // Extension pages may fetch any host_permissions origin; a WebView may not. Route
    // cross-origin HTTP(S) requests through tauri-plugin-http (falls back to normal fetch).
    function patchFetch(w) {
      const original = w.fetch && w.fetch.bind(w);
      if (!original || w.__keepitFetchPatched) return;
      w.__keepitFetchPatched = true;
      w.fetch = function (input, init) {
        const http = window.__TAURI__ && window.__TAURI__.http;
        let url;
        try { url = new URL(typeof input === 'string' ? input : input.url, w.location.href); } catch { return original(input, init); }
        if (!http || url.origin === ORIGIN || !/^https?:$/.test(url.protocol)) return original(input, init);
        // Rebuild the Response in the caller's realm (background iframe), like a native fetch,
        // so `await res.json()` yields objects that pass Object.prototype checks.
        return http.fetch(input, init).then(async res => w === window ? res
          : new w.Response([101, 204, 205, 304].includes(res.status) ? null : await res.arrayBuffer(), { status: res.status, statusText: res.statusText, headers: [...res.headers] }));
      };
    }

    // ------------------------------------------------------------ lifecycle
    function start(topWindow) {
      const boot = () => {
        if (document.getElementById('keepit-background')) return;
        bgFrame = document.createElement('iframe');
        bgFrame.id = 'keepit-background';
        bgFrame.setAttribute('aria-hidden', 'true');
        bgFrame.tabIndex = -1;
        bgFrame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden;pointer-events:none';
        bgFrame.addEventListener('load', async () => {
          await ready;
          bgResolve();
          const version = manifest.version || '0';
          let previous = null;
          try { previous = localStorage.getItem('keepit-app:version'); localStorage.setItem('keepit-app:version', version); } catch { /* ignore */ }
          if (previous !== version) emit('runtime.onInstalled', previous ? { reason: 'update', previousVersion: previous } : { reason: 'install' });
          let started = false;
          try { started = sessionStorage.getItem('keepit-app:started') === '1'; sessionStorage.setItem('keepit-app:started', '1'); } catch { /* ignore */ }
          if (!started) emit('runtime.onStartup');
          log('background ready', version);
        }, { once: true });
        bgFrame.src = BG_PATH;
        (document.body || document.documentElement).appendChild(bgFrame);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
      else boot();
      topWindow.addEventListener('pagehide', () => emit('runtime.onSuspend'));
    }

    return { api, patchFetch, start, ready, native, emit, version: '0.1.0' };
  }
})();
