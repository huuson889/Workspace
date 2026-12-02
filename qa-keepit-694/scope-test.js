'use strict';
(async()=>{
const prior=sessionStorage.getItem('scope679'),tests=prior?JSON.parse(prior):[],errors=[];
const check=(name,value)=>{tests.push({name,pass:!!value});if(!value)throw Error(name);};
const eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const reject=async(name,run,code)=>{try{await run();check(name+' rejected',false);}catch(e){check(name+' rejected with '+code,e.code===code);}};
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
const realFetch=fetch.bind(window),req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
const done=tx=>new Promise((res,rej)=>{tx.oncomplete=res;tx.onabort=tx.onerror=()=>rej(tx.error);});
const load=p=>new Promise((res,rej)=>{const s=document.createElement('script');s.src='/source/'+p;s.onload=res;s.onerror=rej;document.head.append(s);});
const authDB='KeepitAuth',scopeDB='keepit-sync-scope';
const seed=async value=>{const r=indexedDB.open(authDB,1);r.onupgradeneeded=()=>r.result.createObjectStore('credentials');const db=await req(r),tx=db.transaction('credentials','readwrite');if(value)tx.objectStore('credentials').put(value,'supabase');else tx.objectStore('credentials').delete('supabase');await done(tx);db.close();};
const readScope=async()=>{const db=await req(indexedDB.open(scopeDB));const value=await req(db.transaction('scope').objectStore('scope').get('local'));db.close();return value;};
const authSession=(id,expires=Date.now()+3600000)=>({access:'SYNTHETIC_ACCESS_'+id,refresh:'SYNTHETIC_REFRESH_'+id,expires,profile:{id,email:id+'@example.test',provider:'google'}});
const network=[],events=[],runtimeId='llccaghalhdccagffjggkjjfghjcphbm';let loginAccount='account-A',holdLogout=null,holdUser=null;
const event=()=>({addListener:fn=>events.push(fn)}), ignored=()=>({addListener:()=>{}});
window.browser={runtime:{id:runtimeId,getURL:p=>location.origin+'/source/'+p,sendMessage:async()=>{}},webNavigation:{onBeforeNavigate:event(),onCommitted:event(),onErrorOccurred:event()},tabs:{onUpdated:ignored(),onRemoved:ignored(),update:async(id,options)=>{if(options.url?.startsWith('https://drpfvxmcxgwlfpotnebh.supabase.co/auth/v1/authorize'))queueMicrotask(()=>{for(const fn of events)fn({tabId:id,frameId:0,url:`https://${runtimeId}.chromiumapp.org/?code=synthetic`});});return {id};}},windows:{onRemoved:ignored(),get:async()=>({width:1512,height:900,left:0,top:0}),getLastFocused:async()=>({width:1512,height:900,left:0,top:0}),create:async()=>({id:7,tabs:[{id:9}]}),update:async()=>{},remove:async()=>{}},identity:{getRedirectURL:()=>`https://${runtimeId}.chromiumapp.org/`}};
window.fetch=async(url,options)=>{
 if(String(url).startsWith('https://www.googleapis.com/drive/v3/about'))return {ok:true,json:async()=>({user:{emailAddress:loginAccount+'@example.test'}})};
 if(String(url).startsWith('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder'))return {ok:true,json:async()=>({files:[]})};
 if(!String(url).startsWith('https://drpfvxmcxgwlfpotnebh.supabase.co/auth/v1/'))return realFetch(url,options);
 network.push({url:String(url),body:options?.body});let value;
 if(String(url).includes('/logout?')){if(holdLogout)await holdLogout;value={};}
 else if(String(url).endsWith('/user')){if(holdUser)await holdUser;value={id:loginAccount,email:loginAccount+'@example.test'};}
 else value={access_token:'SYNTHETIC_ACCESS_'+loginAccount,refresh_token:'SYNTHETIC_REFRESH_'+loginAccount,expires_in:3600,provider_token:'SYNTHETIC_GOOGLE_'+loginAccount};
 return {ok:true,json:async()=>value};
};
const sender={id:runtimeId,url:browser.runtime.getURL('pages/dashboard.html')};
const auth=type=>LHN_AUTH.handle({type},sender);
const login=async id=>{loginAccount=id;const result=await auth('KEEPIT_AUTH_GOOGLE');check('actual auth login succeeds '+id,result.ok&&result.profile.id===id);};
try{
 if(!prior){for(const row of await indexedDB.databases())await req(indexedDB.deleteDatabase(row.name));await seed(null);}
 await load('js/background/auth.js');await load('js/background/sync-scope.js');const S=KeepitSyncScope;
 if(prior){
  const before=JSON.parse(sessionStorage.getItem('scope-row679')),old=JSON.parse(sessionStorage.getItem('scope-ticket679'));
  eq('binding survives actual document/owner reload',await readScope(),before);
  await reject('old ticket denied after actual worker-like context replacement',()=>S.validate(old),'scope-stale-context');
  const ticket=await S.capture();check('new context after reload validates',await S.validate(ticket));
  eq('scope init/reload makes zero auth network calls',network.length,0);
  sessionStorage.clear();
 }else{
  const first=await S.inspect();eq('default scope signed out',first.status,'signed-out');eq('default dataset unbound',first.accountId,null);eq('transport remains off',first.transportEnabled,false);
  check('installation and dataset distinct UUIDs',first.installationId!==first.datasetId&&first.datasetId.length===36);
  await reject('signed out binding proposal',()=>S.proposeBinding(),'scope-signed-out');await reject('signed out capture',()=>S.capture(),'scope-signed-out');
  await login('account-A');eq('login alone leaves source dataset unbound',(await S.inspect()).status,'unbound');eq('login does not set owner',(await readScope()).accountId,null);
  await reject('capture blocks unbound data',()=>S.capture(),'scope-unbound');
  const identity=await LHN_AUTH.localIdentity();eq('internal identity only stable id expiry stamp',Object.keys(identity).sort(),['accountId','expiresAt','sessionEpoch']);
  check('identity has no access/refresh/email',!JSON.stringify(identity).includes('SYNTHETIC')&&!JSON.stringify(identity).includes('@'));
  const staleProposal=await S.proposeBinding();await login('account-B');await reject('A confirmation cannot bind after B login',()=>S.confirmBinding(staleProposal),'scope-stale-confirmation');eq('rejected stale proposal leaves dataset unbound',(await readScope()).accountId,null);
  await login('account-A');
  const failedProposal=await S.proposeBinding(),put=IDBObjectStore.prototype.put;let abortCount=0;
  IDBObjectStore.prototype.put=function(value,...rest){const r=put.call(this,value,...rest);if(this.transaction.db.name===scopeDB){abortCount++;const tx=this.transaction;queueMicrotask(()=>tx.abort());}return r;};
  try{await reject('binding transaction abort',()=>S.confirmBinding(failedProposal),'scope-storage');}finally{IDBObjectStore.prototype.put=put;}
  check('binding abort actually injected',abortCount>0);eq('aborted binding leaves dataset unbound',(await readScope()).accountId,null);eq('aborted binding leaves revision zero',(await readScope()).bindingRevision,0);
  await reject('consumed failed confirmation cannot be replayed',()=>S.confirmBinding(failedProposal),'scope-stale-confirmation');
  const proposal=await S.proposeBinding();
  await reject('tampered confirmation',()=>S.confirmBinding({...proposal,datasetId:crypto.randomUUID()}),'scope-stale-confirmation');
  // Competing explicit confirmations from independent owners use real Web Locks + IDB CAS.
  const frame=document.createElement('iframe');let n=0;const calls=new Map();
  const ready=new Promise(res=>addEventListener('message',function on(e){if(e.source===frame.contentWindow&&e.data.ready){removeEventListener('message',on);res();}}));
  addEventListener('message',e=>{if(e.source!==frame.contentWindow)return;const p=calls.get(e.data.id);if(p){calls.delete(e.data.id);e.data.error?p.reject(Object.assign(Error(e.data.error),{code:e.data.error})):p.resolve(e.data.value);}});
  frame.src='/qa/scope-frame.html';document.body.append(frame);await ready;
  const frameCall=(op,value)=>new Promise((resolve,reject)=>{const id=++n;calls.set(id,{resolve,reject});frame.contentWindow.postMessage({id,op,value},location.origin);});
  const second=await frameCall('proposeBinding');const race=await Promise.allSettled([S.confirmBinding(proposal),frameCall('confirmBinding',second)]);
  eq('concurrent confirmations exactly one succeeds',race.filter(x=>x.status==='fulfilled').length,1);eq('concurrent confirmations exactly one fails',race.filter(x=>x.status==='rejected').length,1);
  eq('atomic bind revision advances only once',(await readScope()).bindingRevision,1);eq('explicit confirmed dataset owner is A',(await readScope()).accountId,'account-A');
  await reject('cannot rebind bound dataset',()=>S.proposeBinding(),'scope-already-bound');
  const ticket=await S.capture();check('bound A context validates',await S.validate(ticket));
  for(const key of ['datasetId','installationId','accountId','sessionEpoch','bootId','nonce'])await reject('tampered context '+key,()=>S.validate({...ticket,[key]:'tampered'}),'scope-stale-context');
  await reject('changed context epoch',()=>S.validate({...ticket,datasetEpoch:2}),'scope-stale-context');await reject('unknown context fields',()=>S.validate({...ticket,extra:true}),'scope-stale-context');
  await reject('context cannot cross independent worker boot',()=>frameCall('validate',ticket),'scope-stale-context');frame.remove();
  // Auth refresh invalidates old contexts even for the same account.
  await seed(authSession('account-A',Date.now()+10000));loginAccount='account-A';const refreshed=await auth('KEEPIT_AUTH_STATUS');check('actual refresh same user succeeds',refreshed.ok&&refreshed.profile.id==='account-A');
  await reject('same-account refreshed session invalidates old context',()=>S.validate(ticket),'scope-stale-context');const refreshedTicket=await S.capture();
  // Expiry is checked without requiring UI status polling or network.
  const identityBefore=await LHN_AUTH.localIdentity(),dateNow=Date.now;Date.now=()=>identityBefore.expiresAt+1;
  try{await reject('expired auth invalidates context',()=>S.validate(refreshedTicket),'scope-signed-out');eq('expired local identity is null',await LHN_AUTH.localIdentity(),null);}finally{Date.now=dateNow;}
  await login('account-A');const beforeLogout=await S.capture(),beforeLogoutIdentity=await LHN_AUTH.localIdentity(),ownerBefore=await readScope();
  let release;holdLogout=new Promise(res=>release=res);const signout=auth('KEEPIT_AUTH_SIGN_OUT');
  check('logout invalidates synchronously before credential read/network',!LHN_AUTH.isIdentityCurrent(beforeLogoutIdentity));
  await reject('logout in progress cannot create new context',()=>S.capture(),'scope-signed-out');release();await signout;holdLogout=null;
  await reject('signed out old context',()=>S.validate(beforeLogout),'scope-signed-out');eq('signout preserves dataset binding and IDs',await readScope(),ownerBefore);
  await login('account-B');eq('B account flagged mismatch',(await S.inspect()).status,'account-mismatch');await reject('B cannot capture A dataset',()=>S.capture(),'scope-account-mismatch');await reject('B cannot use old A context',()=>S.validate(beforeLogout),'scope-account-mismatch');eq('B login never reassigns A dataset',await readScope(),ownerBefore);
  await login('account-A');await reject('A returning cannot resurrect old A context',()=>S.validate(beforeLogout),'scope-stale-context');const currentTicket=await S.capture();check('returning A gets fresh valid context',await S.validate(currentTicket));
  const beforeCount=network.length;await S.inspect();await S.validate(currentTicket);eq('scope operations make no auth/Drive network calls',network.length,beforeCount);
  const persisted=JSON.stringify(await readScope());check('scope stores no tokens or profile/settings/payload',!/(SYNTHETIC|email|refresh|access|lhnSettings|profile|sessionEpoch|bootId)/.test(persisted));
  // Expiry of contexts is independent of a long-lived valid auth session.
  const now=Date.now;Date.now=()=>now()+300001;try{await reject('context TTL fails closed',()=>S.validate(currentTicket),'scope-stale-context');}finally{Date.now=now;}
  // Bounded ephemeral contexts fail closed when evicted.
  const evicted=await S.capture();for(let i=0;i<128;i++)await S.capture();await reject('bounded context eviction',()=>S.validate(evicted),'scope-stale-context');
  const beforeFault=await readScope(),originalPut=IDBObjectStore.prototype.put;
  // A corrupted row must not be silently regenerated or unbound.
  const db=await req(indexedDB.open(scopeDB)),tx=db.transaction('scope','readwrite');tx.objectStore('scope').put({...beforeFault,datasetEpoch:0});await done(tx);
  await reject('corrupt scope read fails closed',()=>S.inspect(),'scope-corrupt');await reject('corrupt scope capture fails closed',()=>S.capture(),'scope-corrupt');
  const unknown=db.transaction('scope','readwrite');unknown.objectStore('scope').put({...beforeFault,unexpected:'never return this'});await done(unknown);
  await reject('unknown persistent fields are corrupt not exposed',()=>S.inspect(),'scope-corrupt');
  const fix=db.transaction('scope','readwrite');fix.objectStore('scope').put(beforeFault);await done(fix);db.close();check('guard queue recovers after failure',await S.validate(await S.capture()));
  // Start logout exactly after an auth snapshot but before scope completion.
  const getIdentity=LHN_AUTH.localIdentity,checkIdentity=LHN_AUTH.isIdentityCurrent,realAuth=LHN_AUTH;let identityChecks=0;
  window.LHN_AUTH={...realAuth,localIdentity:getIdentity,isIdentityCurrent:value=>++identityChecks===1&&checkIdentity(value)};
  try{await reject('identity invalidated during inspect/capture window',()=>S.capture(),'scope-signed-out');}finally{window.LHN_AUTH=realAuth;}
  check('identity race test does not mutate binding',(await readScope()).accountId==='account-A');
  // Auth write failure must invalidate contexts but must not relabel local data.
  const beforeAuthFailure=await S.capture(),scopeBeforeFailure=await readScope();let failAuthWrite=0;const oldPut=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,...rest){const r=oldPut.call(this,value,...rest);if(this.transaction.db.name===authDB){failAuthWrite++;const tx=this.transaction;queueMicrotask(()=>tx.abort());}return r;};
  try{loginAccount='account-B';const result=await auth('KEEPIT_AUTH_GOOGLE');check('auth credential write failure reported',!result.ok&&result.error==='authStorage');}finally{IDBObjectStore.prototype.put=oldPut;}
  check('auth write fault reached production transaction',failAuthWrite>0);await reject('failed auth write invalidates old context',()=>S.validate(beforeAuthFailure),'scope-signed-out');eq('auth storage failure never reassigns local dataset',await readScope(),scopeBeforeFailure);
  await login('account-A');check('new successful session recovers fail-closed identity',await S.validate(await S.capture()));
  const final=await S.capture();sessionStorage.setItem('scope-row679',JSON.stringify(await readScope()));sessionStorage.setItem('scope-ticket679',JSON.stringify(final));sessionStorage.setItem('scope679',JSON.stringify(tests));location.href='/qa/scope.html?resume=1';return;
 }
 eq('page errors empty',errors,[]);
}catch(error){tests.push({name:'unexpected failure',pass:false,error:error.stack});}
const result={version:'3.5.679',scope:'Production scope+auth modules; real IDB/Web Locks/reload, synthetic auth network/runtime. No Drive/native acceptance.',pass:tests.filter(x=>x.pass).length,fail:tests.filter(x=>!x.pass).length,tests,errors,resumed:!!prior};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(tests.filter(x=>!x.pass),null,2);await realFetch('/qa/scope-results',{method:'POST',body:JSON.stringify(result)});
})();
