// Internal, offline batch preparation + simulated/trusted completion boundary.
// No runtime route, scheduler, remote apply, OAuth or network transport.
(() => {
  'use strict';
  const P = globalThis.KeepitSyncPayload, B = globalThis.KeepitLocalOutbox;
  const DOCUMENT_LOCK = 'keepit-document-lifecycle:v1', batches = new Map();
  const descriptors = [
    { name:'annotations', db:'local-highlight-notes', stores:['annotations'], types:{ annotation:'annotations' } },
    { name:'documents', db:'keepit-documents', stores:['meta','files','notes','ocr','lifecycle'], types:{ document:'meta', 'document-note':'notes', ocr:'ocr' } },
    { name:'learning', db:'keepit-storage-data', stores:['intents'], types:{} }
  ];
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  const same = (a,b) => a?.replicaId === b?.replicaId && a?.revision === b?.revision && a?.opId === b?.opId;
  const scopeFields = context => ({ accountId:context.accountId, installationId:context.installationId, datasetId:context.datasetId, datasetEpoch:context.datasetEpoch });
  const alive = context => { if (!globalThis.LHN_AUTH?.isIdentityCurrent(context) || context.expiresAt <= Date.now()) fail('batch-stale-context'); };
  const request = r => new Promise((resolve,reject) => { r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error); });
  function existing(name) {
    return new Promise((resolve,reject) => {
      const r=indexedDB.open(name); let absent=false,blocked=false;
      r.onupgradeneeded=e=>{ if(!e.oldVersion){absent=true;r.transaction.abort();} };
      r.onerror=()=>absent?resolve(null):reject(r.error);
      r.onblocked=()=>{blocked=true;reject(new Error('batch-source-blocked'));};
      r.onsuccess=()=>{if(blocked)r.result.close();else resolve(r.result);};
    });
  }
  function storageKey(row) {
    if (row.entityType==='favorite-page') return 'lhnFavorites';
    if (row.entityType==='favorite-note') return 'lhnFavoriteNotes';
    if (row.entityType==='favorite-media') return 'lhnFavoriteVideos';
    if (row.entityType==='study-session') return 'dictation:session-index:v1';
    if (row.entityType==='study-lesson' && /^[A-Za-z0-9_-]{6,256}$/.test(row.entityId)) return 'dictation:'+row.entityId;
    fail('batch-entity-type');
  }
  function storageValue(row, data) {
    const raw=data[storageKey(row)], id=row.entityId;
    if(row.entityType==='study-lesson') return raw;
    const list=row.entityType==='study-session'?raw?.sessions:raw;
    if(!Array.isArray(list)) return undefined;
    return list.find(item => row.entityType==='study-session' ? String(item?.sessionId || `${item?.sourceType}:${item?.sourceId}`)===id : row.entityType==='favorite-media' ? (item?.videoId ? 'video:'+item.videoId : 'url:'+item?.url)===id : item===id);
  }
  function rawSnapshot(db, d, { after, limit=50, keys }={}) {
    if (![B.STATE,B.OUTBOX,...d.stores].every(name=>db.objectStoreNames.contains(name))) fail('batch-source-upgrade-required');
    return new Promise((resolve,reject) => {
      const tx=db.transaction([B.STATE,B.OUTBOX,...d.stores]), out=tx.objectStore(B.OUTBOX), states=tx.objectStore(B.STATE);
      const rows=[]; let error, replica;
      const guard=fn=>()=>{try{fn();}catch(e){error=e;tx.abort();}};
      tx.oncomplete=()=>resolve(rows);tx.onabort=tx.onerror=()=>reject(error||tx.error||new Error('batch-read'));
      const identity=states.get(['$','replica']);identity.onsuccess=guard(()=>{replica=identity.result?.replicaId;if(!replica)fail('batch-replica');});
      const journal=d.name==='documents'?'lifecycle':d.name==='learning'?'intents':null;
      if(journal){const r=tx.objectStore(journal).getAll();r.onsuccess=guard(()=>{if(r.result.some(row=>journal==='intents'||row.phase==='pending'))fail('batch-recovery-pending');});}
      const append=marker=>{
        if(!marker)return;
        if(!Array.isArray(marker.key)||marker.key[0]!==marker.entityType||marker.key[1]!==marker.entityId||marker.replicaId!==replica||!Number.isSafeInteger(marker.revision)||marker.revision<1||!['upsert','delete'].includes(marker.operation)||marker.deleted!==(marker.operation==='delete'))fail('batch-marker');
        const row={marker,descriptor:d}, s=states.get(marker.key);rows.push(row);s.onsuccess=guard(()=>{row.state=s.result;if(!same(marker,s.result))fail('batch-marker-state');});
        if(d.name==='learning'){storageKey(marker);return;}
        const name=d.types[marker.entityType];if(!name)fail('batch-entity-type');
        const value=tx.objectStore(name).get(marker.entityId);value.onsuccess=guard(()=>{row.value=value.result;});
        if(marker.entityType==='document'&&!marker.deleted){const file=tx.objectStore('files').get(marker.entityId);file.onsuccess=guard(()=>{row.blob=file.result?.blob;});}
      };
      if(keys)for(const key of keys){const r=out.get(key);r.onsuccess=guard(()=>append(r.result));}
      else {const r=out.getAll(after?IDBKeyRange.lowerBound(after,true):null,limit);r.onsuccess=guard(()=>{for(const marker of r.result)append(marker);});}
    });
  }
  async function withSource(d, run) {
    if(d.name==='learning')return LHN_STORAGE_DATA.withSync(db=>run(db));
    if(!navigator.locks?.request)fail('batch-lock-required');
    await LHN_DOCUMENT_LIFECYCLE.recover();
    return navigator.locks.request(DOCUMENT_LOCK,async()=>{
      const db=await existing(d.db);if(!db)return run(null);
      try{return await run(db);}finally{db.close();}
    });
  }
  async function readRows(db,d,options) {
    if(!db)return [];
    const rows=await rawSnapshot(db,d,options);
    if(d.name==='learning'){
      const keys=[...new Set(rows.map(row=>storageKey(row.marker)))];
      const data=keys.length?await browser.storage.local.get(keys):{};
      for(const row of rows)row.value=storageValue(row.marker,data);
    }
    return rows;
  }
  async function materialize(row,context) {
    const m=row.marker, record=P.project(m.entityType,m.entityId,row.value,{deleted:m.deleted,parentId:m.parentId,source:m.source}), blobs=[];
    if(m.deleted && row.value!==undefined)fail('batch-tombstone-source-present');
    if(m.entityType==='document'&&!m.deleted){
      if(!(row.blob instanceof Blob)||row.blob.size>64*1024*1024)fail('batch-file-missing-or-large');
      const hash=await P.digest(await row.blob.arrayBuffer()), mime=/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(row.blob.type)?row.blob.type:'application/octet-stream';
      record.data.file={sha256:hash,bytes:row.blob.size,mime};blobs.push({sha256:hash,bytes:row.blob.size,mime,blob:row.blob});
    }
    const operation={...record,references:record.parentId?[{entityType:'document',entityId:record.parentId}]:[],replicaId:m.replicaId,revision:m.revision,opId:m.opId,previousOpId:m.previousOpId||null,
      lastDeletedRevision:m.lastDeletedRevision||null,localBaseRevision:m.baseRevision,dependencies:blobs.map(b=>b.sha256)};
    const payloadHash=await P.hash({scope:scopeFields(context),operation});
    return {wire:{...operation,payloadHash},blobs,marker:m,descriptor:row.descriptor};
  }
  async function prepare(context,{limit=50,maxBytes=4*1024*1024,after={}}={}) {
    await KeepitSyncScope.validate(context);alive(context);
    if(!Number.isInteger(limit)||limit<1||limit>200||!Number.isInteger(maxBytes)||maxBytes<1024||maxBytes>8*1024*1024)fail('batch-limits');
    for(const [name,key]of Object.entries(after))if(!descriptors.some(d=>d.name===name)||!Array.isArray(key)||key.length!==2||key.some(x=>typeof x!=='string'))fail('batch-cursor');
    const entries=[],blocked=[],cursors={},blobs=new Map();let bytes=0;
    for(const d of descriptors)await withSource(d,async db=>{
      const rows=await readRows(db,d,{after:after[d.name],limit});
      for(const row of rows){
        alive(context);cursors[d.name]=row.marker.key;
        try{
          const entry=await materialize(row,context),size=new TextEncoder().encode(P.canonical(entry.wire)).byteLength;
          if(bytes+size>maxBytes)fail('batch-byte-limit');
          if(await commit(db,d,entry,context,true)!=='offered')fail('batch-offer-changed');
          entries.push(entry);bytes+=size;for(const b of entry.blobs)blobs.set(b.sha256,b);
        }catch(error){blocked.push({source:d.name,entityType:row.marker.entityType,reason:error.code||'batch-projection'});}
      }
    });
    await KeepitSyncScope.validate(context);alive(context);
    const counts=new Map();for(const entry of entries){const key=P.canonical([entry.wire.entityType,entry.wire.entityId]);counts.set(key,(counts.get(key)||0)+1);}
    for(let i=entries.length-1;i>=0;i--)if(counts.get(P.canonical([entries[i].wire.entityType,entries[i].wire.entityId]))>1){blocked.push({source:entries[i].descriptor.name,entityType:entries[i].wire.entityType,reason:'batch-identity-collision'});entries.splice(i,1);}
    blobs.clear();bytes=0;for(const entry of entries){bytes+=new TextEncoder().encode(P.canonical(entry.wire)).byteLength;for(const b of entry.blobs)blobs.set(b.sha256,b);}
    const batchId=crypto.randomUUID(),manifest={schema:1,batchId,scope:scopeFields(context),operations:entries.map(e=>e.wire)};
    while(batches.size>=16)batches.delete(batches.keys().next().value);
    batches.set(batchId,{context:structuredClone(context),entries,expiresAt:Math.min(context.expiresAt,Date.now()+300000)});
    // Caller-owned copies; mutations cannot change the issued receipt/snapshot.
    return {manifest:structuredClone(manifest),blobs:[...blobs.values()].map(b=>({...b})),blocked,cursors,operationBytes:bytes};
  }
  async function commit(db,d,entry,context,offering=false) {
    return new Promise((resolve,reject)=>{
      const journal=d.name==='documents'?'lifecycle':d.name==='learning'?'intents':null;
      const tx=db.transaction([B.STATE,B.OUTBOX,...(journal?[journal]:[])],'readwrite');let value,error;
      tx.oncomplete=()=>resolve(value);tx.onabort=tx.onerror=()=>reject(error||tx.error||new Error('batch-ack-storage'));
      const start=()=>{try{alive(context);(offering?B.offer:B.acknowledge)(tx,entry.marker,{...scopeFields(context),payloadHash:entry.wire.payloadHash}).then(result=>{value=result;},e=>{error=e;try{tx.abort();}catch{}});}catch(e){error=e;tx.abort();}};
      if(journal){const r=tx.objectStore(journal).getAll();r.onsuccess=()=>{if(r.result.some(row=>journal==='intents'||row.phase==='pending')){error=new Error('batch-recovery-pending');tx.abort();}else start();};}else start();
    });
  }
  async function acknowledge(batchId,receipts,context) {
    const batch=batches.get(batchId);if(!batch||batch.expiresAt<=Date.now())fail('batch-unknown-or-expired');
    if(P.canonical(batch.context)!==P.canonical(context))fail('batch-context-mismatch');
    await KeepitSyncScope.validate(context);alive(context);
    if(!Array.isArray(receipts)||receipts.length>batch.entries.length)fail('batch-receipts');
    const selected=[],seen=new Set();
    for(const receipt of receipts){
      const entry=batch.entries.find(e=>e.wire.opId===receipt?.opId);
      if(!entry||seen.has(receipt.opId)||P.canonical(receipt)!==P.canonical({opId:entry.wire.opId,revision:entry.wire.revision,replicaId:entry.wire.replicaId,payloadHash:entry.wire.payloadHash,dependencies:entry.wire.dependencies}))fail('batch-receipt-mismatch');
      seen.add(receipt.opId);selected.push(entry);
    }
    const results=[];
    for(const entry of selected)await withSource(entry.descriptor,async db=>{
      alive(context);
      if(!db){results.push({opId:entry.wire.opId,status:'stale'});return;}
      const [row]=await readRows(db,entry.descriptor,{keys:[entry.marker.key]});
      if(row&&same(row.marker,entry.marker)){
        let current;try{current=await materialize(row,context);}catch{results.push({opId:entry.wire.opId,status:'source-unavailable'});return;}
        if(current.wire.payloadHash!==entry.wire.payloadHash){results.push({opId:entry.wire.opId,status:'source-changed'});return;}
      }else if(row){results.push({opId:entry.wire.opId,status:'stale'});return;}
      results.push({opId:entry.wire.opId,status:await commit(db,entry.descriptor,entry,context)});
    });
    return results;
  }
  // Trusted internal caller only. No production code sends batches or invokes ACK.
  // Receipts are not proof of a network upload; a future transport must supply them
  // only after verified durable remote acceptance (including binary dependencies).
  globalThis.KeepitSyncBatch=Object.freeze({prepare,acknowledge});
})();
