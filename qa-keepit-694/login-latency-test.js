(async()=>{
const version=(await(await fetch('/manifest.json')).json()).version,mobile=new URLSearchParams(location.search).has('mobile'),peerURL='http://localhost:8199/qa/peer.html?cloud=1&auto=1'+(mobile?'&mobileLogin=1':'');
const tests=[],errors=[],pending=new Map(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,pass)=>{tests.push({name,pass:!!pass});if(!pass)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const wait=async(fn,label)=>{for(let n=0;n<1000;n++){if(await fn())return;await sleep(20);}throw Error('Timeout '+label);};
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
addEventListener('message',event=>{if(event.data?.type!=='qa-result')return;const p=pending.get(event.data.nonce);if(!p||p.source!==event.source)return;pending.delete(event.data.nonce);clearTimeout(p.timer);event.data.error?p.reject(Error(event.data.error)):p.resolve(event.data.value);});
const call=(f,code)=>new Promise((resolve,reject)=>{const nonce=crypto.randomUUID(),timer=setTimeout(()=>reject(Error('Timeout '+code)),60000);pending.set(nonce,{resolve,reject,timer,source:f.contentWindow});f.contentWindow.postMessage({type:'qa-eval',nonce,code},'*');});
const ready=(f,url)=>new Promise((yes,no)=>{const t=setTimeout(()=>no(Error('boot timeout')),60000),listener=e=>{if(e.source===f.contentWindow&&e.data?.type==='qa-ready'){clearTimeout(t);removeEventListener('message',listener);yes(f);}};addEventListener('message',listener);f.src=url;});
const credentials=f=>call(f,`(async()=>{const req=r=>new Promise((yes,no)=>{r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error)}),db=await req(indexedDB.open('KeepitAuth'));try{const tx=db.transaction('credentials');return {session:await req(tx.objectStore('credentials').get('supabase')),drive:await req(db.transaction('credentials').objectStore('credentials').get('drive'))};}finally{db.close();}})()`);
const mutate=(f,code)=>call(f,`(async()=>{const r=indexedDB.open('KeepitAuth');const db=await new Promise(y=>r.onsuccess=()=>y(r.result));await new Promise((yes,no)=>{const tx=db.transaction('credentials','readwrite'),store=tx.objectStore('credentials'),r=store.get('drive');r.onsuccess=()=>{let value=r.result;${code};store.put(value,'drive');};tx.oncomplete=yes;tx.onabort=tx.onerror=()=>no(tx.error);});db.close();return true;})()`);
const evidence=[];
try{
 const run=async baseline=>{
  const f=document.createElement('iframe');document.getElementById('peers').append(f);await ready(f,peerURL+(baseline?'&authBaseline=720':''));
  await call(f,"QA.auth('SIGN_OUT')");CLOUD_GRANTS['account-A']='SYNTHETIC_EXISTING_GRANT';
  await call(f,`(()=>{const prior=fetch;window.CLIENT_DRIVE_CALLS=[];window.fetch=async(url,options)=>{if(String(url).startsWith('https://www.googleapis.com/drive/v3/')){CLIENT_DRIVE_CALLS.push(String(url).includes('/about?')?'about':'appData');await new Promise(r=>setTimeout(r,80));}return prior(url,options);};return true;})()`);
  const start=performance.now(),result=await call(f,"QA.auth('GOOGLE')"),elapsed=performance.now()-start;
  check((baseline?'720':'721')+' login succeeds',result.ok&&result.connected);
  const stored=await credentials(f);check((baseline?'720':'721')+' verified same account atomic session+access',stored.session.profile.id===stored.drive.accountId&&stored.drive.accountId==='account-A');
  check((baseline?'720':'721')+' provider refresh not kept locally',stored.drive.refresh===undefined);
  const row={build:baseline?'720 baseline from previous ZIP':'721 current source',clientProbes:await call(f,'CLIENT_DRIVE_CALLS'),cloudRequests:await call(f,'CLOUD_CALLS.length'),oauth:await call(f,'QA.authURLs.length'),elapsedMs:Math.round(elapsed)};evidence.push(row);f.remove();return row;
 };
 const before=await run(true),after=await run(false);
 eq('720 has exactly four duplicate client Drive requests',before.clientProbes,['about','appData','about','appData']);
 eq('721 removes all duplicate client Drive requests',after.clientProbes,[]);
 eq('same verified Edge access request count',after.cloudRequests,before.cloudRequests);eq('one Edge request with existing grant',after.cloudRequests,1);eq('one account chooser, no consent loop',after.oauth,1);
 const f=document.createElement('iframe');document.getElementById('peers').append(f);await ready(f,peerURL);await call(f,"QA.auth('SIGN_OUT')");CLOUD_GRANTS['account-A']='SYNTHETIC_EXISTING_GRANT';
 await call(f,"window.CLOSE_COUNT=0;const oldRemove=browser.windows.remove;browser.windows.remove=async id=>{CLOSE_COUNT++;return oldRemove(id);};CLOUD_FAULT={hold:true};window.PENDING=QA.auth('GOOGLE');true");
 await wait(()=>call(f,'CLOUD_FAULT.waiting===true'),'held verified Edge');let stored=await credentials(f);check('no provisional session before server verification',!stored.session);check('no provisional Drive credential before server verification',!stored.drive);eq('popup not closed early to hide unfinished verification',await call(f,'CLOSE_COUNT'),0);
 await call(f,'CLOUD_FAULT.hold=false;CLOUD_RELEASE();true');check('held login succeeds after verified response',(await call(f,'PENDING')).ok);eq('popup closes only after completion',await call(f,'CLOSE_COUNT'),1);
 stored=await credentials(f);
 await call(f,'CLOUD_FAULT={lifetime:10}');eq('invalid server token lifetime still rejected',(await call(f,"QA.auth('GOOGLE')")).error,'drivePermission');eq('invalid response leaves previous credentials intact',await credentials(f),stored);
 await call(f,'CLOUD_FAULT={status:403}');eq('server permission/account denial still blocks login',(await call(f,"QA.auth('GOOGLE')")).error,'drivePermission');eq('denied response cannot replace credentials',await credentials(f),stored);
 await call(f,'CLOUD_FAULT={};QA.setProvider(false)');const cloudBefore=await call(f,'CLOUD_CALLS.length');eq('missing OAuth provider token still rejected',(await call(f,"QA.auth('GOOGLE')")).error,'drivePermission');eq('missing provider does not call Edge',await call(f,'CLOUD_CALLS.length'),cloudBefore);eq('missing provider cannot replace credentials',await credentials(f),stored);
 eq('peer runtime errors',await call(f,'QA.errors'),[]);eq('page runtime errors',errors,[]);
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}
const result={version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,errors,tests,evidence,scope:'Exact720 auth source from donor ZIP vs721 current source in HTTP browser/real IDB. Synthetic Google/Edge, 80ms artificial delay on each client Drive probe. Counts/ordering verified; elapsedMs not native/real-world latency. Server validation contract unchanged.'};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/login-latency-results',{method:'POST',body:JSON.stringify(result)});
})();
