(async()=>{
const q=new URLSearchParams(location.search),width=+(q.get('w')||1512),theme=q.get('theme')||'light',frame=document.getElementById('home'),records=[];const E=QA_ENV;E.state.lhnSettings={language:'vi',sidebarTheme:theme};E.profile={id:'qa-account',displayName:'Sơn Hữu',username:'son',email:'synthetic@example.test'};
frame.width=width;frame.height=900;frame.style.transform=`scale(${width===1512?.72:1})`;frame.src='/pages/home.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let root;for(let i=0;i<600;i++){root=frame.contentWindow.QA_SHADOWS?.find(x=>x.host.id==='keepit-home')?.root;if(root?.querySelector('#dashboardHeaderProfileAvatar')?.textContent==='S')break;await sleep(20);}if(!root)return;
const menu=root.querySelector('#profileMenu'),button=root.querySelector('#dashboardHeaderProfileToggle');
const save=async()=>{const value={version:(await(await fetch('/manifest.json')).json()).version,width,theme,records,messages:PROFILE_PAYLOADS||[],errors:E.errors};document.getElementById('log').textContent=JSON.stringify(value);await fetch('/qa/profile-pointer-'+width+'-'+theme+'-results',{method:'POST',body:JSON.stringify(value)});};
root.addEventListener('pointerdown',e=>{records.push({phase:'root',trusted:e.isTrusted,pointerType:e.pointerType,target:e.target.closest('[data-profile-menu-action]')?.dataset.profileMenuAction||e.target.id,hidden:menu.hidden});});
frame.contentDocument.addEventListener('pointerdown',e=>{const path=e.composedPath();records.push({phase:'document',trusted:e.isTrusted,target:e.target.id,pathHasMenu:path.includes(menu),pathHasHost:path.includes(root.host),hidden:menu.hidden});setTimeout(()=>void save(),50);});
menu.addEventListener('click',e=>{records.push({phase:'action-click',trusted:e.isTrusted,action:e.target.closest('[data-profile-menu-action]')?.dataset.profileMenuAction});setTimeout(()=>void save(),50);});
button.addEventListener('click',e=>{records.push({phase:'avatar-click',trusted:e.isTrusted,hidden:menu.hidden});setTimeout(()=>void save(),50);});
document.getElementById('result').textContent='READY '+width+' '+theme+' — use real pointer to open avatar and choose menu items';
void save();
})();