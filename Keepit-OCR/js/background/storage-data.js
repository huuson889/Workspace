// Single owner for allowlisted storage.local learning writes. Intent -> source ->
// atomic catalog/outbox commit. No settings, cloud transport or remote ACK API.
(() => {
  'use strict';
  const DB = 'keepit-storage-data', INDEX = 'dictation:session-index:v1', LOCK = 'keepit-storage-data:v1';
  const FAVORITES = ['lhnFavorites', 'lhnFavoriteNotes', 'lhnFavoriteVideos'];
  const B = globalThis.KeepitLocalOutbox;
  const allowed = key => FAVORITES.includes(key) || key === INDEX || /^dictation:[A-Za-z0-9_-]{6,256}$/.test(key);
  const canonical = value => JSON.stringify(value === undefined ? null : value, function(key, item) {
    if (item && typeof item === 'object' && !Array.isArray(item)) return Object.fromEntries(Object.keys(item).sort().map(k => [k, item[k]]));
    return item;
  });
  const equal = (a, b) => a === undefined || b === undefined ? a === b : canonical(a) === canonical(b);
  const hash = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value))))].map(x => x.toString(16).padStart(2, '0')).join('');
  const readRequest = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  let opening, queue = Promise.resolve(), reconcileTimer, initialized = false;
  const dirtyKeys = new Set();
  function open() {
    return opening ||= new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1); let blocked = false;
      r.onupgradeneeded = () => {
        for (const name of ['intents', 'catalog', 'receipts', 'conflicts']) r.result.createObjectStore(name, { keyPath:'id' });
        B.upgrade(r.result, r.transaction);
      };
      r.onsuccess = () => { if (blocked) { r.result.close(); return; } r.result.onversionchange = () => { r.result.close(); opening = null; }; resolve(r.result); };
      r.onerror = () => { opening = null; reject(r.error); };
      r.onblocked = () => { blocked = true; opening = null; reject(new Error('Local learning database blocked')); };
    });
  }
  async function transaction(names, run) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(B.stores(names), 'readwrite');
      tx.oncomplete = resolve; tx.onabort = tx.onerror = () => reject(tx.error || new Error('Local learning journal failed'));
      try { run(tx); } catch (error) { tx.abort(); reject(error); }
    });
  }
  const rows = async store => readRequest((await open()).transaction(store).objectStore(store).getAll());
  const locked = run => {
    const next = queue.catch(() => {}).then(() => navigator.locks?.request ? navigator.locks.request(LOCK, run) : run());
    queue = next; return next;
  };
  function keyOf(key, value) {
    if (key === 'lhnFavoriteVideos') return typeof value?.videoId === 'string' && value.videoId ? 'video:' + value.videoId : typeof value?.url === 'string' && value.url ? 'url:' + value.url : null;
    if (key === INDEX) return typeof value?.sessionId === 'string' && value.sessionId ? value.sessionId : value?.sourceType && value?.sourceId ? `${value.sourceType}:${value.sourceId}` : null;
    return typeof value === 'string' && value ? value : null;
  }
  function listMap(key, value) {
    const list = key === INDEX ? value?.sessions : value;
    if (list !== undefined && !Array.isArray(list)) throw new Error('Invalid learning list');
    const map = new Map();
    for (const item of list || []) { const id = keyOf(key, item); if (id) map.set(id, item); }
    return map;
  }
  function merge(key, current, next, before, removeSessions) {
    if (FAVORITES.includes(key) || key === INDEX) {
      const prior = listMap(key, before), wanted = listMap(key, next), latest = listMap(key, current);
      for (const id of new Set([...prior.keys(), ...wanted.keys()])) {
        const old = prior.get(id), value = wanted.get(id);
        if (equal(old, value) || (key === INDEX && value === undefined && !removeSessions)) continue;
        if (!equal(latest.get(id), old) && !equal(latest.get(id), value)) throw new Error('conflict');
        if (value === undefined) latest.delete(id); else latest.set(id, value);
      }
      // Keep requested order while preserving unrelated entries saved by another tab.
      const order = [...wanted.keys(), ...latest.keys()], seen = new Set();
      let list = order.filter(id => latest.has(id) && !seen.has(id) && seen.add(id)).map(id => latest.get(id));
      if (key !== INDEX) return list;
      list = list.sort((a,b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)).slice(0,500);
      return { ...(current || {}), ...next, sessions:list };
    }
    if (!next || typeof next !== 'object' || Array.isArray(next)) throw new Error('Invalid lesson');
    const out = { ...(current || {}) };
    for (const field of new Set([...Object.keys(before || {}), ...Object.keys(next)])) {
      if (equal(before?.[field], next[field])) continue;
      if (!equal(current?.[field], before?.[field]) && !equal(current?.[field], next[field])) throw new Error('conflict');
      if (Object.hasOwn(next, field)) Object.defineProperty(out, field, { value:next[field], enumerable:true, writable:true, configurable:true }); else delete out[field];
    }
    return out;
  }
  async function project(key, value) {
    if (value === undefined) return [];
    if (FAVORITES.includes(key) || key === INDEX) {
      const type = key === INDEX ? 'study-session' : key === 'lhnFavoriteNotes' ? 'favorite-note' : key === 'lhnFavorites' ? 'favorite-page' : 'favorite-media';
      return Promise.all([...listMap(key, value)].map(async ([id, item]) => ({ type, id, hash:await hash(item), ...(key === INDEX && item.sourceType === 'web' && typeof item.url === 'string' ? { source:{ url:item.url } } : {}) })));
    }
    return [{ type:'study-lesson', id:key.slice(10), hash:await hash(value), ...(/^dictation:web-[0-9a-f]{1,8}$/.test(key) && typeof value?.url === 'string' ? { source:{ url:value.url } } : {}) }];
  }
  function difference(key, prior, next, allowRemoval) {
    const before = new Map((prior || []).map(row => [row.id, row])), after = new Map(next.map(row => [row.id, row])), changes = [];
    for (const row of next) if (before.get(row.id)?.hash !== row.hash) changes.push({ ...row, deleted:false });
    if (key !== INDEX || allowRemoval) for (const row of prior || []) if (!after.has(row.id)) changes.push({ ...row, deleted:true });
    return changes;
  }
  async function finish(intent) {
    await transaction(['intents', 'catalog', 'receipts'], tx => {
      for (const entry of intent.catalog) tx.objectStore('catalog').put(entry);
      if(intent.incoming)B.receive(tx,intent.incoming);
      else for (const row of intent.changes) B.mark(tx, row.type, row.id, { deleted:row.deleted, source:row.source });
      const receipts = tx.objectStore('receipts'), r = receipts.get('recent');
      r.onsuccess = () => receipts.put({ id:'recent', entries:[{ id:intent.requestId, hash:intent.requestHash }, ...(r.result?.entries || []).filter(row => row.id !== intent.requestId)].slice(0,256) });
      tx.objectStore('intents').delete('pending');
    });
  }
  async function apply(intent) {
    const keys = [...Object.keys(intent.set), ...intent.remove], current = await browser.storage.local.get(keys);
    // Never replay an old intent over an unrelated direct/newer write. Keep the
    // intended candidate in the conflicts store; caller gets conflict, not fabricated success.
    for (const key of keys) if (!equal(current[key], intent.beforeMissing.includes(key) ? undefined : intent.before[key]) && !equal(current[key], intent.set[key])) {
      await transaction(['intents','conflicts'], tx => { tx.objectStore('conflicts').put({ ...intent, id:intent.requestId, reason:'source-diverged' }); tx.objectStore('intents').delete('pending'); });
      throw new Error('conflict');
    }
    if(intent.incoming && keys.some(key=>!equal(current[key],intent.set[key])) && !globalThis.LHN_AUTH?.isIdentityCurrent(intent.context)) {
      await transaction(['intents','conflicts'],tx=>{tx.objectStore('conflicts').put({...intent,id:intent.requestId,reason:'incoming-stale-context'});tx.objectStore('intents').delete('pending');});
      throw new Error('incoming-stale-context');
    }
    if (Object.keys(intent.set).length) await browser.storage.local.set(intent.set);
    if (intent.remove.length) await browser.storage.local.remove(intent.remove);
    await finish(intent);
  }
  async function recoverPending() {
    const intent = (await rows('intents')).find(row => row.id === 'pending');
    if (intent) await apply(intent);
  }
  async function discover() {
    if (browser.storage.local.getKeys) return browser.storage.local.get((await browser.storage.local.getKeys()).filter(allowed));
    // Older browsers have no getKeys. Discard all non-learning values immediately.
    return Object.fromEntries(Object.entries(await browser.storage.local.get(null)).filter(([key]) => allowed(key)));
  }
  async function reconcile(keys = null) {
    const current = keys ? await browser.storage.local.get(keys) : await discover(), catalog = (await rows('catalog')).filter(row => !keys || keys.includes(row.id)), previous = new Map(catalog.map(row => [row.id,row]));
    const updates = [], changes = [];
    for (const key of new Set([...Object.keys(current), ...previous.keys()])) {
      const entities = await project(key, current[key]), prior = previous.get(key)?.entities || [];
      if (equal(entities, prior)) continue;
      updates.push({ id:key, entities }); changes.push(...difference(key, prior, entities, false));
    }
    if (!updates.length) return;
    await transaction(['catalog'], tx => {
      for (const row of updates) tx.objectStore('catalog').put(row);
      for (const row of changes) B.mark(tx, row.type, row.id, { deleted:row.deleted, source:row.source });
    });
  }
  async function write(message) {
    const values = message.action === 'set' ? message.values : {}, remove = message.action === 'remove' ? [].concat(message.keys || []) : [];
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Invalid local learning write');
    const keys = [...Object.keys(values), ...remove];
    if (!keys.length || keys.some(key => typeof key !== 'string' || !allowed(key)) || typeof message.requestId !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(message.requestId)) throw new Error('Invalid local learning write');
    if (Object.keys(message.before || {}).some(key => !Object.hasOwn(values, key) || !allowed(key))) throw new Error('Invalid local learning base');
    const requestHash = await hash({ action:message.action, values, remove, before:message.before || {}, removeSessions:message.removeSessions === true });
    const receipt = (await readRequest((await open()).transaction('receipts').objectStore('receipts').get('recent')))?.entries?.find(row => row.id === message.requestId);
    if (receipt) { if (receipt.hash !== requestHash) throw new Error('conflict'); return; }
    const current = await browser.storage.local.get(keys), set = {}, before = {}, beforeMissing = [], catalog = [], changes = [];
    for (const key of keys) {
      let value;
      try { value = Object.hasOwn(values, key) ? merge(key, current[key], values[key], message.before?.[key], message.removeSessions === true) : undefined; }
      catch (error) {
        if (error.message === 'conflict') await transaction(['conflicts'], tx => tx.objectStore('conflicts').put({ id:message.requestId, set:values, before:message.before || {}, reason:'stale-local-base' }));
        throw error;
      }
      if (equal(current[key], value)) continue;
      const oldEntities = await project(key, current[key]), entities = await project(key, value);
      if (current[key] === undefined) { before[key] = null; beforeMissing.push(key); } else before[key] = current[key];
      if (value !== undefined) set[key] = value;
      catalog.push({ id:key, entities }); changes.push(...difference(key, oldEntities, entities, remove.includes(key) || message.removeSessions === true));
    }
    const effectiveRemove = remove.filter(key => Object.hasOwn(before, key));
    const intent = { id:'pending', requestId:message.requestId, requestHash, set, remove:effectiveRemove, before, beforeMissing, catalog, changes };
    await transaction(['intents'], tx => tx.objectStore('intents').put(intent));
    await apply(intent);
  }
  async function incoming(input) {
    const {key,before,value,entry,context}=structuredClone(input);
    if(!allowed(key)||!Array.isArray(entry?.key)||!globalThis.LHN_AUTH?.isIdentityCurrent(context)||context.expiresAt<=Date.now())throw new Error('incoming-stale-context');
    const current=(await browser.storage.local.get(key))[key];if(!equal(current,before))throw new Error('incoming-stale-source');
    const oldEntities=await project(key,current),entities=await project(key,value),changes=difference(key,oldEntities,entities,true);
    if(changes.some(row=>row.type!==entry.key[0]||row.id!==entry.key[1]))throw new Error('incoming-list-diverged');
    const intent={id:'pending',requestId:crypto.randomUUID(),requestHash:await hash({key,entry}),set:value===undefined?{}:{[key]:value},remove:value===undefined?[key]:[],
      before:{[key]:current===undefined?null:current},beforeMissing:current===undefined?[key]:[],catalog:[{id:key,entities}],changes:[],incoming:entry,context};
    await transaction(['intents'],tx=>tx.objectStore('intents').put(intent));await apply(intent);
  }
  async function prepareAccess(full = false) {
    await recoverPending();
    const keys = [...dirtyKeys]; dirtyKeys.clear();
    try { if (!initialized || full) await reconcile(); else if (keys.length) await reconcile(keys); initialized = true; }
    catch (error) { for (const key of keys) dirtyKeys.add(key); throw error; }
  }
  const recover = (full = true) => locked(() => prepareAccess(full));
  async function handle(message, sender) {
    let permitted = false;
    try {
      const url = new URL(sender?.url), own = new URL(browser.runtime.getURL('pages/dashboard.html'));
      permitted = sender?.id === browser.runtime.id && !url.username && !url.password && ((url.protocol === own.protocol && url.host === own.host && url.pathname === own.pathname) || (Number.isInteger(sender?.tab?.id) && (sender.frameId ?? 0) === 0 && ['https:', 'http:'].includes(url.protocol)));
    } catch {}
    if (!permitted) return { ok:false };
    try {
      const value = await locked(async () => {
        await prepareAccess();
        if (message.action === 'recover') return true;
        if (message.action === 'get') {
          const keys = [].concat(message.keys || []); if (!keys.length || keys.some(key => typeof key !== 'string' || !allowed(key))) throw new Error('Invalid local learning read');
          return browser.storage.local.get(keys);
        }
        if (!['set', 'remove'].includes(message.action)) throw new Error('Invalid local learning action');
        await write(message); return true;
      });
      return { ok:true, value };
    } catch (error) { return { ok:false, error:error.message === 'conflict' ? 'conflict' : 'storage' }; }
  }
  globalThis.LHN_STORAGE_DATA = Object.freeze({ handle, recover, withSync:run => locked(async () => { await prepareAccess(true); return run(await open(), incoming); }), set:async (values, before) => { const result = await handle({ action:'set', values, before, requestId:crypto.randomUUID() }, { id:browser.runtime.id, url:browser.runtime.getURL('pages/dashboard.html') }); if (!result.ok) throw new Error('Could not save local learning data'); } });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.keys(changes).some(allowed)) return;
    for (const key of Object.keys(changes).filter(allowed)) dirtyKeys.add(key);
    clearTimeout(reconcileTimer); reconcileTimer = setTimeout(() => { void recover(false).catch(() => {}); }, 80);
  });
  void recover().catch(() => {});
})();
