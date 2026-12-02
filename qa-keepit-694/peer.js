(async()=>{
'use strict';
const nativeFetch=fetch.bind(window),errors=[],network=[],authURLs=[],id='llccaghalhdccagffjggkjjfghjcphbm',events=[],listeners=[],notifications=[];
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason?.stack||e.reason)));
window.AUTH_FAULTS={};let releaseAuthGate;
const mobileLoginQA=new URLSearchParams(location.search).has('mobileLogin'),tabRemoved=[],tabUpdated=[],mobileCalls=[];
if(mobileLoginQA)Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android) EdgA/140.0',configurable:true});
let account='account-A',googleEmail='account-A@example.test',provider=true,uploadFault='';
if(!new URLSearchParams(location.search).has('resume'))sessionStorage.removeItem('qa-persistent-local');
const data=JSON.parse(sessionStorage.getItem('qa-persistent-local')||'null')||{lhnSettings:{language:'vi',sidebarTheme:'dark',apiKey:'PRIVATE_SETTINGS'},lhnIndexedDbMigrationV1:true,lhnFavorites:[],lhnFavoriteNotes:[],lhnFavoriteVideos:[]};
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
const event=()=>({addListener:fn=>events.push(fn)}),ignored=()=>({addListener:()=>{}});
window.browser={runtime:{id,getManifest:()=>({version:'3.5.694'}),getURL:p=>location.origin+'/source/'+p,sendMessage:async m=>{if(m.type==='KEEPIT_AUTH_CHANGED')parent.postMessage({type:'qa-auth-changed'},'*');for(const f of listeners)f(m,{id});},getPlatformInfo:async()=>({os:'linux'})},storage:{local:{get:async keys=>structuredClone(Object.fromEntries((keys==null?Object.keys(data):[].concat(keys)).filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]]))),getKeys:async()=>Object.keys(data),set:async values=>{Object.assign(data,structuredClone(values));sessionStorage.setItem('qa-persistent-local',JSON.stringify(data));},remove:async keys=>{for(const k of [].concat(keys))delete data[k];}},onChanged:ignored()},webNavigation:{onBeforeNavigate:event(),onCommitted:event(),onErrorOccurred:event()},tabs:{onUpdated:ignored(),onRemoved:ignored(),update:async(tab,options)=>{if(options.url?.includes('/auth/v1/authorize')){authURLs.push(options.url);queueMicrotask(()=>events.forEach(f=>f({tabId:tab,frameId:0,url:window.AUTH_FAULTS.redirectURL||`https://${id}.chromiumapp.org/${window.AUTH_FAULTS.cancel?'?error=access_denied':'?code=synthetic'}` })));}return {id:tab};}},windows:{onRemoved:ignored(),get:async()=>({width:1512,height:900,left:0,top:0}),getLastFocused:async()=>({width:1512,height:900,left:0,top:0}),create:async()=>({id:7,tabs:[{id:9}]}),update:async()=>{},remove:async()=>{}},identity:{getRedirectURL:()=>`https://${id}.chromiumapp.org/`}};
browser.tabs.create=async options=>{mobileCalls.push({op:'create',options});if(AUTH_FAULTS.tabHold){AUTH_FAULTS.tabWaiting=true;await new Promise(r=>window.QA_RELEASE_TAB=r);AUTH_FAULTS.tabWaiting=false;}if(AUTH_FAULTS.tabReject)throw Error('synthetic tab failure');return AUTH_FAULTS.tabInvalid?{}:{id:9};};
browser.tabs.get=async tabId=>{mobileCalls.push({op:'get',tabId});if(AUTH_FAULTS.tabMissing)throw Error('synthetic removed tab');return {id:tabId};};
browser.tabs.remove=async tabId=>{mobileCalls.push({op:'remove',tabId});tabRemoved.forEach(fn=>fn(tabId));};
browser.tabs.onRemoved={addListener:fn=>tabRemoved.push(fn)};browser.tabs.onUpdated={addListener:fn=>tabUpdated.push(fn)};
const originalTabUpdate=browser.tabs.update;browser.tabs.update=async(tabId,options)=>{mobileCalls.push({op:'update',tabId,options});return originalTabUpdate(tabId,options);};
if(mobileLoginQA)Object.defineProperty(browser,'windows',{get(){mobileCalls.push({op:'forbidden-windows'});throw Error('windows API must not be accessed on Edge Android');},configurable:true});
const autoQA=new URLSearchParams(location.search).has('auto');
if(autoQA){
 const changed=[],alarmListeners=[],alarmMap=new Map(),originalSet=browser.storage.local.set;
 browser.storage.onChanged={addListener:fn=>changed.push(fn)};
 browser.storage.local.set=async values=>{const before=structuredClone(data);await originalSet(values);const rows={};for(const[k,v]of Object.entries(values))if(JSON.stringify(before[k])!==JSON.stringify(v))rows[k]={oldValue:before[k],newValue:structuredClone(v)};if(Object.keys(rows).length){for(const fn of changed)fn(rows,'local');parent.postMessage({type:'qa-auto-storage',changes:Object.fromEntries(Object.entries(rows).filter(([k])=>['keepitDriveAutoV1','keepitDriveAutoStateV1','keepitDriveIncludeFiles'].includes(k)))},'*');}};
 browser.alarms={create:async(n,v)=>alarmMap.set(n,v),clear:async n=>alarmMap.delete(n),onAlarm:{addListener:fn=>alarmListeners.push(fn)}};
 browser.runtime.onStartup=ignored();window.AUTO_QA_ALARMS=alarmMap;
}
window.LHN_MESSAGING={sendMessage:async m=>{if(m.type==='ANNOTATIONS_CHANGED')notifications.push(m);return m.type==='KEEPIT_DRIVE_ATTACH'&&globalThis.KeepitDriveSync?KeepitDriveSync.handle(m,sender()):m.type==='KEEPIT_DOCUMENT_LIFECYCLE'?LHN_DOCUMENT_LIFECYCLE.handle(m,sender()):m.type==='KEEPIT_LOCAL_DATA'?LHN_STORAGE_DATA.handle(m,sender()):{};},onMessage:{addListener:f=>listeners.push(f)}};
const sender=()=>({id,url:browser.runtime.getURL('pages/dashboard.html')});
window.fetch=async(url,options={})=>{
 const fault=window.AUTH_FAULTS;
 if(fault.hold&&String(url).includes(fault.hold)){fault.waiting=true;await new Promise(r=>releaseAuthGate=r);fault.waiting=false;}
 if(String(url).includes('/drive/v3/about')&&fault.aboutStatus)return new Response('{}',{status:fault.aboutStatus});
 if(String(url).includes('/drive/v3/files?spaces=appDataFolder')){if(fault.probeStatus)return new Response('{}',{status:fault.probeStatus});if(fault.malformedProbe)return new Response('{}');}

 url=String(url);if(url.startsWith('https://'))network.push({url,method:options.method||'GET'});
 if(url.startsWith('https://drpfvxmcxgwlfpotnebh.supabase.co/auth/v1/')){
  if(url.includes('/token?')&&fault.tokenStatus)return new Response('{}',{status:fault.tokenStatus});
  if(url.includes('/token?')&&fault.tokenNetwork)throw new TypeError('synthetic network failure');
  if(url.endsWith('/user'))return new Response(JSON.stringify(fault.user||{id:account,email:account+'@example.test',email_confirmed_at:'2026-01-01',identities:[{provider:'google',identity_data:{email:account+'@example.test',sub:account}}],user_metadata:{full_name:'Verified '+account}}));
  return new Response(JSON.stringify({access_token:'SYNTHETIC_SUPABASE_'+account,refresh_token:'SYNTHETIC_REFRESH_'+account,expires_in:3600,...(provider?{provider_token:'SYNTHETIC_GOOGLE_'+account}:{})}));
 }
 if(url.startsWith('https://www.googleapis.com/drive/v3/about'))return new Response(JSON.stringify({user:{emailAddress:googleEmail}}));
 if(url.startsWith('https://www.googleapis.com/drive/v3/files'))return nativeFetch('/mock-drive/'+url.split('/drive/v3/')[1],options);
 if(url.startsWith('https://www.googleapis.com/upload/drive/v3/files')){if(uploadFault==='before')return new Response('{}',{status:500});const response=await nativeFetch('/mock-drive/upload',options);return uploadFault==='after'?new Response('{}',{status:500}):response;}
 if(url.startsWith('https://'))throw new Error('Unmocked external QA request blocked');
 return nativeFetch(url,options);
};
const load=path=>new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/source/'+path;script.onload=resolve;script.onerror=reject;document.head.append(script);});
if(new URLSearchParams(location.search).has('cloud'))await new Promise((yes,no)=>{const script=document.createElement('script');script.src='/qa/connection-mock.js';script.onload=yes;script.onerror=no;document.head.append(script);});
if(!new URLSearchParams(location.search).has('resume'))sessionStorage.removeItem('qa-persistent-local');
if(!new URLSearchParams(location.search).has('resume'))for(const db of await indexedDB.databases())await req(indexedDB.deleteDatabase(db.name));
if(!new URLSearchParams(location.search).has('resume')){
const r=indexedDB.open('KeepitAuth',1);r.onupgradeneeded=()=>r.result.createObjectStore('credentials');const db=await req(r);await new Promise((resolve,reject)=>{const tx=db.transaction('credentials','readwrite');tx.objectStore('credentials').put({access:'SYNTHETIC_SUPABASE_account-A',refresh:'SYNTHETIC_REFRESH_account-A',expires:Date.now()+3600000,profile:{id:'account-A',email:'account-A@example.test'}},'supabase');tx.oncomplete=resolve;tx.onerror=reject;});db.close();}
for(const path of ['js/core/error-logger.js','js/core/defaults.js','js/core/config.js','js/core/local-outbox.js','js/background/auth.js','js/background/sync-scope.js','js/core/sync-payload.js','js/dashboard/documents-store.js','js/background/annotations.js','js/background/document-lifecycle.js','js/background/storage-data.js','js/core/local-data.js','js/background/sync-batch.js','js/core/sync-merge.js','js/background/sync-inbox.js','js/core/sync-native.js','js/background/sync-sources.js','js/background/sync-library.js','js/background/drive-sync.js'])await load(new URLSearchParams(location.search).get('build')==='712'&&['js/core/sync-merge.js','js/background/sync-library.js'].includes(path)?'../qa/baseline/'+path:['687','688'].includes(new URLSearchParams(location.search).get('build'))&&['js/background/drive-sync.js','js/background/sync-inbox.js'].includes(path)?'../qa/fixture691/'+path:new URLSearchParams(location.search).get('build')==='687'&&path==='js/core/sync-merge.js'?'../qa/merge-687.js':['687','688'].includes(new URLSearchParams(location.search).get('build'))&&['js/core/sync-merge.js','js/background/sync-library.js'].includes(path)?'../qa/old688/'+path:path);
if(autoQA)await load('js/background/drive-auto-sync.js');
const auth=type=>LHN_AUTH.handle({type:'KEEPIT_AUTH_'+type},sender());
const progress=[];listeners.push(m=>{if(m.type==='KEEPIT_DRIVE_PROGRESS')progress.push(m);});
window.QA={mobileCalls,emitTabRemoved:id=>tabRemoved.forEach(fn=>fn(id)),emitTabUpdated:(id,change)=>tabUpdated.forEach(fn=>fn(id,change)),emitAuthNavigation:details=>events.forEach(f=>f(details)),releaseAuth:()=>{window.AUTH_FAULTS.hold=null;releaseAuthGate?.();},progress,notifications,auth,drive:(type,extra={})=>KeepitDriveSync.handle({type:'KEEPIT_DRIVE_'+type,confirmed:true,requestId:crypto.randomUUID(),...extra},sender()),scope:()=>KeepitSyncScope.inspect(),errors,network,authURLs,data,
 setAccount(value,email=value+'@example.test'){account=value;googleEmail=email;},setProvider(value){provider=value;},setUploadFault(value){uploadFault=value;},
 addNote:note=>LHN_ANNOTATIONS.addOne({url:'https://example.test/page',quote:'Source quote',note,title:'Page'}),
 edit:async(id,note)=>LHN_ANNOTATIONS.updateOne({...await LHN_ANNOTATIONS.getOne(id),note}),note:id=>LHN_ANNOTATIONS.getOne(id),notes:()=>LHN_ANNOTATIONS.getAll(),
 addDocument:async()=>{const blob=new Blob(['%PDF-1.4 synthetic original'],{type:'application/pdf'}),id=await KeepitDocumentsStore.fingerprint(blob);await KeepitDocumentsStore.importFile({id,name:'Private.pdf',title:'Private',type:'application/pdf',format:'pdf',bytes:blob.size,pages:1,at:0,sourceKey:crypto.randomUUID()},blob);return id;},
 doc:async id=>{const m=await KeepitDocumentsStore.get('meta',id),f=await KeepitDocumentsStore.get('files',id);return {meta:m,text:f?.blob?await f.blob.text():null};},trash:id=>KeepitDocumentsStore.softDelete(id),restore:id=>KeepitDocumentsStore.restore(id),
 state:async()=>{const context=await KeepitSyncScope.capture(),library=await KeepitSyncLibrary.open(context);try{return await library.state(context);}finally{await library.close();}},
 addDocumentNote:async(id,text='Document note')=>{const meta=await KeepitDocumentsStore.get('meta',id);return LHN_ANNOTATIONS.addOne({url:browser.runtime.getURL('pages/dashboard.html')+'?document='+meta.sourceKey,quote:'performance',note:text,title:meta.title,documentAnchor:{documentId:id,page:1,segments:[{page:1,index:0,start:0,end:11,quote:'performance'}]}});},
 wrongSender:()=>KeepitDriveSync.handle({type:'KEEPIT_DRIVE_PREPARE',includeFiles:false},{id,url:browser.runtime.getURL('pages/documents.html')}),
 credentials:async()=>{const db=await req(indexedDB.open('KeepitAuth'));try{return await req(db.transaction('credentials').objectStore('credentials').get('drive'));}finally{db.close();}}
};
addEventListener('message',async event=>{
 if(event.source!==parent||event.data?.type!=='qa-eval')return;
 let value,error;try{value=await (0,eval)(event.data.code);}catch(e){error=e.stack||String(e);}
 parent.postMessage({type:'qa-result',nonce:event.data.nonce,value,error},event.origin);
});
document.getElementById('status').textContent='READY';parent.postMessage({type:'qa-ready'},'*');
})();