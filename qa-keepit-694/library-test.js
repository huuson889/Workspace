'use strict';
(async()=>{
const version=(await(await fetch('/manifest.json')).json()).version;
const resumed=!!sessionStorage.getItem('library682'),tests=JSON.parse(sessionStorage.getItem('library682')||'[]'),errors=JSON.parse(resumed?sessionStorage.getItem('library-errors683')||'[]':'[]');
const check=(name,value)=>{tests.push({name,pass:!!value});if(!value)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const reject=async(name,fn)=>{let caught=false;try{await fn();}catch(e){caught=e.code||e.message;}check(name+' rejected',!!caught);return caught;};
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
const raw=async(slot,store)=>{const db=await req(indexedDB.open('keepit-sync-replica:'+slot));try{return await req(db.transaction(store).objectStore(store).getAll());}finally{db.close();}};
const script=src=>new Promise((res,rej)=>{const el=document.createElement('script');el.src='/source/'+src;el.onload=res;el.onerror=rej;document.head.append(el);});
const initial={lhnSettings:{language:'vi',theme:'dark',key:'PRIVATE_SETTINGS'},lhnIndexedDbMigrationV1:true,secret:'PRIVATE_AUTH',cache:{text:'PRIVATE_CACHE'},lhnFavorites:['https://example.test/page'],lhnFavoriteNotes:['favorite-note'],lhnFavoriteVideos:[{videoId:'video01',title:'Video',addedAt:1}],
 'dictation:video01':{version:1,title:'Lesson',lessonNote:'Tiếng Việt 한국어',current:1,progressByMode:{typing:{current:1,solved:[0]},speaking:{current:0,solved:[]}},unifiedScores:{typing:{0:90},speaking:{}}},
 'dictation:session-index:v1':{version:1,sessions:[{sessionId:'youtube:video01',sourceType:'youtube',sourceId:'video01',title:'Session',currentIndex:1,totalCount:3,solvedCount:1,updatedAt:1}]}};
let data=resumed?JSON.parse(localStorage.getItem('library-data682')):structuredClone(initial);const persist=()=>localStorage.setItem('library-data682',JSON.stringify(data));persist();
window.browser={runtime:{id:'qa681',getURL:p=>location.origin+'/source/'+p},storage:{local:{get:async keys=>structuredClone(Object.fromEntries((keys==null?Object.keys(data):[].concat(keys)).filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]]))),getKeys:async()=>Object.keys(data),set:async v=>{Object.assign(data,structuredClone(v));persist();},remove:async keys=>{for(const key of [].concat(keys))delete data[key];persist();}},onChanged:{addListener:()=>{}}}};
window.LHN_MESSAGING={sendMessage:async m=>m.type==='KEEPIT_DOCUMENT_LIFECYCLE'?LHN_DOCUMENT_LIFECYCLE.handle(m,{id:'qa681',url:browser.runtime.getURL('pages/dashboard.html')}):m.type==='KEEPIT_LOCAL_DATA'?LHN_STORAGE_DATA.handle(m,{id:'qa681',url:browser.runtime.getURL('pages/dashboard.html')}):{}};
let epoch=crypto.randomUUID(),accountId='account-A',expiry=Date.now()+3600000;
window.LHN_AUTH={localIdentity:async()=>accountId?{accountId,sessionEpoch:epoch,expiresAt:expiry}:null,isIdentityCurrent:c=>!!accountId&&c.sessionEpoch===epoch&&c.accountId===accountId&&c.expiresAt>Date.now()};
const nativeFetch=fetch.bind(window);let network=0;window.fetch=(url,opts)=>{if(/^https?:/.test(String(url))){network++;throw Error('network forbidden');}return nativeFetch(url,opts);};
let handles=[];
let context,live,peer;
try{
 if(!resumed)for(const db of await indexedDB.databases())await req(indexedDB.deleteDatabase(db.name));
 for(const p of ['js/core/defaults.js','js/core/config.js','js/core/local-outbox.js','js/core/sync-payload.js','js/dashboard/documents-store.js','js/background/annotations.js','js/background/document-lifecycle.js','js/background/storage-data.js','js/core/local-data.js','js/background/sync-scope.js','js/background/sync-batch.js','js/core/sync-merge.js','js/background/sync-inbox.js','js/core/sync-native.js','js/background/sync-sources.js','js/background/sync-library.js'])await script(p);
 const P=KeepitSyncPayload,G=KeepitSyncScope,I=KeepitSyncInbox;
 const annotation=(id,fields={})=>P.project('annotation',id,{url:'https://example.test/live',quote:'Live quote',note:'base note',title:'base title',updatedAt:1,...fields});
 const gone=record=>({...structuredClone(record),operation:'delete',data:null});
 const remoteWrite=async(record,intent='edit',blobs=[])=>{const row=await peer.read(record.entityType,record.entityId,context);return peer.write(record,context,{expectedHeads:row?.heads||[],intent,blobs});};
 const send=async()=>{const out=await peer.export(context);return live.receive(out.packet,out.blobs,context);};
 const syncPeer=async()=>{const out=await live.export(context);return peer.receive(out.packet,out.blobs,context);};
 if(resumed){
  context=await G.capture();live=await KeepitSyncLibrary.open(context);peer=await I.open('peer-library',context);
  const result=await live.recover(context);eq('reload replays pending replica into actual source',(await LHN_ANNOTATIONS.getOne('reload-live')).note,'durable remote content');
  const n=(await live.state(context)).eventCount;await live.recover(context);eq('reload recovery creates no echo',(await live.state(context)).eventCount,n);
  eq('reload recovery keeps unrelated settings',data.lhnSettings,initial.lhnSettings);
  sessionStorage.removeItem('library682');sessionStorage.removeItem('library-errors683');
 }else{
  await G.confirmBinding(await G.proposeBinding());context=await G.capture();
  live=await KeepitSyncLibrary.open(context);peer=await I.open('peer-library',context);
  const first=await live.capture(context);check('existing native favorites and lessons captured',first.captured>0);
  const firstCount=(await live.state(context)).eventCount;await live.capture(context);eq('unchanged source capture no echo',(await live.state(context)).eventCount,firstCount);
  eq('settings unchanged by capture',data.lhnSettings,initial.lhnSettings);check('credentials excluded from export',!JSON.stringify((await live.export(context)).packet).includes('PRIVATE_'));
  await remoteWrite(annotation('remote-note'));let result=await send();eq('incoming note applied to actual annotation store',(await LHN_ANNOTATIONS.getOne('remote-note')).note,'base note');check('actual note reports applied',result.applied.some(k=>k[1]==='remote-note'));
  const localDB=await req(indexedDB.open('local-highlight-notes'));eq('remote-created note has no local outbox marker',await req(localDB.transaction(KeepitLocalOutbox.OUTBOX).objectStore(KeepitLocalOutbox.OUTBOX).get(['annotation','remote-note'])),undefined);localDB.close();
  const beforeRepeat=(await live.state(context)).eventCount;await send();await live.capture(context);eq('receiving twice neither duplicates nor echoes',(await live.state(context)).eventCount,beforeRepeat);
  await syncPeer();
  let local=await LHN_ANNOTATIONS.getOne('remote-note');local.note='local independent';await LHN_ANNOTATIONS.updateOne(local);
  let remote=structuredClone((await peer.read('annotation','remote-note',context)).record);remote.data.title='remote independent';await remoteWrite(remote);
  result=await send();local=await LHN_ANNOTATIONS.getOne('remote-note');eq('native local field retained after merge',local.note,'local independent');eq('native remote field applied after merge',local.title,'remote independent');
  await syncPeer();local.note='local same-field';await LHN_ANNOTATIONS.updateOne(local);remote=structuredClone((await peer.read('annotation','remote-note',context)).record);remote.data.note='remote same-field';await remoteWrite(remote);result=await send();
  eq('native same-field conflict leaves good local value',(await LHN_ANNOTATIONS.getOne('remote-note')).note,'local same-field');check('both native conflict candidates exposed',result.conflicts.find(c=>c.key[1]==='remote-note').candidates.length===2);
  local=await LHN_ANNOTATIONS.getOne('remote-note');local.note='local revised while conflicted';await LHN_ANNOTATIONS.updateOne(local);result=await send();
  eq('editing a conflicted native source is not silent resolution',result.conflicts.find(c=>c.key[1]==='remote-note').candidates.length,2);
  eq('latest local conflict branch preserved',(await LHN_ANNOTATIONS.getOne('remote-note')).note,'local revised while conflicted');
  let conflict=result.conflicts.find(c=>c.key[1]==='remote-note');remote.data.note='explicit chosen content';await live.resolve(conflict.key,remote,conflict.heads,context);eq('explicit resolution reaches native source',(await LHN_ANNOTATIONS.getOne('remote-note')).note,'explicit chosen content');
  await syncPeer();local=await LHN_ANNOTATIONS.getOne('remote-note');await LHN_ANNOTATIONS.deleteOne(local.id);remote=structuredClone((await peer.read('annotation','remote-note',context)).record);remote.data.note='offline edit versus delete';await remoteWrite(remote);result=await send();eq('remote stale edit cannot resurrect actual deleted note',await LHN_ANNOTATIONS.getOne('remote-note'),undefined);check('delete-edit conflict exposed',result.conflicts.some(c=>c.reason==='delete-edit'));
  conflict=result.conflicts.find(c=>c.key[1]==='remote-note');await live.resolve(conflict.key,gone(remote),conflict.heads,context);await syncPeer();await remoteWrite(remote,'restore');await send();eq('explicit causal restore reaches actual source',(await LHN_ANNOTATIONS.getOne('remote-note')).note,'offline edit versus delete');
  // Every portable storage entity kind uses the real existing owner/journal.
  const storageRecords=[P.project('favorite-page','https://example.test/remote','https://example.test/remote'),P.project('favorite-note','remote-favorite','remote-favorite'),P.project('favorite-media','video:remote22',{title:'Remote media'}),P.project('study-lesson','remote22',{version:1,lessonNote:'Remote lesson',current:3}),P.project('study-session','youtube:remote22',{title:'Remote session',currentIndex:3,totalCount:10})];
  for(const record of storageRecords)await remoteWrite(record);
  await send();check('remote favorite merged with existing favorites',data.lhnFavorites.includes('https://example.test/page')&&data.lhnFavorites.includes('https://example.test/remote'));check('remote favorite note native',data.lhnFavoriteNotes.includes('remote-favorite'));check('remote media native',data.lhnFavoriteVideos.some(v=>v.videoId==='remote22'));
  eq('remote lesson native',data['dictation:remote22'].lessonNote,'Remote lesson');check('remote session native',data['dictation:session-index:v1'].sessions.some(s=>s.sessionId==='youtube:remote22'));
  let count=(await live.state(context)).eventCount;await live.capture(context);eq('owner reconciliation does not echo storage imports',(await live.state(context)).eventCount,count);
  const key='dictation:remote22',before=structuredClone(data[key]);await LHN_STORAGE_DATA.set({...{[key]:{...before,lessonNote:'native lesson edit',privateDeviceField:'KEEP_ME'}}},{[key]:before});await syncPeer();eq('native learning edit exported',(await peer.read('study-lesson','youtube:remote22',context)).record.data.lessonNote,'native lesson edit');
  remote=structuredClone((await peer.read('study-lesson','youtube:remote22',context)).record);remote.data.current=4;await remoteWrite(remote);await send();eq('remote patch retains nonportable native field',data[key].privateDeviceField,'KEEP_ME');eq('remote patch applies portable native field',data[key].current,4);
  const web='https://example.test/web-study';await remoteWrite(P.project('study-lesson','web-0',{version:1,url:web,lessonNote:'Web lesson'}));await remoteWrite(P.project('study-session','web:web-0',{url:web,title:'Web session'}));await send();const wa=KeepitSyncNative.address(P.project('study-lesson','web-0',{url:web}));eq('web lesson mapped to app native hash key',data[wa.store].url,web);check('web session mapped with source URL',data['dictation:session-index:v1'].sessions.some(s=>s.sourceType==='web'&&s.url===web));
  // Original binary, metadata, owned annotation, legacy note and OCR.
  const blob=new Blob(['Original binary PDF bytes Tiếng Việt 한국어'],{type:'application/pdf'}),sha=await P.digest(await blob.arrayBuffer());
  const doc=P.project('document','remote-doc',{name:'Remote.pdf',title:'Remote PDF',type:'pdf',bytes:blob.size,pages:1});doc.data.file={sha256:sha,bytes:blob.size,mime:'application/pdf'};await remoteWrite(doc,'edit',[{sha256:sha,blob}]);
  const owned=P.project('annotation','remote-owned',{quote:'owned',note:'owned note',documentAnchor:{documentId:'remote-doc',page:1,segments:[{page:1,index:0,start:0,end:2,quote:'ow'}]}},{parentId:'remote-doc'});
  const ocr=P.project('ocr','remote-doc:1',{documentId:'remote-doc',page:1,schema:1,result:{text:'Remote stored OCR'}},{parentId:'remote-doc'}),note=P.project('document-note','remote-legacy',{documentId:'remote-doc',page:1,note:'Remote legacy note'},{parentId:'remote-doc'});
  for(const record of [owned,ocr,note])await remoteWrite(record);result=await send();
  eq('original file in actual documents store',await (await KeepitDocumentsStore.get('files','remote-doc')).blob.text(),await blob.text());eq('OCR in actual documents store',(await KeepitDocumentsStore.get('ocr','remote-doc:1')).result.text,'Remote stored OCR');eq('legacy note actual source',(await KeepitDocumentsStore.get('notes','remote-legacy')).note,'Remote legacy note');
  const nativeDoc=await KeepitDocumentsStore.get('meta','remote-doc'),nativeOwned=await LHN_ANNOTATIONS.getOne('remote-owned');check('owned annotation rewritten to own installation',nativeOwned.url.startsWith(browser.runtime.getURL('pages/dashboard.html')));eq('owned annotation uses receiver document sourceKey',new URL(nativeOwned.url).searchParams.get('document'),nativeDoc.sourceKey);
  count=(await live.state(context)).eventCount;await live.capture(context);eq('binary/owned annotation imports do not echo',(await live.state(context)).eventCount,count);
  // Source lifecycle safety: reject remote Trash transitions, retain candidate.
  let trashDoc=structuredClone((await peer.read('document','remote-doc',context)).record);trashDoc.data.deletedAt=1234;await remoteWrite(trashDoc);result=await send();
  check('incomplete remote Trash family blocked',result.blocked.some(b=>b.reason==='incoming-lifecycle-incomplete'));
  check('blocked document Trash leaves actual metadata active',!(await KeepitDocumentsStore.get('meta','remote-doc')).deletedAt);
  delete trashDoc.data.deletedAt;await remoteWrite(trashDoc);await send();
  // Local-only caches/unknown fields survive portable replacement/deletion.
  await KeepitDocumentsStore.patch('remote-doc',{thumbnail:'DEVICE_THUMB',deviceOnly:'KEEP_DOC_FIELD'});await syncPeer();
  remote=structuredClone((await peer.read('document','remote-doc',context)).record);remote.data.title='Remote revised title';await remoteWrite(remote);await send();
  eq('document private thumbnail retained',(await KeepitDocumentsStore.get('meta','remote-doc')).thumbnail,'DEVICE_THUMB');
  eq('document unknown field retained',(await KeepitDocumentsStore.get('meta','remote-doc')).deviceOnly,'KEEP_DOC_FIELD');
  count=(await live.state(context)).eventCount;await live.capture(context);eq('cache-only changes and remote update do not echo',(await live.state(context)).eventCount,count);
  // A remote delete includes all owned records in one validated causal packet.
  const ownedRows=(await peer.state(context)).entities.filter(r=>r.record?.parentId==='remote-doc'||r.key[0]==='document'&&r.key[1]==='remote-doc');
  await peer.writeMany(ownedRows.map(r=>({record:gone(r.record),expectedHeads:r.heads,intent:'delete'})),[],context);result=await send();
  eq('remote document removed from actual metadata',await KeepitDocumentsStore.get('meta','remote-doc'),null);
  eq('remote original file removed from actual files',await KeepitDocumentsStore.get('files','remote-doc'),null);
  eq('remote owned annotation removed',await LHN_ANNOTATIONS.getOne('remote-owned'),undefined);
  eq('remote OCR removed',await KeepitDocumentsStore.get('ocr','remote-doc:1'),null);
  eq('remote legacy child removed',await KeepitDocumentsStore.get('notes','remote-legacy'),null);
  eq('remote purge establishes native lifecycle tombstone',await KeepitDocumentsStore.lifecycle.state('remote-doc'),'purged');
  await send();eq('retry deleted document cannot resurrect bytes',await KeepitDocumentsStore.get('files','remote-doc'),null);
  const deleteCount=(await live.state(context)).eventCount;await live.capture(context);eq('child and parent deletes do not echo',(await live.state(context)).eventCount,deleteCount);
  // Causal restore retains the native safety header and original file bytes.
  await remoteWrite(doc,'restore',[{sha256:sha,blob}]);await send();eq('causal original document restore reaches actual source',await (await KeepitDocumentsStore.get('files','remote-doc')).blob.text(),await blob.text());
  eq('causal restore marks native lifecycle active',await KeepitDocumentsStore.lifecycle.state('remote-doc'),'active');
  // Incoming local-source divergence is exported before applying, never replaced.
  await syncPeer();const stateBeforeStorage=structuredClone(data['dictation:remote22']);
  await LHN_STORAGE_DATA.set({'dictation:remote22':{...stateBeforeStorage,lessonNote:'local concurrent learning'}},{'dictation:remote22':stateBeforeStorage});
  remote=structuredClone((await peer.read('study-lesson','youtube:remote22',context)).record);remote.data.current=9;await remoteWrite(remote);await send();
  eq('independent learning local note retained',data['dictation:remote22'].lessonNote,'local concurrent learning');eq('independent learning remote current merged',data['dictation:remote22'].current,9);
  // storage.local write succeeds but IDB checkpoint fails: durable owner replay.
  await remoteWrite(P.project('study-lesson','fault222',{version:1,lessonNote:'recover actual storage'}));
  let nativePut=IDBObjectStore.prototype.put,failStorage=true;
  IDBObjectStore.prototype.put=function(value,...rest){if(failStorage&&this.name===KeepitLocalOutbox.STATE&&value?.key?.[0]==='$incoming'&&value.key[2]==='fault222'){failStorage=false;this.transaction.abort();}return nativePut.call(this,value,...rest);};
  await reject('storage checkpoint abort reported',()=>send());IDBObjectStore.prototype.put=nativePut;
  eq('storage source may precede failed checkpoint honestly',data['dictation:fault222'].lessonNote,'recover actual storage');
  const storageDB=await req(indexedDB.open('keepit-storage-data'));
  eq('failed checkpoint leaves durable owner intent',(await req(storageDB.transaction('intents').objectStore('intents').getAll())).length,1);
  await live.recover(context);eq('owner replay clears pending intent',(await req(storageDB.transaction('intents').objectStore('intents').getAll())).length,0);storageDB.close();
  count=(await live.state(context)).eventCount;await live.recover(context);eq('storage checkpoint recovery creates no echo',(await live.state(context)).eventCount,count);
  // Deleting a favorite touches only that member, not the existing local set.
  await remoteWrite(gone(storageRecords[0]),'delete');await send();check('favorite deletion removes only remote member',!data.lhnFavorites.includes('https://example.test/remote')&&data.lhnFavorites.includes('https://example.test/page'));
  // Bad package cannot change source rows; exact source checkpoint is atomic.
  let bad=await peer.export(context);bad.packet.events[0].hash='0'.repeat(64);const safe=JSON.stringify(await LHN_ANNOTATIONS.getAll());await reject('corrupt incoming packet',()=>live.receive(bad.packet,bad.blobs,context));eq('corrupt packet preserves actual source',JSON.stringify(await LHN_ANNOTATIONS.getAll()),safe);
  const savedEpoch=epoch;epoch=crypto.randomUUID();await reject('stale context cannot mutate actual library',()=>send());epoch=savedEpoch;accountId='account-B';await reject('other account denied actual library',()=>live.recover(context));accountId='account-A';context=await G.capture();
  // Auth changes between durable storage intent and source apply quarantine it.
  await remoteWrite(P.project('study-lesson','auth2222',{version:1,lessonNote:'guarded remote learning'}));
  const priorEpoch=epoch,putBeforeAuth=IDBObjectStore.prototype.put;let authFault=false;
  IDBObjectStore.prototype.put=function(value,...rest){const result=putBeforeAuth.call(this,value,...rest);if(this.name==='intents'&&value?.incoming?.key?.[1]==='auth2222'){authFault=true;epoch=crypto.randomUUID();}return result;};
  result=await send();IDBObjectStore.prototype.put=putBeforeAuth;check('auth fault reached storage prepare',authFault);
  eq('auth changed after prepare cannot write learning source',data['dictation:auth2222'],undefined);
  check('auth-changed receive reports blocked not success',result.blocked.some(b=>b.reason==='incoming-stale-context'));
  epoch=priorEpoch;context=await G.capture();await live.recover(context);eq('fresh valid context can safely retry candidate',data['dictation:auth2222'].lessonNote,'guarded remote learning');
  // Hash aliases must never overwrite a different web lesson occupying its key.
  const aliasURL='https://example.test/native-alias',aliasAddress=KeepitSyncNative.address(P.project('study-lesson','web-0',{url:aliasURL}));
  await LHN_STORAGE_DATA.set({[aliasAddress.store]:{version:1,url:'https://example.test/different-existing-url',lessonNote:'local alias occupant'}},{});
  await remoteWrite(P.project('study-lesson','web-0',{url:aliasURL,lessonNote:'remote alias candidate'}));result=await send();
  check('native web hash alias blocked',result.blocked.some(b=>b.reason==='incoming-native-alias'));
  eq('native web alias occupant not overwritten',data[aliasAddress.store].lessonNote,'local alias occupant');
  // Separate handles serialize source+replica operations with a shared lock.
  await remoteWrite(annotation('second-handle'));const out2=await peer.export(context),otherLive=await KeepitSyncLibrary.open(context);
  const double=await Promise.all([live.receive(out2.packet,out2.blobs,context),otherLive.receive(out2.packet,out2.blobs,context)]);
  eq('second handle sees one actual source record',(await LHN_ANNOTATIONS.getAll()).filter(n=>n.id==='second-handle').length,1);
  check('one of concurrent receives is a duplicate',double.some(r=>r.received.duplicate));await otherLive.close();
  // Inject actual source transaction failure after replica receive, not before.
  await remoteWrite(annotation('reload-live',{note:'durable remote content'}));const out=await peer.export(context),original=IDBObjectStore.prototype.put;
  let interrupted=false;IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='annotations'&&value?.id==='reload-live'){interrupted=true;this.transaction.abort();}return original.call(this,value,...rest);};
  await reject('injected native commit interruption',()=>live.receive(out.packet,out.blobs,context));IDBObjectStore.prototype.put=original;check('fault reached actual source transaction',interrupted);eq('aborted source write leaves no partial note',await LHN_ANNOTATIONS.getOne('reload-live'),undefined);
  const failedDB=await req(indexedDB.open('local-highlight-notes'));
  eq('native abort rolls back incoming checkpoint',await req(failedDB.transaction(KeepitLocalOutbox.STATE).objectStore(KeepitLocalOutbox.STATE).get(['$incoming','annotation','reload-live'])),undefined);
  eq('native abort rolls back revision state',await req(failedDB.transaction(KeepitLocalOutbox.STATE).objectStore(KeepitLocalOutbox.STATE).get(['annotation','reload-live'])),undefined);failedDB.close();
  // Durable replica contains the received version, no loss despite source abort.
  eq('received record durable before interrupted source commit',(await live.state(context)).entities.find(r=>r.key[1]==='reload-live').record.data.note,'durable remote content');
  eq('all original settings still local',data.lhnSettings,initial.lhnSettings);eq('no transport network used',network,0);
  sessionStorage.setItem('library682',JSON.stringify(tests));sessionStorage.setItem('library-errors683',JSON.stringify(errors));await live.close();await peer.close();location.replace('/qa/library.html?resume=1'+(new URLSearchParams(location.search).has('manual')?'&manual=1':''));return;
 }
}catch(e){tests.push({name:'unexpected failure',pass:false,error:e.stack});}
try{await live?.close();await peer?.close();}catch{}
const result={version,scope:'Production live-source adapter and library API; actual native source schemas/IDB/WebLocks, HTTP mocked browser/storage/auth; not unpacked extension/Drive acceptance',pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,errors,tests};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(tests.filter(t=>!t.pass),null,2);await nativeFetch('/qa/library-results',{method:'POST',body:JSON.stringify(result)});
})();
