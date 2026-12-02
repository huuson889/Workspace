// Local dirty index, exact-revision ACK and trusted incoming-source CAS. No transport.
// The source write and its marker MUST share this IndexedDB transaction.
(() => {
  'use strict';
  const STATE = 'keepit-sync-state', OUTBOX = 'keepit-sync-outbox';
  const scopes = new WeakMap();
  function upgrade(db, tx) {
    for (const name of [STATE, OUTBOX]) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath:'key' });
    const r = tx.objectStore(STATE).get(['$', 'replica']);
    r.onsuccess = () => { if (!r.result) tx.objectStore(STATE).put({ key:['$', 'replica'], replicaId:crypto.randomUUID(), schema:1, accountId:null }); };
  }
  function stores(names) { return [...new Set([...(Array.isArray(names) ? names : [names]), STATE, OUTBOX])]; }
  function mark(tx, entityType, entityId, { deleted = false, parentId = null, source = null } = {}) {
    if (typeof entityId !== 'string' || !entityId) throw new Error('Invalid local outbox identity');
    let scope = scopes.get(tx);
    if (!scope) {
      scope = { rows:new Map(), replica:null }; scopes.set(tx, scope);
      tx.addEventListener('complete', () => {
        try {
          if (globalThis.KeepitDriveAuto) void KeepitDriveAuto.dirty().catch(() => {});
          else void globalThis.browser?.runtime?.sendMessage({type:'KEEPIT_DRIVE_DIRTY'})?.catch(() => {});
        } catch { /* Scheduling never changes the committed local write. */ }
      }, {once:true});
      const identity = tx.objectStore(STATE).get(['$', 'replica']);
      identity.onsuccess = () => { if (!identity.result?.replicaId) { tx.abort(); return; } scope.replica = identity.result.replicaId; };
    }
    const key = [entityType, entityId], token = JSON.stringify(key);
    let entry = scope.rows.get(token);
    const apply = row => {
      const revision = (entry.state?.revision || 0) + 1;
      if (!Number.isSafeInteger(revision)) { tx.abort(); return; }
      const opId = crypto.randomUUID();
      const state = { key, schema:1, replicaId:scope.replica, accountId:null, entityType, entityId, parentId:row.deleted && row.parentId === null ? (entry.state?.parentId || null) : row.parentId,
        revision, opId, previousOpId:entry.state?.opId || null, deleted:row.deleted,
        lastDeletedRevision:row.deleted ? revision : (entry.state?.lastDeletedRevision || null) };
      if (row.source || entry.state?.source) state.source = row.source || entry.state.source;
      const pending = { ...state, baseRevision:entry.pending?.baseRevision ?? (entry.state?.revision || 0), operation:row.deleted ? 'delete' : 'upsert', updatedAt:Date.now() };
      tx.objectStore(STATE).put(state); tx.objectStore(OUTBOX).put(pending);
      entry.state = state; entry.pending = pending;
    };
    if (!entry) {
      entry = { ready:false, queue:[], state:null, pending:null }; scope.rows.set(token, entry);
      const state = tx.objectStore(STATE).get(key), pending = tx.objectStore(OUTBOX).get(key);
      pending.onsuccess = () => {
        entry.state = state.result; entry.pending = pending.result; entry.ready = true;
        for (const row of entry.queue) apply(row);
        entry.queue.length = 0;
      };
    }
    const row = { deleted:Boolean(deleted), parentId:typeof parentId === 'string' ? parentId : null, source:source && typeof source.url === 'string' ? { url:source.url } : null };
    if (entry.ready) apply(row); else entry.queue.push(row);
  }
  function seed(tx, storeName, entityType, parent = null) {
    const r = tx.objectStore(storeName).openCursor();
    r.onsuccess = () => {
      const cursor = r.result; if (!cursor) return;
      mark(tx, entityType, cursor.value.id, { parentId:typeof parent === 'function' ? parent(cursor.value) : parent ? cursor.value[parent] : null }); cursor.continue();
    };
  }
  // Freeze the offered hash before exposing a snapshot; completion clears only
  // that exact offer/revision. Source rows, tombstones and later edits are retained.
  function settle(tx, expected, checkpoint, completing) {
    return new Promise((resolve, reject) => {
      const same = row => row?.replicaId === expected.replicaId && row?.revision === expected.revision && row?.opId === expected.opId;
      const scoped = row => same(row) && row.payloadHash === checkpoint.payloadHash && row.datasetId === checkpoint.datasetId && row.datasetEpoch === checkpoint.datasetEpoch && row.accountId === checkpoint.accountId;
      const key = [expected.entityType, expected.entityId], ackKey = ['$ack', ...key], offerKey = ['$offer', ...key];
      const states = tx.objectStore(STATE), outbox = tx.objectStore(OUTBOX);
      const state = states.get(key), pending = outbox.get(key), offer = states.get(offerKey), previous = states.get(ackKey);
      previous.onsuccess = () => {
        try {
          if (!same(state.result) || !same(pending.result)) { resolve(completing && scoped(previous.result) ? 'already-acknowledged' : 'stale'); return; }
          if (same(offer.result) && !scoped(offer.result)) { resolve('source-changed'); return; }
          if (completing && !scoped(offer.result)) { resolve('not-offered'); return; }
          if (!completing && scoped(offer.result)) { resolve('offered'); return; }
          const row = { key:completing ? ackKey : offerKey, replicaId:expected.replicaId, revision:expected.revision, opId:expected.opId,
            payloadHash:checkpoint.payloadHash, accountId:checkpoint.accountId, datasetId:checkpoint.datasetId, datasetEpoch:checkpoint.datasetEpoch };
          states.put(row);
          if (completing) outbox.delete(key);
          resolve(completing ? 'acknowledged' : 'offered');
        } catch (error) { tx.abort(); reject(error); }
      };
    });
  }
  // Trusted incoming-source commit only. The caller includes the source stores
  // in this SAME transaction and compares the raw source before writing.
  function receive(tx, entry) {
    const states=tx.objectStore(STATE), key=entry.key;
    const r=states.get(key), identity=states.get(['$','replica']);
    identity.onsuccess=()=>{
      try {
        const canonical=value=>JSON.stringify(value===undefined?null:value,function(k,v){return v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(n=>[n,v[n]])):v;});
        if(canonical(r.result)!==canonical(entry.expectedState)||!identity.result?.replicaId||identity.result.accountId!==null)throw new Error('incoming-stale-source');
        if(entry.changed){
          const revision=(r.result?.revision||0)+1;if(!Number.isSafeInteger(revision))throw new Error('incoming-revision-limit');
          const state={key,schema:1,replicaId:identity.result.replicaId,accountId:null,entityType:key[0],entityId:key[1],parentId:entry.checkpoint.record.parentId,
            revision,opId:crypto.randomUUID(),previousOpId:r.result?.opId||null,deleted:entry.checkpoint.record.operation==='delete',lastDeletedRevision:entry.checkpoint.record.operation==='delete'?revision:r.result?.lastDeletedRevision||null};
          if(entry.source)state.source=entry.source;
          states.put(state);tx.objectStore(OUTBOX).delete(key);
        }
        states.put({...entry.checkpoint,key:['$incoming',...key]});
      }catch{try{tx.abort();}catch{}}
    };
  }
  const offer = (tx, expected, checkpoint) => settle(tx, expected, checkpoint, false);
  const acknowledge = (tx, expected, checkpoint) => settle(tx, expected, checkpoint, true);
  globalThis.KeepitLocalOutbox = Object.freeze({ STATE, OUTBOX, upgrade, stores, mark, seed, offer, acknowledge, receive });
})();
