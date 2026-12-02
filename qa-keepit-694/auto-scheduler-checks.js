const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync('/home/user/Workspace/Keepit-OCR/js/background/drive-auto-sync.js','utf8'),tests=[];
const check=(name,yes)=>{tests.push({name,pass:!!yes});assert(yes,name);};
function boot(seed={}){
 let now=1000000,scope={status:'bound',accountId:'account-A',datasetId:'11111111-1111-4111-8111-111111111111',datasetEpoch:1},authError=null,handler=async()=>({ok:true,completedAt:now,conflicts:0,blocked:0,waiting:0});
 const data=structuredClone(seed),alarms=new Map(),listeners=[],startup=[],alarmListeners=[],calls=[],logs=[];
 const storage={get:async keys=>Object.fromEntries([].concat(keys).map(k=>[k,structuredClone(data[k])])),set:async values=>{const changed={};for(const[k,v]of Object.entries(values)){if(JSON.stringify(data[k])===JSON.stringify(v))continue;changed[k]={oldValue:structuredClone(data[k]),newValue:structuredClone(v)};data[k]=structuredClone(v);}if(Object.keys(changed).length)for(const fn of listeners)fn(changed,'local');}};
 class Clock extends Date{static now(){return now;}}
 const browser={storage:{local:storage,onChanged:{addListener:fn=>listeners.push(fn)}},alarms:{create:async(n,v)=>alarms.set(n,v),clear:async n=>alarms.delete(n),onAlarm:{addListener:fn=>alarmListeners.push(fn)}},runtime:{id:'own',getURL:p=>'chrome-extension://own/'+p,onStartup:{addListener:fn=>startup.push(fn)}}};
 const ctx=vm.createContext({browser,Date:Clock,console,structuredClone,LHN_ERROR_LOGGER:{append:async entry=>logs.push(entry)},LHN_AUTH:{driveAccess:async()=>{if(authError)throw {code:authError};return {accountId:scope.accountId};}},KeepitSyncScope:{inspect:async()=>structuredClone(scope)},KeepitDriveSync:{automatic:async grant=>{calls.push(grant);await grant.validate();return handler(grant);}}});vm.runInContext(code,ctx);
 const sender={id:'own',url:browser.runtime.getURL('pages/dashboard.html')},api=ctx.KeepitDriveAuto;
 return {ctx,data,alarms,calls,logs,api,storage,sender,now:()=>now,advance:ms=>now+=ms,setScope:s=>scope={...scope,...s},setAuth:e=>authError=e,setHandler:fn=>handler=fn,msg:(type,more={})=>api.handle({type:'KEEPIT_DRIVE_'+type,...more},sender),due:()=>{now=Math.max(now,data.keepitDriveAutoStateV1?.nextAt||now);return api.run();},settle:()=>new Promise(r=>setImmediate(r))};
}
(async()=>{try{
 let e=boot();await e.api.restore();check('default off creates no alarm',e.alarms.size===0);await e.due();check('default off has no transport',e.calls.length===0);check('default off status',!(await e.msg('AUTO_STATUS')).enabled);
 check('forged sender denied',(await e.api.handle({type:'KEEPIT_DRIVE_AUTO_SET',enabled:true},{id:'foreign',url:e.sender.url})).error==='authForbidden');check('web sender denied',(await e.api.handle({type:'KEEPIT_DRIVE_AUTO_SET',enabled:true},{id:'own',url:'https://example.test/'})).error==='authForbidden');check('malformed toggle rejected',(await e.msg('AUTO_SET',{enabled:1})).error==='driveFormat');
 e.setScope({status:'unbound'});check('no implicit adoption',(await e.msg('AUTO_SET',{enabled:true})).error==='driveConsent');check('rejected grant no network',e.calls.length===0);e.setScope({status:'bound'});
 e.data.keepitDriveIncludeFiles=true;check('originals need previous explicit consent',(await e.msg('AUTO_SET',{enabled:true})).error==='driveConsent');e.data.keepitDriveIncludeFiles=false;
 check('enable bound account succeeds',(await e.msg('AUTO_SET',{enabled:true})).enabled);await e.settle();check('enable performs no transfer',e.calls.length===0);check('two durable alarms',e.alarms.size===2);check('quiet delay thirty seconds',e.data.keepitDriveAutoStateV1.nextAt-e.now()===30000);
 await e.api.run();check('not due cannot transfer',e.calls.length===0);
 const first=e.now();for(let i=0;i<10;i++){e.advance(20000);await e.api.dirty();}check('typing max wait bounded two minutes',e.data.keepitDriveAutoStateV1.nextAt<=first+20000+120000);await e.due();check('one coalesced transfer',e.calls.length===1);check('success timestamp persisted',e.data.keepitDriveAutoStateV1.completedAt>0);check('next remote poll two minutes',e.data.keepitDriveAutoStateV1.nextAt-e.now()===120000);check('periodic alarm follows two minute period',e.alarms.get('keepit-drive-auto-poll-v1').periodInMinutes===2);check('no confirm true passed',!('confirmed'in e.calls[0]));
}catch(error){if(!String(error).includes('never')){tests.push({name:'unexpected',pass:false,error:error.stack});}}
// Remaining independent scenarios avoid retaining a blocked flight.
try{
 let e=boot();await e.msg('AUTO_SET',{enabled:true});await e.settle();let release;
 e.setHandler(()=>new Promise(r=>release=r));const pending=e.due();await e.settle();const second=e.api.run();await e.api.dirty();check('single flight while edits arrive',e.calls.length===1);release({ok:true,completedAt:e.now(),conflicts:0,blocked:0,waiting:0});await Promise.all([pending,second]);check('edit during flight queues another batch',e.data.keepitDriveAutoStateV1.nextAt-e.now()===30000);
 e.setHandler(async()=>({ok:false,error:'driveNetwork'}));for(let i=0;i<8;i++){await e.due();check('network retry '+i,e.data.keepitDriveAutoStateV1.mode==='retry');check('backoff bounded '+i,e.data.keepitDriveAutoStateV1.nextAt-e.now()===Math.min(3600000,60000*2**i));const when=e.data.keepitDriveAutoStateV1.nextAt;await e.api.dirty();check('edit cannot bypass backoff '+i,e.data.keepitDriveAutoStateV1.nextAt>=when);}
 const retry=structuredClone(e.data),restart=boot(retry);await restart.api.restore();check('restart retains retry deadline',restart.data.keepitDriveAutoStateV1.nextAt===retry.keepitDriveAutoStateV1.nextAt);check('restart does not start network',restart.calls.length===0);check('restart reconstructs missing alarms',restart.alarms.size===2);
 for(const err of ['driveExpired','drivePermission','driveFormat','driveQuota','driveDataset','driveLimit','scope-account-mismatch','driveConsent']){e=boot();await e.msg('AUTO_SET',{enabled:true});e.setHandler(async()=>({ok:false,error:err}));await e.due();check(err+' pauses',e.data.keepitDriveAutoStateV1.mode==='paused');check(err+' clears alarms',e.alarms.size===0);await e.api.dirty();await e.api.run();check(err+' cannot loop',e.calls.length===1);}
 e=boot();await e.msg('AUTO_SET',{enabled:true});e.setAuth('driveExpired');await e.due();check('expiry before transport no network',e.calls.length===0);check('expiry logged without identity',e.logs.length===1&&!JSON.stringify(e.logs).includes('account-A'));
 e=boot();await e.msg('AUTO_SET',{enabled:true});e.setScope({accountId:'account-B'});await e.due();check('account switch cannot sync',e.calls.length===0&&e.data.keepitDriveAutoStateV1.mode==='paused');
 e=boot();await e.msg('AUTO_SET',{enabled:true});e.data.keepitDriveIncludeFiles=true;await e.due();check('turning originals on cannot auto-consent',e.calls.length===0&&e.data.keepitDriveAutoStateV1.error==='driveConsent');
 e=boot();await e.msg('AUTO_SET',{enabled:true});e.setHandler(async()=>({ok:true,completedAt:e.now(),conflicts:1,blocked:0,waiting:0}));await e.due();check('conflict pauses rather than endless retry',e.data.keepitDriveAutoStateV1.mode==='paused');
 e=boot();await e.msg('AUTO_SET',{enabled:true});let grant;e.setHandler(g=>{grant=g;return new Promise(r=>release=r);});const work=e.due();await e.settle();await e.msg('AUTO_SET',{enabled:false});check('disable invalidates active transfer guard',!grant.isCurrent());release({ok:true,completedAt:e.now()});await work;check('completion cannot reenable after disable',!e.data.keepitDriveAutoV1.enabled&&e.data.keepitDriveAutoStateV1.mode==='off'&&e.alarms.size===0);
 e=boot();await e.msg('AUTO_SET',{enabled:true});await e.api.stop();check('logout/disconnect stop removes schedules',!e.data.keepitDriveAutoV1.enabled&&e.alarms.size===0);
}catch(error){tests.push({name:'unexpected independent',pass:false,error:error.stack});}
try{
 let e=boot();await e.api.foreground();check('foreground OFF never performs transfer',e.calls.length===0);
 await e.msg('AUTO_SET',{enabled:true});await e.api.foreground();check('foreground keeps initial opt-in quiet delay',e.calls.length===0);
 await e.due();e.advance(29999);await e.msg('FOREGROUND');check('foreground rate limited before thirty seconds',e.calls.length===1);
 e.advance(1);await e.msg('FOREGROUND');check('return receives at thirty seconds instead of two minutes',e.calls.length===2);
 await Promise.all([e.api.foreground(),e.api.foreground(),e.api.foreground()]);check('multi-page hints cannot repeat same poll',e.calls.length===2);
 e.advance(60000);await e.api.dirty();const deadline=e.data.keepitDriveAutoStateV1.nextAt;await e.api.foreground();check('foreground cannot bypass dirty quiet deadline',e.calls.length===2&&e.data.keepitDriveAutoStateV1.nextAt===deadline);
 e.setHandler(async()=>({ok:true,completedAt:e.now(),uploaded:true}));await e.due();const uploaded=e.now();
 e.advance(1000);await e.api.dirty();check('recent upload batches new edits for two minute gap',e.data.keepitDriveAutoStateV1.nextAt===uploaded+120000);
 for(let i=0;i<5;i++){e.advance(10000);await e.api.dirty();}check('continuous edits bounded by batch max wait',e.data.keepitDriveAutoStateV1.nextAt<=uploaded+121000);
 const count=e.calls.length;await e.api.foreground();check('foreground during upload gap cannot force packet',e.calls.length===count);
 await e.due();check('batched edits generate one later transfer',e.calls.length===count+1);
 e.advance(300000);e.setHandler(async()=>({ok:false,error:'driveNetwork'}));await e.api.run();e.advance(1000);await e.api.foreground();check('foreground cannot bypass retry',e.data.keepitDriveAutoStateV1.mode==='retry'&&e.calls.length===count+2);
 check('forged foreground message rejected',(await e.api.handle({type:'KEEPIT_DRIVE_FOREGROUND'},{id:'own',url:'https://example.test/'})).error==='authForbidden');
 const c=e.calls.length;await e.api.stop();e.advance(600000);await e.api.foreground();check('disabled foreground never reconnects or transfers',e.calls.length===c);
}catch(error){tests.push({name:'foreground/batching unexpected',pass:false,error:error.stack});}
try{
 const source=fs.readFileSync('/home/user/Workspace/Keepit-OCR/js/shared/drive-activity.js','utf8');
 function page(path='pages/dashboard.html'){
  let now=1000000,focused=true,visible='visible';const calls=[],events={},timers=[];
  const ctx=vm.createContext({Date:{now:()=>now},document:{get visibilityState(){return visible;},hasFocus:()=>focused,addEventListener:(n,f)=>events[n]=f},location:{href:'chrome-extension://own/'+path},addEventListener:(n,f)=>events[n]=f,setInterval:(f,ms)=>timers.push({f,ms}),browser:{runtime:{getURL:p=>'chrome-extension://own/'+p,sendMessage:async m=>calls.push(m)}}});vm.runInContext(source,ctx);return {calls,events,timers,advance:ms=>now+=ms,focus:v=>focused=v,visible:v=>visible=v};
 }
 let p=page();check('focused app opening sends only activity hint',p.calls.length===1&&p.calls[0].type==='KEEPIT_DRIVE_FOREGROUND');check('foreground heartbeat is thirty seconds',p.timers.length===1&&p.timers[0].ms===30000);p.events.focus();check('focus storm locally rate limited',p.calls.length===1);p.advance(30000);p.visible('hidden');p.timers[0].f();check('hidden app does not request foreground poll',p.calls.length===1);p.visible('visible');p.focus(false);p.timers[0].f();check('unfocused app keeps background cadence',p.calls.length===1);p.focus(true);p.events.focus();check('return after thirty seconds emits fresh hint',p.calls.length===2);check('documents standalone shares foreground behavior',page('pages/documents.html').calls.length===1);check('website cannot start activity module',page('not-keepit.html').calls.length===0);
}catch(error){tests.push({name:'activity unexpected',pass:false,error:error.stack});}
try{
 let e=boot();await e.msg('AUTO_SET',{enabled:true});await e.due();const seed=structuredClone(e.data);
 seed.keepitDriveAutoStateV1={...seed.keepitDriveAutoStateV1,mode:'scheduled',dirtyAt:0,nextAt:1300000};
 let restored=boot(seed);await restored.api.restore();check('upgrade shortens old clean five minute deadline',restored.data.keepitDriveAutoStateV1.nextAt===restored.now()+120000);check('upgrade restore never starts network',restored.calls.length===0);check('upgrade recreates two minute periodic alarm',restored.alarms.get('keepit-drive-auto-poll-v1').periodInMinutes===2);
 restored.advance(119999);await restored.api.run();check('background does not poll before two minute deadline',restored.calls.length===0);restored.advance(1);await restored.api.run();check('background polls at two minute deadline',restored.calls.length===1);
 for(const mode of ['retry','scheduled']){const copy=structuredClone(seed);copy.keepitDriveAutoStateV1.mode=mode;copy.keepitDriveAutoStateV1.dirtyAt=mode==='scheduled'?1000000:0;restored=boot(copy);await restored.api.restore();check('upgrade preserves '+(mode==='retry'?'backoff':'dirty')+' deadline',restored.data.keepitDriveAutoStateV1.nextAt===1300000);}
}catch(error){tests.push({name:'upgrade cadence unexpected',pass:false,error:error.stack});}
try{
 const paused=async error=>{const e=boot();await e.msg('AUTO_SET',{enabled:true});e.setHandler(async()=>({ok:false,error}));await e.due();return e;};
 let e=boot();await e.api.recoverAccess();check('access recovery never opts in unbound fresh scheduler',e.calls.length===0&&!e.data.keepitDriveAutoV1?.enabled);
 for(const code of ['driveExpired','drivePermission','authExpired','authCancelled']){e=await paused(code);await e.api.recoverAccess(true);check(code+' verified recovery clears access pause',e.data.keepitDriveAutoStateV1.mode==='scheduled'&&e.data.keepitDriveAutoStateV1.error===null);check(code+' recovery only schedules no immediate transfer',e.calls.length===1&&e.alarms.size===2);}
 e=await paused('drivePermission');await e.api.recoverAccess();check('passive connected status never loops a permission pause',e.data.keepitDriveAutoStateV1.mode==='paused'&&e.alarms.size===0);
 for(const code of ['driveConsent','driveFormat','driveNeedsReview','driveDataset','scope-account-mismatch']){e=await paused(code);await e.api.recoverAccess();check(code+' recovery never clears unrelated pause',e.data.keepitDriveAutoStateV1.mode==='paused'&&e.alarms.size===0);}
 e=await paused('driveExpired');e.setScope({accountId:'account-B'});try{await e.api.recoverAccess();}catch{}check('recovery verifies unchanged account/dataset',e.data.keepitDriveAutoStateV1.mode==='paused'&&e.alarms.size===0);
 e=await paused('driveExpired');e.data.keepitDriveIncludeFiles=true;try{await e.api.recoverAccess();}catch{}check('recovery never approves missing originals consent',e.data.keepitDriveAutoStateV1.mode==='paused');
 e=await paused('driveExpired');await e.api.stop();await e.api.recoverAccess();check('recovery cannot override explicit OFF/logout',!e.data.keepitDriveAutoV1.enabled&&e.alarms.size===0);
 e=boot();await e.msg('AUTO_SET',{enabled:true});let release;e.setHandler(()=>new Promise(r=>release=r));let work=e.due();await e.settle();let recovery=e.api.recoverAccess();release({ok:false,error:'driveExpired'});await Promise.all([work,recovery]);check('recovery waits old flight cleanup without queue deadlock',e.data.keepitDriveAutoStateV1.mode==='scheduled');check('drained recovery never duplicates immediate transfer',e.calls.length===1);
 e=boot();await e.msg('AUTO_SET',{enabled:true});e.setHandler(()=>new Promise(r=>release=r));work=e.due();await e.settle();recovery=e.api.recoverAccess();await e.api.stop();release({ok:false,error:'driveExpired'});await Promise.all([work,recovery]);check('disable during recovery wait wins permanently',!e.data.keepitDriveAutoV1.enabled&&e.alarms.size===0);
}catch(error){tests.push({name:'access recovery unexpected',pass:false,error:error.stack});}
try{
 const config={schema:1,enabled:true,accountId:'account-A',datasetId:'11111111-1111-4111-8111-111111111111',datasetEpoch:1};
 const seed={keepitDriveIncludeFiles:true,keepitDriveAutoV1:config,keepitDriveAutoStateV1:{mode:'scheduled',nextAt:1,completedAt:42}};
 let e=boot(seed);await e.api.restore();await e.api.applyPlan({accountId:'account-A',syncData:false,syncOriginals:false},()=>true);
 check('known Free clears actual Auto config rather than hiding saved ON',e.data.keepitDriveAutoV1.enabled===false&&e.data.keepitDriveAutoStateV1.mode==='off');
 check('known Free clears actual originals preference and alarms',e.data.keepitDriveIncludeFiles===false&&e.alarms.size===0);
 await e.api.applyPlan({accountId:'account-A',syncData:true,syncOriginals:true},()=>true);await e.api.foreground();
 check('Ultra after Free never restores previous ON settings',!e.data.keepitDriveAutoV1.enabled&&!e.data.keepitDriveIncludeFiles&&e.calls.length===0);
 e=boot(seed);await e.api.applyPlan({accountId:'account-A',syncData:true,syncOriginals:false},()=>true);
 check('known Pro disables actual originals but leaves data Auto enabled',e.data.keepitDriveIncludeFiles===false&&e.data.keepitDriveAutoV1.enabled===true);
 e=boot({...seed,keepitDriveAutoStateV1:{mode:'paused',error:'usageSyncOriginals',completedAt:42}});await e.api.applyPlan({accountId:'account-A',syncData:true,syncOriginals:false},()=>true);
 check('Pro resumes previously enabled data-only scheduling without manual intervention',e.data.keepitDriveAutoStateV1.mode==='scheduled'&&e.data.keepitDriveAutoStateV1.error===null&&e.data.keepitDriveIncludeFiles===false&&e.data.keepitDriveAutoV1.enabled);

 e=boot(seed);await e.api.applyPlan({accountId:'account-A',syncData:false,syncOriginals:false},()=>false);
 check('stale identity callback never changes settings',e.data.keepitDriveIncludeFiles&&e.data.keepitDriveAutoV1.enabled);
 await e.api.applyPlan({accountId:'account-B',syncData:false,syncOriginals:false},()=>true);
 check('foreign-account snapshot never changes bound scheduler settings',e.data.keepitDriveIncludeFiles&&e.data.keepitDriveAutoV1.enabled);
 await e.api.applyPlan({accountId:'account-A',syncData:true},()=>true);
 check('malformed plan cannot mutate settings',e.data.keepitDriveIncludeFiles&&e.data.keepitDriveAutoV1.enabled);
 e=boot();await e.msg('AUTO_SET',{enabled:true});let grant,release;e.setHandler(g=>{grant=g;return new Promise(r=>release=r)});const running=e.due();await e.settle();await e.api.applyPlan({accountId:'account-A',syncData:false,syncOriginals:false},()=>true);
 check('downgrade invalidates in-flight transport guard immediately',!grant.isCurrent());release({ok:true,completedAt:e.now()});await running;
 check('late transfer result cannot re-enable Auto after downgrade',!e.data.keepitDriveAutoV1.enabled&&e.data.keepitDriveAutoStateV1.mode==='off');
 e=boot();let checks=0;e.ctx.KeepitEntitlements={sync:async()=>{checks++;await e.api.applyPlan({accountId:'account-A',syncData:true,syncOriginals:false},()=>true)}};
 check('reconciliation during setEnabled eligibility does not deadlock scheduler queue',(await e.msg('AUTO_SET',{enabled:true})).ok&&checks===1);
 e=boot(seed);await e.api.restore();const restarted=boot(e.data);await restarted.api.applyPlan({accountId:'account-A',syncData:false,syncOriginals:false},()=>true);
 check('worker restart cannot recover old ON after verified Free',!restarted.data.keepitDriveAutoV1.enabled&&!restarted.data.keepitDriveIncludeFiles);
}catch(error){tests.push({name:'unexpected plan reconciliation',pass:false,error:error.stack});}
const result={version:JSON.parse(fs.readFileSync('/home/user/Workspace/Keepit-OCR/manifest.json')).version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,scope:'Production scheduler in VM; fake clock/alarms/auth/transport, no native worker acceptance.'};fs.writeFileSync('/home/user/qa-keepit-694/auto-scheduler-results.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));if(result.fail)process.exitCode=1;
})();