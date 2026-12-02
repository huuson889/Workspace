(async()=>{
const tests=[],cases=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,pass)=>{tests.push({name,pass:!!pass});if(!pass)throw Error(name)};
const wait=async(fn,name)=>{for(let i=0;i<600;i++){if(await fn())return;await sleep(30)}throw Error('Timeout '+name)};
const version=(await(await fetch('/manifest.json')).json()).version;
try{
 for(const width of [1512,390])for(const lang of ['en','vi','ko'])for(const theme of ['light','dark']){
  document.getElementById('mount').replaceChildren();window.QA_ENV={state:{lhnSettings:{language:lang,sidebarTheme:theme==='dark'?'light':'dark'},lhnBottomBar:{coachSeen:true},touchBarIntroSeen:true,'dictation:session-index:v1':{version:1,sessions:[]}},listeners:[],storageListeners:[],errors:[],messages:[],profile:null};
  const f=document.createElement('iframe');f.width=width;f.height=844;f.src='/pages/dashboard.html?openSettings=1';document.getElementById('mount').append(f);
  await wait(()=>f.contentWindow?.document.getElementById('dashboardSettingsDialog')?.open&&!f.contentWindow.document.documentElement.classList.contains('dashboard-theme-pending'),'Dashboard settings');
  const w=f.contentWindow,d=w.document,dialog=d.getElementById('dashboardSettingsDialog'),tag=`${width} ${lang} ${theme} `;
  const back=async()=>{if(width===390&&dialog.classList.contains('rn-set-panel')){d.querySelector('.rn-set-back').click();await wait(()=>!dialog.classList.contains('rn-set-panel'),'mobile back')}};
  await back();d.querySelector('[data-settings-tab="appearance"]').click();await sleep(160);d.querySelector(`[data-settings-theme="${theme}"]`).click();await wait(()=>QA_ENV.state.lhnSettings.sidebarTheme===theme,'app theme button');await sleep(250);await back();
  const account=d.querySelector('[data-settings-tab="account"]'),tab=d.querySelector('[data-settings-tab="backup"]'),expected={en:'Sync',vi:'Đồng bộ',ko:'동기화'}[lang];
  const tools=d.querySelector('[aria-labelledby="settingsNavGroupTools"] .settings-nav-group-items'),general=d.querySelector('[aria-labelledby="settingsNavGroupGeneral"] .settings-nav-group-items'),documents=d.querySelector('[data-settings-tab="documents"]');
  check(tag+'exactly three navigation groups',d.querySelectorAll('.settings-window-nav .settings-nav-group').length===3);
  check(tag+'Data heading/group removed',!d.getElementById('settingsNavGroupData')&&!d.querySelector('[aria-labelledby="settingsNavGroupData"]'));
  check(tag+'Documents is last tool',tools.lastElementChild===documents);
  check(tag+'Documents follows Reader',documents.previousElementSibling.dataset.settingsTab==='bilingualReader');
  check(tag+'General includes reset and about at end',[...general.querySelectorAll('[data-settings-tab]')].map(el=>el.dataset.settingsTab).join(',')==='appearance,keepitBar,shortcuts,disableWeb,notifications,reset,about');
  check(tag+'sync icon reused from Sync now button',tab.querySelector('svg path').getAttribute('d')===d.querySelector('#settingsDriveSync svg path').getAttribute('d'));
  check(tag+'all navigation tabs retained',d.querySelectorAll('.settings-window-nav [data-settings-tab]').length===19);
  tab.scrollIntoView({block:'nearest'});await sleep(220);
  check(tag+'one sync tab only',d.querySelectorAll('[data-settings-tab="backup"]').length===1);
  check(tag+'sync immediately after account',account.nextElementSibling===tab);
  check(tag+'same account group',tab.closest('.settings-nav-group').getAttribute('aria-labelledby')==='settingsNavGroupAccount');
  check(tag+'no old backup entry under Data',!d.querySelector('[aria-labelledby="settingsNavGroupData"] [data-settings-tab="backup"]'));
  check(tag+'localized tab label',tab.textContent.trim()===expected);
  const a=account.getBoundingClientRect(),b=tab.getBoundingClientRect();check(tag+'vertical geometry follows account',b.top>=a.bottom-1&&b.top-a.bottom<8);check(tag+'same row width',Math.abs(b.width-a.width)<1);
  tab.click();await wait(()=>!d.querySelector('[data-settings-panel="backup"]').hidden,'Sync opens existing panel');await sleep(200);
  const panel=d.querySelector('[data-settings-panel="backup"]');check(tag+'active state retained',tab.classList.contains('is-active'));check(tag+'panel heading matches tab',panel.querySelector('h2').textContent===expected);check(tag+'same Drive/local export/import controls',panel.contains(d.getElementById('settingsDriveSync'))&&panel.contains(d.getElementById('settingsExportButton'))&&panel.contains(d.getElementById('settingsImportJson')));
  check(tag+'no OAuth/sync triggered by navigation',!QA_ENV.messages.some(t=>['KEEPIT_DRIVE_PREPARE','KEEPIT_DRIVE_RUN','KEEPIT_AUTH_GOOGLE','KEEPIT_AUTH_DRIVE_CONNECT'].includes(t)));
  const heading=panel.querySelector('h2').getBoundingClientRect(),box=dialog.getBoundingClientRect();check(tag+'heading within dialog',heading.left>=box.left&&heading.right<=box.right+1);
  check(tag+'mobile detail state or desktop',width!==390||dialog.classList.contains('rn-set-panel'));
  check(tag+'app dark/light state',d.documentElement.classList.contains('dark')===(theme==='dark'));
  check(tag+'runtime errors empty',QA_ENV.errors.length===0);
  cases.push({width,lang,theme,account:{x:a.x,y:a.y,w:a.width,h:a.height},sync:{x:b.x,y:b.y,w:b.width,h:b.height},heading:{x:heading.x,y:heading.y,w:heading.width,h:heading.height},errors:structuredClone(QA_ENV.errors)});
  await back();d.querySelector('[data-settings-tab="account"]').click();check(tag+'account still navigates',!d.querySelector('[data-settings-panel="account"]').hidden);
  for(const target of ['documents','reset','about']){await back();d.querySelector(`[data-settings-tab="${target}"]`).click();await wait(()=>!d.querySelector(`[data-settings-panel="${target}"]`).hidden,target+' panel');check(tag+target+' moved tab opens original panel',!d.querySelector(`[data-settings-panel="${target}"]`).hidden);check(tag+target+' mobile/detail state',width!==390||dialog.classList.contains('rn-set-panel'));}
  check(tag+'About still exposes Export log',!!d.querySelector('[data-settings-panel="about"] #exportErrorLog'));
  check(tag+'reordered tabs raise no runtime errors',QA_ENV.errors.length===0);
  f.remove();
 }
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack})}
const result={version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,cases,scope:'Full production Dashboard HTTP and actual app theme buttons/DOM geometry at1512/390 light/dark en/vi/ko. Runtime mocked, no unpacked/native screenshots or Google acceptance. No screenshot files retained.'};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/settings-nav-results',{method:'POST',body:JSON.stringify(result)});
})();