(() => {
  const CONFIG = globalThis.LHN_CONFIG;
  const Outbox = globalThis.KeepitLocalOutbox;
  const KEY = CONFIG.STORAGE_KEYS.ANNOTATIONS;
  const DB_NAME = CONFIG.DATABASE.NAME;
  const DB_VERSION = CONFIG.DATABASE.VERSION;
  const STORE_NAME = CONFIG.DATABASE.ANNOTATIONS_STORE;
  const MIGRATION_KEY = CONFIG.DATABASE.LEGACY_MIGRATION_KEY;
  /* Soft delete: a record with deletedAt goes to the dashboard Trash for 30 days.
     Every read path below hides trashed records; the Trash route reads them on purpose. */
  const TRASH_RETAIN_DAYS = 30, TRASH_DAY = 86400000;
  const isTrashed = item => Number(item?.deletedAt) > 0 || Boolean(item?._keepitDocumentTrash);
  const cleanInput = item => { const { _keepitDocumentTrash, ...rest } = item || {}; return rest; };
  let dbPromise, readyPromise;
  const writeTransaction = db => db.transaction(Outbox.stores(STORE_NAME), 'readwrite');
  const markRow = (store, item, deleted = false) => Outbox.mark(store.transaction, 'annotation', item.id, { deleted, parentId:item.documentAnchor?.documentId });
  const saveRow = (store, item, method = 'put') => { markRow(store, item); return store[method](item); };
  const deleteRow = (store, id) => { Outbox.mark(store.transaction, 'annotation', id, { deleted:true }); return store.delete(id); };

  const requestResult = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const transactionDone = tx => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed')); });
  function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION); let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result, tx = request.transaction;
      Outbox.upgrade(db, tx);
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("url", "url", { unique: false });
        store.createIndex("createdAt", "createdAt", { unique: false });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
      }
      Outbox.seed(tx, STORE_NAME, 'annotation', item => item.documentAnchor?.documentId);
    };
    request.onsuccess = () => {
      if (blocked) { request.result.close(); return; }
      request.result.onversionchange = () => { request.result.close(); dbPromise = readyPromise = null; };
      resolve(request.result);
    };
    request.onerror = () => { dbPromise = null; reject(request.error); };
    request.onblocked = () => { blocked = true; dbPromise = null; reject(new Error("Close other Keepit windows to finish the database upgrade.")); };
  });
  return dbPromise;
}
async function ensureDatabaseReady() {
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    const db = await openDatabase();
    const state = await browser.storage.local.get([KEY, MIGRATION_KEY]);
    if (state[MIGRATION_KEY]) { if (Array.isArray(state[KEY])) await browser.storage.local.remove(KEY); return db; }
    const legacy = Array.isArray(state[KEY]) ? state[KEY] : [];
    for (let offset = 0; offset < legacy.length; offset += CONFIG.LIMITS.DATABASE_BATCH_SIZE) {
      const tx = writeTransaction(db), store = tx.objectStore(STORE_NAME);
      for (const item of legacy.slice(offset, offset + CONFIG.LIMITS.DATABASE_BATCH_SIZE)) {
        if (!item || typeof item !== "object") continue;
        const migrated = { ...item, id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID() };
        saveRow(store, migrated);
      }
      await transactionDone(tx);
      if (offset && offset % (CONFIG.LIMITS.DATABASE_BATCH_SIZE * 10) === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
    await browser.storage.local.set({ [MIGRATION_KEY]: true });
    if (Array.isArray(state[KEY])) await browser.storage.local.remove(KEY);
    return db;
  })().catch(error => { readyPromise = null; throw error; });
  return readyPromise;
}
async function readAllRaw() {
  const db = await ensureDatabaseReady();
  return requestResult(db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll());
}
async function getAll() {
  const items = await readAllRaw();
  return items.filter(item => !isTrashed(item));
}
async function getBatch({ after = null, limit = 500, url = null } = {}) {
  const db = await ensureDatabaseReady();
  const size = Math.max(1, Math.min(1000, Number(limit) || 500));
  const tx = db.transaction(STORE_NAME, "readonly"), store = tx.objectStore(STORE_NAME);
  const hasUrl = typeof url === "string" && !!url;
  const source = hasUrl ? store.index("url") : store;
  const range = hasUrl ? IDBKeyRange.only(url) : after !== null ? IDBKeyRange.lowerBound(String(after), true) : undefined;
  return new Promise((resolve, reject) => {
    const items = [];
    const request = source.openCursor(range);
    request.onerror = () => reject(request.error || new Error("Could not read annotation batch"));
    request.onsuccess = event => {
      const cursor = event.target.result;
      if (!cursor) { resolve({ items, nextAfter: items.at(-1)?.id || after, done: true }); return; }
      const id = String(cursor.primaryKey);
      if (hasUrl && after !== null && id <= String(after)) { cursor.continue(); return; }
      if (isTrashed(cursor.value)) { cursor.continue(); return; }
      items.push(cursor.value);
      if (items.length >= size) { resolve({ items, nextAfter: id, done: false }); return; }
      cursor.continue();
    };
  });
}
async function getPage(url) {
  if (typeof url !== "string" || !url) return [];
  const db = await ensureDatabaseReady();
  const items = await requestResult(db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).index("url").getAll(url));
  return items.filter(item => !isTrashed(item)).sort((a, b) => (Number(a.pageOrder) || Number(a.createdAt) || 0) - (Number(b.pageOrder) || Number(b.createdAt) || 0));
}
async function readOneRaw(id) {
  if (typeof id !== "string" || !id) return null;
  const db = await ensureDatabaseReady();
  return requestResult(db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id));
}
async function getOne(id) { const item = await readOneRaw(id); return item?._keepitDocumentTrash ? null : item; }
function notifyAnnotationsChanged(change = null, origin = null) {
  LHN_MESSAGING.sendMessage({ type: "ANNOTATIONS_CHANGED", change: change ? { ...change, origin } : null }).catch(() => {});
}
async function addOne(item) {
  const db = await ensureDatabaseReady(), now = Date.now();
  const saved = { ...cleanInput(item), id: crypto.randomUUID(), createdAt: now, updatedAt: now };
  const tx = writeTransaction(db); saveRow(tx.objectStore(STORE_NAME), saved, 'add'); await transactionDone(tx); return saved;
}
async function updateOne(item) {
  if (!item || typeof item.id !== "string") throw new Error("Invalid annotation");
  const db = await ensureDatabaseReady();
  return new Promise((resolve, reject) => {
    const tx = writeTransaction(db), store = tx.objectStore(STORE_NAME);
    let updated = null;
    const request = store.get(item.id);
    request.onsuccess = () => { if (!request.result) return; updated = { ...request.result, ...cleanInput(item), updatedAt: Date.now() }; saveRow(store, updated); };
    tx.oncomplete = () => updated ? resolve(updated) : reject(new Error("Annotation not found"));
    tx.onabort = tx.onerror = () => reject(tx.error || request.error || new Error("Could not update annotation"));
  });
}
async function updateReview(id, review) {
  const db = await ensureDatabaseReady();
  return new Promise((resolve, reject) => {
    const tx = writeTransaction(db), store = tx.objectStore(STORE_NAME);
    let updated = null;
    const request = store.get(id);
    request.onsuccess = () => { if (request.result) { updated = { ...request.result, review, updatedAt:Date.now() }; saveRow(store, updated); } };
    tx.oncomplete = () => resolve(updated);
    tx.onabort = tx.onerror = () => reject(tx.error || request.error || new Error("Could not save review"));
  });
}
async function resetReviews(ids) {
  if (!ids.size) return 0;
  const db = await ensureDatabaseReady();
  return new Promise((resolve, reject) => {
    const tx = writeTransaction(db), store = tx.objectStore(STORE_NAME);
    let resetCount = 0;
    const updatedAt = Date.now();
    tx.oncomplete = () => resolve(resetCount);
    tx.onabort = tx.onerror = () => reject(tx.error || new Error("Could not reset study progress"));
    for (const id of ids) {
      const request = store.get(id);
      request.onsuccess = () => { const item = request.result; if (item?.review) { delete item.review; item.updatedAt = updatedAt; saveRow(store, item); resetCount++; } };
    }
  });
}
async function deleteOne(id) {
  const db = await ensureDatabaseReady(), tx = writeTransaction(db);
  deleteRow(tx.objectStore(STORE_NAME), id); await transactionDone(tx); return { deleted: true };
}
async function deletePage(url) {
  if (typeof url !== "string" || !url) return { deletedCount: 0 };
  const db = await ensureDatabaseReady();
  return new Promise((resolve, reject) => {
    const tx = writeTransaction(db), index = tx.objectStore(STORE_NAME).index("url"); let deletedCount = 0;
    index.openCursor(IDBKeyRange.only(url)).onsuccess = event => {
      const cursor = event.target.result;
      if (!cursor) return;
      deletedCount++;
      markRow(cursor.source.objectStore, cursor.value, true); cursor.delete(); cursor.continue();
    };
    tx.oncomplete = () => resolve({ deletedCount });
    tx.onabort = tx.onerror = () => reject(tx.error || new Error("Could not delete page annotations"));
  });
}
/* ---- Trash (soft delete) ---- */
async function softDelete(id) {
  if (typeof id !== "string" || !id) return { deleted: false };
  const db = await ensureDatabaseReady();
  return new Promise((resolve, reject) => {
    const tx = writeTransaction(db), store = tx.objectStore(STORE_NAME);
    let found = false;
    const now = Date.now(), request = store.get(id);
    request.onsuccess = () => {
      const item = request.result;
      if (!item) return;
      found = true;
      saveRow(store, { ...item, deletedAt: now, updatedAt: now });
    };
    tx.oncomplete = () => resolve({ deleted: found });
    tx.onabort = tx.onerror = () => reject(tx.error || request.error || new Error("Could not move annotation to trash"));
  });
}
async function softDeletePage(url) {
  if (typeof url !== "string" || !url) return { deletedCount: 0 };
  const db = await ensureDatabaseReady();
  return new Promise((resolve, reject) => {
    const tx = writeTransaction(db), index = tx.objectStore(STORE_NAME).index("url");
    const now = Date.now();
    let deletedCount = 0;
    index.openCursor(IDBKeyRange.only(url)).onsuccess = event => {
      const cursor = event.target.result;
      if (!cursor) return;
      if (!isTrashed(cursor.value)) { markRow(cursor.source.objectStore, cursor.value); cursor.update({ ...cursor.value, deletedAt: now, updatedAt: now }); deletedCount++; }
      cursor.continue();
    };
    tx.oncomplete = () => resolve({ deletedCount });
    tx.onabort = tx.onerror = () => reject(tx.error || new Error("Could not move page annotations to trash"));
  });
}
async function listTrashed() {
  const items = await readAllRaw();
  return items.filter(item => isTrashed(item) && !item._keepitDocumentTrash).sort((a, b) => Number(b.deletedAt) - Number(a.deletedAt));
}
async function restoreMany(ids) {
  const wanted = new Set((Array.isArray(ids) ? ids : []).filter(id => typeof id === "string" && id));
  if (!wanted.size) return [];
  const db = await ensureDatabaseReady();
  const restored = await new Promise((resolve, reject) => {
    const tx = writeTransaction(db), store = tx.objectStore(STORE_NAME), out = [];
    const now = Date.now();
    for (const id of wanted) {
      const request = store.get(id);
      request.onsuccess = () => {
        const item = request.result;
        if (!item) return;
        const revived = { ...item, deletedAt: null, updatedAt: now };
        delete revived.deletedAt;
        saveRow(store, revived);
        out.push(revived);
      };
    }
    tx.oncomplete = () => resolve(out);
    tx.onabort = tx.onerror = () => reject(tx.error || new Error("Could not restore annotations"));
  });
  return restored;
}
async function purgeMany(ids) {
  let purged = 0;
  for (const id of Array.isArray(ids) ? ids : []) {
    if (typeof id !== "string" || !id) continue;
    try { await deleteOne(id); purged++; } catch { /* keep going */ }
  }
  return purged;
}
/* Undoing a permanent delete writes the exact records back (same ids, so favourites,
   study progress and document anchors survive). */
async function putMany(items) {
  const list = (Array.isArray(items) ? items : []).filter(item => item && typeof item.id === "string" && item.id);
  if (!list.length) return 0;
  const db = await ensureDatabaseReady();
  const written = await new Promise((resolve, reject) => {
    const tx = writeTransaction(db), store = tx.objectStore(STORE_NAME);
    let count = 0;
    for (const item of list) { saveRow(store, cleanInput(item)); count++; }
    tx.oncomplete = () => resolve(count);
    tx.onabort = tx.onerror = () => reject(tx.error || new Error("Could not restore annotations"));
  });
  return written;
}
async function purgeExpiredTrashed() {
  const items = await readAllRaw();
  const now = Date.now();
  const dead = items.filter(item => !item._keepitDocumentTrash && isTrashed(item) && Number(item.deletedAt) + TRASH_RETAIN_DAYS * TRASH_DAY <= now);
  let purged = 0;
  for (const item of dead) { try { await deleteOne(item.id); purged++; } catch { /* keep going */ } }
  return purged;
}
async function syncPageOrder(url, ids) {
  if (typeof url !== "string" || !Array.isArray(ids)) return { updated: 0 };
  const orderById = new Map(ids.filter(id => typeof id === "string").map((id, index) => [id, index]));
  if (!orderById.size) return { updated: 0 };
  const updatedAt = Date.now();
  const db = await ensureDatabaseReady();
  return new Promise((resolve, reject) => {
    const tx = writeTransaction(db), index = tx.objectStore(STORE_NAME).index("url"); let updated = 0;
    index.openCursor(IDBKeyRange.only(url)).onsuccess = event => {
      const cursor = event.target.result;
      if (!cursor) return;
      const pageOrder = orderById.get(cursor.value.id);
      if (pageOrder !== undefined && cursor.value.pageOrder !== pageOrder) { markRow(cursor.source.objectStore, cursor.value); cursor.update({ ...cursor.value, pageOrder, updatedAt }); updated++; }
      cursor.continue();
    };
    tx.oncomplete = () => resolve({ updated });
    tx.onabort = tx.onerror = () => reject(tx.error || new Error("Could not save page order"));
  });
}
  async function importItems(items, origin = null) {
    if (!Array.isArray(items)) throw new Error('Invalid import file');
    const db = await ensureDatabaseReady(); let imported = 0;
    for (let offset = 0; offset < items.length; offset += CONFIG.LIMITS.DATABASE_BATCH_SIZE) {
      const end = Math.min(items.length, offset + CONFIG.LIMITS.DATABASE_BATCH_SIZE), batch = [];
      for (let index = offset; index < end; index++) { const item = items[index]; if (item && typeof item.quote === 'string' && typeof item.url === 'string') batch.push(item); }
      if (!batch.length) continue;
      const tx = writeTransaction(db), store = tx.objectStore(STORE_NAME), known = new Set();
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve; tx.onabort = tx.onerror = () => reject(tx.error || new Error('Import transaction failed'));
        batch.forEach(source => {
          let id = typeof source.id === 'string' && source.id ? source.id : crypto.randomUUID();
          while (known.has(id)) id = crypto.randomUUID(); known.add(id);
          const existing = store.get(id);
          existing.onsuccess = () => { if (existing.result) id = crypto.randomUUID(); saveRow(store, { ...cleanInput(source), id, importedAt: Date.now() }); imported++; };
        });
      });
    }
    if (imported) notifyAnnotationsChanged({ type: 'refresh' }, origin);
    return { imported };
  }
  // Only the background coordinator uses these raw helpers, while holding the shared
  // document/annotation lock. Replays are idempotent across worker termination.
  const documentIdOf = item => item?.documentAnchor?.documentId;
  async function documentRows(id) { return (await readAllRaw()).filter(item => documentIdOf(item) === id); }
  async function applyDocument(record) {
    const db = await ensureDatabaseReady();
    return new Promise((resolve, reject) => {
      const tx = writeTransaction(db), store = tx.objectStore(STORE_NAME); let failure;
      const guard = fn => () => { try { fn(); } catch (error) { failure = error; try { tx.abort(); } catch {} } };
      tx.oncomplete = resolve;
      tx.onabort = tx.onerror = () => reject(failure || tx.error || new Error('documentsStorageFailed'));
      if(record.action==='incoming'&&record.incoming){
        const equal=(a,b)=>globalThis.KeepitSyncPayload.canonical(a??null)===globalThis.KeepitSyncPayload.canonical(b??null);
        for(const row of record.incoming.annotations){
          const id=row.entry.key[1];
          if(row.entry.key[0]!=='annotation'||row.next&&documentIdOf(row.next)!==record.id||row.before&&documentIdOf(row.before)!==record.id){tx.abort();return;}
          const r=store.get(id),checkpoint=tx.objectStore(Outbox.STATE).get(['$incoming','annotation',id]);
          checkpoint.onsuccess=guard(()=>{
            const expected={...row.entry.checkpoint,key:['$incoming','annotation',id]};
            if(equal(r.result,row.next)&&equal(checkpoint.result,expected))return;
            if(!equal(r.result,row.before))throw new Error('incoming-stale-annotations');
            Outbox.receive(tx,row.entry);
            if(row.entry.changed){if(row.next===undefined)store.delete(id);else store.put(row.next);}
          });
        }
        return;
      }
      if (record.action === 'undo') {
        for (const item of record.annotations || []) {
          if (documentIdOf(item) !== record.id) { tx.abort(); return; }
          const r = store.get(item.id);
          r.onsuccess = guard(() => {
            if (!r.result) saveRow(store, item, 'add');
            else if (JSON.stringify(r.result) !== JSON.stringify(item)) throw new Error('documentsStorageFailed');
          });
        }
        return;
      }
      const r = store.openCursor();
      r.onsuccess = guard(() => {
        const cursor = r.result; if (!cursor) return;
        const item = cursor.value;
        if (documentIdOf(item) === record.id) {
          if (record.action === 'purge') { markRow(store, item, true); cursor.delete(); }
          else if (record.action === 'trash' && item._keepitDocumentTrash !== record.id) { markRow(store, item); cursor.update({ ...item, _keepitDocumentTrash:record.id }); }
          else if (record.action === 'restore' && item._keepitDocumentTrash) { delete item._keepitDocumentTrash; markRow(store, item); cursor.update(item); }
        }
        cursor.continue();
      });
    });
  }
  async function guardDocumentWrite(name, args) {
    let items = [];
    if (name === 'addOne') items = [args[0]];
    else if (name === 'updateOne') {
      const old = await readOneRaw(args[0]?.id);
      if (old && documentIdOf({ ...old, ...args[0] }) !== documentIdOf(old)) throw new Error('documentsStorageFailed');
      items = [old, args[0]];
    } else if (name === 'putMany' || name === 'importItems') {
      items = Array.isArray(args[0]) ? args[0] : [];
      // putMany is the ordinary notes Undo path; it must not overwrite an owned row.
      if (name === 'putMany') {
        const previous = await Promise.all(items.map(item => readOneRaw(item?.id)));
        if (items.some((item, index) => previous[index] && documentIdOf(item) !== documentIdOf(previous[index]))) throw new Error('documentsStorageFailed');
        items = [...items, ...previous];
      }
    } else if (['updateReview', 'deleteOne', 'softDelete'].includes(name)) items = [await readOneRaw(args[0])];
    else if (['restoreMany', 'purgeMany', 'resetReviews'].includes(name)) items = await Promise.all([...(args[0] || [])].map(readOneRaw));
    else if (['deletePage', 'softDeletePage', 'syncPageOrder'].includes(name)) items = (await readAllRaw()).filter(item => item.url === args[0]);
    else if (name === 'purgeExpiredTrashed') items = (await readAllRaw()).filter(item => !item._keepitDocumentTrash && Number(item.deletedAt) > 0 && Number(item.deletedAt) + TRASH_RETAIN_DAYS * TRASH_DAY <= Date.now());
    for (const id of new Set(items.map(documentIdOf).filter(Boolean))) {
      const state = await globalThis.KeepitDocumentsStore.lifecycle.state(id);
      if (state === 'trashed' || state === 'purged') throw new Error('documentsStorageFailed');
    }
  }
  const methods = { getAll, getBatch, getPage, getOne, addOne, updateOne, updateReview, resetReviews, deleteOne, deletePage, syncPageOrder, importItems, softDelete, softDeletePage, listTrashed, restoreMany, purgeMany, purgeExpiredTrashed, putMany };
  const exposed = { notifyAnnotationsChanged, TRASH_RETAIN_DAYS, _documents:Object.freeze({ rows:documentRows, apply:applyDocument, guard:guardDocumentWrite }) };
  for (const [name, method] of Object.entries(methods)) exposed[name] = (...args) => {
    if (!globalThis.LHN_DOCUMENT_LIFECYCLE) return Promise.reject(new Error('documentsStorageFailed'));
    return LHN_DOCUMENT_LIFECYCLE.withAnnotations(() => method(...args), name, args);
  };
  globalThis.LHN_ANNOTATIONS = Object.freeze(exposed);
})();
