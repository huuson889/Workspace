'use strict';
(async()=>{
const version=(await(await fetch('/manifest.json')).json()).version;
const resumed=!!sessionStorage.getItem('family683'),tests=JSON.parse(sessionStorage.getItem('family683')||'[]'),errors=JSON.parse(resumed?sessionStorage.getItem('family-errors683')||'[]':'[]');
const check=(name,value)=>{tests.push({name,pass:!!value});if(!value)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const reject=async(name,fn)=>{let caught=false;try{await fn();}catch(e){caught=e.code||e.message;}check(name+' rejected',!!caught);return caught;};
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
const raw=async(slot,store)=>{const db=await req(indexedDB.open('keepit-sync-replica:'+slot));try{return await req(db.transaction(store).objectStore(store).getAll());}finally{db.close();}};
const script=src=>new Promise((res,rej)=>{const el=document.createElement('script');el.src='/source/'+src;el.onload=res;el.onerror=rej;document.head.append(el);});
const initial={lhnSettings:{language:'vi',theme:'dark',key:'PRIVATE_SETTINGS'},lhnIndexedDbMigrationV1:true,secret:'PRIVATE_AUTH',cache:{text:'PRIVATE_CACHE'},lhnFavorites:['https://example.test/page'],lhnFavoriteNotes:['favorite-note'],lhnFavoriteVideos:[{videoId:'video01',title:'Video',addedAt:1}],
 'dictation:video01':{version:1,title:'Lesson',lessonNote:'Tiếng Việt 한국어',current:1,progressByMode:{typing:{current:1,solved:[0]},speaking:{current:0,solved:[]}},unifiedScores:{typing:{0:90},speaking:{}}},
 'dictation:session-index:v1':{version:1,sessions:[{sessionId:'youtube:video01',sourceType:'youtube',sourceId:'video01',title:'Session',currentIndex:1,totalCount:3,solvedCount:1,updatedAt:1}]}};
let data=resumed?JSON.parse(localStorage.getItem('family-data683')):structuredClone(initial);const persist=()=>localStorage.setItem('family-data683',JSON.stringify(data));persist();
window.browser={runtime:{id:'qa681',getURL:p=>location.origin+'/source/'+p},storage:{local:{get:async keys=>structuredClone(Object.fromEntries((keys==null?Object.keys(data):[].concat(keys)).filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]]))),getKeys:async()=>Object.keys(data),set:async v=>{Object.assign(data,structuredClone(v));persist();},remove:async keys=>{for(const key of [].concat(keys))delete data[key];persist();}},onChanged:{addListener:()=>{}}}};
window.LHN_MESSAGING={sendMessage:async m=>m.type==='KEEPIT_DOCUMENT_LIFECYCLE'?LHN_DOCUMENT_LIFECYCLE.handle(m,{id:'qa681',url:browser.runtime.getURL('pages/dashboard.html')}):m.type==='KEEPIT_LOCAL_DATA'?LHN_STORAGE_DATA.handle(m,{id:'qa681',url:browser.runtime.getURL('pages/dashboard.html')}):{}};
let epoch=crypto.randomUUID(),accountId='account-A',expiry=Date.now()+3600000;
window.LHN_AUTH={localIdentity:async()=>accountId?{accountId,sessionEpoch:epoch,expiresAt:expiry}:null,isIdentityCurrent:c=>!!accountId&&c.sessionEpoch===epoch&&c.accountId===accountId&&c.expiresAt>Date.now()};
const nativeFetch=fetch.bind(window);let network=0;window.fetch=(url,opts)=>{if(/^https?:/.test(String(url))){network++;throw Error('network forbidden');}return nativeFetch(url,opts);};
let handles=[];
let context,live,peer;
try{
 if(!resumed)for(const db of await indexedDB.databases())await req(indexedDB.deleteDatabase(db.name));
 for(const p of ['js/core/defaults.js','js/core/config.js','js/core/local-outbox.js','js/core/sync-payload.js','js/dashboard/documents-store.js','js/background/annotations.js','js/background/document-lifecycle.js','js/background/storage-data.js','js/core/local-data.js','js/background/sync-scope.js','js/background/sync-batch.js','js/core/sync-merge.js','js/background/sync-inbox.js','js/core/sync-native.js','js/background/sync-sources.js','js/background/sync-library.js']) {
  if(!resumed&&p==='js/dashboard/documents-store.js'){
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('keepit-documents',5);r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);r.onupgradeneeded=()=>{
    const d=r.result,tx=r.transaction;KeepitLocalOutbox.upgrade(d,tx);for(const name of ['meta','files','notes','ocr','translations','lifecycle']){const store=d.createObjectStore(name,{keyPath:'id'});if(['notes','ocr','translations'].includes(name))store.createIndex('document','documentId');}
    const blob=new Blob(['Version5 original file'],{type:'application/pdf'});tx.objectStore('meta').put({id:'migration-doc',name:'Old.pdf',title:'Original v5 title',type:'pdf',bytes:blob.size,sourceKey:'migration-source-key-v5'});tx.objectStore('files').put({id:'migration-doc',blob});
    tx.objectStore('lifecycle').put({id:'migration-undo',opId:'original-v5-undo-token',revision:4,action:'purge',state:'purged',phase:'done',undoUntil:Date.now()+60000,bundle:{meta:{id:'migration-undo',title:'Original Undo snapshot'}},annotations:[]});
   };});await new Promise((resolve,reject)=>{const tx=db.transaction(KeepitLocalOutbox.stores([]),'readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);KeepitLocalOutbox.mark(tx,'document','migration-doc');});db.close();
  }
  await script(p);
 }
 const P=KeepitSyncPayload,G=KeepitSyncScope,I=KeepitSyncInbox,B=KeepitLocalOutbox,D=KeepitDocumentsStore,A=LHN_ANNOTATIONS;
 const source=async(name,store)=>{const db=await req(indexedDB.open(name));try{return await req(db.transaction(store).objectStore(store).getAll());}finally{db.close();}};
 const annotations=()=>source('local-highlight-notes','annotations');
 const heads=async()=>{const s=await live.state(context);return s.eventCount;};
 const send=async()=>{const out=await peer.export(context);return live.receive(out.packet,out.blobs,context);};
 const syncPeer=async()=>{const out=await live.export(context);return peer.receive(out.packet,out.blobs,context);};
 const gone=r=>({...structuredClone(r),operation:'delete',data:null});
 const family=async id=>(await peer.state(context)).entities.filter(r=>r.key[0]==='document'&&r.key[1]===id||r.record?.parentId===id);
 const change=async(records,blobs=[])=>{const changes=[];for(const record of records){const current=await peer.read(record.entityType,record.entityId,context);changes.push({record,expectedHeads:current?.heads||[],intent:record.operation==='delete'?'delete':current?.record?.operation==='delete'?'restore':'edit'});}return peer.writeMany(changes,blobs,context);};
 const trash=async(id,deletedAt=Date.now())=>{const records=(await family(id)).filter(r=>r.record.operation==='upsert').map(r=>structuredClone(r.record));for(const r of records){if(r.entityType==='document')r.data.deletedAt=deletedAt;if(r.entityType==='annotation')r.data.parentDeleted=true;}await change(records);return send();};
 const restore=async id=>{const records=(await family(id)).filter(r=>r.record.operation==='upsert').map(r=>structuredClone(r.record));for(const r of records){if(r.entityType==='document')r.data.deletedAt=null;if(r.entityType==='annotation')delete r.data.parentDeleted;}await change(records);return send();};
 const seed=async id=>{
  const blob=new Blob(['Original family PDF Việt 한국어 '+id],{type:'application/pdf'}),sha=await P.digest(await blob.arrayBuffer());
  const document=P.project('document',id,{name:id+'.pdf',title:'Family '+id,type:'pdf',bytes:blob.size,pages:2});document.data.file={sha256:sha,bytes:blob.size,mime:'application/pdf'};
  const note=P.project('annotation',id+'-note',{quote:'quote',note:'base note',review:{dueAt:100,reps:2},documentAnchor:{documentId:id,page:1,segments:[{page:1,index:0,start:0,end:2,quote:'qu'}]}},{parentId:id});
  const ownTrash=P.project('annotation',id+'-own-trash',{note:'individually deleted',deletedAt:Date.now(),documentAnchor:{documentId:id,page:1}},{parentId:id});
  const legacy=P.project('document-note',id+'-legacy',{documentId:id,page:1,note:'legacy content'},{parentId:id}),ocr=P.project('ocr',id+':1',{documentId:id,page:1,schema:1,result:{text:'OCR original'}},{parentId:id});
  await change([document,note,ownTrash,legacy,ocr],[{sha256:sha,blob}]);await send();return {blob,sha,records:[document,note,ownTrash,legacy,ocr]};
 };
 if(resumed){
  context=await G.capture();live=await KeepitSyncLibrary.open(context);peer=await I.open('family-peer',context);
  await live.recover(context);
  const id='reload-family',header=(await D.lifecycle.records()).find(r=>r.id===id),rows=await annotations();
  eq('real reload finishes pending family journal',header.phase,'done');check('real reload removes transient incoming payload',!header.incoming);
  check('real reload retains accepted Trash metadata',!!(await D.get('meta',id)).deletedAt);
  check('real reload completes annotation marker',rows.find(r=>r.id===id+'-note')._keepitDocumentTrash===id);
  const n=await heads();await live.recover(context);eq('reload family recovery does not echo events',await heads(),n);
  eq('settings remain device-local after family recovery',data.lhnSettings,initial.lhnSettings);sessionStorage.removeItem('family683');sessionStorage.removeItem('family-errors683');
 }else{
  await G.confirmBinding(await G.proposeBinding());context=await G.capture();live=await KeepitSyncLibrary.open(context);peer=await I.open('family-peer',context);await live.capture(context);await syncPeer();
  const migrated=await req(indexedDB.open('keepit-documents'));eq('Documents DB5 upgrades to protocol fence DB6',migrated.version,6);migrated.close();
  eq('DB5 migration preserves metadata',(await D.get('meta','migration-doc')).title,'Original v5 title');
  eq('DB5 migration preserves original file',await (await D.get('files','migration-doc')).blob.text(),'Version5 original file');
  const migrationState=(await source('keepit-documents',B.STATE)).find(s=>s.key[0]==='document'&&s.key[1]==='migration-doc');eq('DB5 migration does not reseed existing revision',migrationState.revision,1);
  const oldHeader=(await D.lifecycle.records()).find(h=>h.id==='migration-undo');eq('DB5 migration preserves old Undo identity',oldHeader.opId,'original-v5-undo-token');eq('DB5 migration preserves Undo snapshot',oldHeader.bundle.meta.title,'Original Undo snapshot');
  await reject('older VERSION5 cannot reopen protocol6',async()=>{const db=await req(indexedDB.open('keepit-documents',5));db.close();});
  const id='trash-family',fixture=await seed(id),before=(await annotations()).find(n=>n.id===id+'-note');
  let result=await trash(id);check('complete remote Trash is not blocked',!result.blocked.some(b=>b.key[1]===id));
  eq('native family lifecycle trashed',await D.lifecycle.state(id),'trashed');
  check('owned note hidden from normal annotation reads',!(await A.getAll()).some(n=>n.id===id+'-note'));
  check('owned note excluded from independent note Trash',!(await A.listTrashed()).some(n=>n.id===id+'-note'));
  let rawNote=(await annotations()).find(n=>n.id===id+'-note');eq('Trash sets ownership marker only',rawNote._keepitDocumentTrash,id);eq('Trash preserves review fields',rawNote.review,before.review);eq('Trash does not forge individual deletion',rawNote.deletedAt,before.deletedAt);
  eq('Trash preserves original binary',await (await D.get('files',id)).blob.text(),await fixture.blob.text());eq('Trash preserves OCR',(await D.get('ocr',id+':1')).result.text,'OCR original');eq('Trash preserves legacy notes',(await D.get('notes',id+'-legacy')).note,'legacy content');
  await reject('late OCR write cannot cross trashed parent',()=>D.put('ocr',{id:id+':2',documentId:id,page:2,result:{text:'late overwrite'}}));
  await reject('independent review cannot cross trashed parent',()=>A.updateReview(id+'-note',{reps:999}));
  let n=await heads();await send();await live.capture(context);eq('remote Trash and retry have no echo',await heads(),n);
  let header=(await D.lifecycle.records()).find(r=>r.id===id);eq('Trash journal completed',header.phase,'done');check('completed Trash journal keeps no transient plan',!header.incoming);
  result=await restore(id);eq('remote Restore native active',await D.lifecycle.state(id),'active');check('restored note visible',(await A.getAll()).some(r=>r.id===id+'-note'));
  rawNote=(await annotations()).find(r=>r.id===id+'-note');check('Restore removes ownership marker',!rawNote._keepitDocumentTrash);eq('Restore preserves review',rawNote.review,before.review);
  check('individually deleted note remains individually deleted',(await A.listTrashed()).some(r=>r.id===id+'-own-trash'));check('individually deleted note not revived by parent Restore',!(await A.getAll()).some(r=>r.id===id+'-own-trash'));
  n=await heads();await live.capture(context);eq('remote Restore null deletedAt is portable and no echo',await heads(),n);
  // Local coordinator and its Undo continue to feed the same causal protocol.
  await D.softDelete(id);await syncPeer();check('local Trash marker exports',(await peer.read('annotation',id+'-note',context)).record.data.parentDeleted);
  await D.restore(id);await syncPeer();eq('local Restore null deletedAt exports',(await peer.read('document',id,context)).record.data.deletedAt,null);
  check('local Restore marker removal exports',!(await peer.read('annotation',id+'-note',context)).record.data.parentDeleted);
  await D.softDelete(id);await syncPeer();const token=await D.purge(id,{snapshot:true});check('local purge produces actual Undo token',!!token?.opId);await syncPeer();eq('local purge exports document tombstone',(await peer.read('document',id,context)).record.operation,'delete');
  check('local Undo still works',await D.restoreSnapshot(token));eq('local Undo restores trashed state',await D.lifecycle.state(id),'trashed');await syncPeer();eq('local Undo exports causal restored document',(await peer.read('document',id,context)).record.operation,'upsert');eq('local Undo retains original bytes',await (await D.get('files',id)).blob.text(),await fixture.blob.text());
  await D.restore(id);await syncPeer();
  // Review edit and parent Trash merge across fields, remain hidden but preserved.
  await A.updateReview(id+'-note',{dueAt:200,reps:3});await trash(id);rawNote=(await annotations()).find(r=>r.id===id+'-note');eq('concurrent review survives incoming parent Trash',rawNote.review.reps,3);eq('concurrent review stays owned/hidden',rawNote._keepitDocumentTrash,id);await syncPeer();await restore(id);
  // A child conflict also fences clean parent/OCR changes until resolution.
  await syncPeer();let edited=await A.getOne(id+'-note');edited.note='local field conflict';await A.updateOne(edited);
  const remoteFamily=await family(id),remoteNote=structuredClone(remoteFamily.find(r=>r.key[1]===id+'-note').record),remoteOCR=structuredClone(remoteFamily.find(r=>r.key[0]==='ocr').record),remoteParent=structuredClone(remoteFamily.find(r=>r.key[0]==='document').record);
  const titleBefore=(await D.get('meta',id)).title;remoteNote.data.note='remote field conflict';remoteOCR.data.result.text='clean remote OCR update';remoteParent.data.title='clean remote parent title';await change([remoteNote,remoteOCR,remoteParent]);result=await send();
  eq('child conflict fences otherwise clean parent title',(await D.get('meta',id)).title,titleBefore);
  eq('child conflict fences otherwise clean OCR',(await D.get('ocr',id+':1')).result.text,'OCR original');
  eq('child conflict preserves native good text',(await A.getOne(id+'-note')).note,'local field conflict');
  let fieldConflict=result.conflicts.find(c=>c.key[1]===id+'-note');await live.resolve(fieldConflict.key,fieldConflict.candidates.find(c=>c.record.data.note==='local field conflict').record,fieldConflict.heads,context);
  eq('resolution releases held parent title',(await D.get('meta',id)).title,'clean remote parent title');
  eq('resolution releases held OCR update',(await D.get('ocr',id+':1')).result.text,'clean remote OCR update');
  // Delete/edit conflict must retain the entire native family, not orphan a child.
  await syncPeer();let local=await A.getOne(id+'-note');local.note='unsent local child edit';await A.updateOne(local);
  let secondLocal=await A.getOne(id+'-own-trash');secondLocal.note='second local child edit';await A.updateOne(secondLocal);
  const saved=(await family(id)).map(r=>structuredClone(r.record));await change(saved.map(gone));result=await send();
  check('child delete/edit conflict is durably accepted',result.conflicts.some(c=>c.key[1]===id+'-note'&&c.reason==='delete-edit'));
  check('child conflict blocks whole parent family',result.blocked.some(b=>b.key[1]===id&&b.reason==='family-conflict'));
  eq('conflicting child keeps native good edit',(await A.getOne(id+'-note')).note,'unsent local child edit');eq('conflicting purge keeps native document',await D.lifecycle.state(id),'active');eq('conflicting purge keeps original bytes',await (await D.get('files',id)).blob.text(),await fixture.blob.text());check('conflicting purge keeps OCR',!!await D.get('ocr',id+':1'));
  await send();eq('retry conflict cannot silently purge',await D.lifecycle.state(id),'active');
  let conflict=result.conflicts.find(c=>c.key[1]===id+'-note');await live.resolve(conflict.key,gone(saved.find(r=>r.entityId===id+'-note')),conflict.heads,context);
  eq('first of two child resolutions cannot partially purge family',await D.lifecycle.state(id),'active');
  eq('resolved child retained until every child conflict resolves',(await A.getOne(id+'-note')).note,'unsent local child edit');
  const secondConflict=(await live.state(context)).conflicts.find(c=>c.key[1]===id+'-own-trash');
  await live.resolve(secondConflict.key,gone(saved.find(r=>r.entityId===id+'-own-trash')),secondConflict.heads,context);
  eq('explicit delete resolution purges native family',await D.lifecycle.state(id),'purged');eq('resolved purge removes file',await D.get('files',id),null);eq('resolved purge removes OCR',await D.get('ocr',id+':1'),null);check('resolved purge removes owned annotations',!(await annotations()).some(r=>r.documentAnchor?.documentId===id));
  await syncPeer();await change(saved,[{sha256:fixture.sha,blob:fixture.blob}]);await send();eq('causal remote restore revives entire document',await D.lifecycle.state(id),'active');eq('causal restore restores owned annotation',(await A.getOne(id+'-note')).note,saved.find(r=>r.entityId===id+'-note').data.note);eq('causal restore restores legacy note',(await D.get('notes',id+'-legacy')).note,'legacy content');
  // Superseding a local Undo snapshot invalidates the token, not just the timer.
  await D.patch(id,{deviceOnly:'PRIVATE_NATIVE_META',thumbnail:'PRIVATE_NATIVE_THUMB'});
  let privateChild=await A.getOne(id+'-note');privateChild.deviceOnly='PRIVATE_NATIVE_ANNOTATION';await A.updateOne(privateChild);
  const privateOCR=await D.get('ocr',id+':1');await D.put('ocr',{...privateOCR,deviceOnly:'PRIVATE_NATIVE_OCR'});
  await D.softDelete(id);await syncPeer();const oldToken=await D.purge(id,{snapshot:true});await syncPeer();
  await send();const unchangedUndo=(await D.lifecycle.records()).find(h=>h.id===id);
  eq('duplicate receive preserves valid local Undo token',unchangedUndo.opId,oldToken.opId);eq('duplicate receive does not restart Undo TTL',unchangedUndo.undoUntil,oldToken.undoUntil);
  const undoRecords=saved.map(r=>{r=structuredClone(r);if(r.entityType==='document')r.data.deletedAt=Date.now();if(r.entityType==='annotation')r.data.parentDeleted=true;return r;});
  await change(undoRecords,[{sha256:fixture.sha,blob:fixture.blob}]);await send();check('old Undo test is still inside six-second TTL',oldToken.undoUntil>Date.now());check('new accepted remote state invalidates old native Undo token',!await D.restoreSnapshot(oldToken));eq('new remote state is still trashed',await D.lifecycle.state(id),'trashed');
  eq('remote causal restore preserves device-only meta from Undo bundle',(await D.get('meta',id)).deviceOnly,'PRIVATE_NATIVE_META');
  eq('remote causal restore preserves device-only annotation from Undo bundle',(await annotations()).find(r=>r.id===id+'-note').deviceOnly,'PRIVATE_NATIVE_ANNOTATION');
  eq('remote causal restore preserves device-only OCR from Undo bundle',(await D.get('ocr',id+':1')).deviceOnly,'PRIVATE_NATIVE_OCR');
  check('device-only Undo fields do not leak in exported history',!JSON.stringify((await live.export(context)).packet).includes('PRIVATE_NATIVE_'));
  // Atomic prepare failure: neither Documents nor annotations may be partially changed.
  const fault='prepare-family';await seed(fault);let nativePut=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='lifecycle'&&value?.id===fault&&value.phase==='pending'&&value.action==='incoming'){this.transaction.abort();}return nativePut.call(this,value,...rest);};
  await reject('incoming prepare transaction abort',()=>trash(fault));IDBObjectStore.prototype.put=nativePut;
  eq('prepare abort keeps parent active',await D.lifecycle.state(fault),'active');check('prepare abort keeps old child ownership',!(await annotations()).find(r=>r.id===fault+'-note')._keepitDocumentTrash);check('prepare abort leaves no pending intent',!(await D.lifecycle.records()).some(r=>r.phase==='pending'));
  await send();eq('retry after prepare abort applies Trash',await D.lifecycle.state(fault),'trashed');
  // Annotation abort leaves a replayable accepted plan; recovery gates API writers.
  const interrupted='annotation-family';await seed(interrupted);nativePut=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='annotations'&&value?.id===interrupted+'-note'&&value._keepitDocumentTrash){this.transaction.abort();}return nativePut.call(this,value,...rest);};
  await reject('incoming annotation transaction abort',()=>trash(interrupted));IDBObjectStore.prototype.put=nativePut;
  header=(await D.lifecycle.records()).find(r=>r.id===interrupted);eq('annotation abort retains pending journal',header.phase,'pending');check('annotation abort parent prepare committed',!!(await D.get('meta',interrupted)).deletedAt);check('annotation abort rolls back child phase',!(await annotations()).find(r=>r.id===interrupted+'-note')._keepitDocumentTrash);
  accountId=null;await A.getAll();header=(await D.lifecycle.records()).find(r=>r.id===interrupted);eq('ordinary owner read first recovers accepted family',header.phase,'done');check('recovered marker complete',(await annotations()).find(r=>r.id===interrupted+'-note')._keepitDocumentTrash===interrupted);
  eq('logout does not strand an already committed family',await D.lifecycle.state(interrupted),'trashed');
  await reject('logout still denies NEW library receive',()=>send());accountId='account-A';context=await G.capture();
  n=await heads();await live.recover(context);eq('annotation replay creates no echo',await heads(),n);
  // Fault the final acknowledgement, then actually reload this document.
  const reload='reload-family';await seed(reload);nativePut=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='lifecycle'&&value?.id===reload&&value.phase==='done'&&value.action==='incoming'){this.transaction.abort();}return nativePut.call(this,value,...rest);};
  await reject('incoming finish transaction abort',()=>trash(reload));IDBObjectStore.prototype.put=nativePut;
  header=(await D.lifecycle.records()).find(r=>r.id===reload);eq('finish abort leaves pending journal',header.phase,'pending');check('finish abort retains completed annotation checkpoint',(await annotations()).find(r=>r.id===reload+'-note')._keepitDocumentTrash===reload);
  eq('settings unchanged through family transitions',data.lhnSettings,initial.lhnSettings);eq('no remote transport during family tests',network,0);
  sessionStorage.setItem('family683',JSON.stringify(tests));sessionStorage.setItem('family-errors683',JSON.stringify(errors));await live.close();await peer.close();location.replace('/qa/family.html?resume=1'+(new URLSearchParams(location.search).has('manual')?'&manual=1':''));return;
 }
}catch(e){tests.push({name:'unexpected failure',pass:false,error:e.stack||e.name+': '+e.message||String(e)});}
try{await live?.close();await peer?.close();}catch{}
const result={version,scope:'Production lifecycle coordinator/journal + live library; real source IDB/WebLocks/page reload, browser/auth/storage mocks over HTTP, not native acceptance',pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,errors};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(tests.filter(t=>!t.pass),null,2);await nativeFetch('/qa/family-results',{method:'POST',body:JSON.stringify(result)});
})();
