// Document bytes stay in IndexedDB. Runtime messages carry lifecycle tokens, never Blobs.
(() => {
  'use strict';
  const NAME = 'keepit-documents', VERSION = 6, CHANNEL = 'keepit-documents-updated';
  const STORES = ['meta', 'files', 'notes', 'translations', 'ocr'], JOURNAL = 'lifecycle';
  const Outbox = globalThis.KeepitLocalOutbox;
  const track = (tx, store, value, deleted = false) => {
    const type = { meta:'document', notes:'document-note', ocr:'ocr' }[store];
    if (type) Outbox.mark(tx, type, value.id, { deleted, parentId:store === 'meta' ? null : value.documentId });
  };
  const LOCK = 'keepit-document-lifecycle:v1';
  let opening;
  const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null;
  const notify = documentId => changes?.postMessage({ documentId });
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(NAME, VERSION); let blocked = false;
      request.onupgradeneeded = () => {
        const freshOutbox = !request.result.objectStoreNames.contains(Outbox.STATE);
        Outbox.upgrade(request.result, request.transaction);
        for (const name of [...STORES, JOURNAL]) {
          if (request.result.objectStoreNames.contains(name)) continue;
          const store = request.result.createObjectStore(name, { keyPath:'id' });
          if (['notes', 'translations', 'ocr'].includes(name)) store.createIndex('document', 'documentId');
        }
        if (freshOutbox) {
          for (const [store, type] of [['meta','document'], ['notes','document-note'], ['ocr','ocr']]) Outbox.seed(request.transaction, store, type, store === 'meta' ? null : 'documentId');
          const r = request.transaction.objectStore(JOURNAL).openCursor();
          r.onsuccess = () => { const cursor = r.result; if (!cursor) return; if (cursor.value.state === 'purged') track(request.transaction, 'meta', cursor.value, true); cursor.continue(); };
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => { db.close(); opening = null; }; resolve(db);
      };
      request.onerror = () => { opening = null; reject(request.error); };
      request.onblocked = () => { blocked = true; opening = null; reject(new Error('documentsDatabaseBlocked')); };
    });
    return opening;
  }
  // Trash/recovery must not create an empty DB or upgrade an unused library.
  function openExisting() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(NAME); let absent = false;
      r.onupgradeneeded = event => { if (!event.oldVersion) { absent = true; r.transaction.abort(); } };
      r.onerror = () => absent ? resolve(null) : reject(r.error);
      r.onsuccess = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('meta')) { db.close(); resolve(null); }
        else { db.onversionchange = () => db.close(); resolve(db); }
      };
    });
  }
  function transaction(db, names, mode, action) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(mode === 'readwrite' ? Outbox.stores(names) : names, mode); let value = null, failure;
      const guard = callback => event => {
        try { callback(event); } catch (error) { failure = error; try { tx.abort(); } catch {} }
      };
      tx.oncomplete = () => resolve(value);
      tx.onerror = tx.onabort = () => reject(failure || tx.error || new Error('documentsStorageFailed'));
      guard(() => action(tx, result => { value = result; }, guard))();
    });
  }
  async function existing(names, mode, action) {
    const db = await openExisting(); if (!db) return null;
    try { return await transaction(db, names.filter(name => db.objectStoreNames.contains(name)), mode, action); }
    finally { db.close(); }
  }
  async function get(store, id) {
    return transaction(await open(), [store], 'readonly', (tx, done) => {
      const r = tx.objectStore(store).get(id); r.onsuccess = () => done(r.result || null);
    });
  }
  async function all(store, documentId) {
    return transaction(await open(), [store], 'readonly', (tx, done) => {
      const s = tx.objectStore(store), r = documentId ? s.index('document').getAll(documentId) : s.getAll();
      r.onsuccess = () => done(r.result);
    });
  }
  const withLock = action => {
    if (!globalThis.navigator?.locks?.request) throw new Error('documentsStorageFailed');
    return navigator.locks.request(LOCK, action);
  };
  // All direct writers (including a late OCR/thumbnail job in another tab) use the
  // same lock as the background saga, and fail closed while recovery is pending.
  async function write(names, action) {
    const lock = globalThis.navigator?.locks?.request ? withLock : action => action();
    return lock(async () => transaction(await open(), [...new Set([...names, JOURNAL])], 'readwrite', (tx, done, guard) => {
      const r = tx.objectStore(JOURNAL).getAll();
      r.onsuccess = guard(() => {
        if (r.result.some(record => record.phase === 'pending')) throw new Error('documentsStorageFailed');
        action(tx, done, guard);
      });
    }));
  }
  async function put(store, value) {
    if (!['notes', 'translations', 'ocr'].includes(store)) throw new Error('documentsStorageFailed');
    await write([store, 'meta'], (tx, done, guard) => {
      const r = tx.objectStore('meta').get(value.documentId);
      r.onsuccess = guard(() => {
        if (!r.result || r.result.deletedAt) throw new Error('documentsStorageFailed');
        track(tx, store, value); tx.objectStore(store).put(value);
      });
    });
    if (store !== 'translations') notify(value.documentId);
    // v3.5.797: an OCR result or a PDF note counts as a study day (header streak).
    if (store !== 'translations') { if (globalThis.KeepitStudyDays) globalThis.KeepitStudyDays.record(Date.now()).catch(() => {}); else globalThis.LHN_MESSAGING?.sendMessage({ type:'STUDY_DAYS_MARK' }).catch(() => {}); }
    return value;
  }
  async function patch(id, patchValue) {
    if ('deletedAt' in patchValue || 'id' in patchValue) throw new Error('documentsStorageFailed');
    const result = await write(['meta'], (tx, done, guard) => {
      const s = tx.objectStore('meta'), r = s.get(id);
      r.onsuccess = guard(() => { if (r.result && !r.result.deletedAt) { const next = { ...r.result, ...patchValue, id }; if (Object.keys(patchValue).some(key => !['thumbnail', 'thumbnailVersion'].includes(key))) track(tx, 'meta', next); s.put(next); done(true); } });
    });
    if (result) notify(id); return Boolean(result);
  }
  async function importFile(meta, blob) {
    await write(['meta', 'files'], (tx, done, guard) => {
      const r = tx.objectStore('meta').get(meta.id), history = tx.objectStore(JOURNAL).get(meta.id);
      history.onsuccess = guard(() => {
        if (r.result) throw new Error('documentsStorageFailed');
        track(tx, 'meta', meta); tx.objectStore('meta').add(meta); tx.objectStore('files').add({ id:meta.id, blob });
        if (history.result) tx.objectStore(JOURNAL).put({ id:meta.id, opId:crypto.randomUUID(), revision:history.result.revision + 1, action:'import', state:'active', phase:'done', updatedAt:Date.now() });
      });
    });
    notify(meta.id);
    try{return await globalThis.LHN_MESSAGING?.sendMessage({type:'KEEPIT_DRIVE_ATTACH',documentId:meta.id});}
    catch{return {ok:false,error:'driveAttachRetry'};}
  }
  async function fingerprint(blob) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join(''); }
  const forgetMigratedNote = id => write(['notes'], tx => { track(tx, 'notes', { id }, true); tx.objectStore('notes').delete(id); });
  const clearObsoleteTranslationCache = () => write(['translations'], tx => tx.objectStore('translations').clear());
  const allExisting = async () => await existing(['meta'], 'readonly', (tx, done) => { const r = tx.objectStore('meta').getAll(); r.onsuccess = () => done(r.result); }) || [];
  const records = async () => await existing(['meta', JOURNAL], 'readonly', (tx, done) => {
    if (!tx.objectStoreNames.contains(JOURNAL)) { done([]); return; }
    const r = tx.objectStore(JOURNAL).getAll(); r.onsuccess = () => done(r.result);
  }) || [];
  async function state(id) {
    return existing(['meta', JOURNAL], 'readonly', (tx, done) => {
      const r = tx.objectStore('meta').get(id); r.onsuccess = () => {
        const meta = r.result;
        if (meta) { done(meta.deletedAt ? 'trashed' : 'active'); return; }
        if (!tx.objectStoreNames.contains(JOURNAL)) return;
        const h = tx.objectStore(JOURNAL).get(id); h.onsuccess = () => done(h.result?.state || null);
      };
    });
  }
  // Internal methods below require the shared lock. Only the background coordinator
  // calls them; all user-facing lifecycle methods at the bottom are message clients.
  async function prepare(id, action, annotations, options = {}) {
    const found = (await allExisting()).find(meta => meta.id === id); if (!found) return null;
    const db = await open();
    return transaction(db, [...STORES, JOURNAL], 'readwrite', (tx, done, guard) => {
      const meta = tx.objectStore('meta'), history = tx.objectStore(JOURNAL), r = meta.get(id), h = history.get(id);
      h.onsuccess = guard(() => {
        const value = r.result; if (!value) return;
        if (action === 'purge' && (!(Number(value.deletedAt) > 0) || (options.expiredBefore != null && Number(value.deletedAt) > options.expiredBefore))) return;
        const record = { id, opId:crypto.randomUUID(), revision:(h.result?.revision || 0) + 1, action, phase:'pending', state:action === 'restore' ? 'active' : action === 'purge' ? 'purged' : 'trashed', deletedAt:action === 'restore' ? null : (Number(value.deletedAt) || Date.now()), updatedAt:Date.now(), wantUndo:action === 'purge' && options.snapshot === true };
        if (action !== 'purge') { track(tx, 'meta', value); meta.put({ ...value, deletedAt:record.deletedAt }); history.put(record); done(record); return; }
        record.annotations = annotations;
        record.bundle = { meta:value, file:null, notes:[], translations:[], ocr:[] };
        let pending = STORES.length - 1;
        const captured = () => {
          if (--pending) return;
          // Queue the journal and deletions only after every snapshot read succeeded.
          history.put(record); track(tx, 'meta', value, true); meta.delete(id); tx.objectStore('files').delete(id);
          for (const name of ['notes', 'translations', 'ocr']) for (const row of record.bundle[name]) { track(tx, name, row, true); tx.objectStore(name).delete(row.id); }
          done(record);
        };
        for (const name of STORES.filter(name => name !== 'meta')) {
          const s = tx.objectStore(name), q = name === 'files' ? s.get(id) : s.index('document').getAll(id);
          q.onsuccess = guard(() => { record.bundle[name === 'files' ? 'file' : name] = q.result || (name === 'files' ? null : []); captured(); });
        }
      });
    });
  }
  async function prepareUndo(token) {
    return transaction(await open(), [...STORES, JOURNAL], 'readwrite', (tx, done, guard) => {
      const history = tx.objectStore(JOURNAL), r = history.get(token?.documentId);
      r.onsuccess = guard(() => {
        const previous = r.result;
        if (!previous || previous.opId !== token.opId || previous.action !== 'purge' || previous.phase !== 'done' || !(previous.undoUntil > Date.now()) || !previous.bundle) return;
        const meta = tx.objectStore('meta'), check = meta.get(previous.id);
        check.onsuccess = guard(() => {
          if (check.result) return;
          const record = { ...previous, opId:crypto.randomUUID(), revision:previous.revision + 1, action:'undo', state:'trashed', phase:'pending', undoUntil:0, updatedAt:Date.now() };
          track(tx, 'meta', record.bundle.meta); meta.add(record.bundle.meta); if (record.bundle.file) tx.objectStore('files').add(record.bundle.file);
          for (const name of ['notes', 'translations', 'ocr']) for (const row of record.bundle[name]) { track(tx, name, row); tx.objectStore(name).add(row); }
          history.put(record); done(record);
        });
      });
    });
  }
  // Internal, already under the shared lifecycle lock. The first transaction
  // commits the accepted Documents plan AND the replay intent; annotation writes
  // then roll forward through the same coordinator/recovery path as local Trash.
  async function prepareIncoming(plan, current) {
    const equal=(a,b)=>globalThis.KeepitSyncPayload.canonical(a??null)===globalThis.KeepitSyncPayload.canonical(b??null);
    return transaction(await open(), [...STORES,JOURNAL], 'readwrite', (tx, done, guard) => {
      const history=tx.objectStore(JOURNAL),pending=history.getAll();
      pending.onsuccess=guard(()=>{
        current();if(pending.result.some(r=>r.phase==='pending'))throw new Error('incoming-recovery-pending');
        const previous=pending.result.find(r=>r.id===plan.id);let remaining=plan.documents.length;
        if(!remaining)throw new Error('incoming-lifecycle-plan');
        const commit=()=>{
          current();
          const record={id:plan.id,opId:crypto.randomUUID(),revision:(previous?.revision||0)+1,action:'incoming',phase:'pending',state:plan.state,
            deletedAt:plan.deletedAt,updatedAt:Date.now(),undoUntil:0,incoming:{scope:plan.scope,annotations:plan.annotations}};
          for(const row of plan.documents){
            Outbox.receive(tx,row.entry);
            if(row.entry.changed){const store=tx.objectStore(row.store);if(row.next===undefined)store.delete(row.id);else store.put(row.next);}
          }
          if(plan.file)tx.objectStore('files').put(plan.file);
          if(plan.state==='purged'){
            tx.objectStore('files').delete(plan.id);
            const r=tx.objectStore('translations').index('document').openCursor(plan.id);
            r.onsuccess=guard(()=>{if(r.result){r.result.delete();r.result.continue();}});
          }
          history.put(record);done(record);
        };
        for(const row of plan.documents){
          if(!['meta','notes','ocr'].includes(row.store)||row.entry.key[1]!==row.id||row.store==='meta'&&row.id!==plan.id||row.next&&row.store!=='meta'&&row.next.documentId!==plan.id)throw new Error('incoming-lifecycle-plan');
          const r=tx.objectStore(row.store).get(row.id);r.onsuccess=guard(()=>{if(!equal(r.result,row.before))throw new Error('incoming-stale-source');if(!--remaining)commit();});
        }
      });
    });
  }
  async function finish(record) {
    return transaction(await open(), [JOURNAL], 'readwrite', (tx, done, guard) => {
      const s = tx.objectStore(JOURNAL), r = s.get(record.id);
      r.onsuccess = guard(() => {
        if (r.result?.opId !== record.opId) throw new Error('documentsStorageFailed');
        const next = { ...r.result, phase:'done', updatedAt:Date.now(), undoUntil:record.action === 'purge' && record.wantUndo ? Date.now() + 6000 : 0 };
        if (!next.undoUntil) { delete next.bundle; delete next.annotations; delete next.incoming; }
        s.put(next); done(next);
      });
    });
  }
  async function activate(tokens) {
    const undoUntil = Date.now() + 6000, out = [];
    if (!tokens.length) return out;
    await transaction(await open(), [JOURNAL], 'readwrite', (tx, done, guard) => {
      const store = tx.objectStore(JOURNAL);
      for (const token of tokens) {
        const r = store.get(token.documentId);
        r.onsuccess = guard(() => {
          const record = r.result;
          if (record?.opId !== token.opId || record.phase !== 'done' || record.action !== 'purge' || !record.bundle) throw new Error('documentsStorageFailed');
          store.put({ ...record, undoUntil }); out.push({ ...token, undoUntil });
        });
      }
    });
    return out;
  }
  async function cleanup() {
    const expired = (await records()).filter(r => r.phase === 'done' && r.bundle && !(r.undoUntil > Date.now()));
    if (!expired.length) return;
    await transaction(await open(), [JOURNAL], 'readwrite', tx => {
      for (const record of expired) { delete record.bundle; delete record.annotations; tx.objectStore(JOURNAL).put(record); }
    });
  }
  async function request(action, id, options) {
    const result = await globalThis.LHN_MESSAGING?.sendMessage({ type:'KEEPIT_DOCUMENT_LIFECYCLE', action, id, options });
    if (!result?.ok) throw new Error('documentsStorageFailed'); return result.value;
  }
  globalThis.KeepitDocumentsStore = Object.freeze({ open, get, all, put, patch, importFile, fingerprint, changes, allExisting, forgetMigratedNote, clearObsoleteTranslationCache,
    softDelete:id => request('trash', id), restore:id => request('restore', id), purge:(id, options) => request('purge', id, options), purgeMany:(ids, options) => request('purgeBatch', ids, options), restoreSnapshot:token => request('undo', token?.documentId, token),
    lifecycle:Object.freeze({ withLock, records, state, prepare, prepareUndo, prepareIncoming, finish, activate, cleanup, notify }) });
})();
