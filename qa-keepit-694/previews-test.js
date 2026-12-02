(async()=>{
const tests=[],evidence=[],sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(name,p)=>{tests.push({name,pass:!!p});if(!p)throw Error(name);};
const wait=async(fn,label)=>{for(let n=0;n<1600;n++){if(await fn())return;await sleep(30);}throw Error('Timeout: '+label);};
const req=r=>new Promise((yes,no)=>{r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error);});
try{
for(const width of [1512,390])for(const theme of ['light','dark']){
 const tag=width+' '+theme+' ',f=document.createElement('iframe');f.width=width;f.height=844;
 document.getElementById('mount').replaceChildren();window.QA_ENV={state:{lhnSettings:{language:'vi',sidebarTheme:theme},lhnBottomBar:{coachSeen:true},touchBarIntroSeen:true,'dictation:session-index:v1':{version:1,sessions:[]}},listeners:[],storageListeners:[],errors:[],messages:[],profile:null};
 f.src='/pages/dashboard.html?view=highlights-notes';document.getElementById('mount').append(f);
 await wait(()=>f.contentWindow?.document.getElementById('dashboardDocumentsFrame')?.contentWindow?.KeepitDocuments,'warm hidden Documents iframe');
 const w=f.contentWindow,d=w.document,inner=d.getElementById('dashboardDocumentsFrame'),v=inner.contentWindow,store=w.KeepitDocumentsStore;
 await wait(()=>!v.document.documentElement.classList.contains('documents-loading'),'frame initialized');
 const renderer=v.KeepitDocumentRenderers;let renders=0;v.KeepitDocumentRenderers={...renderer,prepare:async(...args)=>{renders++;return renderer.prepare(...args);}};
 d.querySelector('[data-dashboard-view="highlights-notes"]').click();await sleep(300);
 check(tag+'Notes route stays active',d.getElementById('dashboardDocumentsView').hidden);
 const items=[],metas=[];
 for(const [path,type]of [['/qa/weekly.docx','docx'],['/qa/fixture.pdf','pdf']]){
  const blob=await(await fetch(path)).blob(),id=await store.fingerprint(blob),sourceKey=crypto.randomUUID();
  const prior=await store.get('meta',id);if(prior)await store.patch(id,{thumbnail:'',thumbnailVersion:2});
  else await store.importFile({id,title:type+' receiver local original',name:'receiver.'+type,type,bytes:blob.size,pages:3,at:1,opened:1,imported:1,width:794,height:1123,sourceKey,nativeNotesMigrated:true,hl:0,notes:0},new v.Blob([blob]));
  metas.push({id,type});items.push({id:crypto.randomUUID(),url:location.origin+'/pages/dashboard.html?document='+sourceKey,title:'Receiver '+type,quote:'performance',note:'Synced note',color:'yellow',createdAt:Date.now(),updatedAt:Date.now(),documentAnchor:{documentId:id,page:1}});
 }
 const db=await store.open(),outboxBefore=await req(db.transaction('keepit-sync-outbox').objectStore('keepit-sync-outbox').getAll()).catch(()=>null);
 const dispatch=()=>w.dispatchEvent(new w.CustomEvent('keepit:highlights-notes-data',{detail:{type:'KEEPIT_HIGHLIGHTS_NOTES_DATA',version:1,language:'vi',items,favorites:[],favoriteVideos:[],favoriteNoteIds:[]}}));
 dispatch();dispatch();
 await wait(async()=>{for(const m of metas)if(!(await store.get('meta',m.id))?.thumbnail)return false;return true;},'automatic Word/PDF previews');
 for(const m of metas){
  const meta=await store.get('meta',m.id);check(tag+m.type+' thumbnail persisted locally',meta.thumbnail.startsWith('data:image/png'));
  check(tag+m.type+' current cache version',meta.thumbnailVersion===renderer.thumbnailVersion);
  const image=new Image();image.src=meta.thumbnail;await image.decode();check(tag+m.type+' nonzero rendered size',image.naturalWidth>100&&image.naturalHeight>100);
  const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);const px=ctx.getImageData(0,0,c.width,c.height).data;let ink=0;for(let i=0;i<px.length;i+=4)if(px[i+3]>0&&(px[i]<180||px[i+1]<180||px[i+2]<180))ink++;
  check(tag+m.type+' actual rendered content not blank',ink>100);evidence.push({tag,type:m.type,width:c.width,height:c.height,ink});
 }
 await wait(()=>[...d.querySelectorAll('.source-item .source-thumb img')].filter(img=>img.src.startsWith('data:image/png')&&img.complete&&img.naturalWidth>0).length===2,'Notes card live previews');
 check(tag+'viewer not opened',!v.document.getElementById('viewer').classList.contains('show'));check(tag+'queue coalesces duplicate requests',renders===2);
 const outboxAfter=await req(db.transaction('keepit-sync-outbox').objectStore('keepit-sync-outbox').getAll()).catch(()=>null);
 check(tag+'thumbnail-only writes do not create sync events',JSON.stringify(outboxBefore)===JSON.stringify(outboxAfter));
 dispatch();await sleep(200);check(tag+'cached redraw does not rerender source',renders===2);
 check(tag+'annotation records stay free of generated data URLs',items.every(item=>!item.thumbnailUrl));
 check(tag+'no UI errors',QA_ENV.errors.length===0);
 if(width===390&&theme==='dark'){
  const pdf=metas.find(m=>m.type==='pdf'),file=await store.get('files',pdf.id);
  await new Promise((yes,no)=>{const tx=db.transaction(['meta','files'],'readwrite'),r=tx.objectStore('meta').get(pdf.id);r.onsuccess=()=>tx.objectStore('meta').put({...r.result,thumbnail:'',thumbnailVersion:2});tx.objectStore('files').delete(pdf.id);tx.oncomplete=yes;tx.onerror=no;});
  v.KeepitDocumentsStore.lifecycle.notify(pdf.id);dispatch();await sleep(500);
  check('690 missing original keeps empty cache without render',!(await store.get('meta',pdf.id)).thumbnail&&renders===2);
  check('690 missing original does not open error/password modal',!v.document.getElementById('errWrap').classList.contains('show'));
  await new Promise((yes,no)=>{const tx=db.transaction('files','readwrite');tx.objectStore('files').put(file);tx.oncomplete=yes;tx.onerror=no;});
  v.KeepitDocumentsStore.lifecycle.notify(pdf.id);
  await wait(async()=>!!(await store.get('meta',pdf.id)).thumbnail,'late original automatically generates thumbnail');
  check('690 late local original resumes generation once',renders===3);
  const before=renders;dispatch();await sleep(200);check('690 late thumbnail cached on subsequent data refresh',renders===before);
  check('690 late-file edge cases no errors',QA_ENV.errors.length===0);
 }
 f.remove();
}
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}
const result={version:'3.5.690',scope:'Actual Dashboard/hidden Documents iframe, local renderer + Word/PDF + IDB. HTTP runtime adapter, not unpacked-native acceptance.',pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,evidence,errors:QA_ENV.errors};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('details').textContent=JSON.stringify(result,null,2);await fetch('/qa/previews-results',{method:'POST',body:JSON.stringify(result)});
})();
