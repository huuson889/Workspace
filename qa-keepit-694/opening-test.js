'use strict';
(async()=>{
const tests=[],cases=[],sleep=ms=>new Promise(r=>setTimeout(r,ms)),version=(await(await fetch('/manifest.json')).json()).version;
const check=(name,pass)=>{document.getElementById('status').textContent='Running: '+name;tests.push({name,pass:!!pass});if(!pass)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const wait=async(fn,name)=>{for(let i=0;i<1000;i++){if(await fn())return;await sleep(20);}throw Error('Timeout '+name);};
const original=browser.runtime.sendMessage;
browser.runtime.sendMessage=async msg=>{if(msg.type==='KEEPIT_DOCUMENT_LIFECYCLE')return LHN_DOCUMENT_LIFECYCLE.handle(msg,{id:browser.runtime.id,url:browser.runtime.getURL('pages/documents.html')});if(msg.type==='GET_ALL')return LHN_ANNOTATIONS.getAll();if(msg.type==='GET_ONE')return LHN_ANNOTATIONS.getOne(msg.id);return original(msg);};
try{
 await LHN_DOCUMENT_LIFECYCLE.recover();
 const f=document.createElement('iframe');f.width=1512;f.height=900;f.src='/pages/dashboard.html?view=documents';document.getElementById('mount').append(f);
 await wait(()=>f.contentDocument?.getElementById('dashboardDocumentsFrame')?.contentWindow?.KeepitDocuments,'boot');
 const h=f.contentWindow,hd=h.document,inner=hd.getElementById('dashboardDocumentsFrame'),w=inner.contentWindow,d=w.document,api=w.KeepitDocuments,store=w.KeepitDocumentsStore,sc=hd.getElementById('dashboardScroller');
 await wait(()=>!d.documentElement.classList.contains('documents-loading'),'child ready');w.browser.runtime.sendMessage=browser.runtime.sendMessage;
 const canvas=d.createElement('canvas');canvas.width=24;canvas.height=32;canvas.getContext('2d').fillRect(0,0,24,32);const blob=await new Promise(r=>canvas.toBlob(r));let serial=0;
 const file=()=>new w.File([blob,'\n'+Date.now()+'-'+serial++],'sample-'+serial+'.png',{type:'image/png'});
 const seeded=await api.importFiles([file()]);check('real image imports and opens',seeded.added===1&&!!seeded.documentId);const id=api.state.documentId;await api.close();const base=await store.get('meta',id);
 for(let i=0;i<18;i++)if(!await store.get('meta','opening-library-'+i))await store.importFile({...base,id:'opening-library-'+i,title:'Library '+i},blob);
 await api.close();await wait(()=>inner.getBoundingClientRect().height>1400,'long library');
 const renderer=w.KeepitDocumentRenderers;let release,hooks,gateMode='hold',entered=false;
 w.KeepitDocumentRenderers={...renderer,prepare:async(...args)=>{if(!args[2]?.progress)return renderer.prepare(...args);entered=true;hooks=args[2];await new Promise(r=>release=r);hooks.check();if(gateMode==='error')throw new Error('documentsBadFile');return renderer.prepare(...args);}};
 const open=async(mode='hold',via='api')=>{gateMode=mode;entered=false;const one=file();let pending;
  if(via==='picker'){const dt=new w.DataTransfer();dt.items.add(one);d.getElementById('file').files=dt.files;d.getElementById('file').dispatchEvent(new w.Event('change',{bubbles:true}));}
  else if(via==='drop'){const dt=new w.DataTransfer();dt.items.add(one);w.dispatchEvent(new w.DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));}
  else pending=api.importFiles([one]);
  await wait(()=>entered&&hd.getElementById('openWrap')?.open,'opening in host');await sleep(360);return {pending,dialog:hd.getElementById('openWrap'),one};};
 const styles=()=>[hd.documentElement,hd.body,sc].map(el=>['overflow-x','overflow-y'].map(k=>[el.style.getPropertyValue(k),el.style.getPropertyPriority(k)]));
 const done=async ctx=>{ctx.dialog.querySelector('#oCancel').click();release();if(ctx.pending)await ctx.pending;await wait(()=>!!d.getElementById('openWrap')&&!hd.getElementById('openWrap'),'close/return');await sleep(50);};
 for(const width of [1512,390])for(const dark of [false,true]){
  f.width=width;f.height=width===390?844:900;await sleep(140);
  if(d.documentElement.classList.contains('dark')!==dark){d.getElementById('libraryTheme').click();await wait(()=>d.documentElement.classList.contains('dark')===dark&&hd.documentElement.classList.contains('dark')===dark,'theme');await sleep(80);}
  // Exercise Login through its real CTA, then compare viewport anchors/material.
  hd.getElementById('settingsAccountSignIn').click();const login=hd.getElementById('profileAuthDialog');await wait(()=>login.open,'login CTA');await sleep(360);const lr=login.querySelector('form').getBoundingClientRect(),lc=h.getComputedStyle(login.querySelector('form')),material=[lc.backgroundColor,lc.borderTopColor,lc.borderRadius,lc.backdropFilter];login.close();await sleep(360);
  for(const position of [0,350,1e6]){
   sc.scrollTop=position;await sleep(100);const y=sc.scrollTop;sc.style.setProperty('overflow-y','auto','important');const saved=styles(),ctx=await open(),r=ctx.dialog.querySelector('form').getBoundingClientRect(),tag=width+'/'+dark+'/'+position;
   check(tag+' native modal in parent',ctx.dialog.ownerDocument===hd&&ctx.dialog.matches(':modal'));
   check(tag+' no duplicate child progress',!d.getElementById('openWrap'));
   check(tag+' same Login horizontal center',Math.abs((r.left+r.right-lr.left-lr.right)/2)<1);
   check(tag+' same Login vertical anchor',width===1512?Math.abs((r.top+r.bottom-lr.top-lr.bottom)/2)<1:Math.abs(r.bottom-lr.bottom)<1);
   check(tag+' full card visible',r.left>=0&&r.right<=width&&r.top>=0&&r.bottom<=f.height+1);
   const cs=h.getComputedStyle(ctx.dialog.querySelector('form'));eq(tag+' same Login card material',[cs.backgroundColor,cs.borderTopColor,cs.borderRadius,cs.backdropFilter],material);
   check(tag+' Cancel stays compact',ctx.dialog.querySelector('#oCancel').getBoundingClientRect().width<110&&ctx.dialog.querySelector('#oCancel').getBoundingClientRect().height===34);eq(tag+' progress track preserves height',ctx.dialog.querySelector('.track').getBoundingClientRect().height,5);eq(tag+' privacy color comes from existing token',h.getComputedStyle(ctx.dialog.querySelector('.priv svg')).color,w.getComputedStyle(d.querySelector('.dzNote svg')).color);eq(tag+' theme matches',ctx.dialog.classList.contains('is-dark'),dark);check(tag+' spinner animates',h.getComputedStyle(ctx.dialog.querySelector('.steps i')).animationName==='document-opening-spin');
   check(tag+' focused Cancel',hd.activeElement.id==='oCancel');check(tag+' shared sheet locked',h.LHN_SHEET.locked());eq(tag+' scroll preserved during open',sc.scrollTop,y);eq(tag+' scroller locked',h.getComputedStyle(sc).overflowY,'hidden');
   const wheel=new h.WheelEvent('wheel',{deltaY:500,bubbles:true,cancelable:true});sc.dispatchEvent(wheel);check(tag+' wheel blocked',wheel.defaultPrevented);
   hooks.progress(.4);eq(tag+' progress still updates in host',ctx.dialog.querySelector('#oFill').style.width,'38%');
   const fingerprint=await store.fingerprint(ctx.one);await done(ctx);check(tag+' cancelled file not saved',!await store.get('meta',fingerprint));eq(tag+' exact style restore',styles(),saved);eq(tag+' scroll restored',sc.scrollTop,y);check(tag+' sheet unlocked',!h.LHN_SHEET.locked());
   cases.push({width,dark,scroll:y,card:{x:r.x,y:r.y,width:r.width,height:r.height},login:{x:lr.x,y:lr.y,width:lr.width,height:lr.height}});
  }
 }
 // Resize while progress is open: no re-open, no viewport messages needed.
 f.width=1512;f.height=900;await sleep(120);let ctx=await open();const same=ctx.dialog;
 f.width=390;f.height=844;await sleep(400);let r=ctx.dialog.querySelector('form').getBoundingClientRect();check('resize to portrait anchors at bottom',Math.abs(r.bottom-844)<1);check('resize keeps same live dialog',hd.getElementById('openWrap')===same);f.width=1512;f.height=900;await sleep(400);r=ctx.dialog.querySelector('form').getBoundingClientRect();check('resize back centers vertically',Math.abs(r.y+r.height/2-450)<1);
 // Password callbacks suspend top-layer progress so the real input remains usable.
 const password=hooks.password(1);await wait(()=>d.getElementById('pwWrap').classList.contains('show'),'password');check('password never trapped beneath native modal',!hd.getElementById('openWrap'));d.getElementById('pwIn').value='test';d.getElementById('pwOk').click();eq('password callback unchanged',await password,'test');check('progress resumes after password',hd.getElementById('openWrap')===same&&same.open);await done(ctx);
 for(const via of ['picker','drop']){ctx=await open('hold',via);check(via+' same native host placement',ctx.dialog.matches(':modal'));await done(ctx);}
 ctx=await open();ctx.dialog.dispatchEvent(new h.Event('cancel',{cancelable:true}));release();await ctx.pending;check('Escape/native cancel closes and releases lock',!hd.getElementById('openWrap')&&!h.LHN_SHEET.locked());
 ctx=await open('error');release();const failed=await ctx.pending;check('renderer failure reported unchanged',!!failed.error);check('error not blocked by progress',(hd.getElementById('errWrap')||d.getElementById('errWrap')).classList.contains('show')&&!hd.getElementById('openWrap'));(hd.getElementById('errOk')||d.getElementById('errOk')).click();check('error dismissal leaves progress closed',!hd.getElementById('openWrap')&&!h.LHN_SHEET.locked());
 ctx=await open();release();const success=await ctx.pending;check('successful real renderer saves and opens file',success.added===1&&!!success.documentId);check('success removes host progress',!hd.getElementById('openWrap')&&!h.LHN_SHEET.locked());await api.close();
 // Content, locale/theme and multiple files keep the same single host controller.
 const focus=d.getElementById('q');focus.focus({preventScroll:true});ctx=await open();const fixedName=ctx.dialog.querySelector('#oName').textContent;
 for(const language of ['en','vi','ko']){const old=(await w.browser.storage.local.get('lhnSettings')).lhnSettings;await w.browser.storage.local.set({lhnSettings:{...old,language}});await wait(()=>ctx.dialog.querySelector('#oCancel').textContent.trim()===LHN_LANGUAGES.t('docs_cancel',{},language),'live locale '+language);eq('live '+language+' keeps filename',ctx.dialog.querySelector('#oName').textContent,fixedName);check('live '+language+' keeps host modal',ctx.dialog.matches(':modal'));}
 const wasDark=d.documentElement.classList.contains('dark');d.getElementById('libraryTheme').click();await wait(()=>ctx.dialog.classList.contains('is-dark')!==wasDark,'live theme');check('live theme keeps modal on same parent',ctx.dialog.ownerDocument===hd);await done(ctx);check('close restores original focus without scrolling',d.activeElement===focus);
 entered=false;const both=[file(),file()],batch=api.importFiles(both);await wait(()=>entered&&hd.getElementById('openWrap')?.open,'batch first');const batchDialog=hd.getElementById('openWrap');eq('batch first title',batchDialog.querySelector('#oName').textContent,both[0].name);entered=false;release();await wait(()=>entered&&hd.getElementById('openWrap')?.querySelector('#oName').textContent===both[1].name,'batch second');check('batch reuses same progress node',hd.getElementById('openWrap')===batchDialog);release();const batched=await batch;check('batch saves both and opens first',batched.added===2&&!!batched.documentId);check('batch releases host lock',!h.LHN_SHEET.locked());await api.close();
 let paints=0;const dialogHome=d.getElementById('openWrap'),observer=new w.MutationObserver(()=>{if(dialogHome.classList.contains('show'))paints++;});observer.observe(dialogHome,{attributes:true,attributeFilter:['class']});w.KeepitDocumentRenderers=renderer;const duplicate=await api.importFiles([both[0]]);observer.disconnect();check('active duplicate still skips progress',paints===0&&duplicate.skipped===1&&!!duplicate.documentId);await api.close();w.KeepitDocumentRenderers={...renderer,prepare:async(...args)=>{if(!args[2]?.progress)return renderer.prepare(...args);entered=true;hooks=args[2];await new Promise(r=>release=r);hooks.check();return renderer.prepare(...args);}};
 ctx=await open();w.dispatchEvent(new w.Event('pagehide'));check('pagehide removes parent overlay',!hd.getElementById('openWrap')&&!h.LHN_SHEET.locked());ctx.dialog.querySelector('#oCancel').click();release();await ctx.pending;
 w.KeepitDocumentRenderers=renderer;
 // Non-Dashboard host must keep its native dialog local, never portal to an arbitrary parent.
 const sf=document.createElement('iframe');sf.width=1512;sf.height=900;sf.src='/pages/documents.html';document.getElementById('mount').append(sf);await wait(()=>sf.contentWindow?.KeepitDocuments&&!sf.contentDocument.documentElement.classList.contains('documents-loading'),'standalone boot');
 const sw=sf.contentWindow,sd=sw.document,sr=sw.KeepitDocumentRenderers;let go,standaloneEntered=false;sw.browser.runtime.sendMessage=browser.runtime.sendMessage;
 sw.KeepitDocumentRenderers={...sr,prepare:async(...args)=>{if(!args[2]?.progress)return sr.prepare(...args);standaloneEntered=true;await new Promise(r=>go=r);args[2].check();return sr.prepare(...args);}};
 for(const width of [1512,390]){sf.width=width;sf.height=width===390?844:900;await sleep(100);standaloneEntered=false;const pending=sw.KeepitDocuments.importFiles([new sw.File([blob,'standalone-'+width+'-'+Date.now()],'local.png',{type:'image/png'})]);await wait(()=>standaloneEntered&&sd.getElementById('openWrap').open,'local native dialog');await sleep(360);const local=sd.getElementById('openWrap'),r=local.querySelector('form').getBoundingClientRect();check(width+' non-Dashboard dialog stays local',local.ownerDocument===sd&&local.matches(':modal')&&!document.getElementById('openWrap'));check(width+' local horizontal center',Math.abs(r.x+r.width/2-width/2)<1);check(width+' local vertical Login anchor',width===1512?Math.abs(r.y+r.height/2-450)<1:Math.abs(r.bottom-844)<1);local.querySelector('#oCancel').click();go();await pending;check(width+' standalone cancel unlocks',!local.open&&!sw.LHN_SHEET.locked());}
 check('console/page errors empty',QA_ENV.errors.length===0);
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack||String(error)});}
const result={version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,cases,errors:QA_ENV.errors,scope:'Production Dashboard/nested Documents and actual native DOM dialogs via HTTP runtime/storage mocks. Real image importer + held renderer for geometry/cancel/password/error. Not unpacked/native Google acceptance or screenshots.'};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/opening-results',{method:'POST',body:JSON.stringify(result)});
})();
