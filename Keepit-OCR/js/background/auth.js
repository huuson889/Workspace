// Google sign-in through Supabase. Only Background owns credentials; callers receive a profile, never tokens.
(() => {
  const BASE = 'https://drpfvxmcxgwlfpotnebh.supabase.co';
  const KEY = 'sb_publishable_76Ao67snoLxIvvarO5PNqA_2nK3QRbV';
  const DB = 'KeepitAuth', STORE = 'credentials';
  // Admin confirmed SQL, Edge deployment and Secrets; see docs/supabase/DRIVE_CONNECTION.md.
  const CLOUD_DRIVE_CONNECTION = true;
  let identityEpoch = crypto.randomUUID(), identityBlocked = false, driveGeneration = 0;
  let generation = 0, loginFlight = null, refreshFlight = null, driveRefreshFlight = null, drivePrepareFlight = null, writeQueue = Promise.resolve(), popupFlow = null;
  const fail = code => Object.assign(new Error(code), { authCode:code });
  // v3.5.781: Admin can ban (khoá) or delete (xoá) an account. The extension then signs out
  // locally once and the Dashboard explains why. Local data and Google Drive are never touched.
  const NOTICE_KEY = 'keepitAccountNotice';
  let accountNotice = null;
  const isBanned = data => data?.error_code === 'user_banned' || /(?:\b|_)banned\b/i.test(String(data?.msg || data?.error_description || data?.message || data?.error || ''));
  // v3.5.785 (SQL009): the Keepit token hook refuses sign-in/refresh with 'account_banned|<end UTC>|permanent|timed'.
  // → { details, hint } in the same shape as the RPC error, so noticeFor() reads both.
  function hookBan(data) {
    const m = String(data?.msg || data?.message || data?.error_description || data?.error || '').match(/account_banned\|(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\|(permanent|timed)/);
    return m ? { details:m[1], hint:m[2] } : null;
  }
  // v3.5.786 (SQL010): deletion. Token hook (sign-in/refresh): 'account_deleted|<purge UTC>|admin|blocked' while an
  // admin deletion waits 30 days; 'account_blocked' for a new account of a deleted + blocked one. The Before User Created
  // hook refuses the sign-up itself with 'account_blocked'. → { details, hint } like the RPC error.
  function hookGone(data) {
    const text = String(data?.msg || data?.message || data?.error_description || data?.error || '');
    const m = text.match(/account_deleted\|(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\|(admin|blocked)/);
    if (m) return { details:m[1], hint:m[2] };
    return /\baccount_blocked\b/.test(text) ? { hint:'blocked' } : null;
  }
  // Set while the post-sign-in account check runs, so the notice uses the "could not sign in" wording.
  let loginCheck = false;
  const isoOf = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) ? value : null;
  function noticeFor(code, data) {
    // reason: admin = admin deleted, waiting 30 days (until = purge date) · blocked = deleted and re-registration blocked · deleted = gone
    if (code === 'account_deleted') { const until = isoOf(data?.details); return { kind:'deleted', at:Date.now(), reason:['admin','blocked'].includes(data?.hint) ? data.hint : 'deleted', ...(until ? { until } : {}), ...(loginCheck ? { login:true } : {}) }; }
    // the user asked to delete this account (from another device): signing in again before `until` can restore it
    if (code === 'account_pending_deletion') { const until = isoOf(data?.details); return { kind:'pending', at:Date.now(), ...(until ? { until } : {}) }; }
    const until = isoOf(data?.details);
    return { kind:'banned', at:Date.now(), ...(until ? { until } : {}), permanent:data?.hint === 'permanent', ...(loginCheck ? { login:true } : {}) };
  }
  async function readNotice() {
    if (accountNotice) return accountNotice;
    try { const saved = (await browser.storage.session?.get(NOTICE_KEY))?.[NOTICE_KEY]; if (['banned','deleted','pending'].includes(saved?.kind)) accountNotice = saved; } catch {}
    return accountNotice;
  }
  async function saveNotice(notice) {
    accountNotice = notice;
    // Session storage: trusted extension pages only, cleared when the browser closes.
    try { if (notice) await browser.storage.session?.set({ [NOTICE_KEY]:notice }); else await browser.storage.session?.remove(NOTICE_KEY); } catch {}
  }
  // Server said this exact account is banned/deleted: sign out on this device only.
  // v3.5.783: remembered on this device (storage.local) so a later sign-in attempt can explain itself:
  //  · keepitLastBan: ban end last reported by the server → shown when Google sign-in is refused (Auth gives no date);
  //  · keepitGoneAccount: id + SHA-256 of the email of a deleted account → signing in again with that email (a new account) says so.
  const LAST_BAN_KEY = 'keepitLastBan', GONE_KEY = 'keepitGoneAccount';
  const emailHash = async email => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email || '').trim().toLowerCase()))), b => b.toString(16).padStart(2,'0')).join('');
  async function remember(notice, profile) {
    try {
      if (notice?.kind === 'banned' && (notice.until || notice.permanent)) await browser.storage.local.set({ [LAST_BAN_KEY]:{ until:notice.until || null, permanent:!!notice.permanent, at:Date.now() } });
      if (notice?.kind === 'deleted' && profile?.id && profile.email) await browser.storage.local.set({ [GONE_KEY]:{ id:profile.id, email:await emailHash(profile.email), at:Date.now() } });
    } catch {}
  }
  async function loginBanNotice(ban) {
    const notice = { kind:'banned', login:true, at:Date.now(), permanent:false };
    // SQL009 hook: the server itself tells the end date (works on any device)
    if (ban?.details) { notice.until = ban.details; notice.permanent = ban.hint === 'permanent'; void remember(notice); return notice; }
    try {
      const last = (await browser.storage.local.get(LAST_BAN_KEY))[LAST_BAN_KEY];
      if (last?.permanent) notice.permanent = true;
      else if (typeof last?.until === 'string' && Date.parse(last.until) > Date.now()) notice.until = last.until;
    } catch {}
    return notice;
  }
  // Successful sign-in: same email as a deleted account but a new account id → tell the user it is a new (Free) account.
  async function loginGoneNotice(profile) {
    try {
      const gone = (await browser.storage.local.get(GONE_KEY))[GONE_KEY];
      if (!gone?.id || !profile?.email || gone.email !== await emailHash(profile.email)) return null;
      await browser.storage.local.remove(GONE_KEY);
      return gone.id !== profile.id ? { kind:'recreated', at:Date.now() } : null;
    } catch { return null; }
  }
  async function closeAccount(notice, who) {
    if (who && !isIdentityCurrent(who)) return;
    await saveNotice(notice);
    try { await remember(notice, (await read())?.profile); } catch {}
    try { await logout(); } catch {}
    try { await globalThis.KeepitDriveAuto?.stop(); } catch {}
  }
  // Fire-and-forget diagnostics must never delay/alter OAuth or expose a raw URL/error.
  function logLogin(stage, outcome, extra = {}) {
    try {
      const agent = globalThis.navigator?.userAgent || '';
      const diagnostic = { operation:'login', stage, outcome, extensionId:browser.runtime.id,
        browserFamily:/Edg(?:e|A|iOS)?\//.test(agent)?'edge':/Firefox\//.test(agent)?'firefox':/Chrome\//.test(agent)?'chrome':'other',
        mobile:/Android|Mobile|iPhone|iPad/.test(agent), ...extra };
      Promise.resolve(globalThis.LHN_ERROR_LOGGER?.append({component:'background', severity:['pending','observed','ok'].includes(outcome)?'info':'error', code:'auth.google', diagnostic})).catch(()=>{});
    } catch {}
  }
  function loginStage(flow, stage) { flow.stage=stage;logLogin(stage,'pending',{reconnect:flow.reconnect}); }
  function traceLoginNavigation(details) {
    const flow=popupFlow;
    if(!flow||flow.settled||flow.callbackCaptured||flow.epoch!==generation||details.tabId!==flow.tabId||details.frameId!==0)return;
    let url;try{url=new URL(details.url);}catch{return;}
    let target;
    if(url.protocol==='https:'&&url.hostname===flow.host)target='expected-callback';
    else if(['localhost','127.0.0.1','[::1]'].includes(url.hostname))target='localhost';
    else if(url.hostname==='accounts.google.com')target='google';
    else if(url.origin===BASE)target='supabase';
    else if(url.hostname.endsWith('.chromiumapp.org'))target='other-callback';
    else if(['http:','https:'].includes(url.protocol))target='other';
    else return;
    const navigationFailed=typeof details.error==='string',key=target+':'+navigationFailed;
    if(flow.observed.has(key))return;flow.observed.add(key);
    logLogin('navigation','observed',{target,navigationFailed,reconnect:flow.reconnect});
  }
  function transaction(mode, operation) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => reject(fail('authStorage'));
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction(STORE, mode); let request;
        try { request = operation(tx.objectStore(STORE)); } catch (error) { tx.abort(); db.close(); reject(error); return; }
        tx.oncomplete = () => { const result = request?.result; db.close(); resolve(result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(fail('authStorage')); };
      };
    });
  }
  const read = () => transaction('readonly', store => store.get('supabase'));
  function write(session, epoch, drive) {
    const stamp = identityEpoch = crypto.randomUUID();
    identityBlocked = true;
    const job = writeQueue.catch(() => {}).then(() => {
      if (epoch !== generation || (drive && drive.stamp !== driveGeneration)) throw fail('authCancelled');
      return transaction('readwrite', store => {
        const saved = session ? store.put(session, 'supabase') : store.delete('supabase');
        store.delete('pendingRestore');
        if (!session) { store.delete('drive'); store.delete('drivePending'); }
        if (drive?.pending) {
          store.delete('drive'); store.put(drive.pending, 'drivePending');
        } else if (drive) {
          store.put(drive.value, 'drive'); store.delete('drivePending');
        }
        return saved;
      });
    }).then(value => { if (stamp === identityEpoch) identityBlocked = false; return value; });
    writeQueue = job; return job;
  }
  async function request(path, body, access) {
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 15000);
    try {
      const response = await fetch(BASE + '/auth/v1/' + path, {
        method:body === undefined ? 'GET' : 'POST', credentials:'omit', cache:'no-store', redirect:'error',
        headers:{ apikey:KEY, 'Content-Type':'application/json', ...(access ? { Authorization:'Bearer ' + access } : {}) },
        body:body === undefined ? undefined : JSON.stringify(body), signal:abort.signal
      });
      const data = await response.json().catch(() => null);
      // v3.5.781: Supabase Auth refuses sign-in/refresh of a banned account (error_code user_banned).
      if (!response.ok && [400,401,403,422].includes(response.status) && (isBanned(data) || hookBan(data))) throw Object.assign(fail('authBanned'), { status:response.status, ban:hookBan(data) });
      if (!response.ok && [400,401,403,422].includes(response.status) && hookGone(data)) throw Object.assign(fail('authDeleted'), { status:response.status, gone:hookGone(data) });
      if (!response.ok) throw Object.assign(fail(response.status === 400 || response.status === 401 || response.status === 403 ? 'authExpired' : 'authNetwork'), { status:response.status });
      return data;
    } catch (error) { if (error.authCode) throw error; throw fail('authNetwork'); }
    finally { clearTimeout(timer); }
  }
  function profile(user) {
    if (!user?.id || typeof user.email !== 'string' || !user.email) throw fail('authFailed');
    const meta = user.user_metadata || {};
    return { id:user.id, email:user.email, username:user.email.split('@')[0], displayName:String(meta.full_name || meta.name || user.email.split('@')[0]).slice(0, 200), provider:'google' };
  }
  async function verifiedSession(data, flow) {
    if (!data?.access_token || !data.refresh_token || (!Number.isFinite(Number(data.expires_in)) || Number(data.expires_in) <= 0)) throw fail('authFailed');
    if(flow)loginStage(flow,'user');
    const user = await request('user', undefined, data.access_token);
    // Account success requires a verified Google-linked Auth identity, independent
    // of whether its Drive grant is ready or has failed.
    if (!user?.email_confirmed_at || typeof user.email !== 'string' || !Array.isArray(user.identities) || !user.identities.some(i => i.provider === 'google' && typeof i.identity_data?.sub === 'string' && i.identity_data.sub && typeof i.identity_data.email === 'string' && i.identity_data.email.toLowerCase() === user.email.toLowerCase())) throw fail('authFailed');
    // Only accept Google's image host from the verified Auth response. Never put
    // its remote URL in a page; the optional image is loaded after account success.
    let avatarURL;
    try {
      const url = new URL(user.user_metadata?.avatar_url || user.user_metadata?.picture);
      if (url.protocol === 'https:' && url.hostname === 'lh3.googleusercontent.com' && !url.port && !url.username && !url.password) avatarURL = url.href;
    } catch {}
    return { access:data.access_token, refresh:data.refresh_token, expires:Date.now() + Number(data.expires_in) * 1000, profile:profile(user), ...(avatarURL ? {avatarURL} : {}) };
  }
  async function loadAvatar(session, epoch) {
    if (!session.avatarURL || epoch !== generation || identityBlocked) return;
    const stamp = identityEpoch, abort = new AbortController(), timer = setTimeout(() => abort.abort(),5000);
    const current = () => epoch === generation && stamp === identityEpoch && !identityBlocked;
    try {
      const response = await fetch(session.avatarURL,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:abort.signal});
      if (!response.ok || !current()) return;
      const mime = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
      if (!['image/png','image/jpeg','image/webp'].includes(mime) || Number(response.headers.get('Content-Length')) > 131072 || !response.body) return;
      const reader = response.body.getReader(), chunks = []; let size = 0;
      try {
        while (true) {
          const {done,value} = await reader.read(); if (done) break;
          size += value.length;
          if (size > 131072 || !current()) { await reader.cancel(); return; }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      if (!size || !current()) return;
      const bytes = new Uint8Array(size); let offset = 0;
      for (const part of chunks) { bytes.set(part,offset); offset += part.length; }
      const valid = mime === 'image/png' ? bytes.slice(0,8).join() === '137,80,78,71,13,10,26,10'
        : mime === 'image/jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP';
      if (!valid) return;
      let binary = ''; for (let start = 0; start < size; start += 8192) binary += String.fromCharCode(...bytes.subarray(start,start+8192));
      const avatarDataUrl = `data:${mime};base64,${btoa(binary)}`;
      const job = writeQueue.catch(() => {}).then(() => {
        if (!current()) return;
        return transaction('readwrite',store => {
          const get = store.get('supabase');
          get.onsuccess = () => {
            const saved = get.result;
            if (current() && saved?.access === session.access && saved.profile.id === session.profile.id) store.put({...saved,profile:{...saved.profile,avatarDataUrl}},'supabase');
          };
          return get;
        });
      });
      writeQueue = job; await job;
      if (current()) notify();
    } catch { /* Image failure must never change authenticated account/Drive. */ }
    finally { clearTimeout(timer); abort.abort(); }
  }
  const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const useLoginTab=()=>/EdgA\//.test(globalThis.navigator?.userAgent||'')||(/Android/.test(globalThis.navigator?.userAgent||'')&&/Edg(?:e|A)?\//.test(globalThis.navigator?.userAgent||''));
  function closePopup(flow) {
    if(flow.mobileTab){if(Number.isInteger(flow.tabId)&&!flow.closed){flow.closed=true;browser.tabs.remove(flow.tabId).catch(()=>{});}return;}
    if (Number.isInteger(flow.windowId) && !flow.closed) {
      flow.closed = true;
      browser.windows.remove(flow.windowId).catch(() => {});
    }
  }
  async function focusPopup(flow) {
    if (!flow) return { focused:false };
    await flow.ready;
    if(flow.mobileTab){
      if(flow.closed||flow.epoch!==generation||!Number.isInteger(flow.tabId))return {focused:false};
      try{await browser.tabs.update(flow.tabId,{active:true});return {focused:!flow.closed&&flow.epoch===generation};}catch{return {focused:false};}
    }
    if (flow.closed || flow.epoch !== generation || !Number.isInteger(flow.windowId)) return { focused:false };
    try {
      const window = await browser.windows.get(flow.windowId);
      if (flow.closed || flow.epoch !== generation) return { focused:false };
      await browser.tabs.update(flow.tabId, { active:true });
      await browser.windows.update(flow.windowId, { ...(window.state === 'minimized' ? { state:'normal' } : {}), focused:true });
      return { focused:true };
    } catch { return { focused:false }; }
  }
  function popupNavigation(details) {
    const flow = popupFlow;
    if (!flow || flow.settled || flow.callbackCaptured || flow.epoch !== generation || details.tabId !== flow.tabId || details.frameId !== 0) return;
    let url; try { url = new URL(details.url); } catch { return; }
    if (url.hostname !== flow.host) return;
    try { callbackCode(details.url, flow.redirect); }
    catch (error) { flow.finish(error); return; }
    flow.callbackCaptured = true;
    // Interrupt the network-only chromiumapp URL. Never forward its code/query to the local page.
    browser.tabs.update(flow.tabId, { url:browser.runtime.getURL('pages/auth-completing.html') }).then(
      () => flow.finish(null, details.url),
      () => flow.finish(fail('authPopup'))
    );
  }
  // Register synchronously: only the owned login tab's top-frame callback is consumed.
  if (browser.webNavigation) {
    for(const event of [browser.webNavigation.onBeforeNavigate,browser.webNavigation.onCommitted,browser.webNavigation.onErrorOccurred])event.addListener(traceLoginNavigation);
    const filter = { url:[{ hostSuffix:'.chromiumapp.org' }] };
    browser.webNavigation.onBeforeNavigate.addListener(popupNavigation, filter);
    browser.webNavigation.onCommitted.addListener(popupNavigation, filter);
    // A chromiumapp callback may fail to load without launchWebAuthFlow intercepting it.
    browser.webNavigation.onErrorOccurred.addListener(popupNavigation, filter);
  }
  browser.tabs?.onUpdated?.addListener((tabId, change) => {
    if (change.url) {const details={tabId,frameId:0,url:change.url};traceLoginNavigation(details);popupNavigation(details);}
  });
  browser.tabs?.onRemoved?.addListener(tabId => {
    if (popupFlow?.tabId === tabId) popupFlow.finish(fail('authCancelled'));
  });
  if(!useLoginTab())browser.windows?.onRemoved?.addListener(windowId => {
    if (popupFlow?.windowId === windowId) popupFlow.finish(fail('authCancelled'));
  });
  // v3.5.789: { sx, sy, dx, dy, tab } from LHN_AUTH_POPUP.anchor (screen point of the click + CSS-px offset to the Login card centre)
  function anchorOf(value, tabId) {
    if (!value || typeof value !== 'object') return null;
    const n = (v, max) => Number.isFinite(v) && Math.abs(v) <= max ? Math.round(v) : null;
    const out = { sx:n(value.sx, 100000), sy:n(value.sy, 100000), dx:n(value.dx, 4000), dy:n(value.dy, 4000) };
    if (Object.values(out).some(v => v === null)) return null;
    return Number.isInteger(tabId) ? { ...out, tab:tabId } : out;
  }
  async function login(parentWindowId, driveIdentity = null, consentAccount = null, anchor = null) {
    logLogin('start','pending',{reconnect:!!driveIdentity});
    const mobileTab=useLoginTab();
    if (!browser.identity?.getRedirectURL || !browser.tabs?.update || !browser.webNavigation || (mobileTab ? !browser.tabs?.create||!browser.tabs?.get||!browser.tabs?.remove : !browser.windows?.create||!browser.windows?.get||!browser.windows?.remove)) {logLogin('start','authUnsupported');throw fail('authUnsupported');}
    const epoch = generation, driveStamp = driveGeneration;
    const redirect = browser.identity.getRedirectURL();
    // Supabase still independently requires this exact URL in Redirect URLs.
    const redirectMatchesId=/^[a-p]{32}$/.test(browser.runtime.id)&&redirect===`https://${browser.runtime.id}.chromiumapp.org/`;
    logLogin('start',redirectMatchesId?'ok':'authRedirect',{redirectMatchesId,reconnect:!!driveIdentity});
    if(!redirectMatchesId)throw fail('authRedirect');
    let resolve, reject;
    const returned = new Promise((yes, no) => { resolve = yes; reject = no; });
    returned.catch(() => {});
    const flow = { epoch, redirect, host:new URL(redirect).hostname, settled:false, mobileTab, stage:mobileTab?'tab':'popup', reconnect:!!driveIdentity, observed:new Set(),
      finish(error, url) {
        if (flow.settled) return;
        flow.settled = true;
        if (error) reject(error); else resolve(url);
      }
    };
    let windowReady;
    flow.ready = new Promise(resolve => { windowReady = resolve; });
    popupFlow = flow;
    const timeout = setTimeout(() => flow.finish(fail('authTimeout')), 300000);
    let keepAlive, prepareAfterClose = false, loginCompleted = false;
    try {
      if(mobileTab){
        // Avoid desktop window APIs on Edge Android, including focus/cleanup/keepalive.
        loginStage(flow,'tab');
        const tab=await browser.tabs.create({url:'about:blank',active:true});
        flow.tabId=tab?.id;windowReady();
        if(!Number.isInteger(flow.tabId))throw fail('authPopup');
        logLogin('tab','ok',{reconnect:flow.reconnect});
      }else{
      // Resolve the caller's browser window locally; never wait for crypto/network to open.
      let parent;
      try {
        parent = Number.isInteger(parentWindowId) && parentWindowId >= 0
          ? await browser.windows.get(parentWindowId)
          : await browser.windows.getLastFocused({ windowTypes:['normal'] });
      } catch { /* Missing window bounds must not prevent sign-in. */ }
      if (epoch !== generation || flow.settled) throw fail('authCancelled');
      const options = { url:'about:blank', type:'popup', width:520, height:680, focused:true };
      if (parent && ['left','top','width','height'].every(key => Number.isFinite(parent[key])) && parent.width > 0 && parent.height > 0) {
        options.width = Math.min(options.width, Math.round(parent.width));
        // v3.5.792: full height of the browser window (user choice) — Google's first-time consent page (~850px) then
        // fits with its «Tiếp tục» button, no scrolling. 680 stays only as the fallback when the window is unknown.
        options.height = Math.round(parent.height);
        // Preserve negative screen coordinates for monitors left/above the primary display.
        options.left = Math.round(parent.left + (parent.width - options.width) / 2);
        options.top = Math.round(parent.top);
        // v3.5.789: centre on the Login card instead (the page is offset by vertical tabs / side panels). Page zoom scales the
        // CSS-px offset; the click point is taken as-is or ×zoom, whichever lies inside the window. Kept inside the window.
        // v3.5.790: horizontal only (v3.5.792: the window is full height, so there is no vertical position to choose).
        if (anchor) {
          let zoom = 1;
          try { if (Number.isInteger(anchor.tab)) zoom = Number(await browser.tabs.getZoom(anchor.tab)) || 1; } catch {}
          const inside = (x, y) => x >= parent.left && x <= parent.left + parent.width && y >= parent.top && y <= parent.top + parent.height;
          const point = [1, zoom].map(k => [anchor.sx * k, anchor.sy * k]).find(([x, y]) => inside(x, y));
          if (point) {
            const cx = point[0] + anchor.dx * zoom;
            const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
            options.left = Math.round(clamp(cx - options.width / 2, parent.left, parent.left + parent.width - options.width));
          }
        }
      }
      loginStage(flow,'popup');
      const window = await browser.windows.create(options);
      flow.windowId = window?.id; flow.tabId = window?.tabs?.[0]?.id;
      windowReady();
      if (!Number.isInteger(flow.windowId) || !Number.isInteger(flow.tabId)) throw fail('authPopup');
      }
      if (epoch !== generation || flow.settled) throw fail('authCancelled');
      // Chrome110+: extension API activity resets the MV3 worker idle timer while login is open.
      keepAlive = setInterval(() => {
        (flow.mobileTab?browser.tabs.get(flow.tabId):browser.windows.get(flow.windowId)).catch(() => flow.finish(fail('authCancelled')));
      }, 20000);
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
      const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      if (epoch !== generation || flow.settled) throw fail('authCancelled');
      const url = new URL(BASE + '/auth/v1/authorize');
      for (const [key,value] of Object.entries({ provider:'google', redirect_to:redirect, code_challenge:challenge, code_challenge_method:'s256', scopes:'openid email profile https://www.googleapis.com/auth/drive.appdata', access_type:'offline', prompt:!CLOUD_DRIVE_CONNECTION||consentAccount?'consent select_account':'select_account' })) url.searchParams.set(key,value);
      loginStage(flow,'authorize');
      await browser.tabs.update(flow.tabId, { url:url.href });
      flow.stage='callback';
      const callbackURL = await returned;
      const result = await completeLogin(callbackURL, redirect, verifier, epoch, driveIdentity, driveStamp, flow, consentAccount);
      if (epoch !== generation) throw fail('authCancelled');
      logLogin('complete','ok',{reconnect:flow.reconnect});
      loginCompleted = true;
      void saveNotice(null);
      prepareAfterClose = result.drivePending === true;
      return result;
    } catch (error) { const failure=error.authCode?error:fail('authPopup');logLogin(flow.stage,failure.authCode,{reconnect:flow.reconnect,httpStatus:error.status});throw failure; }
    finally {
      clearTimeout(timeout); clearInterval(keepAlive);
      windowReady();
      flow.settled = true;
      if (popupFlow === flow) popupFlow = null;
      closePopup(flow);
      if (loginCompleted && flow.avatarSession) void loadAvatar(flow.avatarSession,epoch).catch(() => {});
      // This task cannot delay the account response/popup cleanup. A private,
      // durable candidate lets status/Drive access resume it after worker restart.
      if (prepareAfterClose) void driveAccess().catch(() => {});
    }
  }
  function callbackCode(returned, redirect) {
    let callback; try { callback = new URL(returned); } catch { throw fail('authFailed'); }
    const expected = new URL(redirect);
    if (callback.protocol !== expected.protocol || callback.host !== expected.host || callback.pathname !== expected.pathname || callback.username || callback.password) throw fail('authFailed');
    // v3.5.784: Supabase Auth sends an error (e.g. error_code=user_banned) in the query AND the #fragment.
    // Read it before refusing a fragment, otherwise a locked account looked like a generic failure.
    let hash; try { hash = new URLSearchParams(callback.hash.slice(1)); } catch { hash = new URLSearchParams(); }
    const errorOf = key => callback.searchParams.get(key) || hash.get(key);
    if (callback.searchParams.has('error') || hash.has('error') || hash.has('error_code')) {
      const said = { error_code:errorOf('error_code'), msg:errorOf('error_description') }, ban = hookBan(said), gone = ban ? null : hookGone(said);
      if (gone) throw Object.assign(fail('authDeleted'), { gone });
      throw Object.assign(fail(isBanned(said) || ban ? 'authBanned' : 'authCancelled'), ban ? { ban } : {});
    }
    if (callback.hash) throw fail('authFailed');
    const code = callback.searchParams.get('code');
    if (!code || callback.searchParams.getAll('code').length !== 1) throw fail('authFailed');
    return code;
  }
  async function verifiedDrive(data, session) {
    if (!data.provider_token) throw fail('drivePermission');
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 15000);
    try {
      const options = { headers:{ Authorization:'Bearer ' + data.provider_token }, credentials:'omit', cache:'no-store', redirect:'error', signal:abort.signal };
      const checked = async url => {
        const response = await fetch(url, options);
        if (!response.ok) throw fail(response.status === 401 ? 'driveExpired' : 'drivePermission');
        return response.json();
      };
      const about = await checked('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)');
      if (typeof about?.user?.emailAddress !== 'string' || about.user.emailAddress.toLowerCase() !== session.profile.email.toLowerCase()) throw fail('driveAccount');
      // A partial Google grant must not be reported as connected. Read permission only;
      // this neither binds a library nor downloads/uploads its packets.
      const files = await checked('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&pageSize=1&fields=files(id)');
      if (!Array.isArray(files?.files)) throw fail('drivePermission');
      return { token:data.provider_token, accountId:session.profile.id, email:session.profile.email, expires:Date.now()+3000000, ...(typeof data.provider_refresh_token==='string'&&data.provider_refresh_token?{refresh:data.provider_refresh_token}:{}) };
    } catch (error) { throw error.authCode ? error : fail('driveNetwork'); }
    finally { clearTimeout(timer); }
  }
  async function completeLogin(returned, redirect, verifier, epoch, driveIdentity, driveStamp, flow, consentAccount) {
    if (epoch !== generation) throw fail('authCancelled');
    const code = callbackCode(returned, redirect);
    loginStage(flow,'exchange');
    const data = await request('token?grant_type=pkce', { auth_code:code, code_verifier:verifier });
    const session = await verifiedSession(data, flow);
    if (flow) flow.avatarSession = session;
    if (consentAccount && session.profile.id !== consentAccount) throw fail('driveAccount');
    if (driveIdentity && (driveIdentity.driveStamp !== driveGeneration || !isIdentityCurrent(driveIdentity) || session.profile.id !== driveIdentity.accountId || !data.provider_token)) throw fail('driveAccount');
    if (CLOUD_DRIVE_CONNECTION && !driveIdentity) {
      let refresh = typeof data.provider_refresh_token === 'string' && data.provider_refresh_token ? data.provider_refresh_token : undefined;
      if (!refresh) {
        const prior = await transaction('readonly', store => store.get('drive')) || await transaction('readonly', store => store.get('drivePending'));
        if (prior?.accountId === session.profile.id && prior.email === session.profile.email && typeof prior.refresh === 'string' && prior.refresh) refresh = prior.refresh;
      }
      const pending = { accountId:session.profile.id, email:session.profile.email,
        ...(refresh ? {refresh} : {}), ...(!data.provider_token ? {error:'drivePermission',retryAt:0} : {}) };
      loginStage(flow,'persist');
      if (epoch !== generation || driveStamp !== driveGeneration) throw fail('authCancelled');
      // Account + candidate is atomic, but is NOT a claim that Drive is connected.
      // Delete the previous user's access before exposing the new identity.
      await write(session, epoch, { pending, stamp:driveStamp });
      if (epoch !== generation || driveStamp !== driveGeneration) throw fail('authCancelled');
      notify(); return { profile:session.profile, connected:false, drivePending:true };
    }
    loginStage(flow,'drive');
    if (!data.provider_token) throw fail('drivePermission');
    // Cloud mode verifies the Google subject/email/appData on the authenticated
    // Edge before issuing access. Do not probe Drive twice again in the client.
    let value = CLOUD_DRIVE_CONNECTION ? null : await verifiedDrive(data, session);
    let refresh = typeof data.provider_refresh_token === 'string' && data.provider_refresh_token ? data.provider_refresh_token : undefined;
    if (!refresh) {
      // Reuse only a verified same-account local grant for migration if needed.
      const prior=await transaction('readonly',store=>store.get('drive')) || await transaction('readonly',store=>store.get('drivePending'));
      if(prior?.accountId===session.profile.id&&prior.email===session.profile.email&&typeof prior.refresh==='string'&&prior.refresh)refresh=prior.refresh;
    }
    if (CLOUD_DRIVE_CONNECTION) {
      try {
        value = await cloudDriveWithGrant(session, refresh, () => {
          if (epoch !== generation || driveStamp !== driveGeneration || (driveIdentity && !isIdentityCurrent(driveIdentity))) throw fail('authCancelled');
        });
      } catch (error) {
        // Retry consent at most once, only after a verified missing/invalid grant.
        // Never convert network/config/auth failures into a Google permission prompt.
        if (error.authCode === 'driveExpired' && !consentAccount) throw Object.assign(fail('driveGrantRequired'), { accountId:session.profile.id });
        throw error;
      }
    } else if (refresh) value.refresh = refresh;
    logLogin('drive','ok',{reconnect:flow.reconnect,hasRefreshToken:CLOUD_DRIVE_CONNECTION||!!value.refresh});
    loginStage(flow,'persist');
    if (epoch !== generation || driveStamp !== driveGeneration) throw fail('authCancelled');
    if (driveIdentity) {
      await saveDrive(value, driveIdentity);
      return { connected:true, email:value.email, expires:value.expires };
    }
    // One IDB transaction: a failed grant/storage write cannot leave half a login
    // or retain a previous account's Drive credential under the new profile.
    await write(session, epoch, { value, stamp:driveStamp });
    if (epoch !== generation) throw fail('authCancelled');
    notify(); return { profile:session.profile, connected:true, email:value.email, expires:value.expires };
  }
  async function status() {
    const epoch = generation;
    await writeQueue.catch(() => {});
    const session = await read();
    if (epoch !== generation || !session) return { profile:null };
    if (session.expires > Date.now() + 60000) return { profile:session.profile };
    if (!refreshFlight) {
      const refresh = (async () => {
        try {
          const fresh = await verifiedSession(await request('token?grant_type=refresh_token', { refresh_token:session.refresh }));
          if (fresh.profile.id === session.profile.id && fresh.avatarURL && fresh.avatarURL === session.avatarURL && session.profile.avatarDataUrl) fresh.profile.avatarDataUrl = session.profile.avatarDataUrl;
          await write(fresh, epoch);
          return { profile:epoch === generation ? fresh.profile : null };
        } catch (error) {
          if (epoch !== generation) return { profile:null };
          if (error.authCode === 'authExpired') { await write(null, epoch); notify(); return { profile:null }; }
          if (['authBanned','authDeleted'].includes(error.authCode)) { const notice = error.authCode === 'authBanned' ? noticeFor('account_banned', error.ban) : noticeFor('account_deleted', error.gone); await saveNotice(notice); await remember(notice, session.profile); await write(null, epoch); try { await globalThis.KeepitDriveAuto?.stop(); } catch {} notify(); return { profile:null }; }
          // Offline keeps credentials for a later retry, but does not report an expired session as signed in.
          throw error;
        }
      })();
      refreshFlight = refresh; refresh.finally(() => { if (refreshFlight === refresh) refreshFlight = null; }).catch(() => {});
    }
    return refreshFlight;
  }
  async function loginWithConnection(parentWindowId, driveIdentity = null, anchor = null) {
    const epoch = generation, stamp = driveGeneration;
    try { return await login(parentWindowId, driveIdentity, null, anchor); }
    catch (error) {
      if (!CLOUD_DRIVE_CONNECTION || error.authCode !== 'driveGrantRequired') throw error;
      if (epoch !== generation || stamp !== driveGeneration) throw fail('authCancelled');
      return login(parentWindowId, driveIdentity, error.accountId, anchor);
    }
  }
  async function cloudDriveWithGrant(session, refresh, current = () => {}) {
    // Prefer the server grant; fence again before a missing-grant migration can
    // start a new store request after logout/disconnect/account replacement.
    current();
    try { const value = await cloudDrive(session,'access'); current(); return value; }
    catch (error) {
      current();
      if (error.authCode !== 'driveExpired' || !refresh) throw error;
      const value = await cloudDrive(session,'store',refresh); current(); return value;
    }
  }
  async function cloudDrive(session, action, refresh) {
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 22000);
    try {
      const response = await fetch(BASE+'/functions/v1/drive-connection', {
        method:'POST', credentials:'omit', cache:'no-store', redirect:'error', signal:abort.signal,
        headers:{apikey:KEY, 'Content-Type':'application/json', Authorization:'Bearer '+session.access},
        body:JSON.stringify({action, ...(action === 'store' ? {refresh_token:refresh} : {})})
      });
      // Only the authenticated endpoint's explicit missing-grant response may request consent.
      if (!response.ok) {
        if (response.status === 428) {
          const body = await response.json();
          if (body?.error === 'grant_required') throw fail('driveExpired');
        }
        throw fail([401,403].includes(response.status) ? 'drivePermission' : 'driveNetwork');
      }
      const data = await response.json();
      if (action === 'disconnect') {
        if (data?.connected !== false || typeof data.revoked !== 'boolean') throw fail('driveNetwork');
        return data;
      }
      if (typeof data?.access_token !== 'string' || !data.access_token || !Number.isFinite(data.expires_in) || data.expires_in < 300 || data.expires_in > 86400) throw fail('drivePermission');
      // This fixed, same-project Edge has already verified the authenticated
      // Google subject, Drive email and appData grant before its fenced commit.
      // The client validates the response, lifetime and local identity fences;
      // repeating Google's probes here only adds network latency.
      return { token:data.access_token, accountId:session.profile.id, email:session.profile.email,
        expires:Date.now()+Math.min(3000000,(data.expires_in-120)*1000) };
    } catch (error) { throw error.authCode ? error : fail('driveNetwork'); }
    finally { clearTimeout(timer); }
  }
  async function logout(scope = 'local') {
    identityBlocked = true;
    driveGeneration++;
    identityEpoch = crypto.randomUUID();
    const epoch = ++generation;
    popupFlow?.finish(fail('authCancelled'));
    const session = await read();
    await write(null, epoch); notify();
    let revoked = true;
    if (session?.access) { try { await request('logout?scope=' + (scope === 'global' ? 'global' : 'local'), {}, session.access); } catch { revoked = false; } }
    return { profile:null, revoked };
  }
  // v3.5.786 (SQL010) — account deletion by the user.
  // Request: the server schedules deletion in 30 days, then this device signs out of ALL devices (scope=global; other
  // devices are also refused by the server right away). wipe = also erase every Keepit data store on this device.
  async function deleteAccount(email, wipe) {
    const { data } = await accountRequest('delete', email);
    const stamp = Date.parse(data?.purge_after), purgeAfter = Number.isFinite(stamp) ? new Date(stamp).toISOString().replace(/\.\d+Z$/, 'Z') : null;
    try { await globalThis.KeepitDriveAuto?.stop(); } catch {}
    try { await logout('global'); } catch {}
    try { await browser.storage.local.remove(GONE_KEY); } catch {}
    if (wipe) await wipeLocalData();
    return { profile:null, purgeAfter };
  }
  // "Xoá luôn dữ liệu Keepit trên máy này": every IndexedDB database, Cache Storage and extension storage of Keepit.
  // Databases still open elsewhere close themselves on versionchange; a blocked delete finishes once the page closes.
  async function wipeLocalData() {
    let names = [];
    try { names = (await indexedDB.databases()).map(d => d?.name).filter(n => typeof n === 'string'); } catch {}
    await Promise.all(names.map(name => new Promise(resolve => {
      try { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = () => resolve(); r.onblocked = () => setTimeout(resolve, 4000); }
      catch { resolve(); }
    })));
    try { for (const key of await caches.keys()) await caches.delete(key); } catch {}
    try { await browser.storage.session?.clear(); } catch {}
    try { await browser.storage.local.clear(); } catch {}
    accountNotice = null;
  }
  // Signing in again while the user's own deletion waits: the session is put aside (not revoked) and this device stays
  // signed out until the user chooses [Khôi phục tài khoản] (restore, then signed in) or [Đăng xuất] (session revoked).
  const PENDING_MAX_AGE = 30 * 60000;
  async function holdPending(epoch, pending) {
    const session = await read();
    if (!session?.access) return null;
    await write(null, epoch);
    const until = isoOf(pending?.details);
    await transaction('readwrite', store => store.put({ session, until, at:Date.now() }, 'pendingRestore'));
    try { await globalThis.KeepitDriveAuto?.stop(); } catch {}
    notify();
    return { kind:'pending', at:Date.now(), restore:true, login:true, ...(until ? { until } : {}) };
  }
  async function takePending() {
    const held = await transaction('readonly', store => store.get('pendingRestore'));
    await transaction('readwrite', store => store.delete('pendingRestore'));
    return held?.session && Date.now() - held.at < PENDING_MAX_AGE ? held : null;
  }
  async function restorePending() {
    const epoch = generation, held = await takePending();
    if (!held) throw fail('accountRestoreExpired');
    let session = held.session;
    if (!(session.expires > Date.now() + 60000)) session = await verifiedSession(await request('token?grant_type=refresh_token', { refresh_token:session.refresh }));
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 15000);
    try {
      const response = await fetch(BASE + '/rest/v1/rpc/keepit_v1_account_restore', { method:'POST', credentials:'omit', cache:'no-store', redirect:'error', signal:abort.signal,
        headers:{ apikey:KEY, 'Content-Type':'application/json', Authorization:'Bearer ' + session.access }, body:'{}' });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        if (['account_deleted','account_banned'].includes(data?.message)) { try { await request('logout?scope=local', {}, session.access); } catch {} throw Object.assign(fail(data.message === 'account_banned' ? 'authBanned' : 'authDeleted'), { notice:noticeFor(data.message, data) }); }
        throw fail('accountUnavailable');
      }
    } catch (error) { if (error.authCode) throw error; throw fail('authNetwork'); }
    finally { clearTimeout(timer); }
    await write(session, epoch); await saveNotice(null); notify();
    return { profile:session.profile, restored:true };
  }
  async function discardPending() {
    const held = await takePending().catch(() => null);
    if (held?.session?.access) { try { await request('logout?scope=local', {}, held.session.access); } catch {} }
    await saveNotice(null);
    return { profile:null };
  }
  // Background-only account RPC: credentials never cross runtime messaging or enter storage.local.
  async function accountRequest(operation, offer) {
    if (!['account','claim','delete'].includes(operation)) throw fail('authForbidden');
    if (operation === 'delete' && (typeof offer !== 'string' || !offer.trim() || offer.length > 320)) throw fail('accountDeleteMismatch');
    if (operation === 'claim' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(offer || '')) throw fail('accountGiftUnavailable');
    await status();
    const who = await localIdentity();
    if (!who) throw fail('accountSignIn');
    const session = await read();
    if (!isIdentityCurrent(who) || session?.profile?.id !== who.accountId) throw fail('authCancelled');
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 15000);
    try {
      const rpc = { account:'keepit_v1_account', claim:'keepit_v1_claim_gift', delete:'keepit_v1_account_delete_request' }[operation];
      const response = await fetch(BASE + '/rest/v1/rpc/' + rpc, {
        method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:abort.signal,
        headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer ' + session.access},
        body:JSON.stringify(operation === 'account' ? {} : operation === 'delete' ? {p_email:offer.trim()} : {p_offer:offer})
      });
      const data = await response.json().catch(() => null);
      if (!isIdentityCurrent(who)) throw fail('authCancelled');
      // v3.5.786: right after a sign-in, a deletion the user asked for is offered for restore instead of signing out (server-side revoke)
      if (!response.ok && data?.message === 'account_pending_deletion' && loginCheck) throw Object.assign(fail('authPendingDeletion'), { pending:data });
      if (!response.ok && ['account_banned','account_deleted','account_pending_deletion'].includes(data?.message)) {
        await closeAccount(noticeFor(data.message, data), who);
        throw fail(data.message === 'account_banned' ? 'authBanned' : data.message === 'account_deleted' ? 'authDeleted' : 'authPendingDeletion');
      }
      if (!response.ok) {
        const known = {gift_unavailable:'accountGiftUnavailable',not_found:'accountGiftUnavailable',claimed_within_90_days:'accountGiftCooldown',email_unverified:'accountVerifiedRequired',verified_login_required:'accountVerifiedRequired',ultra_unlimited:'accountGiftUnlimited',delete_confirm_mismatch:'accountDeleteMismatch',moderation_admin_target:'accountDeleteAdmin'};
        throw fail(known[data?.message] || 'accountUnavailable');
      }
      return {identity:who,data};
    } catch (error) { if (error.authCode) throw error;throw fail('accountUnavailable'); }
    finally { clearTimeout(timer); }
  }
  // Fixed usage routes only. Tokens and service payloads stay in the background.
  async function quotaRequest(operation, payload={}) {
    const routes={policy:'keepit_v1_policy',reserve:'keepit_v1_usage_reserve',settle:'keepit_v1_usage_settle',usage:'keepit_v1_usage_status'};
    if(!Object.hasOwn(routes,operation)&&operation!=='online')throw fail('authForbidden');
    const stamp=identityEpoch;
    if(operation!=='policy')await status();
    const who=await localIdentity();
    if(operation!=='policy'&&!who)throw fail('usageSignIn');
    const session=who?await read():null;
    if(who&&!isIdentityCurrent(who))throw fail('authCancelled');
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),25000);
    try{
      const response=await fetch(BASE+(operation==='online'?'/functions/v1/keepit-usage':'/rest/v1/rpc/'+routes[operation]),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:abort.signal,headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+(session?.access||KEY)},body:JSON.stringify(payload)});
      const data=await response.json().catch(()=>null);
      if(who?!isIdentityCurrent(who):stamp!==identityEpoch)throw fail('authCancelled');
      const blocked=data?.error||data?.message;
      if(!response.ok&&who&&['account_banned','account_deleted','account_pending_deletion'].includes(blocked)){
        // Edge (online) answers only the code: ask keepit_v1_account for the end date with the same, still valid, token.
        let detail=data;
        if(blocked==='account_banned'&&!data?.details){try{const r=await fetch(BASE+'/rest/v1/rpc/keepit_v1_account',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:abort.signal,headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+session.access},body:'{}'});const d=await r.json().catch(()=>null);if(d?.message==='account_banned')detail=d;}catch{}}
        await closeAccount(noticeFor(blocked,detail),who);throw fail(blocked==='account_banned'?'authBanned':blocked==='account_deleted'?'authDeleted':'authPendingDeletion');}
      if(!response.ok){
        if(operation==='policy'&&data?.code==='PGRST202')return {identity:who,data:{version:0,active:false}};
        const errors={usage_not_ready:'usageNotReady',usage_daily_limit:'usageQuotaDaily',usage_monthly_limit:'usageMonthlyLimit',usage_gift_limit:'usageGiftLimit',usage_lesson_length:'usageLessonLength',usage_expired:'usageExpired',usage_in_progress:'usageBusy',usage_rate_limit:'usageRateLimit',usage_idempotency:'usageInvalid',usage_invalid:'usageInvalid',usage_already_completed:'usageExpired',usage_provider:'usageProvider',verified_login_required:'usageSignIn'};
        throw fail(errors[data?.error||data?.message]||'usageUnavailable');
      }
      return {identity:who,data};
    }catch(error){if(error.authCode)throw error;throw fail('usageUnavailable');}finally{clearTimeout(timer);}
  }
  // Background-only identity view. Never returns credentials or performs network refresh.
  async function localIdentity() {
    const pending = writeQueue, stamp = identityEpoch;
    await pending.catch(() => {});
    const session = await read();
    // Drive-only candidate/access commits may advance writeQueue without changing
    // the account. Auth writes synchronously rotate identityEpoch/block identity.
    if (identityBlocked || stamp !== identityEpoch || !session?.profile?.id || !Number.isFinite(session.expires) || session.expires <= Date.now()) return null;
    return { accountId:session.profile.id, expiresAt:session.expires, sessionEpoch:stamp };
  }
  function isIdentityCurrent(identity) {
    return !identityBlocked && identity?.sessionEpoch === identityEpoch && Number.isFinite(identity.expiresAt) && identity.expiresAt > Date.now();
  }
  // Provider credentials remain in the background credential DB, never storage.local/messages.
  function saveDrive(value, expected, pending = false) {
    const job = writeQueue.catch(() => {}).then(() => {
      if (expected && (expected.driveStamp !== driveGeneration || !isIdentityCurrent(expected))) throw fail('authCancelled');
      return transaction('readwrite', store => {
        if (expected && (expected.driveStamp !== driveGeneration || !isIdentityCurrent(expected))) throw fail('authCancelled');
        if (pending) return store.put(value, 'drivePending');
        store.delete('drivePending');
        return value ? store.put(value, 'drive') : store.delete('drive');
      });
    });
    writeQueue = job; return job;
  }
  async function logDriveRefresh(outcome,reason,httpStatus){
    try{await globalThis.LHN_ERROR_LOGGER?.append({component:'background',severity:outcome==='ok'?'info':'error',code:'sync.drive',diagnostic:{operation:'refresh',stage:'access',outcome,reason,...(httpStatus?{httpStatus}:{})}});}catch{}
  }
  async function driveAccess() {
    await status();
    const who = await localIdentity(), stamp = driveGeneration;
    if (!who) throw fail('scope-signed-out');
    const pending = await transaction('readonly', store => store.get('drivePending'));
    if (!isIdentityCurrent(who) || stamp !== driveGeneration) throw fail('authCancelled');
    if (pending) {
      if (pending.accountId !== who.accountId) throw fail('driveAccount');
      if (pending.error && (!pending.retryAt || pending.retryAt > Date.now())) throw fail(pending.error);
      if (!drivePrepareFlight || drivePrepareFlight.stamp !== stamp || drivePrepareFlight.epoch !== who.sessionEpoch) {
        const task = prepareDrive(pending,who,stamp), flight = {stamp,epoch:who.sessionEpoch,task};
        drivePrepareFlight = flight;
        task.finally(() => { if (drivePrepareFlight === flight) drivePrepareFlight = null; }).catch(() => {});
      }
      return drivePrepareFlight.task;
    }
    const value = await transaction('readonly', store => store.get('drive'));
    if (!isIdentityCurrent(who) || stamp !== driveGeneration) throw fail('authCancelled');
    if (!value) {await logDriveRefresh('driveExpired','auth.drive-missing');throw fail('driveExpired');}
    if (value.accountId !== who.accountId) throw fail('driveAccount');
    if ((CLOUD_DRIVE_CONNECTION && value.refresh) || (value.expires <= Date.now()+120000 && (CLOUD_DRIVE_CONNECTION || value.refresh))) {
      if (!driveRefreshFlight || driveRefreshFlight.stamp!==stamp || driveRefreshFlight.epoch!==who.sessionEpoch) {
        const task=refreshDrive(value,who,stamp);
        const flight={stamp,epoch:who.sessionEpoch,task};driveRefreshFlight=flight;
        task.finally(()=>{if(driveRefreshFlight===flight)driveRefreshFlight=null;}).catch(()=>{});
      }
      return driveRefreshFlight.task;
    }
    if (value.expires <= Date.now()) {await logDriveRefresh('driveExpired','auth.refresh-missing');throw fail('driveExpired');}
    const {refresh,...access}=value;
    return { ...access, identity:who, stamp };
  }
  async function prepareDrive(pending,who,stamp) {
    const expected = {...who,driveStamp:stamp};
    const current = () => { if (stamp !== driveGeneration || !isIdentityCurrent(who)) throw fail('authCancelled'); };
    try {
      const session = await read(); current();
      if (session?.profile?.id !== who.accountId || session.profile.email !== pending.email) throw fail('driveAccount');
      const value = await cloudDriveWithGrant(session,pending.refresh,current); current();
      await saveDrive(value,expected); current();
      await logDriveRefresh('ok','auth.refresh-ok'); current();
      return {...value,identity:who,stamp};
    } catch (error) {
      current();
      const code = ['driveExpired','driveAccount','drivePermission','driveNetwork'].includes(error.authCode) ? error.authCode : 'driveNetwork';
      // Keep the authenticated account. Do not repeatedly reopen OAuth or hammer
      // a failed initial grant from every settings/status refresh.
      await saveDrive({...pending,error:code,retryAt:code === 'driveNetwork' ? Date.now()+60000 : 0},expected,true);
      await logDriveRefresh(code,'auth.refresh-http');
      throw fail(code);
    }
  }
  async function refreshDrive(value,who,stamp) {
    const expected={...who,driveStamp:stamp};
    const current=()=>{if(stamp!==driveGeneration||!isIdentityCurrent(who))throw fail('authCancelled');};
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),20000);
    let reason='auth.refresh-network',httpStatus=0;
    try {
      const session=await read();current();
      if(session?.profile?.id!==who.accountId)throw fail('driveAccount');
      if (CLOUD_DRIVE_CONNECTION) {
        reason='auth.refresh-http';
        const fresh=await cloudDriveWithGrant(session,value.refresh,current);
        current(); await saveDrive(fresh,expected); current();
        await logDriveRefresh('ok','auth.refresh-ok'); current();
        return {...fresh,identity:who,stamp};
      }
      // Same-project authenticated relay; no Google client secret in this bundle.
      const response=await fetch(BASE+'/functions/v1/drive-token-refresh',{
        method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:abort.signal,
        headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+session.access},
        body:JSON.stringify({refresh_token:value.refresh})
      });
      current();httpStatus=response.status;reason='auth.refresh-http';
      if(!response.ok)throw fail([400,401,403,404].includes(response.status)?'driveExpired':'driveNetwork');
      reason='auth.refresh-response';const data=await response.json();
      if(typeof data?.access_token!=='string'||!data.access_token||!Number.isFinite(data.expires_in)||data.expires_in<300||data.expires_in>86400)throw fail('drivePermission');
      reason='auth.refresh-verify';const fresh=await verifiedDrive({provider_token:data.access_token,provider_refresh_token:typeof data.refresh_token==='string'&&data.refresh_token?data.refresh_token:value.refresh},session);
      // Conservative real lifetime, never an artificial extension of the old token.
      fresh.expires=Date.now()+Math.min(3000000,(data.expires_in-120)*1000);
      current();await saveDrive(fresh,expected);current();
      await logDriveRefresh('ok','auth.refresh-ok',httpStatus);current();
      const {refresh,...access}=fresh;return {...access,identity:who,stamp};
    } catch(error) {current();const failure=error.authCode?error:fail('driveNetwork');await logDriveRefresh(failure.authCode,reason,httpStatus);throw failure;}
    finally {clearTimeout(timer);}
  }
  async function forgetDrive(access) {
    if (!isDriveCurrent(access)) return;
    driveGeneration++; await saveDrive(null);
  }
  function isDriveCurrent(access) {
    return access?.stamp === driveGeneration && access.expires > Date.now() && isIdentityCurrent(access.identity) && access.accountId === access.identity.accountId;
  }
  function notify() { browser.runtime.sendMessage({ type:'KEEPIT_AUTH_CHANGED' }).catch(() => {}); }
  async function handle(message, sender) {
    if (!['KEEPIT_AUTH_PROFILE_VIEW','KEEPIT_AUTH_STATUS','KEEPIT_AUTH_NOTICE_SEEN','KEEPIT_AUTH_GOOGLE','KEEPIT_AUTH_SIGN_OUT','KEEPIT_AUTH_DELETE_ACCOUNT','KEEPIT_AUTH_RESTORE','KEEPIT_AUTH_PENDING_SIGN_OUT','KEEPIT_AUTH_FOCUS','KEEPIT_AUTH_DRIVE_CONNECT','KEEPIT_AUTH_DRIVE_STATUS','KEEPIT_AUTH_DRIVE_DISCONNECT'].includes(message?.type)) return;
    const page = typeof sender?.url === 'string' ? sender.url.split(/[?#]/, 1)[0] : '';
    const dashboard = page === browser.runtime.getURL('pages/dashboard.html');
    const home = page === browser.runtime.getURL('pages/home.html');
    if (sender?.id !== browser.runtime.id || (!dashboard && !(home && ['KEEPIT_AUTH_STATUS','KEEPIT_AUTH_SIGN_OUT'].includes(message.type)) && !(message.type === 'KEEPIT_AUTH_PROFILE_VIEW' && (/^https?:\/\//.test(page) || page.startsWith(browser.runtime.getURL('pages/'))))
      // v3.5.760: popup Đăng nhập trên trang web (content script js/content/sign-in-popup.js, khung chính) chỉ được bắt đầu đăng nhập Google
      && !(['KEEPIT_AUTH_GOOGLE','KEEPIT_AUTH_RESTORE','KEEPIT_AUTH_PENDING_SIGN_OUT'].includes(message.type) && sender?.tab && sender.frameId === 0 && /^https?:\/\//.test(page)))) return { ok:false, error:'authForbidden' };
    if (message.type === 'KEEPIT_AUTH_PROFILE_VIEW') {
      try {
        const identity = await localIdentity(), session = identity ? await read() : null;
        const p = session?.profile;
        // v3.5.773: trang của Keepit (Bảng quản lý / Trang chủ) nhận cả ảnh đại diện → avatar trong sheet giống avatar thanh trên; trang web thường không nhận ảnh
        const picture = page.startsWith(browser.runtime.getURL('pages/')) && /^data:image\/(png|jpeg|webp);base64,/.test(p?.avatarDataUrl || '') ? { avatarDataUrl:p.avatarDataUrl } : {};
        return { ok:true, profile:p?.id === identity?.accountId && isIdentityCurrent(identity) ? { displayName:p.displayName, username:p.username, ...picture } : null };
      } catch { return { ok:false, error:'authStorage' }; }
    }
    try {
      let value;
      if (message.type === 'KEEPIT_AUTH_DRIVE_STATUS') {
        try { const access = await driveAccess(); value = { connected:true, email:access.email, expires:access.expires }; }
        catch (error) { value = { connected:false, reason:error.authCode || 'driveExpired' }; }
      }
      else if (message.type === 'KEEPIT_AUTH_DRIVE_DISCONNECT') {
        await status();
        const who = await localIdentity(), session = who ? await read() : null;
        if (!who || session?.profile?.id !== who.accountId || !isIdentityCurrent(who)) throw fail('scope-signed-out');
        const stamp = ++driveGeneration;
        // Clear locally before network, with an identity fence; never delete a later login.
        await saveDrive(null, {...who,driveStamp:stamp});
        if (CLOUD_DRIVE_CONNECTION) {
          try { await globalThis.KeepitDriveAuto?.stop(); } catch {}
        }
        value = CLOUD_DRIVE_CONNECTION ? await cloudDrive(session,'disconnect') : {connected:false};
        if (!isIdentityCurrent(who) || stamp !== driveGeneration) throw fail('authCancelled');
      }
      else if (message.type === 'KEEPIT_AUTH_DRIVE_CONNECT') {
        if (loginFlight) throw fail('driveBusy');
        const flight = (async () => {
          await status();
          const who = await localIdentity(); if (!who) throw fail('scope-signed-out');
          return loginWithConnection(sender.tab?.windowId, { ...who, driveStamp:driveGeneration });
        })();
        loginFlight = flight;
        try { value = await flight; } finally { if (loginFlight === flight) loginFlight = null; }
      }
      else if (message.type === 'KEEPIT_AUTH_FOCUS') value = await focusPopup(popupFlow);
      else if (message.type === 'KEEPIT_AUTH_STATUS') { value = await status(); const notice = dashboard && !value?.profile ? await readNotice() : null; if (notice) value = { ...value, notice }; }
      else if (message.type === 'KEEPIT_AUTH_NOTICE_SEEN') { await saveNotice(null); value = {}; }
      else if (message.type === 'KEEPIT_AUTH_SIGN_OUT') value = await logout();
      else if (message.type === 'KEEPIT_AUTH_DELETE_ACCOUNT') value = await deleteAccount(message.email, message.wipe === true);
      else if (message.type === 'KEEPIT_AUTH_RESTORE') value = await restorePending();
      else if (message.type === 'KEEPIT_AUTH_PENDING_SIGN_OUT') value = await discardPending();
      else {
        if (!loginFlight) {
          const flight = loginWithConnection(sender.tab?.windowId, null, anchorOf(message.anchor, sender.tab?.id)); loginFlight = flight;
          flight.finally(() => { if (loginFlight === flight) loginFlight = null; }).catch(() => {});
        } else { void focusPopup(popupFlow); }
        value = await loginFlight;
        // v3.5.785: ask the server right after sign-in. Without the SQL009 hook enabled a locked account can still
        // sign in; keepit_v1_account then answers account_banned + end date → sign out again and show the notice.
        if (value?.profile) {
          loginCheck = true;
          try { await accountRequest('account'); }
          catch (error) {
            if (error.authCode === 'authPendingDeletion' && error.pending) {
              const notice = await holdPending(generation, error.pending);
              if (notice) return { ok:false, error:'authPendingDeletion', notice };
            }
            if (['authBanned','authDeleted','authPendingDeletion'].includes(error.authCode)) {
              const notice = { ...((await readNotice()) || noticeFor(error.authCode === 'authBanned' ? 'account_banned' : 'account_deleted')), login:true };
              await saveNotice(null);
              return { ok:false, error:error.authCode, notice };
            }
          } finally { loginCheck = false; }
        }
        const gone = value?.profile ? await loginGoneNotice(value.profile) : null;
        if (gone) value = { ...value, notice:gone };
      }
      // Verified access (including silent refresh/status) can resume an access-only pause.
      // Never enables a new/disabled library or clears data/owner/conflict pauses.
      if(value?.connected&&['KEEPIT_AUTH_GOOGLE','KEEPIT_AUTH_DRIVE_CONNECT','KEEPIT_AUTH_DRIVE_STATUS'].includes(message.type)){
        try{await globalThis.KeepitDriveAuto?.recoverAccess(message.type!=='KEEPIT_AUTH_DRIVE_STATUS');}catch{}
      }
      return { ok:true, ...value };
    } catch (error) {
      // v3.5.783: Supabase Auth refused the Google sign-in because the account is locked → same notice as when signed out by a lock.
      const notice = message.type === 'KEEPIT_AUTH_GOOGLE' ? (error.authCode === 'authBanned' ? await loginBanNotice(error.ban) : error.authCode === 'authDeleted' && error.gone ? { ...noticeFor('account_deleted', error.gone), login:true } : null)
        : error.notice || null;
      return { ok:false, error:error.authCode || 'authFailed', ...(notice ? { notice } : {}), ...(error.authCode === 'authRedirect' ? { redirect:browser.identity.getRedirectURL() } : {}) };
    }
  }
  globalThis.LHN_AUTH = Object.freeze({ handle, accountRequest, quotaRequest, accountIdentity:async()=>{await status();return localIdentity();}, localIdentity, isIdentityCurrent, driveAccess, isDriveCurrent, forgetDrive });
})();
