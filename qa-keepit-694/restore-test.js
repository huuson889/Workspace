'use strict';
(async()=>{
const tests=[],cases=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,ok)=>{tests.push({name,pass:!!ok});if(!ok)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const wait=async(fn,name)=>{for(let i=0;i<800;i++){if(await fn())return;await sleep(25);}throw Error('timeout '+name);};
const S=KeepitDocumentsStore,A=LHN_ANNOTATIONS,L=LHN_DOCUMENT_LIFECYCLE;
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
const rawNote=async id=>{const db=await req(indexedDB.open('local-highlight-notes'));try{return await req(db.transaction('annotations').objectStore('annotations').get(id));}finally{db.close();}};
const original=browser.runtime.sendMessage;
browser.runtime.sendMessage=async msg=>{
 if(msg.type==='KEEPIT_DOCUMENT_LIFECYCLE')return L.handle(msg,{id:browser.runtime.id,url:browser.runtime.getURL('pages/documents.html')});
 if(msg.type==='GET_ALL')return A.getAll();if(msg.type==='GET_ONE')return A.getOne(msg.id);
 return original(msg);
};
try{
 await L.recover();
 const f=document.createElement('iframe');f.width=1512;f.height=900;f.src='/pages/documents.html';document.getElementById('mount').append(f);
 await wait(()=>f.contentWindow?.KeepitDocuments&&!f.contentDocument.documentElement.classList.contains('documents-loading'),'boot');
 const w=f.contentWindow,d=w.document,api=w.KeepitDocuments,store=w.KeepitDocumentsStore;
 w.browser.runtime.sendMessage=browser.runtime.sendMessage;
 const blob=await(await fetch('/qa/fixture.pdf')).blob(),file=new w.File([blob],'document.pdf',{type:'application/pdf'});
 const before=await api.importFiles([file]);check('new file imports',before.added===1&&!before.error);const id=api.state.documentId;await api.close();
 const live=await A.addOne({url:'https://example.test/original',quote:'example',note:'preserve note',review:{score:3,interval:12},documentAnchor:{documentId:id,page:1}});
 const deleted=await A.addOne({url:'https://example.test/original',quote:'deleted',note:'independent',deletedAt:123,documentAnchor:{documentId:id,page:1}});
 await S.put('ocr',{id:id+':1',documentId:id,page:1,result:{text:'OCR preserve'}});await S.put('notes',{id:id+':legacy',documentId:id,note:'legacy preserve'});
 const trash=async()=>{await store.softDelete(id);check('trash hides child',!(await A.getAll()).some(n=>n.id===live.id));};
 const visible=()=>d.getElementById('restoreWrap')?.open;
 const start=async()=>{const pending=api.importFiles([new w.File([blob],'renamed.pdf',{type:'application/pdf'})]);await wait(visible,'restore prompt');await sleep(380);return {pending};};
 await trash();const meta=await S.get('meta',id),note=await rawNote(live.id);
 let p=await start();check('trashed duplicate does not open viewer',!d.getElementById('viewer').classList.contains('show'));eq('prompt uses original title',d.getElementById('restoreName').textContent,meta.title);
 check('cancel has safe default focus',d.activeElement.id==='restoreCancel');d.getElementById('restoreCancel').click();let result=await p.pending;
 eq('cancel leaves metadata exactly intact',await S.get('meta',id),meta);eq('cancel leaves annotation exactly intact',await rawNote(live.id),note);eq('cancel reports no opened document',result.documentId,'');check('cancel leaves viewer closed',!d.getElementById('viewer').classList.contains('show'));
 p=await start();d.getElementById('restoreOpen').focus();eq('native dialog action can receive focus',d.activeElement.id,'restoreOpen');d.getElementById('restoreWrap').dispatchEvent(new w.Event('cancel',{cancelable:true}));await p.pending;check('native cancel event dismisses without restore',(await S.get('meta',id)).deletedAt===meta.deletedAt);
 for(const language of ['en','vi','ko']){
  await browser.storage.local.set({lhnSettings:{language,sidebarTheme:'light'}});await sleep(100);p=await start();check(language+' has translated title',d.getElementById('restoreTitle').textContent===LHN_LANGUAGES.t('docs_inTrashTitle',{},language));d.getElementById('restoreCancel').click();await p.pending;
 }
 await browser.storage.local.set({lhnSettings:{language:'vi',sidebarTheme:'light'}});await sleep(100);
 for(const width of [1512,390])for(const dark of [false,true]){
  f.width=width;f.height=width===390?844:900;if(d.documentElement.classList.contains('dark')!==dark){d.getElementById('libraryTheme').click();await wait(()=>d.documentElement.classList.contains('dark')===dark,'theme');}
  p=await start();const modal=d.querySelector('#restoreWrap form'),r=modal.getBoundingClientRect(),cancel=d.getElementById('restoreCancel').getBoundingClientRect(),accept=d.getElementById('restoreOpen').getBoundingClientRect();
  check(width+' '+dark+' modal inside frame',r.left>=0&&r.right<=width&&r.top>=0&&r.bottom<=f.height);check(width+' '+dark+' actions do not overlap',cancel.right<=accept.left+1&&accept.right<=r.right);cases.push({width,dark,modal:{x:r.x,y:r.y,width:r.width,height:r.height}});d.getElementById('restoreCancel').click();await p.pending;
 }
 p=await start();d.getElementById('restoreOpen').click();result=await p.pending;await wait(()=>d.getElementById('viewer').dataset.nativeReady==='true','restored render');
 check('restore opens same identity',api.state.documentId===id&&result.documentId===id);check('restore does not duplicate metadata',(await S.all('meta')).filter(m=>m.id===id).length===1);check('restore cleared Trash through lifecycle',!(await S.get('meta',id)).deletedAt&&(await S.lifecycle.records()).find(h=>h.id===id).state==='active');
 check('original bytes preserved',await(await S.get('files',id)).blob.text()===await blob.text());eq('review and annotation preserved',(await rawNote(live.id)).review,note.review);check('live child visible',(await A.getAll()).some(n=>n.id===live.id));eq('independently deleted note remains deleted',(await rawNote(deleted.id)).deletedAt,123);eq('OCR preserved',(await S.get('ocr',id+':1')).result.text,'OCR preserve');eq('legacy note preserved',(await S.get('notes',id+':legacy')).note,'legacy preserve');
 await api.close();result=await api.importFiles([file]);check('active duplicate opens without prompt',!visible()&&result.skipped===1&&result.documentId===id);await api.close();await trash();
 // Requests via API and the parent message share the same guarded opener.
 let opening=api.open(id);await wait(visible,'direct open prompt');d.getElementById('restoreCancel').click();eq('direct opener cancel returns false',await opening,false);
 const imports=[];const onImported=event=>{if(event.source===w&&event.data?.type==='KEEPIT_DOCUMENTS_IMPORTED')imports.push(event.data);};addEventListener('message',onImported);
 w.postMessage({type:'KEEPIT_DOCUMENTS_IMPORT_FILES',files:[file]},location.origin);await wait(visible,'bridge prompt');d.getElementById('restoreCancel').click();await wait(()=>imports.length===1,'bridge completed');eq('parent import cancel never reports previous V.doc',imports[0].documentId,'');check('parent import cancel keeps trash',!!(await S.get('meta',id)).deletedAt);removeEventListener('message',onImported);
 w.postMessage({type:'KEEPIT_DOCUMENTS_OPEN',id},location.origin);await wait(visible,'parent open prompt');d.getElementById('restoreCancel').click();await sleep(80);check('parent direct open cancel leaves viewer closed',!d.getElementById('viewer').classList.contains('show'));
 p=await start();w.postMessage({type:'KEEPIT_DOCUMENTS_IMPORT_CANCEL'},location.origin);await p.pending;check('parent import cancel closes pending consent',!visible());check('parent import cancel leaves source trashed',!!(await S.get('meta',id)).deletedAt);
 p=await start();const send=browser.runtime.sendMessage;browser.runtime.sendMessage=w.browser.runtime.sendMessage=async msg=>msg.type==='KEEPIT_DOCUMENT_LIFECYCLE'?{ok:false}:send(msg);d.getElementById('restoreOpen').click();result=await p.pending;browser.runtime.sendMessage=w.browser.runtime.sendMessage=send;
 check('restore failure does not open viewer',!d.getElementById('viewer').classList.contains('show'));check('restore failure remains trashed',!!(await S.get('meta',id)).deletedAt);eq('failed open does not report stale documentId',result.documentId,'');check('restore failure shows error',d.getElementById('errWrap').classList.contains('show'));d.getElementById('errOk').click();
 p=await start();await store.purge(id,{snapshot:false});d.getElementById('restoreOpen').click();result=await p.pending;check('purged during consent is not resurrected',!await S.get('meta',id));check('purged during consent does not open viewer',!d.getElementById('viewer').classList.contains('show'));eq('purged during consent no stale open result',result.documentId,'');d.getElementById('errOk').click();
 result=await api.importFiles([file]);check('explicit import after permanent purge is fresh file',result.added===1&&result.documentId===id);check('fresh import does not resurrect removed child',!await rawNote(live.id));
 check('console and page errors empty',QA_ENV.errors.length===0);
}catch(e){tests.push({name:'unexpected failure',pass:false,error:e.stack||String(e)});}
const result={version:(await(await fetch('/manifest.json')).json()).version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,cases,errors:QA_ENV.errors,scope:'Production UI/controller/renderer and lifecycle/store/annotations, real IDB/WebLocks, HTTP browser/storage/runtime mocks. Not native extension acceptance.'};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/restore-results',{method:'POST',body:JSON.stringify(result)});
})();
