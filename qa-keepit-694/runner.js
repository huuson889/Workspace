'use strict';
(async()=>{
const checks=[],cases=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));let current,fixtureId;
const check=(name,condition)=>{checks.push({name,pass:!!condition});if(!condition)throw Error(name);};
const wait=async(fn,label)=>{for(let i=0;i<700;i++){try{if(await fn())return;}catch{}await sleep(30);}throw Error('Timeout: '+label);};
const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
const start=async(width,height,baseline=false,failOwnerReady=false)=>{
 document.getElementById('mount').replaceChildren();
 window.QA_ENV={failOwnerReady,state:{lhnSettings:{language:'vi',sidebarTheme:'light'},lhnBottomBar:{coachSeen:true},touchBarIntroSeen:true,lhnDocumentsPager:'hide','dictation:session-index:v1':{version:1,sessions:[]}},listeners:[],storageListeners:[],errors:[],messages:[],profile:null};
 const f=document.createElement('iframe');f.width=width;f.height=height;f.src='/pages/dashboard.html?view=documents'+(baseline?'&baseline=675':'');document.getElementById('mount').append(f);current=f;
 await wait(()=>f.contentWindow?.document.getElementById('dashboardDocumentsFrame')?.contentWindow?.KeepitDocuments,'Dashboard and Documents boot');
 const w=f.contentWindow,d=w.document,inner=d.getElementById('dashboardDocumentsFrame'),v=inner.contentWindow;
 await wait(()=>!v.document.documentElement.classList.contains('documents-loading')&&!d.documentElement.classList.contains('dashboard-theme-pending'),'boot loading ends');
 const blob=await (await fetch('/qa/fixture.pdf')).blob();
 const outcome=await v.KeepitDocuments.importFiles([new v.File([blob],'677 viewer regression.pdf',{type:'application/pdf'})]);
 if(outcome.error)throw Error('Import: '+outcome.error);
 const id=v.KeepitDocuments.state.documentId;fixtureId=id;
 await v.KeepitDocuments.close();
 await wait(()=>v.document.querySelector('#grid [data-open="'+id+'"]'),'library card from real IDB');
 return {f,w,d,inner,v,id,E:QA_ENV,width,height};
};
const open=async c=>{c.v.document.querySelector('#grid [data-open="'+c.id+'"]').click();await wait(()=>c.v.document.getElementById('viewer').dataset.nativeReady==='true','real PDF render and native viewer ready');await sleep(100);};
try{
 let c=await start(1512,900,false,true);await open(c);check('journal unavailable still allows PDF viewer read UI',c.d.body.classList.contains('documents-viewer-open'));check('journal unavailable does not cause page errors',c.E.errors.length===0);c.v.document.getElementById('vBack').click();await sleep(100);
 for(const [width,height]of [[1512,900],[390,844]])for(const dark of [false,true]){
  const tag=`${width}x${height} ${dark?'dark':'light'}`;document.getElementById('status').textContent='Testing '+tag;
  c=await start(width,height);if(dark)c.d.getElementById('dashboardSidebarThemeToggle').click();await wait(()=>c.d.documentElement.classList.contains('dark')===dark&&c.v.document.documentElement.classList.contains('dark')===dark,'app theme toggle sync');check(tag+' theme applied through app',c.d.documentElement.classList.contains('dark')===dark);
  await open(c);
  check(tag+' parent viewer-open set by real frame event',c.d.body.classList.contains('documents-viewer-open'));check(tag+' parent viewer-ready set by real frame event',c.d.body.classList.contains('documents-viewer-ready'));
  const box=rect(c.inner);check(tag+' frame is fixed overlay',c.w.getComputedStyle(c.inner).position==='fixed');check(tag+' frame starts at viewport origin',Math.abs(box.x)<1&&Math.abs(box.y)<1);check(tag+' frame covers whole viewport',Math.abs(box.width-width)<1&&Math.abs(box.height-height)<1);
  check(tag+' original PDF actually rendered',c.v.document.querySelector('#pageStack canvas')?.width>0);check(tag+' PDF text layer actually rendered',c.v.document.querySelector('#pageStack')?.textContent.includes('Keepit viewer regression'));
  const host=c.d.getElementById('lhn-touch-ui');check(tag+' real parent Keepit bar present',!!host?.shadowRoot);await wait(()=>host.shadowRoot.getElementById('screen').classList.contains('extdocs'),'parent Keepit bar suppression');check(tag+' parent bottom bar suppressed',host.shadowRoot.getElementById('screen').classList.contains('extdocs'));
  check(tag+' overlay covers sidebar corner',c.d.elementFromPoint(5,5)===c.inner);check(tag+' overlay covers parent bottom bar area',c.d.elementFromPoint(width/2,height-8)===c.inner);
  check(tag+' document route URL set by frame event',!!new URL(c.w.location.href).searchParams.get('document'));
  const prevPage=c.v.KeepitDocuments.state.page;c.v.document.getElementById('stage').dispatchEvent(new c.v.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));await wait(()=>c.v.KeepitDocuments.state.page===2,'PDF page navigation');check(tag+' PDF page navigation intact',c.v.KeepitDocuments.state.page===2);
  let authCount=c.E.messages.filter(t=>t==='KEEPIT_AUTH_STATUS').length;await c.E.emit({type:'KEEPIT_AUTH_CHANGED'});await wait(()=>c.E.messages.filter(t=>t==='KEEPIT_AUTH_STATUS').length>authCount,'runtime auth changed');check(tag+' runtime auth change refreshes account',c.E.messages.filter(t=>t==='KEEPIT_AUTH_STATUS').length===authCount+1);check(tag+' account refresh leaves viewer open',c.d.body.classList.contains('documents-viewer-open'));
  authCount=c.E.messages.filter(t=>t==='KEEPIT_AUTH_STATUS').length;
  c.w.dispatchEvent(new c.w.MessageEvent('message',{origin:location.origin,source:c.v,data:{type:'KEEPIT_AUTH_CHANGED'}}));await sleep(40);check(tag+' DOM message cannot impersonate runtime auth',c.E.messages.filter(t=>t==='KEEPIT_AUTH_STATUS').length===authCount);
  c.w.dispatchEvent(new c.w.MessageEvent('message',{origin:'https://untrusted.example',source:c.v,data:{type:'KEEPIT_DOCUMENTS_VIEWER',open:false}}));check(tag+' wrong origin cannot close viewer',c.d.body.classList.contains('documents-viewer-open'));
  c.w.postMessage({type:'KEEPIT_DOCUMENTS_VIEWER',open:false},location.origin);await sleep(40);check(tag+' wrong source cannot close viewer',c.d.body.classList.contains('documents-viewer-open'));
  const settings=c.v.document.getElementById('vDocumentsSettings');if(settings.getClientRects().length&&!settings.hidden){settings.click();await wait(()=>c.d.getElementById('dashboardSettingsDialog').open,'viewer settings event bridge');check(tag+' viewer settings opens parent dialog',c.d.getElementById('dashboardSettingsDialog').open);c.d.getElementById('settingsWindowClose').click();await wait(()=>!c.d.getElementById('dashboardSettingsDialog').open,'settings close');check(tag+' settings close preserves viewer',c.d.body.classList.contains('documents-viewer-open'));}
  c.v.document.getElementById('vBack').click();await wait(()=>!c.d.body.classList.contains('documents-viewer-open')&&!c.v.document.getElementById('viewer').classList.contains('show'),'actual viewer Back button');await sleep(120);
  check(tag+' back removes fixed overlay',c.w.getComputedStyle(c.inner).position!=='fixed');check(tag+' back restores parent bottom bar',!host.shadowRoot.getElementById('screen').classList.contains('extdocs'));check(tag+' back clears document URL',!new URL(c.w.location.href).searchParams.has('document'));check(tag+' back restores shared header',c.d.getElementById('dashboardSharedTopbar').classList.contains('ov-revealed'));
  c.d.querySelector('[data-dashboard-view="overview"]').click();await wait(()=>c.d.body.classList.contains('dashboard-overview-active'),'switch to overview');c.d.querySelector('[data-dashboard-view="documents"]').click();await wait(()=>!c.d.getElementById('dashboardDocumentsView').hidden,'return to library');await open(c);check(tag+' reopen after route roundtrip works',c.d.body.classList.contains('documents-viewer-open')&&Math.abs(rect(c.inner).x)<1);
  c.v.document.getElementById('vBack').click();await wait(()=>!c.d.body.classList.contains('documents-viewer-open'),'final close');await sleep(150);c.d.querySelector('[data-dashboard-view="highlights-notes"]').click();
  await wait(()=>c.d.querySelector('.source-item[data-url="https://example.test/learning"]'),'real favorite source card');c.d.querySelector('.source-item[data-url="https://example.test/learning"]').click();
  await wait(()=>c.d.querySelector('[data-note-id="qa-favorite-note"] .note-favorite-btn'),'real note favorite button');
  c.d.querySelector('[data-note-id="qa-favorite-note"] .note-favorite-btn').click();await wait(()=>c.E.state.lhnFavoriteNotes?.includes('qa-favorite-note'),'note favorite source saved');check(tag+' actual note favorite button uses journal',c.E.state.lhnFavoriteNotes.includes('qa-favorite-note'));
  c.d.querySelector('[data-note-id="qa-favorite-note"] .note-favorite-btn').click();await wait(()=>!c.E.state.lhnFavoriteNotes?.includes('qa-favorite-note'),'note unfavorite saved');check(tag+' actual note unfavorite button saved',!c.E.state.lhnFavoriteNotes.includes('qa-favorite-note'));
  c.d.querySelector('#dashboardHighlightsNotesView #favoritePageBtn').click();await wait(()=>c.E.state.lhnFavorites?.includes('https://example.test/learning'),'page favorite saved');check(tag+' actual page favorite button saved',c.E.state.lhnFavorites.includes('https://example.test/learning'));
  c.d.querySelector('#dashboardHighlightsNotesView #favoritePageBtn').click();await wait(()=>!c.E.state.lhnFavorites?.includes('https://example.test/learning'),'page unfavorite saved');check(tag+' actual page unfavorite button saved',!c.E.state.lhnFavorites.includes('https://example.test/learning'));
  const markers=await new Promise((resolve,reject)=>{const q=indexedDB.open('keepit-storage-data',1);q.onerror=()=>reject(q.error);q.onsuccess=()=>{const db=q.result,r=db.transaction('keepit-sync-outbox').objectStore('keepit-sync-outbox').getAll();r.onsuccess=()=>{db.close();resolve(r.result);};};});
  check(tag+' button unfavorite leaves note tombstone',markers.some(x=>x.entityType==='favorite-note'&&x.entityId==='qa-favorite-note'&&x.operation==='delete'));check(tag+' button unfavorite leaves page tombstone',markers.some(x=>x.entityType==='favorite-page'&&x.entityId==='https://example.test/learning'&&x.operation==='delete'));
  c.d.querySelector('[data-dashboard-view="documents"]').click();await wait(()=>!c.d.getElementById('dashboardDocumentsView').hidden,'return after favorites');
  check(tag+' console/page errors empty',c.E.errors.length===0);cases.push({tag,frame:box,errors:c.E.errors,pdfPageCount:c.v.KeepitDocuments.state.files});
 }
}catch(error){checks.push({name:'unexpected failure',pass:false,error:error.stack,errors:window.QA_ENV?.errors});}
const result={version:'3.5.678',scope:'Full production Dashboard/Documents/real PDF renderer + original CSS on HTTP; browser APIs, protocol and top-frame gates adapted only on QA server; NOT native extension screenshot acceptance',pass:checks.filter(t=>t.pass).length,fail:checks.filter(t=>!t.pass).length,checks,cases};window.qaResult=result;document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('details').textContent=JSON.stringify(checks.filter(t=>!t.pass),null,2);await fetch('/qa/results',{method:'POST',body:JSON.stringify(result)});
})();
