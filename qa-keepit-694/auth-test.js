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
 await fetch('/qa/control',{method:'POST',body:JSON.stringify({reset:true})});const f=document.createElement('iframe');document.getElementById('peers').append(f);await ready(f,'http://localhost:8199/qa/peer.html');
 await call(f,"QA.auth('SIGN_OUT')");const beforeScope=await call(f,'QA.scope()'),note=await call(f,"QA.addNote('Local remains visible before and after sign-in')"),local=await call(f,'structuredClone(QA.data)');
 eq('signed out starts without Drive',(await call(f,"QA.auth('DRIVE_STATUS')")).connected,false);
 await call(f,"window.QA_DESKTOP_WINDOWS=[];window.QA_DESKTOP_CLOSED=[];const originalCreate=browser.windows.create,originalRemove=browser.windows.remove;browser.windows.create=async options=>{QA_DESKTOP_WINDOWS.push(options);return originalCreate(options);};browser.windows.remove=async id=>{QA_DESKTOP_CLOSED.push(id);return originalRemove(id);};true");
 const login=await call(f,"QA.auth('GOOGLE')");check('one Google sign-in returns profile and connected Drive',login.ok&&login.profile.id==='account-A'&&login.connected===true);
 check('response never contains provider/session secrets',!JSON.stringify(login).includes('SYNTHETIC_'));
 eq('desktop retains popup type and bounds',await call(f,'QA_DESKTOP_WINDOWS[0]'),{url:'about:blank',type:'popup',width:520,height:680,focused:true,left:496,top:110});eq('desktop closes only its OAuth window',await call(f,'QA_DESKTOP_CLOSED'),[7]);eq('desktop never creates a mobile tab',await call(f,"QA.mobileCalls.filter(c=>c.op==='create').length"),0);
 eq('exactly one OAuth navigation',await call(f,'QA.authURLs.length'),1);
 const url=new URL(await call(f,'QA.authURLs.at(-1)'));eq('one request includes only identity plus private appData scope',url.searchParams.get('scopes'),'openid email profile https://www.googleapis.com/auth/drive.appdata');
 eq('sign-in requests consent for durable offline grant',url.searchParams.get('prompt'),'consent select_account');eq('PKCE s256 retained',url.searchParams.get('code_challenge_method'),'s256');
 check('PKCE challenge has expected base64url shape',/^[A-Za-z0-9_-]{43}$/.test(url.searchParams.get('code_challenge')));
 check('Drive ready immediately without separate CONNECT',(await call(f,"QA.auth('DRIVE_STATUS')")).connected);
 const stored=await credentials(f);check('session and Drive stored in separate records',stored.session.access==='SYNTHETIC_SUPABASE_account-A'&&stored.drive.token==='SYNTHETIC_GOOGLE_account-A');
 check('same verified account in both credentials',stored.session.profile.id===stored.drive.accountId);
 eq('provider token not copied into session',Object.keys(stored.session).sort(),['access','expires','profile','refresh']);
 check('provider conservative expiry retained',stored.drive.expires>Date.now()+2900000&&stored.drive.expires<=Date.now()+3000000);
 const probes=await call(f,"QA.network.filter(n=>n.url.includes('drive/v3/'))");check('email and appData permission verified',probes.some(n=>n.url.includes('about?fields=user(emailAddress)'))&&probes.some(n=>n.url.includes('files?spaces=appDataFolder&pageSize=1&fields=files(id)')));
 check('sign-in only makes read-only Drive calls',probes.every(n=>n.method==='GET'));
 eq('sign-in does not set owner',(await call(f,'QA.scope()')).accountId,null);eq('sign-in preserves dataset id',(await call(f,'QA.scope()')).datasetId,beforeScope.datasetId);
 eq('sign-in leaves settings untouched (only diagnostic ring may change)',await call(f,'Object.fromEntries(Object.entries(QA.data).filter(([k])=>k!=="lhnDiagnosticErrorLogV1"))'),Object.fromEntries(Object.entries(local).filter(([k])=>k!=='lhnDiagnosticErrorLogV1')));eq('sign-in preserves notes',(await call(f,`QA.note('${note.id}')`)).note,note.note);
 eq('sign-in uploads no packets',(await(await fetch('/qa/control',{method:'POST',body:'{}'})).json()).files,0);
 await ready(f,'http://localhost:8199/qa/peer.html?resume=1');check('Drive connected after background realm restart',(await call(f,"QA.auth('DRIVE_STATUS')")).connected);eq('restart performs no OAuth',await call(f,'QA.authURLs.length'),0);
 eq('restart retains same two credential records',await credentials(f),stored);
 const urls=await call(f,'QA.authURLs.length');await call(f,"QA.auth('DRIVE_DISCONNECT')");eq('explicit disconnect removes Drive',(await call(f,"QA.auth('DRIVE_STATUS')")).connected,false);check('disconnect keeps account',(await call(f,"QA.auth('STATUS')")).profile.id==='account-A');
 const relogin=await call(f,"QA.auth('GOOGLE')");check('normal login reconnects Drive in that same flow',relogin.ok&&relogin.connected);eq('relogin uses one OAuth, not two',await call(f,'QA.authURLs.length'),urls+1);
 // Bind explicitly once. Normal login/account switching must never reassign it.
 let plan=await call(f,"QA.drive('PREPARE',{includeFiles:false})");check('first sync still needs library adoption',plan.requiresConsent);check('explicit manual first sync works',(await call(f,`QA.drive('RUN',{nonce:'${plan.nonce}'})`)).ok);
 const owner=await call(f,'QA.scope()');await call(f,"QA.setAccount('account-B')");const switched=await call(f,"QA.auth('GOOGLE')");check('explicit normal sign-in can switch account',switched.ok&&switched.profile.id==='account-B'&&switched.connected);
 const switchedCred=await credentials(f);check('switch replaces old Drive credential with matching account',switchedCred.drive.accountId==='account-B'&&switchedCred.session.profile.id==='account-B');
 eq('account switch never reassigns library',(await call(f,'QA.scope()')).accountId,owner.accountId);eq('other account library sync still blocked',(await call(f,"QA.drive('PREPARE',{includeFiles:false})")).error,'scope-account-mismatch');
 eq('switch keeps local note visible',(await call(f,`QA.note('${note.id}')`)).note,note.note);
 // Every failed combined grant preserves both prior credential records.
 const failCases=[['provider missing',"QA.setAccount('account-A');QA.setProvider(false)",'drivePermission'],['Google account email mismatch',"QA.setProvider(true);QA.setAccount('account-A','wrong@example.test')",'driveAccount'],['partial grant appData denied',"QA.setAccount('account-A');AUTH_FAULTS.probeStatus=403",'drivePermission'],['expired provider',"AUTH_FAULTS.probeStatus=null;AUTH_FAULTS.aboutStatus=401",'driveExpired'],['malformed appData response',"AUTH_FAULTS.aboutStatus=null;AUTH_FAULTS.malformedProbe=true",'drivePermission'],['cancel at Google',"AUTH_FAULTS.malformedProbe=false;AUTH_FAULTS.cancel=true",'authCancelled']];
 for(const [name,setup,error]of failCases){const prior=await credentials(f);await call(f,setup);const result=await call(f,"QA.auth('GOOGLE')");eq(name+' reported correctly',result.error,error);eq(name+' keeps both previous credentials',await credentials(f),prior);check(name+' no secrets returned',!JSON.stringify(result).includes('SYNTHETIC_'));}
 await call(f,'AUTH_FAULTS.cancel=false');
 // Atomic storage failure rolls back both records; no partial account switch.
 const prior=await credentials(f);await call(f,"window.oldAuthPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,key){const r=oldAuthPut.call(this,value,key);if(this.name==='credentials'&&key==='drive'){const tx=this.transaction;queueMicrotask(()=>tx.abort());}return r;};true");
 const storageFailure=await call(f,"QA.auth('GOOGLE')");eq('Drive-record failure reports authStorage '+JSON.stringify(storageFailure),storageFailure.error,'authStorage');await call(f,'IDBObjectStore.prototype.put=oldAuthPut;true');eq('atomic login rolls back Supabase write too',await credentials(f),prior);
 check('retry recovers after atomic write failure',(await call(f,"QA.auth('GOOGLE')")).connected);
 // Drive disconnection/logout during verification must fence the late callback.
 await call(f,"AUTH_FAULTS.hold='files?spaces=appDataFolder';window.pendingLogin=QA.auth('GOOGLE');true");await wait(()=>call(f,'AUTH_FAULTS.waiting===true'),'permission probe gate');
 await call(f,"QA.auth('DRIVE_DISCONNECT')");await call(f,'QA.releaseAuth()');eq('disconnect rejects late combined callback',(await call(f,'pendingLogin')).error,'authCancelled');eq('disconnect never resurrects Drive',(await call(f,"QA.auth('DRIVE_STATUS')")).connected,false);
 check('normal retry after disconnect succeeds',(await call(f,"QA.auth('GOOGLE')")).connected);
 await call(f,"AUTH_FAULTS.hold='files?spaces=appDataFolder';window.pendingLogin=QA.auth('GOOGLE');true");await wait(()=>call(f,'AUTH_FAULTS.waiting===true'),'logout gate');await call(f,"QA.auth('SIGN_OUT')");await call(f,'QA.releaseAuth()');eq('logout rejects late combined callback',(await call(f,'pendingLogin')).error,'authCancelled');
 eq('late callback cannot restore signed-out profile',(await call(f,"QA.auth('STATUS')")).profile,null);eq('late callback cannot restore Drive',(await call(f,"QA.auth('DRIVE_STATUS')")).connected,false);
 const beforeUrls=await call(f,'QA.authURLs.length'),double=await call(f,"Promise.all([QA.auth('GOOGLE'),QA.auth('GOOGLE')])");check('duplicate sign-ins share one successful flow',double.every(r=>r.ok&&r.connected));eq('duplicate sign-ins open one OAuth',await call(f,'QA.authURLs.length'),beforeUrls+1);
 const count=await call(f,'QA.network.length');await sleep(200);eq('no background automatic sync after sign-in',await call(f,'QA.network.length'),count);
 eq('page errors empty',await call(f,'QA.errors'),[]);
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}
const result={version,scope:'Production auth/scope/library; real IndexedDB transactions and restart, synthetic OAuth/provider/Drive REST/runtime. Not native Google acceptance.',pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,errors,tests};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/auth-results',{method:'POST',body:JSON.stringify(result)});
})();
