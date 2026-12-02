(async()=>{
const version=(await(await fetch('/manifest.json')).json()).version;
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
 await control({reset:true});let a=await boot(8199,'691'),b=await boot(8200),c;
 await call(a,"QA.auth('DRIVE_CONNECT')");await call(b,"QA.auth('DRIVE_CONNECT')");
 const note=await call(a,"QA.addNote('old691 original')"),doc=await call(a,'QA.addDocument()');await call(a,`QA.addDocumentNote('${doc}','received document note')`);
 await sync(a,true);check('baseline creates schema2 compatible envelope',(await control()).summaries.every(s=>s.schema===2));
 const first=await sync(b,false);check('new receiver accepts old envelope',first.metrics.downloadBytes>0);eq('old web note applied',(await call(b,`QA.note('${note.id}')`)).note,note.note);eq('OFF leaves document family waiting',first.waiting,1);
 const skipped=await sync(b,false);eq('old envelope not fetched again',skipped.metrics.downloadPackets,0);eq('receiver no union upload',skipped.uploaded,false);
 const on=await sync(b,true);eq('OFF to ON fetches old binary envelope once',on.metrics.downloadPackets,1);eq('ON hydrates pending document',on.waiting,0);check('same verified original received',(await call(b,`QA.doc('${doc}')`)).text.includes('%PDF-1.4'));
 eq('next ON uses hydrated cache',(await sync(b,true)).metrics.downloadPackets,0);
 await ready(a,'http://localhost:8199/qa/peer.html?resume=1');
 // Upgrade an existing old replica in place. Its first new sync records legacy coverage.
 const upgrade=await sync(a,false);eq('upgrade warms durable old-envelope checkpoint once',upgrade.metrics.downloadPackets,1);eq('upgrade sends no duplicate union',upgrade.uploaded,false);
 await call(a,`QA.edit('${note.id}','after upgrade delta')`);const d=await sync(a,false);eq('single edit fetched no old body',d.metrics.downloadBytes,0);check('single edit upload succeeded',d.uploaded);
 const stats=await control(),latest=stats.summaries.at(-1);eq('delta wire schema3',latest.schema,3);eq('delta contains exactly changed event',latest.events.length,1);eq('delta has no old document binary',latest.payloadBytes,0);check('delta declares causal envelope dependency',latest.requires.length>0);
 await control({action:'reverse'});c=await boot(8201);await call(c,"QA.auth('DRIVE_CONNECT')");const cold=await sync(c,true);eq('cold receiver accepts reversed listing causal order',(await call(c,`QA.note('${note.id}')`)).note,'after upgrade delta');eq('cold receiver has original',cold.waiting,0);
 eq('cold receiver no reupload',cold.uploaded,false);
 // No checkpoint loss after real module reload; store is replica-local not mock settings.
 const recorded=(await ledger(c)).entries.length;await ready(c,'http://localhost:8201/qa/peer.html?resume=1');eq('durable transport checkpoint survives restart',(await ledger(c)).entries.length,recorded);eq('restart downloads zero old envelopes',(await sync(c,true)).metrics.downloadBytes,0);
 // An edit after export but before HTTP upload completion must remain pending.
 await call(a,`QA.edit('${note.id}','captured before HTTP')`);
 await call(a,"AUTH_FAULTS.hold='upload/drive';window.inflight=(async()=>{const p=await QA.drive('PREPARE',{includeFiles:false});return QA.drive('RUN',{nonce:p.nonce});})();true");
 await wait(()=>call(a,'AUTH_FAULTS.waiting===true'),'upload gate');await call(a,`QA.edit('${note.id}','edited during upload')`);await call(a,'QA.releaseAuth()');check('earlier upload completes',(await call(a,'inflight')).ok);
 await sync(b,false);eq('receiver only sees captured revision',(await call(b,`QA.note('${note.id}')`)).note,'captured before HTTP');await sync(a,false);await sync(b,false);eq('later edit not swallowed by checkpoint',(await call(b,`QA.note('${note.id}')`)).note,'edited during upload');
 // Upload failure before send never marks remote knowledge; retry exports same edit.
 await call(a,`QA.edit('${note.id}','retry before accepted')`);await call(a,"QA.setUploadFault('before')");let p=await call(a,"QA.drive('PREPARE',{includeFiles:false})");eq('failed upload surfaces network error',(await call(a,`QA.drive('RUN',{nonce:'${p.nonce}'})`)).error,'driveNetwork');
 await call(a,"QA.setUploadFault('')");check('retry after failed upload sends pending delta',(await sync(a,false)).uploaded);await sync(b,false);eq('failed-upload note eventually delivered',(await call(b,`QA.note('${note.id}')`)).note,'retry before accepted');
 // Accepted remote POST but lost HTTP response: rediscover/verify, do not duplicate upload.
 await call(a,`QA.edit('${note.id}','accepted but response lost')`);await call(a,"QA.setUploadFault('after')");p=await call(a,"QA.drive('PREPARE',{includeFiles:false})");eq('uncertain upload not reported successful',(await call(a,`QA.drive('RUN',{nonce:'${p.nonce}'})`)).error,'driveNetwork');const count=(await control()).files;
 await call(a,"QA.setUploadFault('')");const retry=await sync(a,false);eq('uncertain upload recovered by one body download',retry.metrics.downloadPackets,1);eq('uncertain upload retry no duplicate POST',retry.uploaded,false);eq('uncertain upload remote file count unchanged',(await control()).files,count);
 await sync(b,false);eq('accepted response-loss edit delivered',(await call(b,`QA.note('${note.id}')`)).note,'accepted but response lost');
 // Failed durable checkpoint after successful receive: history remains durable,
 // next retry revalidates instead of skipping an uncommitted receipt.
 await call(a,`QA.edit('${note.id}','checkpoint failure retry')`);await sync(a,false);const before=(await ledger(b)).entries.length;
 await call(b,"window.savedPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,...rest){const r=savedPut.call(this,value,...rest);if(value?.id==='drive-transport-v1'){const tx=this.transaction;queueMicrotask(()=>tx.abort());}return r;};true");
 p=await call(b,"QA.drive('PREPARE',{includeFiles:false})");check('checkpoint fault reported as failure',!(await call(b,`QA.drive('RUN',{nonce:'${p.nonce}'})`)).ok);await call(b,'IDBObjectStore.prototype.put=savedPut;true');eq('failed checkpoint not persisted',(await ledger(b)).entries.length,before);
 const recovered=await sync(b,false);eq('checkpoint retry re-downloads unacked packet',recovered.metrics.downloadPackets,1);eq('retry retains exactly correct note',(await call(b,`QA.note('${note.id}')`)).note,'checkpoint failure retry');eq('recovered checkpoint skips next fetch',(await sync(b,false)).metrics.downloadPackets,0);
 // Two independent edits on same entity remain a real conflict, no last-writer-win.
 await call(a,`QA.edit('${note.id}','A offline edit')`);await call(b,`QA.edit('${note.id}','B offline edit')`);await sync(a,false);const conflict=await sync(b,false);check('concurrent delta edits remain conflict',conflict.conflicts===1);await sync(a,false);
 eq('A keeps its own local conflicted content',(await call(a,`QA.note('${note.id}')`)).note,'A offline edit');eq('B keeps its own local conflicted content',(await call(b,`QA.note('${note.id}')`)).note,'B offline edit');
 // Changes on unrelated entities commute and do not create union echo uploads.
 const na=await call(a,"QA.addNote('A separate item')"),nb=await call(b,"QA.addNote('B separate item')");await sync(a,false);await sync(b,false);await sync(a,false);await sync(b,false);
 eq('unrelated delta note A arrives',(await call(b,`QA.note('${na.id}')`)).note,na.note);eq('unrelated delta note B arrives',(await call(a,`QA.note('${nb.id}')`)).note,nb.note);eq('settled unrelated receiver no body downloads',(await sync(b,false)).metrics.downloadBytes,0);
 // Fingerprint changes invalidate the skip even when size/contentHash properties stay unchanged.
 const beforeCorrupt=await call(c,'QA.notes()');await control({action:'corrupt',index:0});p=await call(c,"QA.drive('PREPARE',{includeFiles:false})");eq('server fingerprint invalidation detects tampered old envelope',(await call(c,`QA.drive('RUN',{nonce:'${p.nonce}'})`)).error,'driveFormat');eq('corruption fails before any new source apply',await call(c,'QA.notes()'),beforeCorrupt);
 // Reset only simulated remote, keep real local histories. Old remote receipts cannot
 // pretend data is still there; full local history is republished safely.
 await control({reset:true});const rebuild=await sync(a,false);check('removed cloud packets trigger safe full republish',rebuild.uploaded);const republished=(await control()).summaries[0];eq('rebuilt root has no missing envelope dependency',republished.requires,[]);check('rebuild contains causal history',republished.events.length>5);
 await call(a,"QA.addNote('requires chain')");await sync(a,false);await control({action:'missing-dependency'});const prior=await call(c,'QA.notes()');p=await call(c,"QA.drive('PREPARE',{includeFiles:false})");eq('missing dependency rejected before applying delta',(await call(c,`QA.drive('RUN',{nonce:'${p.nonce}'})`)).error,'driveFormat');eq('missing dependency keeps source unchanged',await call(c,'QA.notes()'),prior);
 // New envelopes are not silently consumed by old code. A fail-closed update requirement.
 b.remove();await sleep(200);const old=await boot(8200,'691');await call(old,"QA.auth('DRIVE_CONNECT')");p=await call(old,"QA.drive('PREPARE',{includeFiles:false})");eq('old691 reader rejects new wire rather than corrupting history',(await call(old,`QA.drive('RUN',{nonce:'${p.nonce}'})`)).error,'driveFormat');
 const bounded=await call(a,`(async()=>{const ctx=await KeepitSyncScope.capture(),l=await KeepitSyncLibrary.open(ctx);try{const out=await l.export(ctx),entry={bytes:128,tag:'1:'+('a'.repeat(32)),packet:out.packet,files:[],retainedFiles:[],requires:[]};for(let i=0;i<260;i++)await l.rememberDrive({...entry,hash:await KeepitSyncPayload.hash({qaLedger:i})},ctx);const state=await l.driveState(ctx);return {length:state.entries.length,latest:state.entries.at(-1).hash,expected:await KeepitSyncPayload.hash({qaLedger:259}),eventCount:out.packet.events.length};}finally{await l.close();}})()`);
 eq('durable ledger evicts oldest beyond256 without rejecting history',bounded.length,256);eq('ledger retains latest committed marker',bounded.latest,bounded.expected);check('ledger bound preserves original event history',bounded.eventCount>5);
 eq('sender no uncaught errors',await call(a,'QA.errors'),[]);eq('cold receiver no uncaught errors',await call(c,'QA.errors'),[]);
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}
const result={version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,errors,tests,scope:'Production transport/inbox/library/IDB/WebLocks and real legacy691 upgrade, restart, delta/faults. Runtime/provider/REST synthetic; no real Google or native MV3 termination.'};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/incremental-results',{method:'POST',body:JSON.stringify(result)});
})();
