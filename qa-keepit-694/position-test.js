(async()=>{
'use strict';
const version=(await(await fetch('/manifest.json')).json()).version,tests=[],errors=[],evidence={},pending=new Map(),frames=[];
addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
const check=(name,pass)=>{tests.push({name,pass:!!pass});if(!pass)throw Error(name)},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
const control=async params=>(await fetch('/qa/control',{method:'POST',body:JSON.stringify(params||{})})).json();
addEventListener('message',event=>{if(event.data?.type!=='qa-result')return;const p=pending.get(event.data.nonce);if(!p||p.source!==event.source)return;pending.delete(event.data.nonce);clearTimeout(p.timer);event.data.error?p.reject(Error(event.data.error)):p.resolve(event.data.value)});
const call=(f,code)=>new Promise((resolve,reject)=>{const nonce=crypto.randomUUID(),timer=setTimeout(()=>{pending.delete(nonce);reject(Error('RPC timeout '+code))},60000);pending.set(nonce,{resolve,reject,timer,source:f.contentWindow});f.contentWindow.postMessage({type:'qa-eval',nonce,code},'*')});
const ready=(f,url)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('boot timeout')),60000),listen=e=>{if(e.source===f.contentWindow&&e.data?.type==='qa-ready'){clearTimeout(timer);removeEventListener('message',listen);resolve(f)}};addEventListener('message',listen);f.src=url});
const boot=port=>{const f=document.createElement('iframe');frames.push(f);document.getElementById('peers').append(f);return ready(f,'http://localhost:'+port+'/qa/peer.html?build=712')};
const upgrade=f=>ready(f,new URL('/qa/peer.html?resume=1',f.src).href);
const sync=async f=>{const p=await call(f,"QA.drive('PREPARE',{includeFiles:true})");check('prepare '+tests.length,p.ok);const r=await call(f,`QA.drive('RUN',{nonce:'${p.nonce}'})`);check('run '+tests.length+' '+JSON.stringify(r),r.ok);return r};
const exported=f=>call(f,"(async()=>{const ctx=await KeepitSyncScope.capture(),lib=await KeepitSyncLibrary.open(ctx);try{return (await lib.export(ctx)).packet}finally{await lib.close()}})()");
const review=f=>call(f,"(async()=>{const log=await LHN_ERROR_LOGGER.exportData();return log.entries.filter(e=>e.code==='sync.drive'&&e.diagnostic.operation==='run').at(-1).diagnostic.review})()");
const position=(f,id,at,opened)=>call(f,`KeepitDocumentsStore.patch('${id}',{at:${at},opened:${opened}})`);
const create=f=>call(f,"(async()=>{const blob=new Blob(['%PDF-1.4 position original'],{type:'application/pdf'}),id=await KeepitDocumentsStore.fingerprint(blob);await KeepitDocumentsStore.importFile({id,name:'Reading.pdf',title:'Reading',type:'pdf',format:'PDF',bytes:blob.size,pages:12,at:1,opened:1000,imported:900,sourceKey:crypto.randomUUID()},blob);return id})()");
try{
 await control({reset:true});const [a,b,c]=await Promise.all([boot(8199),boot(8200),boot(8201)]);
 for(const f of [a,b,c]){check('baseline712 helper absent '+tests.length,await call(f,'!KeepitSyncMerge.documentPositionResolution'));check('connect '+tests.length,(await call(f,"QA.auth('DRIVE_CONNECT')")).connected)}
 const id=await create(a),note=await call(a,`QA.addDocumentNote('${id}','Reading note preserved')`);
 await call(a,`KeepitDocumentsStore.put('ocr',{id:'${id}:1',documentId:'${id}',page:1,schema:1,result:{text:'OCR preserved'}})`);
 await sync(a);await sync(b);await sync(c);
 for(const f of [b,c])eq('shared base native page '+tests.length,(await call(f,`QA.doc('${id}')`)).meta.at,1);
 await position(a,id,9,2000);await position(b,id,3,4000);await position(c,id,6,3000);
 await sync(a);await sync(c);const before=await sync(b),baseline=await exported(b),state=await call(b,'QA.state()');
 const conflict=state.conflicts.find(row=>row.key[0]==='document'&&row.key[1]===id);
 eq('baseline reproduces one document conflict',before.conflicts,1);eq('baseline document plus note/OCR family blocked',before.blocked,3);eq('baseline originals already present',before.waiting,0);eq('baseline three branches',conflict.heads.length,3);eq('baseline conflict is at only',conflict.fields,['at']);check('baseline common base exists',!!conflict.base);
 evidence.before=await review(b);eq('baseline review identifies same three-head at conflict',[evidence.before.conflicts,evidence.before.blocked,evidence.before.overlap,evidence.before.items[0].kind,evidence.before.items[0].fields.join(','),evidence.before.items[0].variants],[1,3,1,'document','at',3]);
 const localSourceKey=(await call(b,`QA.doc('${id}')`)).meta.sourceKey;
 for(const f of [a,b,c])eq('baseline runtime errors '+tests.length,await call(f,'QA.errors'),[]);
 await upgrade(b);check('upgraded helper present',await call(b,"typeof KeepitSyncMerge.documentPositionResolution==='function'"));
 const fixed=await sync(b),after=await exported(b),newEvents=after.events.filter(e=>!baseline.events.some(old=>old.opId===e.opId));
 eq('cached 712 conflict now resolved',fixed.conflicts,0);eq('family no longer blocked',fixed.blocked,0);eq('no original waiting after fix',fixed.waiting,0);check('causal resolution uploaded',fixed.uploaded);eq('exactly one new event',newEvents.length,1);eq('event is explicit resolve',newEvents[0].intent,'resolve');eq('resolve parents are all original heads',[...newEvents[0].parents].sort(),[...conflict.heads].sort());
 check('old history bytes retained',baseline.events.every(e=>JSON.stringify(after.events.find(n=>n.opId===e.opId))===JSON.stringify(e)));
 let native=await call(b,`QA.doc('${id}')`);eq('latest reading chooses earlier page3 not furthest9',native.meta.at,3);eq('matching reading clock retained',native.meta.opened,4000);eq('receiving installation sourceKey kept',native.meta.sourceKey,localSourceKey);eq('original bytes unchanged',native.text,'%PDF-1.4 position original');eq('note unchanged',(await call(b,`QA.note('${note.id}')`)).note,'Reading note preserved');eq('OCR unchanged',(await call(b,`KeepitDocumentsStore.get('ocr','${id}:1')`)).result.text,'OCR preserved');
 evidence.after=await review(b);eq('new log clean',evidence.after.status,'clean');eq('new log zero conflicts/blocks',[evidence.after.conflicts,evidence.after.blocked],[0,0]);
 // Unmodified712 readers must accept the new causal event with original evaluator/base hashes.
 for(const f of [a,c]){check('old reader remains unmodified '+tests.length,await call(f,'!KeepitSyncMerge.documentPositionResolution'));const r=await sync(f);eq('old reader accepts713 resolution '+tests.length,r.conflicts,0);eq('old reader converges to page3 '+tests.length,(await call(f,`QA.doc('${id}')`)).meta.at,3)}
 const count=after.events.length,repeat=await sync(b);eq('repeat uploads nothing',repeat.uploaded,false);eq('repeat does not create another resolve',(await exported(b)).events.length,count);
 await upgrade(b);await sync(b);eq('restart remains idempotent',(await exported(b)).events.length,count);eq('restart keeps latest page',(await call(b,`QA.doc('${id}')`)).meta.at,3);
 // Equal saved clocks cannot determine latest: retain both branches and the good local source.
 await position(a,id,5,5000);await position(b,id,4,5000);await sync(a);const tied=await sync(b);eq('equal clocks remain conflict',tied.conflicts,1);eq('tie preserves native local page',(await call(b,`QA.doc('${id}')`)).meta.at,4);check('tie is reported in safe review',(await review(b)).items.some(row=>row.mergeReason==='field-conflict'&&row.fields.includes('at')));
 const tiedPacket=await exported(b);eq('tie does not add another resolution',tiedPacket.events.filter(e=>e.intent==='resolve').length,after.events.filter(e=>e.intent==='resolve').length);
 // A later unambiguous local reading adds to the local branch and can resolve the cached tie.
 await position(b,id,2,6000);const untied=await sync(b);eq('later unambiguous read resolves tie',untied.conflicts,0);eq('latest reread earlier page2 selected',(await call(b,`QA.doc('${id}')`)).meta.at,2);
 await sync(a);await sync(c);
 // A child-note conflict is NOT resolved or overwritten by the document reading policy.
 await call(a,`QA.edit('${note.id}','Device A note')`);await call(b,`QA.edit('${note.id}','Device B note')`);
 await position(a,id,8,7000);await position(b,id,3,8000);await sync(a);const protectedRun=await sync(b),protectedState=await call(b,'QA.state()');
 check('annotation conflict still blocks family',protectedRun.conflicts>0&&protectedRun.blocked>0);check('document position projection alone resolved',!protectedState.conflicts.some(row=>row.key[0]==='document'&&row.key[1]===id));check('annotation candidates retained',protectedState.conflicts.some(row=>row.key[0]==='annotation'&&row.key[1]===note.id&&row.candidates.length===2));eq('local note not overwritten',(await call(b,`QA.note('${note.id}')`)).note,'Device B note');eq('OCR intact with child conflict',(await call(b,`KeepitDocumentsStore.get('ocr','${id}:1')`)).result.text,'OCR preserved');
 const familyCount=(await exported(b)).events.length;await sync(b);eq('child conflict retry creates no resolution loop',(await exported(b)).events.length,familyCount);
 for(const f of [a,b,c])eq('final runtime errors '+tests.length,await call(f,'QA.errors'),[]);
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack})}
const result={version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,errors,tests,evidence,scope:'Production merge/library/inbox/Drive on3HTTPorigins with real IDB/WebLocks; exact712 baseline modules then in-place713 resume. Synthetic OAuth/Drive, not native device/Google acceptance.'};
document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(result,null,2);await fetch('/qa/position-results',{method:'POST',body:JSON.stringify(result)});
})();