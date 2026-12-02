(async()=>{
const tests=[],errors=[],pending=new Map(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,pass)=>{tests.push({name,pass:!!pass});if(!pass)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const wait=async(fn,label)=>{for(let n=0;n<1000;n++){if(await fn())return;await sleep(20);}throw Error('Timeout '+label);};
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
addEventListener('message',event=>{if(event.data?.type!=='qa-result')return;const p=pending.get(event.data.nonce);if(!p||p.source!==event.source)return;pending.delete(event.data.nonce);clearTimeout(p.timer);event.data.error?p.reject(Error(event.data.error)):p.resolve(event.data.value);});
const call=(f,code)=>new Promise((resolve,reject)=>{const nonce=crypto.randomUUID(),timer=setTimeout(()=>reject(Error('Timeout '+code)),60000);pending.set(nonce,{resolve,reject,timer,source:f.contentWindow});f.contentWindow.postMessage({type:'qa-eval',nonce,code},'*');});
const ready=(f,url)=>new Promise((yes,no)=>{const t=setTimeout(()=>no(Error('boot timeout')),60000),listener=e=>{if(e.source===f.contentWindow&&e.data?.type==='qa-ready'){clearTimeout(t);removeEventListener('message',listener);yes(f);}};addEventListener('message',listener);f.src=url;});
const control=async data=>(await fetch('/qa/control',{method:'POST',body:JSON.stringify(data||{})})).json();
const boot=async(port,build='')=>{const f=document.createElement('iframe');f.width=450;f.height=80;document.getElementById('peers').append(f);await ready(f,'http://localhost:'+port+'/qa/peer.html'+(build?'?build='+build:''));return f;};
const sync=async(f,files=false)=>{const p=await call(f,`QA.drive('PREPARE',{includeFiles:${files}})`);check('prepare '+tests.length,p.ok);const r=await call(f,`QA.drive('RUN',{nonce:'${p.nonce}'})`);check('run '+tests.length+' '+JSON.stringify(r),r.ok);return r;};
const ledger=f=>call(f,`(async()=>{const c=await KeepitSyncScope.capture(),l=await KeepitSyncLibrary.open(c);try{return await l.driveState(c);}finally{await l.close();}})()`);
try{
 await control({reset:true});const c=await boot(8201);
 await call(c,"QA.auth('SIGN_OUT')");await call(c,"QA.setAccount('account-B')");check('other namespace sign-in succeeds',(await call(c,"QA.auth('GOOGLE')")).connected);
 const foreign=await call(c,"QA.addNote('Private note for account B only')");await sync(c,false);
 const original=(await control()).properties[0];eq('other namespace owner really B',original.accountId,'account-B');
 const a=await boot(8199,'693'),b=await boot(8200,'693');await call(a,"QA.auth('DRIVE_CONNECT')");await call(b,"QA.auth('DRIVE_CONNECT')");
 const na=await call(a,"QA.addNote('A profile one original')"),nb=await call(b,"QA.addNote('A profile two original')"),beforeA=await call(a,'QA.notes()'),beforeB=await call(b,'QA.notes()');
 for(const [name,f]of [['profile1',a],['profile2',b]]){
  eq('693 reproduces '+name+' immediate error',(await call(f,"QA.drive('PREPARE',{includeFiles:false})")).error,'driveFormat');
  const log=await call(f,'LHN_ERROR_LOGGER.exportData()'),d=log.entries.at(-1).diagnostic;
  eq(name+' same real-user stage',d.stage,'listing');eq(name+' same reason',d.reason,'list.row');eq(name+' same owner mismatch',d.accountMatches,false);eq(name+' no body downloaded',d.downloadBytes,0);eq(name+' no upload',d.uploadBytes,0);
 }
 eq('failed693 preserves profile1 notes',await call(a,'QA.notes()'),beforeA);eq('failed693 preserves profile2 notes',await call(b,'QA.notes()'),beforeB);
 const callsBefore=(await control()).calls.length;
 await ready(a,'http://localhost:8199/qa/peer.html?resume=1');await ready(b,'http://localhost:8200/qa/peer.html?resume=1');
 eq('upgrade keeps first local note',(await call(a,`QA.note('${na.id}')`)).note,na.note);eq('upgrade keeps second local note',(await call(b,`QA.note('${nb.id}')`)).note,nb.note);
 await sync(a,false);await sync(b,false);await sync(a,false);
 eq('new own namespace receives first profile note',(await call(b,`QA.note('${na.id}')`)).note,na.note);eq('new own namespace receives second profile note',(await call(a,`QA.note('${nb.id}')`)).note,nb.note);
 eq('foreign note never imported profile1',await call(a,`QA.note('${foreign.id}')`),undefined);eq('foreign note never imported profile2',await call(b,`QA.note('${foreign.id}')`),undefined);
 const stats=await control();check('foreign packet metadata and digest untouched',stats.properties.some(p=>JSON.stringify(p)===JSON.stringify(original)));
 const recent=stats.calls.slice(callsBefore),lists=recent.filter(c=>c.method==='GET'&&!c.path.includes('alt=media'));
 check('every new PREPARE and RUN lists only account A',lists.length>=6&&lists.every(c=>new URL(c.path,'http://qa').searchParams.get('q').includes("key='accountId' and value='account-A'")));
 check('foreign packet body was never downloaded',recent.filter(c=>c.path.includes('alt=media')).every(c=>!c.path.includes('/file-1?')));
 const settled=await sync(b,false);eq('warm own sync still no body download',settled.metrics.downloadBytes,0);eq('warm own sync no echo upload',settled.uploaded,false);
 const bReceive=await sync(c,false);eq('B own namespace no A import',await call(c,`QA.note('${na.id}')`),undefined);eq('B original survives',(await call(c,`QA.note('${foreign.id}')`)).note,foreign.note);eq('B not forced to upload A',bReceive.uploaded,false);
 await control({action:'add-ownerless'});const ownerlessProps=(await control()).properties.find(p=>!p.accountId);await sync(a,false);check('ownerless old packet left untouched',(await control()).properties.some(p=>JSON.stringify(p)===JSON.stringify(ownerlessProps)));eq('ownerless packet is never adopted',await call(a,`QA.note('${foreign.id}')`),undefined);
 await control({action:'many-foreign'});const many=await sync(a,false);eq('300 unrelated packets do not exhaust own namespace limit',many.metrics.downloadBytes,0);eq('no republish due to other namespaces',many.uploaded,false);
 await control({action:'bad-own-hash'});eq('malformed own namespace still blocks',(await call(a,"QA.drive('PREPARE',{includeFiles:false})")).error,'driveFormat');let log=await call(a,'LHN_ERROR_LOGGER.exportData()');eq('malformed own hash diagnosed',log.entries.at(-1).diagnostic.validHash,false);eq('own metadata owner still checked',log.entries.at(-1).diagnostic.accountMatches,true);eq('filter mode logged',log.entries.at(-1).diagnostic.namespaceFiltered,true);
 await control({action:'remove',index:0});await control({control:{foreign:true}});eq('server ignoring filter still rejected',(await call(a,"QA.drive('PREPARE',{includeFiles:false})")).error,'driveFormat');log=await call(a,'LHN_ERROR_LOGGER.exportData()');eq('owner field presence retained',log.entries.at(-1).diagnostic.hasAccount,true);eq('owner validity retained',log.entries.at(-1).diagnostic.validAccount,true);eq('response mismatch not trusted',log.entries.at(-1).diagnostic.accountMatches,false);
 check('diagnostic export no identifiers',!JSON.stringify(log).match(/account-A|account-B|example\.test|Bearer|SYNTHETIC/));
 await control({});await call(a,"QA.auth('SIGN_OUT')");await call(a,"QA.setAccount('account-C')");await call(a,"QA.auth('GOOGLE')");const networkBefore=(await control()).calls.length;eq('bound local owner guard not weakened',(await call(a,"QA.drive('PREPARE',{includeFiles:false})")).error,'scope-account-mismatch');eq('local wrong-owner fails before network',(await control()).calls.length,networkBefore);eq('local account switch does not erase or reassign note',(await call(a,`QA.note('${na.id}')`)).note,na.note);
 for(const [name,f]of [['profile1',a],['profile2',b],['otherAccount',c]])eq(name+' no uncaught errors',await call(f,'QA.errors'),[]);
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}
const result={version:'3.5.694',pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,errors,tests,scope:'Reproduce693 owner mismatch on two actual production HTTP/IDB profiles sharing synthetic Drive with another Keepit account.694 upgrade keeps local histories, restricts both listings, no foreign/ownerless adoption or mutation, owner and malformed guards remain. No real Google/native extension access.'};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/namespace-results',{method:'POST',body:JSON.stringify(result)});
})();
