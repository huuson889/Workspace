(async()=>{
 const version=(await(await fetch('/manifest.json')).json()).version,E=QA_ENV,tests=[],evidence=[],sleep=ms=>new Promise(r=>setTimeout(r,ms)),baseline=new URLSearchParams(location.search).has('baseline');
 const check=(name,pass)=>{tests.push({name,pass:!!pass});if(!pass&&!baseline)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b)),wait=async(fn,label)=>{for(let i=0;i<1000;i++){if(await fn())return;await sleep(15);}throw Error('Timeout '+label);};
 const profile={id:'qa-account',displayName:'Verified account',username:'verified',email:'synthetic@example.test'};
 let releaseLogout,mode='success',logoutCount=0,frames=[];
 window.AUTH_BRIDGE=async message=>{
  if(message.type==='KEEPIT_AUTH_STATUS')return {ok:true,profile:E.profile};
  if(message.type==='KEEPIT_AUTH_PROFILE_VIEW')return {ok:true,profile:E.profile?{displayName:E.profile.displayName,username:E.profile.username}:null};
  if(message.type==='KEEPIT_AUTH_SIGN_OUT'){
   logoutCount++;
   if(['success','local'].includes(mode)){E.profile=null;await E.emit({type:'KEEPIT_AUTH_CHANGED'});}
   await new Promise(r=>releaseLogout=r);
   if(mode==='throw')throw Error('synthetic transport unavailable');
   return mode==='error'?{ok:false,error:'authStorage'}:{ok:true,profile:null,revoked:mode!=='local'};
  }
  return {ok:true};
 };
 const boot=async(width,height)=>{
  E.listeners.length=0;E.storageListeners.length=0;E.profile=profile;
  const f=document.createElement('iframe');f.width=width;f.height=height;f.src='/pages/dashboard.html';mount.append(f);frames.push(f);
  await wait(()=>f.contentDocument?.querySelector('#dashboardHeaderProfileAvatar')?.textContent==='V'&&!f.contentDocument.documentElement.classList.contains('dashboard-theme-pending'),'signed Dashboard');
  return {f,w:f.contentWindow,d:f.contentDocument,get:id=>f.contentDocument.getElementById(id)};
 };
 const dark=async(u,theme)=>{const current=()=>u.d.documentElement.classList.contains('dark');if(current()!==(theme==='dark'))u.get('dashboardSidebarThemeToggle').click();await wait(()=>current()===(theme==='dark'),'app theme toggle');};
 if(new URLSearchParams(location.search).has('interactive')){
  const u=await boot(1512,900);await dark(u,'light');u.f.style.cssText='transform:scale(.75);transform-origin:top left;border:0;display:block';document.getElementById('status').textContent='Pointer test: click sidebar avatar, then Sign out (response held)';
  const records=[];u.get('profileMenu').addEventListener('click',event=>{if(event.target.closest('[data-profile-menu-action="logout"]')){records.push({trusted:event.isTrusted,immediatelyHidden:u.get('profileMenu').hidden});setTimeout(async()=>{const result={version,records,held:!!releaseLogout,guest:!u.get('profileMenuGuestLogin').hidden,hidden:u.get('profileMenu').hidden,aria:u.get('profileMenuToggle').getAttribute('aria-expanded'),errors:E.errors};document.getElementById('log').textContent=JSON.stringify(result);await fetch('/qa/logout-pointer-results',{method:'POST',body:JSON.stringify(result)});},120);}});
  const button=document.createElement('button');button.textContent='Release simulated logout response';button.onclick=()=>releaseLogout?.();document.getElementById('status').after(button);return;
 }
 try{
  for(const [width,height]of [[1512,900],[390,844],[844,390]])for(const theme of ['light','dark']){
   let u=await boot(width,height);await dark(u,theme);
   for(const triggerId of ['profileMenuToggle','dashboardHeaderProfileToggle'])for(mode of (baseline?['success']:['success','local','error','throw'])){
    E.profile=profile;await E.emit({type:'KEEPIT_AUTH_CHANGED'});await wait(()=>u.get('dashboardHeaderProfileAvatar').textContent==='V','restore verified UI');
    const menu=u.get('profileMenu'),trigger=u.get(triggerId),tag=width+'x'+height+' '+theme+' '+triggerId+' '+mode+' ';
    if(!menu.hidden)u.d.dispatchEvent(new u.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    trigger.click();check(tag+'menu opened by avatar',!menu.hidden);eq(tag+'trigger expanded',trigger.getAttribute('aria-expanded'),'true');
    const before=logoutCount;releaseLogout=null;u.get('profileMenuLogoutAction').click();
    check(tag+'menu closes synchronously on logout click',menu.hidden);eq(tag+'sidebar collapsed immediately',u.get('profileMenuToggle').getAttribute('aria-expanded'),'false');eq(tag+'header collapsed immediately',u.get('dashboardHeaderProfileToggle').getAttribute('aria-expanded'),'false');
    await wait(()=>!!releaseLogout,'held signout response');eq(tag+'one signout request',logoutCount,before+1);
    if(['success','local'].includes(mode))await wait(()=>!u.get('profileMenuGuestLogin').hidden,'guest notice arrived before response');
    await sleep(70);check(tag+'menu stays closed while signout response pending',menu.hidden);check(tag+'no auth dialog opens while pending',!u.get('profileAuthDialog').open);
    evidence.push({width,height,theme,triggerId,mode,held:true,hidden:menu.hidden,guest:!u.get('profileMenuGuestLogin').hidden,display:u.w.getComputedStyle(menu).display});
    releaseLogout();await wait(()=>u.d.querySelector('.kp-toast.is-on'),'logout result note');await sleep(80);
    check(tag+'menu remains closed after result',menu.hidden);eq(tag+'both triggers remain collapsed',[u.get('profileMenuToggle').getAttribute('aria-expanded'),u.get('dashboardHeaderProfileToggle').getAttribute('aria-expanded')],['false','false']);
    check(tag+'no Login popup after result',!u.get('profileAuthDialog').open);
    if(['success','local'].includes(mode)){check(tag+'guest identity rendered without opening menu',!u.get('profileMenuGuestLogin').hidden&&u.get('profileMenuLogoutAction').hidden);}
    else check(tag+'failed logout preserves verified profile',u.get('profilePopoverName').textContent==='Verified account'&&!u.get('profileMenuLogoutAction').hidden);
    trigger.click();check(tag+'explicit avatar click can reopen menu',!menu.hidden);u.d.dispatchEvent(new u.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));check(tag+'Escape still closes menu',menu.hidden);
   }
   if(!baseline){
    E.profile=profile;await E.emit({type:'KEEPIT_AUTH_CHANGED'});await wait(()=>u.get('dashboardHeaderProfileAvatar').textContent==='V','restore for Settings');
    await E.emit({type:'OPEN_DASHBOARD_SETTINGS',settingsTab:'account',settingsShortcut:true});await wait(()=>!!u.get('settingsAccountSignOut'),'Account signout');mode='success';releaseLogout=null;u.get('settingsAccountSignOut').click();check(width+theme+' Settings logout does not open account menu',u.get('profileMenu').hidden);await wait(()=>!!releaseLogout,'held Settings logout');releaseLogout();await wait(()=>!!u.get('settingsAccountSignIn'),'Settings guest');check(width+theme+' Settings stays open and menu stays closed',u.get('dashboardSettingsDialog').open&&u.get('profileMenu').hidden);
   }
   u.f.remove();frames=frames.filter(f=>f!==u.f);
  }
  if(!baseline){
   E.listeners.length=0;E.storageListeners.length=0;E.profile=profile;const h=document.createElement('iframe');h.width=1512;h.height=900;h.src='/pages/home.html';mount.append(h);frames.push(h);const root=()=>h.contentWindow.QA_SHADOWS?.find(x=>x.host.id==='keepit-home')?.root;await wait(()=>root()?.querySelector('#dashboardHeaderProfileAvatar').textContent==='V','Home identity');const r=root(),menu=r.querySelector('#profileMenu'),trigger=r.querySelector('#dashboardHeaderProfileToggle');trigger.click();check('Home menu opens explicitly',!menu.hidden);mode='success';releaseLogout=null;r.querySelector('#profileMenuLogoutAction').click();check('Home menu closes immediately',menu.hidden);await wait(()=>!!releaseLogout,'held Home logout');await wait(()=>!r.querySelector('#profileMenuGuestLogin').hidden,'Home guest update');check('Home guest notification does not reopen menu',menu.hidden);releaseLogout();await sleep(100);check('Home result does not reopen menu',menu.hidden);eq('Home aria collapsed',trigger.getAttribute('aria-expanded'),'false');trigger.click();check('Home guest menu opens only on next avatar click',!menu.hidden);h.remove();
  }
  eq('collected console/page/rejection errors',E.errors,[]);
 }catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}
 const result={version,baseline,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,errors:E.errors,tests,evidence,scope:'Production Dashboard/Home through HTTP, synthetic runtime/auth with held logout response and prior AUTH_CHANGED notification.1512x900/390x844/844x390, app theme button light/dark; no native extension/screenshot acceptance.'};document.getElementById('status').textContent=result.pass+' PASS / '+result.fail+' FAIL';document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/logout-menu'+(baseline?'-baseline':'')+'-results',{method:'POST',body:JSON.stringify(result)});
})();
