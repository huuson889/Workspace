// Isolated canonical replicas only. Never opens or applies into the live library,
// annotations or storage.local. No runtime route, transport or automatic startup job.
(() => {
  'use strict';
  const P = globalThis.KeepitSyncPayload, M = globalThis.KeepitSyncMerge;
  const STORES = ['meta','events','entities','files','inbox','receipts','conflicts'];
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, HASH = /^[a-f0-9]{64}$/;
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  const clone = value => structuredClone(value), equal = (a,b) => P.canonical(a) === P.canonical(b);
  const keyOf = record => [record.entityType,record.entityId], token = key => P.canonical(key);
  const scopeOf = context => ({accountId:context.accountId,datasetId:context.datasetId,datasetEpoch:context.datasetEpoch});
  function exact(value,keys) { if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).sort().join('|')!==keys.slice().sort().join('|'))fail('inbox-schema'); }
  const alive = context => { if(!globalThis.LHN_AUTH?.isIdentityCurrent(context)||context.expiresAt<=Date.now())fail('inbox-stale-context'); };
  const request = r => new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  async function eventWire(value,scope) {
    exact(value,['schema','opId','replicaId','seq','parents','baseHash','intent','record','sourceHash','hash']);
    if(value.schema!==2||!UUID.test(value.opId)||!UUID.test(value.replicaId)||!Number.isSafeInteger(value.seq)||value.seq<1||!HASH.test(value.baseHash)||!HASH.test(value.hash)||
       !['edit','delete','restore','resolve'].includes(value.intent)||!(value.sourceHash===null||HASH.test(value.sourceHash))||!Array.isArray(value.parents)||value.parents.length>64||value.parents.some(id=>typeof id!=='string'||!UUID.test(id))||
       !equal(value.parents,[...new Set(value.parents)].sort())||value.parents.includes(value.opId))fail('inbox-event');
    const event={schema:2,opId:value.opId,replicaId:value.replicaId,seq:value.seq,parents:[...value.parents],baseHash:value.baseHash,intent:value.intent,record:P.validate(value.record),sourceHash:value.sourceHash};
    if(await P.hash({scope,event})!==value.hash)fail('inbox-event-hash');
    return {...event,hash:value.hash};
  }
  const eventIdentity = event => token([event.replicaId,...keyOf(event.record),event.seq]);
  async function packetFor(events,scope) {
    const descriptors = new Map();
    for(const event of events)if(event.record.entityType==='document'&&event.record.operation==='upsert'){
      const file=event.record.data.file,old=descriptors.get(file.sha256);
      if(old&&!equal(old,file))fail('inbox-file-descriptor-collision');descriptors.set(file.sha256,{...file});
    }
    const body={schema:2,scope:clone(scope),events:events.slice().sort((a,b)=>a.opId<b.opId?-1:a.opId>b.opId?1:0),files:[...descriptors.values()].sort((a,b)=>a.sha256<b.sha256?-1:1)};
    return {...body,packetId:await P.hash(body)};
  }
  async function packetWire(input,context) {
    exact(input,['schema','scope','events','files','packetId']);exact(input.scope,['accountId','datasetId','datasetEpoch']);
    if(input.schema!==2||!equal(input.scope,scopeOf(context))||!HASH.test(input.packetId)||!Array.isArray(input.events)||input.events.length>1000||!Array.isArray(input.files)||input.files.length>1000)fail('inbox-packet-scope-or-limit');
    const events=[],seen=new Set();let bytes=0;
    for(const value of input.events){const event=await eventWire(value,input.scope);if(seen.has(event.opId))fail('inbox-duplicate-event');seen.add(event.opId);events.push(event);bytes+=new TextEncoder().encode(P.canonical(event)).byteLength;if(bytes>8*1024*1024)fail('inbox-packet-size');}
    const expected=await packetFor(events,input.scope);
    if(!equal(expected,input))fail('inbox-packet-hash-or-files');
    if(expected.files.reduce((sum,file)=>sum+file.bytes,0)>128*1024*1024)fail('inbox-file-budget');
    return expected;
  }
  async function open(slot,context,{deferredFiles=false}={}) {
    context=clone(context);
    if(typeof slot!=='string'||!/^[a-z0-9-]{1,48}$/.test(slot))fail('inbox-slot');
    await KeepitSyncScope.validate(context);alive(context);
    const name='keepit-sync-replica:'+slot,lock=name+':v1',scope=scopeOf(context);
    let db,closed=false,queue=Promise.resolve();
    db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open(name,1);let blocked=false;
      r.onupgradeneeded=()=>{
        for(const store of STORES)r.result.createObjectStore(store,{keyPath:['entities','conflicts'].includes(store)?'key':store==='events'?'opId':'id'});
        r.transaction.objectStore('events').createIndex('identity','identity',{unique:true});
        r.transaction.objectStore('meta').put({id:'identity',schema:1,scope:clone(scope),replicaId:crypto.randomUUID(),revision:0,nextSeq:0});
      };
      r.onerror=()=>reject(r.error);r.onblocked=()=>{blocked=true;reject(new Error('inbox-database-blocked'));};
      r.onsuccess=()=>{if(blocked)r.result.close();else resolve(r.result);};
    });
    db.onversionchange=()=>{closed=true;db.close();};
    function snapshot() {
      if(closed)fail('inbox-closed');
      return new Promise((resolve,reject)=>{
        const tx=db.transaction(STORES),out={};let failure;
        tx.oncomplete=()=>resolve(out);tx.onabort=tx.onerror=()=>reject(failure||tx.error||new Error('inbox-read'));
        for(const store of STORES){const r=tx.objectStore(store).getAll(null,10001);r.onsuccess=()=>{out[store]=r.result;if(r.result.length>10000){failure=new Error('inbox-history-limit');tx.abort();}};}
      });
    }
    function identity(snap,ctx) {
      const row=snap.meta.find(row=>row.id==='identity');
      if(!row||row.schema!==1||!equal(row.scope,scopeOf(ctx))||!UUID.test(row.replicaId)||!Number.isSafeInteger(row.revision)||row.revision<0||!Number.isSafeInteger(row.nextSeq)||row.nextSeq<0)fail('inbox-bound-scope-or-corrupt');
      return row;
    }
    function transaction(stores,revision,ctx,run) {
      return new Promise((resolve,reject)=>{
        const tx=db.transaction([...new Set(['meta',...stores])],'readwrite');let failure;
        tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(failure||tx.error||new Error('inbox-write'));
        const r=tx.objectStore('meta').get('identity');r.onsuccess=()=>{
          try{alive(ctx);if(!r.result||r.result.revision!==revision||!equal(r.result.scope,scopeOf(ctx)))fail('inbox-stale-plan');run(tx,r.result);}
          catch(error){failure=error;tx.abort();}
        };
      });
    }
    async function plan(packet,blobs,snap,ctx,local=false) {
      const owner=identity(snap,ctx);if(owner.revision>=Number.MAX_SAFE_INTEGER)fail('inbox-revision-overflow');
      const events=new Map(),ids=new Map(),rows=new Map(snap.entities.map(row=>[token(row.key),row]));
      for(const row of snap.events){if(!row.event||row.opId!==row.event.opId||row.identity!==eventIdentity(row.event))fail('inbox-corrupt-history');events.set(row.opId,row.event);ids.set(row.identity,row.opId);}
      const files=new Map(snap.files.map(row=>[row.id,row])),provided=new Map();
      if(!Array.isArray(blobs)||blobs.length>1000)fail('inbox-blobs');
      for(const item of blobs){exact(item,['sha256','blob']);if(!HASH.test(item.sha256)||!(item.blob instanceof Blob)||provided.has(item.sha256)||!packet.files.some(file=>file.sha256===item.sha256))fail('inbox-extra-blob');provided.set(item.sha256,item.blob);}
      const verified=[];
      for(const file of packet.files){
        const blob=provided.get(file.sha256)||files.get(file.sha256)?.blob;
        if(!(blob instanceof Blob)&&deferredFiles&&!provided.has(file.sha256)&&!files.has(file.sha256))continue;
        if(!(blob instanceof Blob)||blob.size!==file.bytes||await P.digest(await blob.arrayBuffer())!==file.sha256)fail('inbox-missing-or-corrupt-blob');
        if(!files.has(file.sha256)||provided.has(file.sha256))verified.push({id:file.sha256,bytes:file.bytes,mime:file.mime,blob:new Blob([blob],{type:file.mime})});
      }
      const seenReceipt=snap.receipts.find(row=>row.id===packet.packetId);
      if(seenReceipt)return {duplicate:true,revision:owner.revision,result:{packetId:packet.packetId,applied:0,duplicate:true,conflicts:seenReceipt.conflicts},verified};
      const evaluation=M.evaluator(events),pending=[],added=[],changed=new Set();
      for(const event of packet.events){
        const old=events.get(event.opId);
        if(old){if(!equal(old,event))fail('inbox-op-reused');continue;}
        if(!local&&event.replicaId===owner.replicaId)fail('inbox-own-replica-spoof');
        const used=ids.get(eventIdentity(event));if(used&&used!==event.opId)fail('inbox-sequence-reused');
        ids.set(eventIdentity(event),event.opId);pending.push(event);
      }
      while(pending.length){
        let advanced=false;
        for(let index=0;index<pending.length;){
          const event=pending[index];if(!event.parents.every(id=>events.has(id))){index++;continue;}
          const key=keyOf(event.record),keyToken=token(key);
          if(event.parents.some(id=>!equal(keyOf(events.get(id).record),key)))fail('inbox-parent-entity');
          for(const parent of event.parents)for(const id of evaluation.ancestors(parent)){
            const ancestor=events.get(id);if(ancestor.replicaId===event.replicaId&&ancestor.seq>=event.seq)fail('inbox-causal-sequence');
          }
          let base=evaluation.project(event.parents);
          if(await P.hash(base)!==event.baseHash){
            // Preserve explicit resolutions authored before same-original import coalescing.
            const legacy=event.intent==='resolve'?M.evaluator(events,{sameOriginals:false}).project(event.parents):null;
            if(!legacy?.conflict||await P.hash(legacy)!==event.baseHash)fail('inbox-unverified-base');
            base=legacy;
          }
          let intent=base.conflict?'resolve':event.record.operation==='delete'?'delete':base.record?.operation==='delete'?'restore':'edit';
          if(event.intent!==intent)fail('inbox-intent');
          if(base.record&&base.record.parentId!==event.record.parentId)fail('inbox-reparent');
          events.set(event.opId,event);if(events.size>1000)fail('inbox-history-limit');added.push(event);
          const previous=rows.get(keyToken),heads=evaluation.frontier([...(previous?.heads||[]),event.opId]),projection=evaluation.project(heads);
          const record=projection.conflict?previous?.record||null:projection.record;
          rows.set(keyToken,{key,heads,record:clone(record),projection:clone(projection),projectionHash:await P.hash(projection)});changed.add(keyToken);
          pending.splice(index,1);advanced=true;
        }
        if(!advanced)fail('inbox-missing-parent-or-cycle');
      }
      // Keep the entire replica exportable with the same strict packet budgets.
      // No compaction/delta protocol yet: reject before durable writes at capacity.
      await packetWire(await packetFor([...events.values()],scope),ctx);
      if(snap.receipts.length>=10000||snap.files.length+verified.filter(file=>!files.has(file.id)).length>1000)fail('inbox-history-limit');
      // Dependencies are checked against the FINAL atomic plan, not packet order.
      // Parent+child deletion must arrive together; old child snapshots cannot be
      // applied underneath a tombstoned document.
      for(const row of rows.values())if(row.record?.operation==='upsert'&&row.record.parentId){
        const parent=rows.get(token(['document',row.record.parentId]));
        if(parent?.record?.operation!=='upsert'||!parent.record.data?.file){
          // Retain a verified delete/edit conflict as history, not an orphan apply.
          // Live family apply blocks the whole group until explicit resolution.
          const retained=parent&&(row.projection.conflict||parent.projection.conflict)&&[...events.values()].some(e=>e.record.entityType==='document'&&e.record.entityId===row.record.parentId&&e.record.operation==='upsert'&&e.record.data?.file);
          if(!retained)fail('inbox-missing-parent-document');
        }
      }
      const entities=[...changed].map(key=>rows.get(key)),conflicts=entities.filter(row=>row.projection.conflict).map(row=>({key:row.key,heads:row.heads,projectionHash:row.projectionHash,...row.projection.conflict}));
      const result={packetId:packet.packetId,applied:added.length,duplicate:false,conflicts:conflicts.map(row=>row.key)};
      return {revision:owner.revision,nextSeq:Math.max(owner.nextSeq,...added.filter(event=>event.replicaId===owner.replicaId).map(event=>event.seq)),added,entities,conflicts,verified,result};
    }
    async function finish(packet,planned,ctx) {
      if(planned.duplicate)return planned.result;
      await transaction(['events','entities','conflicts','receipts','inbox'],planned.revision,ctx,(tx,owner)=>{
        for(const event of planned.added)tx.objectStore('events').put({opId:event.opId,identity:eventIdentity(event),event});
        for(const row of planned.entities){tx.objectStore('entities').put(row);if(!row.projection.conflict)tx.objectStore('conflicts').delete(row.key);}
        for(const row of planned.conflicts)tx.objectStore('conflicts').put(row);
        tx.objectStore('receipts').put({id:packet.packetId,conflicts:planned.result.conflicts});tx.objectStore('inbox').delete(packet.packetId);
        tx.objectStore('meta').put({...owner,revision:owner.revision+1,nextSeq:planned.nextSeq});
      });
      return planned.result;
    }
    async function recover(ctx) {
      const snap=await snapshot();identity(snap,ctx);
      for(const intent of snap.inbox){
        const packet=await packetWire(intent.packet,ctx),current=await snapshot(),planned=await plan(packet,[],current,ctx,intent.local===true);
        if(planned.duplicate){await transaction(['inbox'],identity(current,ctx).revision,ctx,tx=>tx.objectStore('inbox').delete(packet.packetId));}
        else await finish(packet,planned,ctx);
      }
    }
    function locked(ctx,run,replay=true) {
      const next=queue.catch(()=>{}).then(async()=>{
        if(closed)fail('inbox-closed');if(!navigator.locks?.request)fail('inbox-lock-required');
        await KeepitSyncScope.validate(ctx);alive(ctx);
        return navigator.locks.request(lock,async()=>{alive(ctx);if(replay)await recover(ctx);return run();});
      });queue=next;return next;
    }
    async function receiveLocked(input,blobs,ctx,local=false) {
      const packet=await packetWire(input,ctx),snap=await snapshot(),planned=await plan(packet,blobs,snap,ctx,local);alive(ctx);
      if(planned.duplicate){
        if(planned.verified.length)await transaction(['files'],planned.revision,ctx,(tx,owner)=>{
          for(const file of planned.verified)tx.objectStore('files').put(file);
          tx.objectStore('meta').put({...owner,revision:owner.revision+1});
        });
        return planned.result;
      }
      await transaction(['files','inbox'],planned.revision,ctx,tx=>{
        for(const file of planned.verified)tx.objectStore('files').put(file);
        tx.objectStore('inbox').put({id:packet.packetId,packet,local});
      });
      return finish(packet,planned,ctx);
    }
    async function writeMany(changes,blobs,ctx) {
      if(!Array.isArray(changes)||!changes.length||changes.length>200)fail('inbox-write-limit');
      const snap=await snapshot(),owner=identity(snap,ctx),events=new Map(snap.events.map(row=>[row.opId,row.event])),evaluate=M.evaluator(events),used=new Set(),wire=[];
      let seq=owner.nextSeq;
      for(const change of changes){
        exact(change,['record','expectedHeads','intent']);const record=P.validate(change.record),key=keyOf(record),keyToken=token(key),row=snap.entities.find(row=>equal(row.key,key));
        if(used.has(keyToken)||!Array.isArray(change.expectedHeads)||!equal(change.expectedHeads,(row?.heads||[])))fail('inbox-stale-local-heads');used.add(keyToken);
        if(!Number.isSafeInteger(++seq))fail('inbox-sequence-overflow');
        const event={schema:2,opId:crypto.randomUUID(),replicaId:owner.replicaId,seq,parents:[...(row?.heads||[])],baseHash:await P.hash(evaluate.project(row?.heads||[])),intent:change.intent,record,sourceHash:null};
        wire.push({...event,hash:await P.hash({scope,event})});
      }
      const packet=await packetFor(wire,scope);return receiveLocked(packet,blobs,ctx,true);
    }
    // Transport receipts belong to this durable replica, not storage.local/auth.
    // A checkpoint can only reference already verified, committed local events/files.
    function driveEntries(snap,ctx){
      identity(snap,ctx);
      const ledger=snap.meta.find(row=>row.id==='drive-transport-v1');
      if(!ledger)return [];
      if(ledger.schema!==1||!Array.isArray(ledger.entries)||ledger.entries.length>256)fail('driveFormat');
      const events=new Set(snap.events.map(row=>row.opId)),files=new Set(snap.files.map(row=>row.id)),seen=new Set();
      for(const row of ledger.entries){
        exact(row,['hash','packetId','bytes','tag','events','files','retainedFiles','requires']);
        if(typeof row.tag!=='string'||!/^\d+:[a-f0-9]{32}$/.test(row.tag)||!HASH.test(row.hash)||seen.has(row.hash)||!HASH.test(row.packetId)||!Number.isSafeInteger(row.bytes)||row.bytes<4||row.bytes>138*1024*1024||
           !Array.isArray(row.events)||row.events.length>1000||row.events.some(id=>!UUID.test(id)||!events.has(id))||
           !Array.isArray(row.files)||row.files.length>1000||row.files.some(id=>!HASH.test(id))||
           !Array.isArray(row.retainedFiles)||row.retainedFiles.some(id=>!row.files.includes(id)||!files.has(id))||
           !Array.isArray(row.requires)||row.requires.length>256||row.requires.some(id=>!HASH.test(id)||id===row.hash))fail('driveFormat');
        seen.add(row.hash);
      }
      return ledger.entries;
    }
    async function rememberDrive(input,ctx){
      exact(input,['hash','bytes','tag','packet','files','retainedFiles','requires']);
      const snap=await snapshot(),owner=identity(snap,ctx),entries=driveEntries(snap,ctx),packet=await packetWire(input.packet,ctx);
      const events=new Map(snap.events.map(row=>[row.opId,row.event]));
      if(!Array.isArray(input.files)||input.files.some(id=>!packet.files.some(file=>file.sha256===id))||new Set(input.files).size!==input.files.length)fail('driveFormat');
      if(packet.events.some(e=>!equal(events.get(e.opId),e)))fail('driveFormat');
      const entry={hash:input.hash,packetId:packet.packetId,bytes:input.bytes,tag:input.tag,events:packet.events.map(e=>e.opId),files:clone(input.files),retainedFiles:clone(input.retainedFiles),requires:clone(input.requires)};
      const prior=entries.find(row=>row.hash===entry.hash);
      if(prior){
        const updated={...prior,retainedFiles:[...new Set([...prior.retainedFiles,...entry.retainedFiles])].sort()};
        if(!equal({...prior,retainedFiles:[],tag:null},{...entry,retainedFiles:[],tag:null}))fail('driveFormat');
        Object.assign(entry,updated,{tag:input.tag});
      }
      const next={id:'drive-transport-v1',schema:1,entries:[...entries.filter(row=>row.hash!==entry.hash).slice(-255),entry]};
      driveEntries({...snap,meta:[...snap.meta.filter(row=>row.id!==next.id),next]},ctx);
      await transaction([],owner.revision,ctx,(tx,current)=>{
        tx.objectStore('meta').put(next);tx.objectStore('meta').put({...current,revision:current.revision+1});
      });
    }
    const invoke=(ctx,run,replay=true)=>{const active=clone(ctx);return locked(active,()=>run(active),replay);};
    const api={
      driveState:ctx=>invoke(ctx,async active=>{const snap=await snapshot();return {entries:clone(driveEntries(snap,active)),files:snap.files.map(row=>row.id)};}),
      rememberDrive:(entry,ctx)=>{const input=clone(entry);return invoke(ctx,active=>rememberDrive(input,active));},
      read:(type,id,ctx)=>invoke(ctx,async()=>clone((await snapshot()).entities.find(row=>equal(row.key,[type,id]))||null)),
      state:ctx=>invoke(ctx,async active=>{const snap=await snapshot();return clone({identity:identity(snap,active),entities:snap.entities,conflicts:snap.conflicts,eventCount:snap.events.length,pending:snap.inbox.length});}),
      recover:ctx=>invoke(ctx,active=>recover(active),false),
      receive:(packet,blobs,ctx)=>{const input=clone(packet),binary=clone(blobs);return invoke(ctx,active=>receiveLocked(input,binary,active));},
      write:(record,ctx,options={})=>{const value=clone(record),{expectedHeads,intent='edit',blobs=[]}=clone(options);return invoke(ctx,active=>writeMany([{record:value,expectedHeads,intent}],blobs,active));},
      writeMany:(changes,blobs,ctx)=>{const values=clone(changes),binary=clone(blobs);return invoke(ctx,active=>writeMany(values,binary,active));},
      export:ctx=>invoke(ctx,async active=>{
        const snap=await snapshot();identity(snap,active);
        const packet=await packetFor(snap.events.map(row=>row.event),scope);await packetWire(packet,active);
        const blobs=[],missingFiles=[];
        for(const file of packet.files){const found=snap.files.find(row=>row.id===file.sha256);
          if(!found){if(!deferredFiles)fail('inbox-missing-blob');missingFiles.push(file);}else blobs.push({sha256:file.sha256,blob:found.blob});
        }
        return {packet,blobs,...(deferredFiles?{missingFiles}:{})};
      }),
      seed680:(prepared,ctx)=>{const input=clone(prepared);return invoke(ctx,async active=>{
        const manifest=input?.manifest;exact(manifest,['schema','batchId','scope','operations']);exact(manifest.scope,['accountId','installationId','datasetId','datasetEpoch']);
        if(manifest.schema!==1||!UUID.test(manifest.batchId)||!UUID.test(manifest.scope.installationId)||!equal(scopeOf(manifest.scope),scope)||!Array.isArray(manifest.operations)||manifest.operations.length>1000)fail('inbox-680-scope');
        const emptyHash=await P.hash({record:null,conflict:null}),events=[];
        for(const input of manifest.operations){
          exact(input,['schema','entityType','entityId','parentId','operation','data','references','replicaId','revision','opId','previousOpId','lastDeletedRevision','localBaseRevision','dependencies','payloadHash']);
          const {payloadHash,...operation}=input;if(await P.hash({scope:manifest.scope,operation})!==payloadHash)fail('inbox-680-hash');
          const record=P.validate({schema:input.schema,entityType:input.entityType,entityId:input.entityId,parentId:input.parentId,operation:input.operation,data:input.data});
          const dependencies=record.entityType==='document'&&record.operation==='upsert'?[record.data.file.sha256]:[];
          if(!equal(input.dependencies,dependencies)||!equal(input.references,record.parentId?[{entityType:'document',entityId:record.parentId}]:[]))fail('inbox-680-dependencies');
          // 680 localBaseRevision/previousOpId are NOT verified common ancestors.
          // Import as roots; an existing different value conflicts instead of overwrite.
          const event={schema:2,opId:input.opId,replicaId:input.replicaId,seq:input.revision,parents:[],baseHash:emptyHash,intent:record.operation==='delete'?'delete':'edit',record,sourceHash:payloadHash};
          events.push({...event,hash:await P.hash({scope,event})});
        }
        const packet=await packetFor(events,scope),blobs=(input.blobs||[]).map(item=>({sha256:item.sha256,blob:item.blob}));return receiveLocked(packet,blobs,active);
      });},
      close:async()=>{await queue.catch(()=>{});closed=true;db.close();}
    };
    try{await api.recover(context);}catch(error){closed=true;db.close();throw error;}
    return Object.freeze(api);
  }
  globalThis.KeepitSyncInbox=Object.freeze({open});
})();
