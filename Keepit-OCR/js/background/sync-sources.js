// Trusted live-source adapter. No runtime route, account adoption or network.
(() => {
  'use strict';
  const P=KeepitSyncPayload,N=KeepitSyncNative,B=KeepitLocalOutbox;
  const token=key=>P.canonical(key),equal=(a,b)=>P.canonical(a??null)===P.canonical(b??null);
  const fail=code=>{throw Object.assign(new Error(code),{code});};
  const alive=ctx=>{if(!LHN_AUTH.isIdentityCurrent(ctx)||ctx.expiresAt<=Date.now())fail('incoming-stale-context');};
  const scope=ctx=>({accountId:ctx.accountId,datasetId:ctx.datasetId,datasetEpoch:ctx.datasetEpoch});
  // Blob bytes are immutable. Identity-only memoization cannot hide a replacement file.
  const blobHashes=new WeakMap();
  function blobHash(blob){let hash=blobHashes.get(blob);if(!hash){hash=blob.arrayBuffer().then(bytes=>P.digest(bytes));blobHashes.set(blob,hash);hash.catch(()=>blobHashes.delete(blob));}return hash;}
  const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  const open=name=>new Promise((resolve,reject)=>{const r=indexedDB.open(name);let blocked=false;r.onerror=()=>reject(r.error);r.onblocked=()=>{blocked=true;reject(new Error('incoming-source-blocked'));};r.onsuccess=()=>{if(blocked)r.result.close();else resolve(r.result);};});
  function all(db,names){return new Promise((resolve,reject)=>{
    const tx=db.transaction(names),out={};tx.oncomplete=()=>resolve(out);tx.onabort=tx.onerror=()=>reject(tx.error||new Error('incoming-source-read'));
    for(const name of names){const r=tx.objectStore(name).getAll(null,10001);r.onsuccess=()=>{if(r.result.length>10000){tx.abort();return;}out[name]=r.result;};}
  });}
  async function withSources(context,run){
    const ctx=structuredClone(context);await KeepitSyncScope.validate(ctx);alive(ctx);
    if(!navigator.locks?.request)fail('incoming-lock-required');
    // Initialize/migrate through existing owners, OUTSIDE their locks.
    await LHN_ANNOTATIONS.getAll();await KeepitDocumentsStore.open();await LHN_DOCUMENT_LIFECYCLE.recover();
    return LHN_STORAGE_DATA.withSync((learning,incoming)=>navigator.locks.request('keepit-document-lifecycle:v1',async()=>{
      alive(ctx);const annotations=await open('local-highlight-notes'),documents=await open('keepit-documents');
      try{
        const dbs={annotations,documents,learning},raw={
          annotations:await all(annotations,['annotations',B.STATE,B.OUTBOX]),
          documents:await all(documents,['meta','files','notes','ocr','translations','lifecycle',B.STATE,B.OUTBOX]),
          learning:await all(learning,[B.STATE,B.OUTBOX,'intents'])
        };
        if(raw.documents.lifecycle.some(row=>row.phase==='pending')||raw.learning.intents.length)fail('incoming-recovery-pending');
        const storage=await browser.storage.local.get([...Object.values(N.FAVORITES),N.INDEX,...raw.learning[B.STATE].filter(s=>s.entityType==='study-lesson').map(s=>'dictation:'+s.entityId)]);
        const rows=[],byPortable=new Map(),byNative=new Map();
        const maps={meta:new Map(raw.documents.meta.map(row=>[row.id,row])),files:new Map(raw.documents.files.map(row=>[row.id,row])),lifecycle:new Map(raw.documents.lifecycle.map(row=>[row.id,row]))};
        const states=Object.fromEntries(Object.entries(raw).map(([name,s])=>[name,new Map(s[B.STATE].map(row=>[token(row.key),row]))]));
        function checkCheckpoint(row){
          const cp=row.checkpoint;if(cp&&(!equal(cp.scope,scope(ctx))||cp.library!=='library'||!equal([cp.record?.entityType,cp.record?.entityId],[row.record.entityType,row.record.entityId])))fail('incoming-source-bound-elsewhere');
        }
        async function add(group,store,type,id,value){
          const state=states[group].get(token([type,id])),checkpoint=states[group].get(token(['$incoming',type,id]));
          if(!state||!!state.deleted!==(value===undefined))fail('incoming-untracked-source');
          if(state.accountId!==null)fail('incoming-source-bound-elsewhere');
          const parentId=state.parentId||value?.documentAnchor?.documentId||value?.documentId||null;
          let record=P.project(type,id,value,{deleted:value===undefined,parentId,source:state.source});let blob;
          if(type==='document'&&value!==undefined){blob=maps.files.get(id)?.blob;if(!(blob instanceof Blob)||blob.size>64*1024*1024)fail('incoming-source-file');record.data.file={sha256:await blobHash(blob),bytes:blob.size,mime:/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(blob.type)?blob.type:'application/octet-stream'};}
          record=P.validate(structuredClone(record));const row={group,store,id,value,state,checkpoint,record,blob};checkCheckpoint(row);
          const key=token([type,record.entityId]);if(byPortable.has(key))fail('incoming-portable-alias');
          byPortable.set(key,row);byNative.set(token([group,type,id]),row);rows.push(row);
        }
        for(const [group,stores]of [['annotations',{annotations:'annotation'}],['documents',{meta:'document',notes:'document-note',ocr:'ocr'}]]){
          for(const [store,type]of Object.entries(stores)){
            const values=new Map(raw[group][store].map(value=>[value.id,value]));
            for(const state of raw[group][B.STATE])if(state.key?.length===2&&state.entityType===type&&!values.has(state.entityId))values.set(state.entityId,undefined);
            for(const [id,value]of values)await add(group,store,type,id,value);
          }
        }
        const learningValues=new Map();
        for(const [key,value]of Object.entries(storage))for(const item of N.storageEntries(key,value))learningValues.set(token([item.type,item.id]),{...item,store:key});
        for(const state of raw.learning[B.STATE])if(state.key?.length===2&&['favorite-page','favorite-note','favorite-media','study-lesson','study-session'].includes(state.entityType)&&!learningValues.has(token(state.key)))learningValues.set(token(state.key),{type:state.entityType,id:state.entityId,store:N.storageKey(state.entityType,state.entityId),value:undefined});
        for(const item of learningValues.values())await add('learning',item.store,item.type,item.id,item.value);
        function locate(record){
          const key=token([record.entityType,record.entityId]);if(byPortable.has(key))return byPortable.get(key);
          const a=N.address(record),collision=byNative.get(token([a.group,record.entityType,a.id]));if(collision)fail('incoming-native-alias');
          const state=states[a.group].get(token([record.entityType,a.id]));
          if(state)fail('incoming-native-alias');
          return {group:a.group,store:a.store,id:a.id,value:undefined,state:null,checkpoint:null,record:null};
        }
        async function reviseThumbnail(row){
          if(row.group!=='annotations'||row.record.entityType!=='annotation')fail('incoming-projection-migration');
          const db=dbs.annotations;
          await new Promise((resolve,reject)=>{
            const tx=db.transaction(['annotations',B.STATE,B.OUTBOX],'readwrite');let error;
            tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(error||tx.error||new Error('incoming-projection-migration'));
            const r=tx.objectStore('annotations').get(row.id),state=tx.objectStore(B.STATE).get(row.state.key);
            state.onsuccess=()=>{try{alive(ctx);if(!equal(r.result,row.value)||!equal(state.result,row.state))fail('incoming-stale-source');B.mark(tx,'annotation',row.id,{deleted:row.record.operation==='delete',parentId:row.record.parentId});}catch(e){error=e;tx.abort();}};
          });
          row.state=await request(db.transaction(B.STATE).objectStore(B.STATE).get(row.state.key));
        }
        function entryFor(row,record,heads,changed){return {key:[record.entityType,row.id],expectedState:row.state||null,changed,source:record.entityId.startsWith('web:')?{url:record.entityId.slice(4)}:undefined,
          checkpoint:{library:'library',scope:scope(ctx),heads:structuredClone(heads),record:structuredClone(record)}};}
        async function idbCommit(row,next,entry,blob){
          const db=dbs[row.group],names=[row.store,B.STATE,B.OUTBOX,...(row.group==='documents'?['files','lifecycle','translations']:[])];
          await new Promise((resolve,reject)=>{
            const tx=db.transaction([...new Set(names)],'readwrite');let error;tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(error||tx.error||new Error('incoming-source-commit'));
            const r=tx.objectStore(row.store).get(row.id);r.onsuccess=()=>{
              try{
                alive(ctx);if(!equal(r.result,row.value))fail('incoming-stale-source');
                B.receive(tx,entry);
                if(!entry.changed)return;
                const store=tx.objectStore(row.store);if(next===undefined)store.delete(row.id);else store.put(next);
                if(entry.key[0]==='document'){
                  if(next===undefined){
                    tx.objectStore('files').delete(row.id);
                    const cursor=tx.objectStore('translations').index('document').openCursor(row.id);cursor.onsuccess=()=>{if(cursor.result){cursor.result.delete();cursor.result.continue();}};
                    const old=maps.lifecycle.get(row.id);tx.objectStore('lifecycle').put({id:row.id,action:'purge',state:'purged',phase:'done',opId:crypto.randomUUID(),revision:(old?.revision||0)+1,undoUntil:0,deletedAt:Date.now(),updatedAt:Date.now(),incoming:true});
                  }else{
                    if(blob)tx.objectStore('files').put({id:row.id,blob:new Blob([blob],{type:entry.checkpoint.record.data.file.mime})});
                    const old=maps.lifecycle.get(row.id);if(old?.state==='purged')tx.objectStore('lifecycle').put({...old,state:'active',action:'restore',bundle:undefined,annotations:undefined,undoUntil:0,phase:'done'});
                  }
                }
              }catch(e){error=e;try{tx.abort();}catch{}}
            };
          });
        }
        async function commit(row,record,heads,blob){
          alive(ctx);const changed=!equal(row.record,record),parent=record.parentId?maps.meta.get(record.parentId):null;
          if(changed){
            if(record.entityType==='document'){
              const old=maps.lifecycle.get(row.id);
              if(old?.bundle||old?.phase==='pending'||(old?.undoUntil||0)>Date.now())fail('incoming-document-undo');
              if((Number(row.value?.deletedAt)||0)!==(Number(record.data?.deletedAt)||0))fail('incoming-document-trash');
              if(record.operation==='upsert'&&old?.state==='purged'&&row.checkpoint?.record.operation!=='delete')fail('incoming-document-lifecycle');
              if(record.operation==='delete'&&rows.some(child=>child.value!==undefined&&(child.record?.parentId===row.id)))fail('incoming-document-has-children');
            }
            if(record.parentId&&(!parent||parent.deletedAt||row.value?._keepitDocumentTrash))fail('incoming-parent-lifecycle');
          }
          if(changed&&record.entityType==='document'&&record.operation==='upsert'&&(!(blob instanceof Blob)||blob.size!==record.data.file.bytes||await blobHash(blob)!==record.data.file.sha256))fail('incoming-binary');
          const next=changed?N.value(record,row.value,row.record,parent):row.value,entry=entryFor(row,record,heads,changed);
          if(row.group==='learning'){
            const key=row.store,before=storage[key],value=N.replaceStorage(key,before,row.id,next);
            await incoming({key,before,value,entry,context:ctx});if(value===undefined)delete storage[key];else storage[key]=value;
          }else await idbCommit(row,next,entry,blob);
          row.value=next;row.record=structuredClone(record);row.checkpoint=entry.checkpoint;
          row.state=await request(dbs[row.group].transaction(B.STATE).objectStore(B.STATE).get(entry.key));
          if(record.entityType==='document'){
            if(next===undefined)maps.meta.delete(row.id);else maps.meta.set(row.id,next);
            const header=await request(documents.transaction('lifecycle').objectStore('lifecycle').get(row.id));if(header)maps.lifecycle.set(row.id,header);
          }
          if(!rows.includes(row))rows.push(row);
          byPortable.set(token([record.entityType,record.entityId]),row);byNative.set(token([row.group,record.entityType,row.id]),row);
        }
        async function commitFamily(items,files){
          const parentItem=items.find(item=>item.key[0]==='document');
          if(!parentItem||items.some(item=>item.projection.conflict))fail('incoming-family-conflict');
          const parentRecord=parentItem.projection.record,id=parentRecord.entityId;
          const memberKeys=new Set(items.map(item=>token(item.key)));
          if(rows.some(row=>row.record?.parentId===id&&!memberKeys.has(token([row.record.entityType,row.record.entityId]))))fail('incoming-lifecycle-incomplete');
          const parentRow=locate(parentRecord),header=maps.lifecycle.get(id);
          if(parentRecord.operation==='delete'&&items.some(item=>item!==parentItem&&item.projection.record.operation!=='delete'))fail('incoming-document-has-children');
          for(const item of items)if(item!==parentItem){
            const record=item.projection.record;
            if(!record||record.parentId!==id)fail('incoming-lifecycle-incomplete');
            if(record.operation==='upsert'&&record.entityType==='annotation'&&!!record.data.parentDeleted!==!!parentRecord.data?.deletedAt)fail('incoming-lifecycle-incomplete');
          }
          const changes=items.filter(item=>{const row=locate(item.projection.record);return !equal(row.record,item.projection.record);});
          if(!changes.length){
            const applied=[];for(const item of items){const record=item.projection.record,row=locate(record);if(!equal(row.checkpoint?.heads,item.heads)){await commit(row,record,item.heads,null);applied.push(item.key);}}return applied;
          }
          if(header?.phase==='pending')fail('incoming-recovery-pending');
          // A native Undo snapshot is device-local. Use it only as a source of
          // excluded native fields for records explicitly present in this plan.
          const priorRaw=(row,record)=>{
            if(row.value!==undefined)return row.value;
            if(record.entityType==='document')return header?.bundle?.meta;
            if(record.entityType==='annotation')return header?.annotations?.find(note=>note.id===row.id);
            return header?.bundle?.[row.store]?.find(note=>note.id===row.id);
          };
          const nativeValue=(row,record,parent)=>{
            const basis=priorRaw(row,record);let prior=row.record;
            if(row.value===undefined&&basis)prior=P.project(record.entityType,row.id,basis,{parentId:record.parentId});
            return N.value(record,basis,prior,parent,{lifecycle:true});
          };
          const parentNext=nativeValue(parentRow,parentRecord,null),prepared=[];
          for(const item of [parentItem,...items.filter(item=>item!==parentItem)]){
            const record=item.projection.record,row=locate(record),changed=!equal(row.record,record);
            const next=changed?(item===parentItem?parentNext:nativeValue(row,record,parentNext)):row.value;
            prepared.push({item,row,next,entry:entryFor(row,record,item.heads,changed)});
          }
          let file=null;
          if(parentRecord.operation==='upsert'){
            const descriptor=parentRecord.data.file,blob=files.get(descriptor.sha256);
            if(!(blob instanceof Blob)||blob.size!==descriptor.bytes||await blobHash(blob)!==descriptor.sha256)fail('incoming-binary');
            file={id,blob:new Blob([blob],{type:descriptor.mime})};
          }
          const journalRow=p=>({id:p.row.id,store:p.row.store,before:p.row.value,next:p.next,entry:p.entry});
          const plan={id,scope:scope(ctx),state:parentRecord.operation==='delete'?'purged':parentRecord.data.deletedAt?'trashed':'active',deletedAt:parentRecord.data?.deletedAt||null,file,
            documents:prepared.filter(p=>p.row.group==='documents').map(journalRow),annotations:prepared.filter(p=>p.row.group==='annotations').map(journalRow)};
          alive(ctx);await LHN_DOCUMENT_LIFECYCLE.applyIncoming(plan,()=>alive(ctx));
          for(const p of prepared){
            const {row,item,next,entry}=p,record=item.projection.record;row.value=next;row.record=structuredClone(record);row.checkpoint=entry.checkpoint;
            row.state=await request(dbs[row.group].transaction(B.STATE).objectStore(B.STATE).get(entry.key));
            if(!rows.includes(row))rows.push(row);byPortable.set(token(item.key),row);byNative.set(token([row.group,record.entityType,row.id]),row);
          }
          if(parentNext===undefined)maps.meta.delete(id);else maps.meta.set(id,parentNext);
          if(file)maps.files.set(id,file);else maps.files.delete(id);
          maps.lifecycle.set(id,await request(documents.transaction('lifecycle').objectStore('lifecycle').get(id)));
          return prepared.map(p=>p.item.key);
        }
        return await run({rows,locate,commit,commitFamily,maps,reviseThumbnail});
      }finally{annotations.close();documents.close();}
    }));
  }
  globalThis.KeepitSyncSources=Object.freeze({withSources});
})();
