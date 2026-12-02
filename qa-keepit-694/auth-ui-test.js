(async()=>{
const version=(await(await fetch('/manifest.json')).json()).version;
const tests=[],errors=[],pending=new Map(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,pass)=>{tests.push({name,pass:!!pass});if(!pass)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const wait=async(fn,label)=>{for(let n=0;n<1000;n++){if(await fn())return;await sleep(20);}throw Error('Timeout '+label);};
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
addEventListener('message',event=>{if(event.data?.type!=='qa-result')return;const p=pending.get(event.data.nonce);if(!p||p.source!==event.source)return;pending.delete(event.data.nonce);clearTimeout(p.timer);event.data.error?p.reject(Error(event.data.error)):p.resolve(event.data.value);});
const call=(f,code)=>new Promise((resolve,reject)=>{const nonce=crypto.randomUUID(),timer=setTimeout(()=>reject(Error('Timeout '+code)),60000);pending.set(nonce,{resolve,reject,timer,source:f.contentWindow});f.contentWindow.postMessage({type:'qa-eval',nonce,code},'*');});
const ready=(f,url)=>new Promise((yes,no)=>{const t=setTimeout(()=>no(Error('boot timeout')),60000),listener=e=>{if(e.source===f.contentWindow&&e.data?.type==='qa-ready'){clearTimeout(t);removeEventListener('message',listener);yes(f);}};addEventListener('message',listener);f.src=url;});
const credentials=f=>call(f,`(async()=>{const req=r=>new Promise((yes,no)=>{r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error)}),db=await req(indexedDB.open('KeepitAuth'));try{const tx=db.transaction('credentials');return {session:await req(tx.objectStore('credentials').get('supabase')),drive:await req(db.transaction('credentials').objectStore('credentials').get('drive'))};}finally{db.close();}})()`);
try{
 const peer=document.createElement('iframe');document.getElementById('peers').append(peer);await ready(peer,'http://localhost:8199/qa/peer.html?auto=1&cloud=1');
 await call(peer,"(async()=>{const first=await QA.auth('GOOGLE');if(!first.ok||!(await QA.auth('DRIVE_STATUS')).connected)throw Error('cloud fixture grant failed');QA.authURLs.length=0;return true;})()");
 await call(peer,"window.CLOSE_COUNT=0;const remove=browser.windows.remove;browser.windows.remove=async id=>{CLOSE_COUNT++;return remove(id);};true");
 window.AUTH_BRIDGE=message=>call(peer,`LHN_AUTH.handle(${JSON.stringify(message)},{id:browser.runtime.id,url:browser.runtime.getURL('pages/dashboard.html')})`);
 window.AUTO_BRIDGE=message=>call(peer,`KeepitDriveAuto.handle(${JSON.stringify(message)},{id:browser.runtime.id,url:browser.runtime.getURL('pages/dashboard.html')})`);
 window.DRIVE_UI_BRIDGE=message=>call(peer,`KeepitDriveSync.handle(${JSON.stringify(message)},{id:browser.runtime.id,url:browser.runtime.getURL('pages/dashboard.html')})`);
 addEventListener('message',event=>{if(event.source===peer.contentWindow&&event.data?.type==='qa-auto-storage'){const values=Object.fromEntries(Object.entries(event.data.changes).map(([k,v])=>[k,v.newValue]));void browser.storage.local.set(values);}});

 addEventListener('message',event=>{if(event.source===peer.contentWindow&&event.data?.type==='qa-auth-changed')void QA_ENV.emit?.({type:'KEEPIT_AUTH_CHANGED'});});
 for(const [width,theme,lang]of [[1512,'light','vi'],[1512,'dark','en'],[390,'light','ko'],[390,'dark','vi']]){
  await call(peer,"QA.auth('SIGN_OUT')");
  document.getElementById('mount').replaceChildren();
  window.QA_ENV={state:{lhnSettings:{language:lang,sidebarTheme:theme},lhnBottomBar:{coachSeen:true},touchBarIntroSeen:true,'dictation:session-index:v1':{version:1,sessions:[]}},listeners:[],storageListeners:[],errors:[],messages:[],profile:null};
  const f=document.createElement('iframe');f.width=width;f.height=844;f.src='/pages/dashboard.html?openSettings=1&openSettingsTab=account';document.getElementById('mount').append(f);
  await wait(()=>f.contentWindow?.document.getElementById('settingsAccountSignIn')&&!f.contentWindow.document.documentElement.classList.contains('dashboard-theme-pending'),'guest Settings account');
  const w=f.contentWindow,d=w.document,tag=width+' '+theme+' '+lang+' ',oauthBefore=await call(peer,'QA.authURLs.length');
  const storeSet=w.browser.storage.local.set;w.browser.storage.local.set=async values=>{if(Object.hasOwn(values,'keepitDriveIncludeFiles'))await call(peer,'browser.storage.local.set('+JSON.stringify(values)+')');return storeSet(values);};
  d.getElementById('settingsAccountSignIn').click();await wait(()=>d.getElementById('profileAuthDialog').open,'native HTML auth dialog');
  check(tag+'login notice explains Drive access',d.querySelector('[data-i18n="authLocalOnlyNote"]').textContent.includes('Drive'));
  const form=d.getElementById('profileAuthForm');check(tag+'no Drive checkbox/choice added',form.querySelectorAll('input[type="checkbox"]').length===1&&form.querySelector('input[type="checkbox"]').id==='profileTerms');
  const formBox=form.getBoundingClientRect(),noteBox=d.querySelector('[data-i18n="authLocalOnlyNote"]').getBoundingClientRect();check(tag+'notice fits existing form width',noteBox.left>=formBox.left-1&&noteBox.right<=formBox.right+1);
  if(width===1512&&theme==='light')await call(peer,`window.PHOTO_FETCH=fetch;window.fetch=async(url,options)=>{if(String(url).startsWith('https://lh3.googleusercontent.com/')){await new Promise(r=>window.PHOTO_RELEASE=r);return new Response(Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/png'}});}return PHOTO_FETCH(url,options);};AUTH_FAULTS={user:{id:'account-A',email:'account-A@example.test',email_confirmed_at:'yes',identities:[{provider:'google',identity_data:{sub:'A',email:'account-A@example.test'}}],user_metadata:{full_name:'Verified account-A',avatar_url:'https://lh3.googleusercontent.com/test=s96-c'}}};true`);
  const closeBefore=await call(peer,'CLOSE_COUNT');await call(peer,'CLOUD_FAULT={hold:true}');
  d.getElementById('profileGoogleLogin').click();check(tag+'form closes immediately on Google click',!d.getElementById('profileAuthDialog').open);
  await wait(()=>QA_ENV.messages.includes('KEEPIT_AUTH_GOOGLE')&&d.getElementById('profileMenuLogoutAction')?.hidden===false,'signed-in account');
  await wait(()=>call(peer,'CLOUD_FAULT.waiting===true'),'Drive still held');
  eq(tag+'verified name visible before Drive',d.getElementById('profilePopoverName').textContent,'Verified account-A');
  eq(tag+'avatar initial visible before Drive',d.getElementById('dashboardHeaderProfileAvatar').textContent,'V');
  check(tag+'account controls no longer busy',!d.getElementById('profileGoogleLogin').disabled);
  check(tag+'success notice before Drive',d.querySelector('.kp-toast')?.textContent.includes(w.LHN_LANGUAGES.t('kpSignedIn',{name:'Verified account-A'},lang)));
  eq(tag+'Google popup closed before Drive',await call(peer,'CLOSE_COUNT'),closeBefore+1);
  check(tag+'verified session exists before Drive',(await credentials(peer)).session.profile.id==='account-A');
  if(width===1512&&theme==='light'){
    await wait(()=>call(peer,"typeof PHOTO_RELEASE==='function'"),'held profile photo');await call(peer,'PHOTO_RELEASE();true');
    await wait(()=>!!d.querySelector('#dashboardHeaderProfileAvatar img'),'Google photo appears without Drive');
    check('Google photo is embedded and decoded',d.querySelector('#dashboardHeaderProfileAvatar img').src.startsWith('data:image/png;base64,')&&d.querySelector('#dashboardHeaderProfileAvatar img').naturalWidth===1);
    check('photo update preserves pending Auto/originals ON',d.getElementById('settingsDriveAuto').checked&&d.getElementById('settingsDriveFiles').checked);
    await call(peer,'AUTH_FAULTS={};true');
  }
  await call(peer,'CLOUD_FAULT.hold=false;CLOUD_RELEASE();true');
  d.querySelector('[data-settings-tab="backup"]').click();
  await wait(()=>d.getElementById('settingsDriveSync').textContent.trim()===w.LHN_LANGUAGES.t('driveSyncNow',{},lang),'Drive ready without second Connect');
  check(tag+'Drive reports connected account',d.getElementById('settingsDriveAccountName').textContent==='account-A@example.test');
  eq(tag+'one OAuth total',await call(peer,'QA.authURLs.length'),oauthBefore+1);
  check(tag+'no separate Connect message',!QA_ENV.messages.includes('KEEPIT_AUTH_DRIVE_CONNECT'));
  await wait(()=>d.getElementById('settingsDriveAuto').checked&&!d.getElementById('settingsDriveAuto').disabled,'post-login defaults');
  check(tag+'login starts safe initial sync',QA_ENV.messages.includes('KEEPIT_DRIVE_PREPARE')&&QA_ENV.messages.includes('KEEPIT_DRIVE_RUN'));
  check(tag+'both defaults enabled',d.getElementById('settingsDriveFiles').checked);
  check(tag+'no connection confirmation dialog after login',!d.getElementById('settingsDriveDemoDialog').open);
  check(tag+'UI errors empty',QA_ENV.errors.length===0);
  d.querySelector('[data-settings-tab="about"]').click();
  const p=await call(peer,"QA.drive('PREPARE',{includeFiles:false})");
  QA_ENV.state.lhnDiagnosticErrorLogV1=(await call(peer,"LHN_ERROR_LOGGER.exportData()")).entries;
  let exportedBlob,filename;w.URL.createObjectURL=blob=>(exportedBlob=blob,'blob:qa-export');w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=function(){filename=this.download;};
  d.getElementById('exportErrorLog').click();await wait(()=>exportedBlob,'actual About export button');
  const exported=JSON.parse(await exportedBlob.text());
  check(tag+'About export includes production sync diagnostic',exported.entries.some(e=>e.code==='sync.drive'&&e.diagnostic.operation==='prepare'));
  eq(tag+'About export schema2',exported.formatVersion,2);eq(tag+'About export app version',exported.appVersion,version);
  check(tag+'same JSON download filename',/^keepit-error-log-.*\.json$/.test(filename));
  check(tag+'export has no account/token/content',!JSON.stringify(exported).match(/account-A|example\.test|PRIVATE_SETTINGS|Bearer|access_token/));
  if(width===390&&theme==='dark'){
    d.getElementById('settingsAccountSignOut').click();await wait(()=>d.getElementById('profileMenuLogoutAction').hidden,'error fixture logout '+JSON.stringify({messages:QA_ENV.messages.slice(-10),errors:QA_ENV.errors}));
    await call(peer,'CLOUD_FAULT={status:503}');d.querySelector('[data-settings-tab="account"]').click();d.getElementById('settingsAccountSignIn').click();d.getElementById('profileGoogleLogin').click();
    await wait(()=>!d.getElementById('profileMenuLogoutAction').hidden,'account success despite Drive failure');
    d.querySelector('[data-settings-tab="backup"]').click();await wait(()=>!d.getElementById('settingsDriveFiles').disabled&&d.getElementById('settingsDriveStatus').textContent.includes(w.LHN_LANGUAGES.t('driveNetwork',{},lang)),'Drive-only error');
    eq('Drive failure keeps account name',d.getElementById('profilePopoverName').textContent,'Verified account-A');
    check('Drive failure keeps session',(await credentials(peer)).session.profile.id==='account-A');
    check('Drive failure never reports login failure',!d.getElementById('profileAuthDialog').open);
    check('Drive failure does not enable unsafe Auto',!d.getElementById('settingsDriveAuto').checked);
    check('successful login still enables originals preference',d.getElementById('settingsDriveFiles').checked);
    d.querySelector('[data-settings-tab="account"]').click();d.querySelector('[data-settings-tab="backup"]').click();await sleep(150);
    check('refresh does not erase Drive error',d.getElementById('settingsDriveStatus').textContent.includes(w.LHN_LANGUAGES.t('driveNetwork',{},lang)));
  }
  f.remove();
 }
 eq('production auth peer errors empty',await call(peer,'QA.errors'),[]);
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}
const result={version,scope:'722 account-first with held Drive: immediate verified name/initial avatar/success note/popup close across4 sizes/themes; Drive failure stays in Sync. Synthetic pre-established server grant; full production Dashboard plus production Background OAuth/Drive handler through QA RPC bridge, real IDB, HTTP1512/390 light/dark; synthetic Google/runtime, not unpacked acceptance.',pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,errors,tests};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/auth-ui-results',{method:'POST',body:JSON.stringify(result)});
})();
