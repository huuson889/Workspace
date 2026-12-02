(async()=>{
const slow=new URLSearchParams(location.search).has('slow');let releaseSettings,releaseStatus,releaseRun,pendingRun;const settingsGate=slow?new Promise(resolve=>releaseSettings=resolve):null;
const calls=[],errors=[],listeners=[],local=slow?{keepitDriveIncludeFiles:true}:{},state={connected:false,profile:{email:'account-A@example.test'},authOpened:0,conflicts:0,fail:null};
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
const source=new DOMParser().parseFromString(await(await fetch('/pages/dashboard.html')).text(),'text/html');
for(const selector of ['[data-settings-panel="backup"]','#settingsDriveDemoDialog','#settingsFlowReview']){const el=document.importNode(source.querySelector(selector),true);el.classList.add('is-active');document.body.append(el);}
window.browser={runtime:{id:'qa-688'},storage:{local:{get:async()=>{const snap=structuredClone(local);if(settingsGate)await settingsGate;return snap;},set:async values=>Object.assign(local,values)}}};
window.LHN_MESSAGING={onMessage:{addListener:f=>listeners.push(f)},sendMessage:async message=>{
 calls.push(message);if(state.fail&&message.type==='KEEPIT_DRIVE_RUN')return {ok:false,error:state.fail};
 switch(message.type){
 case 'KEEPIT_AUTH_DRIVE_STATUS':if(state.deferStatus)return new Promise(resolve=>releaseStatus=()=>{state.deferStatus=false;resolve({ok:true,connected:false});});return {ok:true,connected:state.connected,email:'account-A@example.test'};
 case 'KEEPIT_AUTH_DRIVE_CONNECT':state.connected=true;return {ok:true,connected:true,email:'account-A@example.test'};
 case 'KEEPIT_AUTH_DRIVE_DISCONNECT':state.connected=false;return {ok:true,connected:false};
 case 'KEEPIT_DRIVE_PREPARE':return {ok:true,nonce:'test-consent',email:'account-A@example.test',adopting:state.requiresConsent!==false,requiresConsent:state.requiresConsent,includeFiles:message.includeFiles,remotePackets:0};
 case 'KEEPIT_DRIVE_CANCEL':return {ok:true};
 case 'KEEPIT_DRIVE_RUN':if(state.holdRun){pendingRun=message;return new Promise(resolve=>releaseRun=()=>{state.holdRun=false;resolve({ok:true,conflicts:0,blocked:0,waiting:2,completedAt:Date.now()});});}return {ok:true,conflicts:state.conflicts,blocked:state.conflicts,completedAt:Date.now()};
 }return {ok:false};
}};
const controls=KeepitDriveControls.create({profile:()=>state.profile,openAuth:()=>state.authOpened++});
const settle=()=>new Promise(r=>setTimeout(r,60));
window.QA={state,calls,errors,local,progressRequest:()=>pendingRun?.requestId,releaseRun:()=>releaseRun?.(),emitProgress:(payload,senderId='qa-688')=>{for(const fn of listeners)fn({type:'KEEPIT_DRIVE_PROGRESS',...payload},{id:senderId});},releaseSettings:()=>releaseSettings?.(),releaseStatus:()=>releaseStatus?.(),async click(id){document.getElementById(id).click();await settle();},async setLang(lang){document.documentElement.lang=lang;document.querySelectorAll('[data-i18n]').forEach(el=>el.textContent=LHN_LANGUAGES.t(el.dataset.i18n,{},lang));controls.sync();await settle();},text:id=>document.getElementById(id).textContent,open:()=>document.getElementById('settingsDriveDemoDialog').open,async cancel(){document.getElementById('settingsDriveDemoDialog').dispatchEvent(new Event('cancel',{cancelable:true}));await settle();},async accept(){document.querySelector('#settingsDriveDemoBody .preferred').click();await settle();},async changeFiles(value=true){const el=document.getElementById('settingsDriveFiles');el.checked=value;el.dispatchEvent(new Event('change'));await settle();},async authEvent(){state.connected=false;for(const f of listeners)f({type:'KEEPIT_AUTH_CHANGED'});await settle();},sync:()=>controls.sync()};
addEventListener('message',async event=>{if(event.source!==parent||event.data?.type!=='qa-eval')return;let value,error;try{value=await(0,eval)(event.data.code);}catch(e){error=e.stack;}parent.postMessage({type:'qa-result',nonce:event.data.nonce,value,error},event.origin);});
await QA.setLang('vi');parent.postMessage({type:'qa-ready'},'*');
})();