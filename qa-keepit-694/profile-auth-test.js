(async()=>{
const version=(await(await fetch('/manifest.json')).json()).version;
const tests=[],errors=[],pending=new Map(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,pass)=>{tests.push({name,pass:!!pass});if(!pass)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const wait=async(fn,label)=>{for(let n=0;n<1000;n++){if(await fn())return;await sleep(20);}throw Error('Timeout '+label);};
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
addEventListener('message',event=>{if(event.data?.type!=='qa-result')return;const p=pending.get(event.data.nonce);if(!p||p.source!==event.source)return;pending.delete(event.data.nonce);clearTimeout(p.timer);event.data.error?p.reject(Error(event.data.error)):p.resolve(event.data.value);});
const call=(f,code)=>new Promise((resolve,reject)=>{const nonce=crypto.randomUUID(),timer=setTimeout(()=>reject(Error('Timeout '+code)),60000);pending.set(nonce,{resolve,reject,timer,source:f.contentWindow});f.contentWindow.postMessage({type:'qa-eval',nonce,code},'*');});
const ready=(f,url)=>new Promise((yes,no)=>{const t=setTimeout(()=>no(Error('boot timeout')),60000),listener=e=>{if(e.source===f.contentWindow&&e.data?.type==='qa-ready'){clearTimeout(t);removeEventListener('message',listener);yes(f);}};addEventListener('message',listener);f.src=url;});
try{
 await fetch('/qa/control',{method:'POST',body:JSON.stringify({reset:true})});const f=document.createElement('iframe');document.getElementById('peers').append(f);await ready(f,'http://localhost:8199/qa/peer.html');
 await call(f,"QA.auth('SIGN_OUT')");check('real login succeeds',(await call(f,"QA.auth('GOOGLE')")).ok);
 const run=(type,url,id)=>call(f,`LHN_AUTH.handle({type:${JSON.stringify(type)}},{id:${JSON.stringify(id||'llccaghalhdccagffjggkjjfghjcphbm')},url:${JSON.stringify(url)}})`);
 const publicView=await run('KEEPIT_AUTH_PROFILE_VIEW','https://example.test/article');check('own content may read public avatar',publicView.ok&&!!publicView.profile);eq('public projection contains name only',Object.keys(publicView.profile).sort(),['displayName','username']);check('projection has no email/ID/secret',!JSON.stringify(publicView).includes('SYNTHETIC_')&&!('email'in publicView.profile)&&!('id'in publicView.profile));
 check('home can read verified status',(await run('KEEPIT_AUTH_STATUS','http://localhost:8199/source/pages/home.html')).profile.id==='account-A');
 for(const type of ['KEEPIT_AUTH_GOOGLE','KEEPIT_AUTH_DRIVE_CONNECT','KEEPIT_AUTH_DRIVE_STATUS','KEEPIT_AUTH_DRIVE_DISCONNECT','KEEPIT_AUTH_FOCUS'])eq('home cannot invoke '+type,(await run(type,'http://localhost:8199/source/pages/home.html')).error,'authForbidden');
 for(const type of ['KEEPIT_AUTH_STATUS','KEEPIT_AUTH_SIGN_OUT','KEEPIT_AUTH_GOOGLE','KEEPIT_AUTH_DRIVE_CONNECT'])eq('website cannot invoke '+type,(await run(type,'https://example.test/article')).error,'authForbidden');
 eq('foreign extension denied',(await run('KEEPIT_AUTH_PROFILE_VIEW','https://example.test/article','foreign-extension')).error,'authForbidden');
 eq('home lookalike path denied',(await run('KEEPIT_AUTH_STATUS','http://localhost:8199/source/pages/home.html/evil')).error,'authForbidden');
 check('home logout accepted',(await run('KEEPIT_AUTH_SIGN_OUT','http://localhost:8199/source/pages/home.html')).ok);eq('public avatar clears after logout',(await run('KEEPIT_AUTH_PROFILE_VIEW','https://example.test/article')).profile,null);eq('dashboard status also clears',(await call(f,"QA.auth('STATUS')")).profile,null);
 check('login again succeeds',(await call(f,"QA.auth('GOOGLE')")).ok);
 await call(f,"(async()=>{const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}),db=await req(indexedDB.open('KeepitAuth'));const tx=db.transaction('credentials','readwrite'),store=tx.objectStore('credentials'),s=await req(store.get('supabase'));s.expires=Date.now()-1;store.put(s,'supabase');await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onerror=no});db.close();})()");
 eq('expired session never reports signed-in avatar',(await run('KEEPIT_AUTH_PROFILE_VIEW','https://example.test/article')).profile,null);eq('peer runtime errors',await call(f,'QA.errors'),[]);
}catch(e){tests.push({name:String(e.stack),pass:false});}
const result={version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,errors};await fetch('/qa/profile-auth-results',{method:'POST',body:JSON.stringify(result)});document.getElementById('status').textContent=result.pass+' PASS / '+result.fail+' FAIL';document.getElementById('log').textContent=JSON.stringify(result,null,2);
})();
