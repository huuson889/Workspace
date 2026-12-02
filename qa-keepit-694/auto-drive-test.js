(async()=>{
const version=(await(await fetch('/manifest.json')).json()).version,tests=[],errors=[],pending=new Map(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,pass)=>{tests.push({name,pass:!!pass});if(!pass)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const wait=async(fn,label)=>{for(let n=0;n<1000;n++){if(await fn())return;await sleep(20);}throw Error('Timeout '+label);};
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
addEventListener('message',event=>{if(event.data?.type!=='qa-result')return;const p=pending.get(event.data.nonce);if(!p||p.source!==event.source)return;pending.delete(event.data.nonce);clearTimeout(p.timer);event.data.error?p.reject(Error(event.data.error)):p.resolve(event.data.value);});
const call=(f,code)=>new Promise((resolve,reject)=>{const nonce=crypto.randomUUID(),timer=setTimeout(()=>reject(Error('Timeout '+code)),60000);pending.set(nonce,{resolve,reject,timer,source:f.contentWindow});f.contentWindow.postMessage({type:'qa-eval',nonce,code},'*');});
const ready=(f,url)=>new Promise((yes,no)=>{const t=setTimeout(()=>no(Error('boot timeout')),60000),listener=e=>{if(e.source===f.contentWindow&&e.data?.type==='qa-ready'){clearTimeout(t);removeEventListener('message',listener);yes(f);}};addEventListener('message',listener);f.src=url;});
const boot=async port=>{const f=document.createElement('iframe');document.getElementById('peers').append(f);await ready(f,'http://localhost:'+port+'/qa/peer.html?auto=1');return f;};
const ctl=async data=>(await fetch('/qa/control',{method:'POST',body:JSON.stringify(data||{})})).json();
const auto=(f,enabled)=>call(f,`KeepitDriveAuto.handle({type:'KEEPIT_DRIVE_AUTO_SET',enabled:${enabled}},{id:browser.runtime.id,url:browser.runtime.getURL('pages/dashboard.html')})`);
const tick=f=>call(f,`(async()=>{const s=(await browser.storage.local.get('keepitDriveAutoStateV1')).keepitDriveAutoStateV1;await browser.storage.local.set({keepitDriveAutoStateV1:{...s,nextAt:Date.now()-1}});await KeepitDriveAuto.run();return QA.data.keepitDriveAutoStateV1;})()`);
const sync=async(f,files=false)=>{const p=await call(f,`QA.drive('PREPARE',{includeFiles:${files}})`);check('manual prepare '+tests.length,p.ok);const r=await call(f,`QA.drive('RUN',{nonce:'${p.nonce}'})`);check('manual run '+tests.length,r.ok);return r;};
try{
 await ctl({reset:true});const a=await boot(8199),b=await boot(8200);
 check('default does not auto connect',(await call(a,'QA.authURLs.length'))===0);check('default no alarms',await call(a,'AUTO_QA_ALARMS.size')===0);
 await call(a,"QA.auth('DRIVE_CONNECT')");await call(b,"QA.auth('DRIVE_CONNECT')");
 check('unbound automatic enabling rejected',(await auto(a,true)).error==='driveConsent');check('no cloud writes on rejected adoption',(await ctl()).files===0);
 const na=await call(a,"QA.addNote('A baseline')");await sync(a);await sync(b);
 check('enable A only after manual bind',(await auto(a,true)).enabled);check('enable B only after manual bind',(await auto(b,true)).enabled);
 await call(a,`QA.edit('${na.id}','A automatic edit')`);await sleep(50);check('postcommit dirty schedules batch',await call(a,"QA.data.keepitDriveAutoStateV1.nextAt>Date.now()"));
 const firstA=await tick(a);check('A automatic transfer completes',firstA.completedAt>0);check('real successful upload records aggregation clock',firstA.lastUploadAt>0);
 await call(b,`(async()=>{const s=QA.data.keepitDriveAutoStateV1;await browser.storage.local.set({keepitDriveAutoStateV1:{...s,mode:'scheduled',dirtyAt:0,completedAt:Date.now()-31000,lastAttemptAt:Date.now()-31000,nextAt:Date.now()+119000}});await KeepitDriveAuto.foreground();return true;})()`);check('foreground accelerates actual receive before background deadline',await call(b,'QA.data.keepitDriveAutoStateV1.completedAt>Date.now()-5000'));eq('B receives automatic note',(await call(b,`QA.note('${na.id}')`)).note,'A automatic edit');
 const before=await ctl();await tick(a);const quietA=await tick(a);await tick(b);const after=await ctl();check('no echo short alarm after settled pass '+JSON.stringify(quietA),quietA.nextAt-quietA.completedAt>=120000&&quietA.nextAt-quietA.completedAt<122000);eq('no-change automatic passes create no new packets',after.files,before.files);
 await call(b,`QA.edit('${na.id}','B automatic reply')`);await tick(b);await tick(a);eq('A receives B reply',(await call(a,`QA.note('${na.id}')`)).note,'B automatic reply');
 const doc=await call(a,'QA.addDocument()');await call(a,'browser.storage.local.set({keepitDriveIncludeFiles:true})');const paused=await tick(a);eq('new originals option requires manual consent',paused.error,'driveConsent');eq('consent pause persists',paused.mode,'paused');
 await sync(a,true);await auto(a,false);check('reenable after manual originals approval',(await auto(a,true)).enabled);await tick(a);await tick(b);check('B metadata-only receive waits for original',!(await call(b,`QA.doc('${doc}')`)).meta);
 await call(b,'browser.storage.local.set({keepitDriveIncludeFiles:true})');await sync(b,true);await auto(b,false);await auto(b,true);await tick(b);check('manual approved originals transferred safely',!!(await call(b,`QA.doc('${doc}')`)).text);
 // Manual consent proposal must not be overwritten by a scheduled attempt.
 const p=await call(a,"QA.drive('PREPARE',{includeFiles:true})");eq('automatic defers while manual proposal is reserved',(await tick(a)).error,'driveBusy');check('manual nonce remains valid',(await call(a,`QA.drive('RUN',{nonce:'${p.nonce}'})`)).ok);
 await ctl({control:{error:429}});eq('rate-limit backoff',(await tick(a)).mode,'retry');await ctl({control:{}});await tick(a);check('retry succeeds without new OAuth',await call(a,"QA.data.keepitDriveAutoStateV1.error===null"));
 await auto(a,false);const uploadCount=(await ctl()).files;await call(a,"QA.addNote('Kept locally while disabled')");await tick(a);eq('disabled leaves cloud untouched',(await ctl()).files,uploadCount);
 // Full Dashboard uses the real background scheduler/transport through RPC, including storage events.
 window.AUTH_BRIDGE=m=>call(a,`LHN_AUTH.handle(${JSON.stringify(m)},{id:browser.runtime.id,url:browser.runtime.getURL('pages/dashboard.html')})`);
 window.AUTO_BRIDGE=m=>call(a,`KeepitDriveAuto.handle(${JSON.stringify(m)},{id:browser.runtime.id,url:browser.runtime.getURL('pages/dashboard.html')})`);
 addEventListener('message',event=>{if(event.source!==a.contentWindow||event.data?.type!=='qa-auto-storage')return;const values=Object.fromEntries(Object.entries(event.data.changes).map(([k,v])=>[k,v.newValue]));void browser.storage.local.set(values);});
 for(const [width,lang,theme]of [[1512,'vi','light'],[1512,'en','dark'],[390,'ko','light'],[390,'vi','dark']]){
  await auto(a,false);window.QA_ENV={state:{lhnSettings:{language:lang,sidebarTheme:theme==='dark'?'light':'dark'},lhnBottomBar:{coachSeen:true},touchBarIntroSeen:true,'dictation:session-index:v1':{version:1,sessions:[]}},listeners:[],storageListeners:[],errors:[],messages:[],profile:null};
  const f=document.createElement('iframe');f.width=width;f.height=844;f.src='/pages/dashboard.html?openSettings=1&openSettingsTab=backup';document.getElementById('mount').replaceChildren(f);
  await wait(()=>f.contentDocument?.getElementById('dashboardSettingsDialog')?.open&&!f.contentDocument.documentElement.classList.contains('dashboard-theme-pending'),'Dashboard UI');const d=f.contentDocument,w=f.contentWindow,get=id=>d.getElementById(id),tag=width+' '+lang+' '+theme+' ';
  const back=()=>{if(get('dashboardSettingsDialog').classList.contains('rn-set-panel'))d.querySelector('.rn-set-back').click();};back();d.querySelector('[data-settings-tab="appearance"]').click();await sleep(100);d.querySelector(`[data-settings-theme="${theme}"]`).click();await sleep(120);back();d.querySelector('[data-settings-tab="backup"]').click();
  await wait(()=>!get('settingsDriveAuto').disabled,'eligible toggle');check(tag+'default toggle off',!get('settingsDriveAuto').checked);check(tag+'help in requested language',get('settingsDriveAutoHelp').textContent===w.LHN_LANGUAGES.t('driveAutoHelp',{},lang));
  get('settingsDriveAuto').click();await wait(()=>get('settingsDriveAuto').checked&&!get('settingsDriveAuto').disabled,'enabled');check(tag+'toggle uses production scheduler',await call(a,'QA.data.keepitDriveAutoV1.enabled===true'));
  check(tag+'checkbox has existing help description',get('settingsDriveAuto').getAttribute('aria-describedby')==='settingsDriveAutoHelp');
  await ctl({control:{error:429}});await tick(a);await wait(()=>get('settingsDriveAutoHelp').textContent===w.LHN_LANGUAGES.t('driveAutoRetry',{},lang),'live retry status');check(tag+'live background retry visible',true);await ctl({control:{}});
  get('settingsDriveAuto').click();await wait(()=>!get('settingsDriveAuto').checked&&!get('settingsDriveAuto').disabled,'disabled');check(tag+'disable clears production config',await call(a,'QA.data.keepitDriveAutoV1.enabled===false'));
  check(tag+'no UI runtime errors',QA_ENV.errors.length===0);check(tag+'manual sync button retained',!get('settingsDriveSync').disabled);f.remove();
 }
 await auto(a,true);
 const seqBefore=await call(a,'QA.data.keepitDriveAutoStateV1.sequence');
 await call(a,`(async()=>{const db=await new Promise((yes,no)=>{const r=indexedDB.open('auto-marker-qa',1);r.onupgradeneeded=()=>KeepitLocalOutbox.upgrade(r.result,r.transaction);r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error);});try{await new Promise(yes=>{const tx=db.transaction(KeepitLocalOutbox.stores([]),'readwrite');tx.onabort=()=>yes();KeepitLocalOutbox.mark(tx,'annotation','aborted-marker');tx.abort();});}finally{db.close();}return KeepitDriveAuto.handle({type:'KEEPIT_DRIVE_AUTO_STATUS'},{id:browser.runtime.id,url:browser.runtime.getURL('pages/dashboard.html')});})()`);
 eq('aborted source transaction never schedules dirty work',await call(a,'QA.data.keepitDriveAutoStateV1.sequence'),seqBefore);
 await call(a,"QA.setUploadFault('after')");const retryNote=await call(a,"QA.addNote('Retry after accepted upload')");eq('accepted upload with lost response schedules retry',(await tick(a)).mode,'retry');
 const acceptedFiles=(await ctl()).files;await call(a,"QA.setUploadFault('')");await tick(a);eq('retry does not duplicate accepted immutable packet',(await ctl()).files,acceptedFiles);
 await auto(b,true);await tick(b);eq('receiver gets once-accepted upload',(await call(b,`QA.note('${retryNote.id}')`)).note,'Retry after accepted upload');
 await call(a,"QA.addNote('Local write retained when automatic upload is stopped')");await call(a,"AUTH_FAULTS.hold='/upload/drive/v3/files'");
 const uploadsBeforeStop=(await ctl()).files,pendingStop=tick(a);await wait(()=>call(a,'AUTH_FAULTS.waiting===true'),'upload fence');await auto(a,false);await sleep(350);await call(a,'QA.releaseAuth()');await pendingStop;
 eq('disabling aborts in-flight upload before remote commit',(await ctl()).files,uploadsBeforeStop);check('disable does not lose local edit',(await call(a,'QA.notes()')).some(n=>n.note==='Local write retained when automatic upload is stopped'));check('stopped flight cannot restore automatic enable',await call(a,'QA.data.keepitDriveAutoV1.enabled===false'));await auto(a,true);
 await call(a,`QA.edit('${na.id}','Concurrent A')`);await call(b,`QA.edit('${na.id}','Concurrent B')`);await tick(a);const conflictB=await tick(b);check('concurrent auto edit pauses for conflict',conflictB.mode==='paused'&&conflictB.error==='driveNeedsReview');
 const conflictA=await tick(a);check('sender preserves conflict too',conflictA.mode==='paused');check('both conflicting candidates retained',await call(b,'(async()=>{const s=await QA.state();return s.conflicts.length>0;})()'));
 await auto(b,true);await ready(b,'http://localhost:8200/qa/peer.html?auto=1&resume=1');
 check('real IDB/session reload retains opted-in config',await call(b,'QA.data.keepitDriveAutoV1.enabled===true'));
 await call(b,'KeepitDriveAuto.restore()');check('reload reconstructs browser alarm registrations',await call(b,'AUTO_QA_ALARMS.size')===2);
 const originalRemote=(await ctl()).files;await tick(b);check('restart stays idempotent',(await ctl()).files===originalRemote);
 await auto(b,true);await call(b,"QA.auth('SIGN_OUT')");await call(b,"QA.setAccount('account-B')");await call(b,"QA.auth('GOOGLE')");
 const switched=await tick(b);check('real account switch pauses old automatic grant',switched.mode==='paused'&&switched.error==='scope-account-mismatch');
 eq('account switch never creates remote packet',(await ctl()).files,originalRemote);
 check('no unexpected provider prompts',await call(a,'QA.authURLs.length')===1);check('A background errors empty',(await call(a,'QA.errors')).length===0);check('B background errors empty',(await call(b,'QA.errors')).length===0);
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}
const result={version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,errors,scope:'Production scheduler + actual transport/auth/IDB/WebLocks, two HTTP synthetic profiles and mock REST. Full Dashboard four width/theme/language cases. Alarm times forced by QA only, no real Google/MV3 sleep/native acceptance.'};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/auto-drive-results',{method:'POST',body:JSON.stringify(result)});
})();