'use strict';
(async()=>{
const tests=[],cases=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,ok)=>{tests.push({name,pass:!!ok});if(!ok)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const wait=async(fn,name)=>{for(let i=0;i<900;i++){try{if(await fn())return;}catch{}await sleep(25);}throw Error('timeout '+name);};
const S=KeepitDocumentsStore,A=LHN_ANNOTATIONS,L=LHN_DOCUMENT_LIFECYCLE,original=browser.runtime.sendMessage;
browser.runtime.sendMessage=async msg=>{
 if(msg.type==='KEEPIT_DOCUMENT_LIFECYCLE')return L.handle(msg,{id:browser.runtime.id,url:browser.runtime.getURL('pages/documents.html')});
 if(msg.type==='GET_ALL')return A.getAll();if(msg.type==='GET_ONE')return A.getOne(msg.id);return original(msg);
};
try{
 await L.recover();
 const f=document.createElement('iframe');f.width=1512;f.height=900;f.src='/pages/dashboard.html?view=documents';document.getElementById('mount').append(f);
 await wait(()=>f.contentDocument?.getElementById('dashboardDocumentsFrame')?.contentWindow?.KeepitDocuments,'boot');
 const h=f.contentWindow,hd=h.document,inner=hd.getElementById('dashboardDocumentsFrame'),w=inner.contentWindow,d=w.document,api=w.KeepitDocuments,store=w.KeepitDocumentsStore,sc=hd.getElementById('dashboardScroller');
 await wait(()=>!d.documentElement.classList.contains('documents-loading'),'child boot');w.browser.runtime.sendMessage=browser.runtime.sendMessage;
 const blob=await(await fetch('/qa/fixture.pdf')).blob(),file=new w.File([blob],'original.pdf',{type:'application/pdf'});
 const freshOverlay=d.getElementById('openWrap');let freshShown=0;const freshObserver=new w.MutationObserver(()=>{if(freshOverlay.classList.contains('show'))freshShown++;});freshObserver.observe(freshOverlay,{attributes:true,attributeFilter:['class']});
 await api.importFiles([file]);freshObserver.disconnect();check('new file still shows import progress',freshShown>0);const id=api.state.documentId;await api.close();
 const base=await S.get('meta',id);for(let i=0;i<14;i++)await store.importFile({...base,id:'qa-long-library-'+i,title:'Library '+i},blob);
 await w.KeepitDocuments.close();await wait(()=>inner.getBoundingClientRect().height>1400,'long iframe');
 const styles=()=>[hd.documentElement,hd.body,sc].map(el=>[el.style.getPropertyValue('overflow-x'),el.style.getPropertyPriority('overflow-x'),el.style.getPropertyValue('overflow-y'),el.style.getPropertyPriority('overflow-y')]);
 window.popupTraces=[];const traces=window.popupTraces;
 const show=async()=>{
  await store.softDelete(id);const trace={overlays:[],frames:[]};traces.push(trace);
  const overlay=d.getElementById('openWrap');let sampling=true;
  const observer=new w.MutationObserver(()=>{if(overlay.classList.contains('show')){const r=overlay.getBoundingClientRect();trace.overlays.push({y:r.y,height:r.height});}});observer.observe(overlay,{attributes:true,attributeFilter:['class']});
  const frame=()=>{if(!sampling)return;const dialog=hd.getElementById('restoreWrap');if(dialog?.open){const r=dialog.querySelector('form').getBoundingClientRect();trace.frames.push({x:r.x,y:r.y,width:r.width,height:r.height});}h.requestAnimationFrame(frame);};h.requestAnimationFrame(frame);
  const pending=api.importFiles([file]);await wait(()=>hd.getElementById('restoreWrap')?.open,'parent portal');await sleep(380);sampling=false;observer.disconnect();
  check('duplicate import never shows iframe progress popup',trace.overlays.length===0);
  if(f.width===1512)check('every Restore animation frame remains centered',trace.frames.length>0&&trace.frames.every(r=>Math.abs(r.x+r.width/2-f.width/2)<1&&Math.abs(r.y+r.height/2-f.height/2)<1));
  return {pending,dialog:hd.getElementById('restoreWrap')};
 };
 for(const width of [1512,390])for(const dark of [false,true]){
  f.width=width;f.height=width===390?844:900;await sleep(120);
  if(d.documentElement.classList.contains('dark')!==dark){d.getElementById('libraryTheme').click();await wait(()=>d.documentElement.classList.contains('dark')===dark,'theme');await sleep(120);}
  sc.scrollTop=500;await sleep(100);const y=sc.scrollTop;check('background pre-scrolled '+width+' '+dark,y>100);
  sc.style.setProperty('overflow-y','auto','important');const saved=styles();
  const {pending,dialog}=await show(),card=dialog.querySelector('form'),r=card.getBoundingClientRect();
  check('dialog lives in Dashboard top layer '+width+' '+dark,dialog.ownerDocument===hd&&dialog.matches(':modal'));
  check('no duplicate child popup '+width+' '+dark,!d.getElementById('restoreWrap'));
  check('parent shared sheet lock '+width+' '+dark,h.LHN_SHEET.locked());
  eq('opening preserves scroll position '+width+' '+dark,sc.scrollTop,y);
  eq('background overflow hidden '+width+' '+dark,h.getComputedStyle(sc).overflowY,'hidden');
  check('horizontal center equals viewport '+width+' '+dark,Math.abs((r.left+r.right)/2-width/2)<1);
  if(width===1512)check('vertical center equals viewport '+dark,Math.abs((r.top+r.bottom)/2-f.height/2)<1);
  else check('portrait uses same bottom-sheet placement as Login '+dark,Math.abs(r.bottom-f.height)<2);
  check('whole card visible '+width+' '+dark,r.left>=0&&r.right<=width&&r.top>=0&&r.bottom<=f.height+1);
  const wheel=new h.WheelEvent('wheel',{deltaY:500,bubbles:true,cancelable:true});sc.dispatchEvent(wheel);check('wheel blocked '+width+' '+dark,wheel.defaultPrevented);
  const touch=new h.TouchEvent('touchmove',{touches:[new h.Touch({identifier:1,target:sc,clientX:100,clientY:100})],bubbles:true,cancelable:true});sc.dispatchEvent(touch);check('touchmove blocked '+width+' '+dark,touch.defaultPrevented);
  const computed=h.getComputedStyle(card),head=h.getComputedStyle(dialog.querySelector('.profile-auth-head'));
  const before={background:computed.backgroundColor,border:computed.borderTopColor,radius:computed.borderRadius,blur:computed.backdropFilter,header:head.textAlign};
  dialog.querySelector('#restoreCancel').click();await pending;await sleep(60);
  eq('cancel restores exact overflow values and priorities '+width+' '+dark,styles(),saved);
  eq('cancel restores exact scroll position '+width+' '+dark,sc.scrollTop,y);
  check('close releases shared sheet lock '+width+' '+dark,!h.LHN_SHEET.locked());check('closed dialog removed '+width+' '+dark,!d.getElementById('restoreWrap')&&!hd.getElementById('restoreWrap'));
  const login=hd.getElementById('profileAuthDialog');login.showModal();await sleep(400);const lr=login.querySelector('form').getBoundingClientRect(),lc=h.getComputedStyle(login.querySelector('form'));
  eq('glass palette and border match Login '+width+' '+dark,[before.background,before.border,before.radius,before.blur],[lc.backgroundColor,lc.borderTopColor,lc.borderRadius,lc.backdropFilter]);eq('header matches centered Login '+width+' '+dark,before.header,'center');
  check('same horizontal center as Login '+width+' '+dark,Math.abs((r.left+r.right-lr.left-lr.right)/2)<1);login.close();await sleep(380);
  cases.push({width,dark,scroll:y,card:{x:r.x,y:r.y,width:r.width,height:r.height},login:{x:lr.x,y:lr.y,width:lr.width,height:lr.height},material:before});
 }
 sc.scrollTop=400;await sleep(80);const scroll=sc.scrollTop;
 let opened=await show();opened.dialog.querySelector('#restoreOpen').click();await opened.pending;check('accept still restores original identity',api.state.documentId===id&&!(await S.get('meta',id)).deletedAt);check('accept removes host dialog',!hd.getElementById('restoreWrap'));check('accept releases sheet lock',!h.LHN_SHEET.locked());await api.close();
 opened=await show();opened.dialog.dispatchEvent(new h.Event('cancel',{cancelable:true}));await opened.pending;check('native cancel leaves Trash intact',!!(await S.get('meta',id)).deletedAt);check('native cancel unlocks parent',!h.LHN_SHEET.locked());
 opened=await show();w.dispatchEvent(new w.Event('pagehide'));await opened.pending;check('pagehide removes portaled dialog',!hd.getElementById('restoreWrap'));check('pagehide unlocks parent',!h.LHN_SHEET.locked());
 // Cancellation while hash work is still running must not paint a progress popup.
 const digest=w.crypto.subtle.digest.bind(w.crypto.subtle);let resumeHash,entered=false;
 w.crypto.subtle.digest=async(...args)=>{entered=true;await new Promise(resolve=>{resumeHash=resolve;});return digest(...args);};
 let cancelledShown=0;const cancellationObserver=new w.MutationObserver(()=>{if(d.getElementById('openWrap').classList.contains('show'))cancelledShown++;});cancellationObserver.observe(d.getElementById('openWrap'),{attributes:true,attributeFilter:['class']});
 const bridge=hd.createElement('script');bridge.src='/qa/parent-bridge.js';hd.body.append(bridge);await wait(()=>h.qaCancelDocumentImport,'trusted parent helper');
 const cancelled=api.importFiles([file]);await wait(()=>entered,'digest pause');h.qaCancelDocumentImport();await sleep(30);resumeHash();const cancelledResult=await cancelled;w.crypto.subtle.digest=digest;cancellationObserver.disconnect();
 check('cancel during hash never paints import popup',cancelledShown===0);eq('cancel during hash does not open stale file',cancelledResult.documentId,'');
 check('console/page errors empty',QA_ENV.errors.length===0);
}catch(error){tests.push({name:'unexpected failure',pass:false,error:error.stack||String(error)});}
const result={version:(await(await fetch('/manifest.json')).json()).version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,cases,traces:window.popupTraces||[],errors:QA_ENV.errors,scope:'Full Dashboard + nested Documents real source on HTTP; native DOM dialogs, browser/storage/runtime mocks; no native extension screenshots.'};
document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/flicker-results',{method:'POST',body:JSON.stringify(result)});
})();
