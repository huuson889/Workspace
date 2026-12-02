(async()=>{
const focused=new URLSearchParams(location.search).has('focused');
const version=(await(await fetch('/manifest.json')).json()).version,tests=[],cases=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,pass)=>{tests.push({name,pass:!!pass});if(!pass)throw Error(name);};
const wait=async(fn,label)=>{for(let i=0;i<1000;i++){if(await fn())return;await sleep(25);}throw Error('Timeout '+label);};
try{
 for(const width of (focused?[390,501,844]:[390,501,1512]))for(const theme of ['light','dark'])for(const lang of (focused?['vi']:['en','vi','ko']))for(const signed of (focused?[true]:[false,true])){
  document.getElementById('mount').replaceChildren();
  window.QA_ENV={state:{lhnSettings:{language:lang,sidebarTheme:theme==='dark'?'light':'dark'},lhnBottomBar:{coachSeen:true},touchBarIntroSeen:true,'dictation:session-index:v1':{version:1,sessions:[]}},listeners:[],storageListeners:[],errors:[],messages:[],profile:signed?{id:'qa-account-A',email:'account-A@example.test',displayName:'QA Account',username:'qa-account'}:null};
  const f=document.createElement('iframe');f.width=width;f.height=focused&&width===844?390:844;f.src='/pages/dashboard.html?openSettings=1';document.getElementById('mount').append(f);
  await wait(()=>f.contentDocument?.getElementById('dashboardSettingsDialog')?.open&&!f.contentDocument.documentElement.classList.contains('dashboard-theme-pending'),'Dashboard');
  const d=f.contentDocument,w=f.contentWindow,tag=`${width} ${theme} ${lang} ${signed?'signed':'guest'} `,get=id=>d.getElementById(id),menu=get('profileMenu'),initialMenu=menu,signature=el=>[...el.attributes].sort((a,b)=>a.name.localeCompare(b.name)).map(a=>a.name+'='+a.value).join('|')+'|'+el.innerHTML;
  const back=()=>{if(get('dashboardSettingsDialog').classList.contains('rn-set-panel'))d.querySelector('.rn-set-back').click();};
  back();d.querySelector('[data-settings-tab="appearance"]').click();await sleep(100);d.querySelector(`[data-settings-theme="${theme}"]`).click();await wait(()=>QA_ENV.state.lhnSettings.sidebarTheme===theme,'theme');get('settingsWindowClose').click();await sleep(180);
  check(tag+'theme changed through app button',d.documentElement.classList.contains('dark')===(theme==='dark'));
  if(focused){d.querySelector('.dashboard-reference-nav [data-dashboard-view="documents"]').click();await wait(()=>!get('dashboardDocumentsView').hidden,'Documents view');await sleep(200);d.documentElement.classList.add('kp-coarse');check(tag+'Documents header active',!get('dashboardDocumentsView').hidden);}
  check(tag+'Documents uses sidebar registry',signature(d.querySelector('[data-settings-tab="documents"] svg'))===signature(d.querySelector('.dashboard-reference-nav [data-dashboard-view="documents"] svg')));
  const slots=[...menu.querySelectorAll('[data-settings-menu-icon]')];check(tag+'five shared settings icon slots',slots.length===5);
  for(const slot of slots){const src=d.querySelector(`.settings-window-nav [data-settings-tab="${slot.dataset.settingsMenuIcon}"]`);check(tag+slot.dataset.settingsMenuIcon+' exact SVG sourced from Settings',[...slot.children].map(signature).join('\n')===[...src.querySelectorAll(':scope > svg')].map(signature).join('\n'));}
  const coarse=d.documentElement.classList.contains('kp-coarse');
  for(const touch of [false,true]){d.documentElement.classList.toggle('kp-coarse',touch);const slot=menu.querySelector('[data-settings-menu-icon="shortcuts"]');check(tag+(touch?'touch':'mouse')+' same shortcut/gesture icon mode',w.getComputedStyle(slot.querySelector('.kp-keys-label')).display===(touch?'none':w.getComputedStyle(d.querySelector('[data-settings-tab="shortcuts"] .kp-keys-label')).display)&&w.getComputedStyle(slot.querySelector('.kp-gest-label')).display===w.getComputedStyle(d.querySelector('[data-settings-tab="shortcuts"] .kp-gest-label')).display);}
  d.documentElement.classList.toggle('kp-coarse',coarse);
  const identityMarkup=menu.innerHTML;let headerBox;
  for(const trigger of ['profileMenuToggle','dashboardHeaderProfileToggle','profileMenuToggle','dashboardHeaderProfileToggle']){
   get(trigger).click();await sleep(40);
   check(tag+trigger+' same single DOM menu',get('profileMenu')===initialMenu&&d.querySelectorAll('#profileMenu').length===1&&!menu.hidden);
   check(tag+trigger+' same whole identity/options/logout block',menu.innerHTML===identityMarkup);
   check(tag+trigger+' trigger state',get(trigger).getAttribute('aria-expanded')==='true'&&menu.dataset.trigger===trigger);
   check(tag+trigger+' correct anchor',menu.classList.contains('is-header-menu')===(trigger==='dashboardHeaderProfileToggle'));
   check(tag+trigger+' signed/guest entries unchanged',get('profileMenuLogoutAction').hidden===!signed&&get('profileMenuGuestLogin').hidden===signed&&get('profileMenuSyncItem').hidden===!signed&&get('profileMenuHelpItem').hidden===!signed);
   if(signed){const expected=theme==='dark'?'rgb(248, 113, 113)':'rgb(239, 68, 68)',logout=get('profileMenuLogoutAction');check(tag+trigger+' logout text and SVG red',w.getComputedStyle(logout).color===expected&&w.getComputedStyle(logout.querySelector('svg')).color===expected);}
   if(trigger==='dashboardHeaderProfileToggle'){headerBox=menu.getBoundingClientRect();check(tag+'header popup in viewport',headerBox.left>=0&&headerBox.right<=width&&headerBox.top>=0&&headerBox.bottom<=(focused&&width===844?390:844));}
  }
  // Existing actions must still lead to the same original settings panels.
  for(const action of ['account','appearance','shortcuts',...(signed?['backup','about']:[])]){
   if(menu.hidden)get('dashboardHeaderProfileToggle').click();
   (action==='backup'?get('profileMenuSyncItem'):action==='about'?get('profileMenuHelpItem'):menu.querySelector(`[data-profile-menu-action="${action}"]`)).click();
   await wait(()=>get('dashboardSettingsDialog').open&&!d.querySelector(`[data-settings-panel="${action}"]`).hidden,action+' original panel');
   check(tag+action+' action unchanged',!d.querySelector(`[data-settings-panel="${action}"]`).hidden);
   await sleep(100);
   if(action==='shortcuts'){
    check(tag+'shortcut entry uses current pointer mode',get('dashboardSettingsDialog').classList.contains('kp-show-keys')===!d.documentElement.classList.contains('kp-coarse'));
    d.querySelector(`[data-kp-mode="${d.documentElement.classList.contains('kp-coarse')?'keys':'gestures'}"]`).click();
   }
   const dialog=get('dashboardSettingsDialog'),heading=width>=844?d.querySelector(`[data-settings-panel="${action}"] h2`):d.querySelector('.rn-set-title'),box=heading.getBoundingClientRect(),outer=dialog.getBoundingClientRect();
   check(tag+action+' menu closes on route',menu.hidden);
   const pageBox=d.querySelector(`[data-settings-panel="${action}"]`).getBoundingClientRect();check(tag+action+' actual panel rendered',pageBox.width>0&&pageBox.height>0);
   check(tag+action+' detail visible in portrait',width>=844||dialog.classList.contains('rn-set-panel'));
   check(tag+action+' actual heading has visible geometry',box.width>0&&box.height>0&&box.left>=outer.left-1&&box.right<=outer.right+1&&box.top>=outer.top&&box.bottom<=outer.bottom);
   check(tag+action+' desktop remains two columns',width<844||!dialog.classList.contains('rn-set-panel'));
   if(width<844){
    check(tag+action+' localized detail title',d.querySelector('.rn-set-title').textContent===[...d.querySelector(`[data-settings-tab="${action}"]`).querySelectorAll(':scope > span')].filter(el=>w.getComputedStyle(el).display!=='none').map(el=>el.textContent.trim()).join(' '));
    d.querySelector('.rn-set-back').click();await wait(()=>!dialog.classList.contains('rn-set-panel'),'back to settings list');
    check(tag+action+' back keeps settings open',dialog.open);
    d.querySelector('[data-settings-tab="appearance"]').click();await wait(()=>dialog.classList.contains('rn-set-panel'),'list still navigates');
   }
   get('settingsWindowClose').click();await sleep(100);
   get('dashboardSidebarSettings').click();await wait(()=>dialog.open,'generic settings');await sleep(60);
   check(tag+action+' generic settings still starts at list',width>=844||!dialog.classList.contains('rn-set-panel'));
   get('settingsWindowClose').click();await sleep(80);
  }
  get('dashboardHeaderProfileToggle').click();d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));check(tag+'Escape closes shared menu and resets both triggers',menu.hidden&&get('profileMenuToggle').getAttribute('aria-expanded')==='false'&&get('dashboardHeaderProfileToggle').getAttribute('aria-expanded')==='false');
  check(tag+'no implicit OAuth/logout/sync writes',!QA_ENV.messages.some(type=>['KEEPIT_AUTH_GOOGLE','KEEPIT_AUTH_SIGN_OUT','KEEPIT_DRIVE_PREPARE','KEEPIT_DRIVE_RUN'].includes(type)));
  check(tag+'no captured console/runtime errors',QA_ENV.errors.length===0);
  cases.push({width,theme,lang,signed,headerBox:{x:headerBox.x,y:headerBox.y,width:headerBox.width,height:headerBox.height},errors:QA_ENV.errors});f.remove();
 }
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}
const result={version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,cases,focused,scope:'Production Dashboard HTTP at1512/390/501; focused Documents+coarse+844x390 light/dark en/vi/ko guest/synthetic signed-in. App theme buttons, exact settings SVGs, shared DOM identity, CSS colors, existing menu routes. Runtime mocked; no native extension/screenshots/real account acceptance.'};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch(focused?'/qa/avatar-entry-results':'/qa/avatar-ui-results',{method:'POST',body:JSON.stringify(result)});
})();