// Google sign-in through Supabase. Only Background owns credentials; callers receive a profile, never tokens.
(() => {
  const BASE = 'https://drpfvxmcxgwlfpotnebh.supabase.co';
  const KEY = 'sb_publishable_76Ao67snoLxIvvarO5PNqA_2nK3QRbV';
  const DB = 'KeepitAuth', STORE = 'credentials';
  // Admin confirmed SQL, Edge deployment and Secrets; see docs/supabase/DRIVE_CONNECTION.md.
  const CLOUD_DRIVE_CONNECTION = true;
  let identityEpoch = crypto.randomUUID(), identityBlocked = false, driveGeneration = 0;
  let generation = 0, loginFlight = null, refreshFlight = null, driveRefreshFlight = null, writeQueue = Promise.resolve(), popupFlow = null;
  const fail = code => Object.assign(new Error(code), { authCode:code });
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
        if (drive) store.put(drive.value, 'drive');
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
    // Supabase and Google credentials remain separate records; only verified Drive access is retained.
    return { access:data.access_token, refresh:data.refresh_token, expires:Date.now() + Number(data.expires_in) * 1000, profile:profile(user) };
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
  async function login(parentWindowId, driveIdentity = null, consentAccount = null) {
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
    let keepAlive;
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
        options.height = Math.min(options.height, Math.round(parent.height));
        // Preserve negative screen coordinates for monitors left/above the primary display.
        options.left = Math.round(parent.left + (parent.width - options.width) / 2);
        options.top = Math.round(parent.top + (parent.height - options.height) / 2);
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
      return result;
    } catch (error) { const failure=error.authCode?error:fail('authPopup');logLogin(flow.stage,failure.authCode,{reconnect:flow.reconnect,httpStatus:error.status});throw failure; }
    finally {
      clearTimeout(timeout); clearInterval(keepAlive);
      windowReady();
      flow.settled = true;
      if (popupFlow === flow) popupFlow = null;
      closePopup(flow);
    }
  }
  function callbackCode(returned, redirect) {
    let callback; try { callback = new URL(returned); } catch { throw fail('authFailed'); }
    const expected = new URL(redirect);
    if (callback.protocol !== expected.protocol || callback.host !== expected.host || callback.pathname !== expected.pathname || callback.username || callback.password || callback.hash) throw fail('authFailed');
    if (callback.searchParams.has('error')) throw fail('authCancelled');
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
    if (consentAccount && session.profile.id !== consentAccount) throw fail('driveAccount');
    if (driveIdentity && (driveIdentity.driveStamp !== driveGeneration || !isIdentityCurrent(driveIdentity) || session.profile.id !== driveIdentity.accountId || !data.provider_token)) throw fail('driveAccount');
    loginStage(flow,'drive');
    let value = await verifiedDrive(data, session);
    if (!value.refresh) {
      // Google often omits refresh_token on a repeat login. Preserve only the
      // already-verified same-account grant; never inherit across users/disconnect.
      const prior=await transaction('readonly',store=>store.get('drive'));
      if(prior?.accountId===value.accountId&&prior.email===value.email&&typeof prior.refresh==='string'&&prior.refresh)value.refresh=prior.refresh;
    }
    if (CLOUD_DRIVE_CONNECTION) {
      try {
        value = await cloudDriveWithGrant(session, value.refresh);
      } catch (error) {
        // Retry consent at most once, only after a verified missing/invalid grant.
        // Never convert network/config/auth failures into a Google permission prompt.
        if (error.authCode === 'driveExpired' && !consentAccount) throw Object.assign(fail('driveGrantRequired'), { accountId:session.profile.id });
        throw error;
      }
    }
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
          await write(fresh, epoch);
          return { profile:epoch === generation ? fresh.profile : null };
        } catch (error) {
          if (epoch !== generation) return { profile:null };
          if (error.authCode === 'authExpired') { await write(null, epoch); notify(); return { profile:null }; }
          // Offline keeps credentials for a later retry, but does not report an expired session as signed in.
          throw error;
        }
      })();
      refreshFlight = refresh; refresh.finally(() => { if (refreshFlight === refresh) refreshFlight = null; }).catch(() => {});
    }
    return refreshFlight;
  }
  async function loginWithConnection(parentWindowId, driveIdentity = null) {
    const epoch = generation, stamp = driveGeneration;
    try { return await login(parentWindowId, driveIdentity); }
    catch (error) {
      if (!CLOUD_DRIVE_CONNECTION || error.authCode !== 'driveGrantRequired') throw error;
      if (epoch !== generation || stamp !== driveGeneration) throw fail('authCancelled');
      return login(parentWindowId, driveIdentity, error.accountId);
    }
  }
  async function cloudDriveWithGrant(session, refresh) {
    // Another device may already hold a newer valid server grant. Never overwrite
    // it with an older local token or force consent because that local token died.
    try { return await cloudDrive(session,'access'); }
    catch (error) {
      if (error.authCode !== 'driveExpired' || !refresh) throw error;
      return cloudDrive(session,'store',refresh);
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
      const value = await verifiedDrive({provider_token:data.access_token}, session);
      value.expires = Date.now()+Math.min(3000000,(data.expires_in-120)*1000);
      return value; // Never persist/return a provider refresh token in cloud mode.
    } catch (error) { throw error.authCode ? error : fail('driveNetwork'); }
    finally { clearTimeout(timer); }
  }
  async function logout() {
    identityBlocked = true;
    driveGeneration++;
    identityEpoch = crypto.randomUUID();
    const epoch = ++generation;
    popupFlow?.finish(fail('authCancelled'));
    const session = await read();
    await write(null, epoch); await saveDrive(null); notify();
    let revoked = true;
    if (session?.access) { try { await request('logout?scope=local', {}, session.access); } catch { revoked = false; } }
    return { profile:null, revoked };
  }
  // Background-only identity view. Never returns credentials or performs network refresh.
  async function localIdentity() {
    const pending = writeQueue, stamp = identityEpoch;
    await pending.catch(() => {});
    const session = await read();
    if (identityBlocked || pending !== writeQueue || stamp !== identityEpoch || !session?.profile?.id || !Number.isFinite(session.expires) || session.expires <= Date.now()) return null;
    return { accountId:session.profile.id, expiresAt:session.expires, sessionEpoch:stamp };
  }
  function isIdentityCurrent(identity) {
    return !identityBlocked && identity?.sessionEpoch === identityEpoch && Number.isFinite(identity.expiresAt) && identity.expiresAt > Date.now();
  }
  // Provider credentials remain in the background credential DB, never storage.local/messages.
  function saveDrive(value, expected) {
    const job = writeQueue.catch(() => {}).then(() => {
      if (expected && (expected.driveStamp !== driveGeneration || !isIdentityCurrent(expected))) throw fail('authCancelled');
      return transaction('readwrite', store => {
        if (expected && (expected.driveStamp !== driveGeneration || !isIdentityCurrent(expected))) throw fail('authCancelled');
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
        const fresh=await cloudDriveWithGrant(session,value.refresh);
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
    if (!['KEEPIT_AUTH_PROFILE_VIEW','KEEPIT_AUTH_STATUS','KEEPIT_AUTH_GOOGLE','KEEPIT_AUTH_SIGN_OUT','KEEPIT_AUTH_FOCUS','KEEPIT_AUTH_DRIVE_CONNECT','KEEPIT_AUTH_DRIVE_STATUS','KEEPIT_AUTH_DRIVE_DISCONNECT'].includes(message?.type)) return;
    const page = typeof sender?.url === 'string' ? sender.url.split(/[?#]/, 1)[0] : '';
    const dashboard = page === browser.runtime.getURL('pages/dashboard.html');
    const home = page === browser.runtime.getURL('pages/home.html');
    if (sender?.id !== browser.runtime.id || (!dashboard && !(home && ['KEEPIT_AUTH_STATUS','KEEPIT_AUTH_SIGN_OUT'].includes(message.type)) && !(message.type === 'KEEPIT_AUTH_PROFILE_VIEW' && (/^https?:\/\//.test(page) || page.startsWith(browser.runtime.getURL('pages/')))))) return { ok:false, error:'authForbidden' };
    if (message.type === 'KEEPIT_AUTH_PROFILE_VIEW') {
      try {
        const identity = await localIdentity(), session = identity ? await read() : null;
        const p = session?.profile;
        return { ok:true, profile:p?.id === identity?.accountId && isIdentityCurrent(identity) ? { displayName:p.displayName, username:p.username } : null };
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
      else if (message.type === 'KEEPIT_AUTH_STATUS') value = await status();
      else if (message.type === 'KEEPIT_AUTH_SIGN_OUT') value = await logout();
      else {
        if (!loginFlight) {
          const flight = loginWithConnection(sender.tab?.windowId); loginFlight = flight;
          flight.finally(() => { if (loginFlight === flight) loginFlight = null; }).catch(() => {});
        } else { void focusPopup(popupFlow); }
        value = await loginFlight;
      }
      // Verified access (including silent refresh/status) can resume an access-only pause.
      // Never enables a new/disabled library or clears data/owner/conflict pauses.
      if(value?.connected&&['KEEPIT_AUTH_GOOGLE','KEEPIT_AUTH_DRIVE_CONNECT','KEEPIT_AUTH_DRIVE_STATUS'].includes(message.type)){
        try{await globalThis.KeepitDriveAuto?.recoverAccess(message.type!=='KEEPIT_AUTH_DRIVE_STATUS');}catch{}
      }
      return { ok:true, ...value };
    } catch (error) { return { ok:false, error:error.authCode || 'authFailed', ...(error.authCode === 'authRedirect' ? { redirect:browser.identity.getRedirectURL() } : {}) }; }
  }
  globalThis.LHN_AUTH = Object.freeze({ handle, localIdentity, isIdentityCurrent, driveAccess, isDriveCurrent, forgetDrive });
})();
