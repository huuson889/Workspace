// Opt-in background scheduler. Grants are local/account-bound; no OAuth or implicit consent.
(() => {
  'use strict';
  const CONFIG='keepitDriveAutoV1',STATE='keepitDriveAutoStateV1',POLL='keepit-drive-auto-poll-v1',DUE='keepit-drive-auto-due-v1';
  const QUIET=30000,MAX_WAIT=120000,PERIOD=120000,FOREGROUND=30000,UPLOAD_GAP=120000;
  let queue=Promise.resolve(),flight=null,generation=0;
  const fail=code=>{throw Object.assign(new Error(code),{code});};
  const serial=task=>{const next=queue.catch(()=>{}).then(task);queue=next;return next;};
  const valid=c=>c?.schema===1&&c.enabled===true&&typeof c.accountId==='string'&&typeof c.datasetId==='string'&&c.datasetEpoch===1;
  const blank=()=>({mode:'off',failures:0,sequence:0,dirtyAt:0,nextAt:0,completedAt:0,lastAttemptAt:0,lastUploadAt:0,rightsCheckAt:0,error:null});
  async function read(){const v=await browser.storage.local.get([CONFIG,STATE,'keepitDriveIncludeFiles']);return {config:v[CONFIG],state:{...blank(),...v[STATE]},includeFiles:v.keepitDriveIncludeFiles===true};}
  async function save(state){await browser.storage.local.set({[STATE]:state});}
  async function clear(){await browser.alarms.clear(DUE);await browser.alarms.clear(POLL);}
  async function arm(state){await browser.alarms.create(POLL,{periodInMinutes:PERIOD/60000});if(state.nextAt)await browser.alarms.create(DUE,{when:Math.max(Date.now()+1000,state.nextAt)});else await browser.alarms.clear(DUE);}
  // Called only with a validated server account snapshot. Restrictive writes do
  // not await the scheduler queue: eligibility itself can be waiting on account().
  async function applyPlan(rights,isCurrent){
    if(typeof isCurrent!=='function'||!isCurrent()||typeof rights?.accountId!=='string'||typeof rights.syncData!=='boolean'||typeof rights.syncOriginals!=='boolean')return;
    const data=await read();if(!isCurrent())return;
    // Never let an old account response alter another account's scheduler.
    if(valid(data.config)&&data.config.accountId!==rights.accountId)return;
    const updates={};
    if((!rights.syncData||!rights.syncOriginals)&&data.includeFiles)updates.keepitDriveIncludeFiles=false;
    if(rights.syncData&&!rights.syncOriginals&&valid(data.config)&&data.state.mode==='paused'&&data.state.error==='usageSyncOriginals'){
      updates[STATE]={...data.state,mode:'scheduled',error:null,rightsCheckAt:0,nextAt:Date.now()+QUIET};
    }
    if(!rights.syncData&&valid(data.config)){
      updates[CONFIG]={schema:1,enabled:false};
      updates[STATE]={...blank(),completedAt:data.state.completedAt};
    }
    if(!Object.keys(updates).length)return;
    generation++;await browser.storage.local.set(updates);
    if(updates[CONFIG]&&!valid((await read()).config))await clear();
    else if(updates[STATE]&&isCurrent())await arm(updates[STATE]);
  }
  async function eligibility(config,includeFiles){
    await globalThis.KeepitEntitlements?.sync(includeFiles);
    const access=await LHN_AUTH.driveAccess(),scope=await KeepitSyncScope.inspect();
    if(scope.status!=='bound')fail(scope.status==='account-mismatch'?'scope-account-mismatch':scope.status==='signed-out'?'scope-signed-out':'driveConsent');
    if(access.accountId!==scope.accountId)fail('driveAccount');
    if(config&&(scope.accountId!==config.accountId||scope.datasetId!==config.datasetId||scope.datasetEpoch!==config.datasetEpoch))fail('driveConsent');
    if(includeFiles){const v=(await browser.storage.local.get('keepitDriveFilesConsent')).keepitDriveFilesConsent;if(v?.accountId!==scope.accountId||v?.datasetId!==scope.datasetId||v?.datasetEpoch!==scope.datasetEpoch||v?.includeFiles!==true)fail('driveConsent');}
    return scope;
  }
  const publicState=({config,state})=>({enabled:valid(config),...state});
  async function setEnabled(enabled){
    if(typeof enabled!=='boolean')return {ok:false,error:'driveFormat'};
    generation++;
    return serial(async()=>{
      const old=await read();
      if(!enabled){await browser.storage.local.set({[CONFIG]:{schema:1,enabled:false},[STATE]:{...blank(),completedAt:old.state.completedAt}});await clear();return {ok:true,...publicState(await read())};}
      if(!browser.alarms?.create)fail('driveFailed');
      const stamp=generation,scope=await eligibility(null,old.includeFiles);
      if(stamp!==generation)fail('driveCancelled');
      const config={schema:1,enabled:true,accountId:scope.accountId,datasetId:scope.datasetId,datasetEpoch:scope.datasetEpoch};
      const state={...blank(),mode:'scheduled',nextAt:Date.now()+QUIET,completedAt:old.state.completedAt};
      await browser.storage.local.set({[CONFIG]:config,[STATE]:state});await arm(state);
      return {ok:true,...publicState({config,state})};
    });
  }
  async function dirty(){
    return serial(async()=>{
      const {config,state}=await read();if(!valid(config)||state.mode==='paused')return;
      const now=Date.now(),dirtyAt=state.dirtyAt||now;
      // Backoff is a lower bound; local editing must not bypass a rate/network retry.
      const nextAt=Math.max(state.mode==='retry'?state.nextAt:0,state.lastUploadAt?state.lastUploadAt+UPLOAD_GAP:0,Math.min(now+QUIET,dirtyAt+MAX_WAIT));
      const next={...state,mode:flight?'running':state.mode==='retry'?'retry':'scheduled',sequence:state.sequence+1,dirtyAt,nextAt};
      await save(next);await arm(next);
    });
  }
  async function foreground(){
    // A grant upgrade may resume an already-enabled preference, never enable an OFF switch.
    const paused=await read();
    if(valid(paused.config)&&paused.state.mode==='paused'&&['usageSyncData','usageSyncOriginals','usageSignIn'].includes(paused.state.error)){
      const stamp=generation;
      const check=await serial(async()=>{const latest=await read(),now=Date.now();if(stamp!==generation||!valid(latest.config)||latest.state.mode!=='paused'||JSON.stringify(latest.config)!==JSON.stringify(paused.config)||now<(latest.state.rightsCheckAt||0))return false;await save({...latest.state,rightsCheckAt:now+300000});return true;});
      if(!check)return;
      try{await eligibility(paused.config,paused.includeFiles);}catch{return;}
      await serial(async()=>{const latest=await read();if(stamp!==generation||!valid(latest.config)||latest.state.mode!=='paused'||JSON.stringify(latest.config)!==JSON.stringify(paused.config))return;
        const next={...latest.state,mode:'scheduled',error:null,nextAt:Date.now()+1000};await save(next);await arm(next);
      });
    }
    const ready=await serial(async()=>{
      const {config,state}=await read(),now=Date.now();
      if(!valid(config)||state.mode!=='scheduled'||state.dirtyAt||!state.completedAt||flight||now-Math.max(state.completedAt,state.lastAttemptAt)<FOREGROUND)return false;
      // Only accelerate clean polling; never bypass edit batching, retry or a pause.
      await save({...state,nextAt:now});return true;
    });
    if(ready)await run();
  }
  async function restore(){
    return serial(async()=>{
      const {config,state}=await read();if(!valid(config)){await clear();return;}
      if(state.mode==='paused'){await clear();return;}
      const due=state.nextAt||Date.now()+QUIET;
      // Shorten an old clean polling deadline on upgrade, never dirty/retry work.
      const next={...state,mode:state.mode==='retry'?'retry':'scheduled',nextAt:state.mode==='scheduled'&&!state.dirtyAt?Math.min(due,Date.now()+PERIOD):due};
      await save(next);await arm(next);
    });
  }
  async function run(){
    if(flight)return flight;
    const task=(async()=>{
      const start=await serial(async()=>{
        const data=await read();if(!valid(data.config)||data.state.mode==='paused')return null;
        if(data.state.nextAt>Date.now()){await arm(data.state);return null;}
        const stamp=generation;await save({...data.state,mode:'running',nextAt:0,lastAttemptAt:Date.now()});return {...data,stamp};
      });
      if(!start)return;
      const current=()=>start.stamp===generation;
      let result;
      try{
        await eligibility(start.config,start.includeFiles);
        if(!current())fail('driveCancelled');
        result=await KeepitDriveSync.automatic({...start.config,includeFiles:start.includeFiles,isCurrent:current,validate:async()=>{
          if(!current())fail('driveCancelled');const latest=await read();
          if(!valid(latest.config)||JSON.stringify(latest.config)!==JSON.stringify(start.config)||latest.includeFiles!==start.includeFiles)fail('driveCancelled');
          await eligibility(start.config,start.includeFiles);if(!current())fail('driveCancelled');
        }});
      }catch(error){
        result={ok:false,error:error.authCode||error.code||'driveFailed'};
        try{await globalThis.LHN_ERROR_LOGGER?.append({component:'background',severity:'error',code:'sync.drive',diagnostic:{operation:'run',stage:'access',automatic:true,outcome:result.error}});}catch{}
      }
      await serial(async()=>{
        const {config,state}=await read();if(!current()||!valid(config))return;
        const more=state.sequence!==start.state.sequence,now=Date.now();let next;
        if(result.ok){
          const review=!!(result.conflicts||result.blocked);
          next={...state,mode:review?'paused':'scheduled',error:review?'driveNeedsReview':null,failures:0,completedAt:result.completedAt,waiting:result.waiting||0,lastUploadAt:result.uploaded?now:state.lastUploadAt,dirtyAt:more?now:0,nextAt:review?0:more?Math.max(now+QUIET,(result.uploaded?now:state.lastUploadAt)+UPLOAD_GAP):now+PERIOD};
        }else if(['driveNetwork','driveRate','driveBusy','usageUnavailable'].includes(result.error)){
          const failures=result.error==='driveBusy'?state.failures:Math.min(state.failures+1,10);
          const delay=result.error==='driveBusy'?60000:Math.min(3600000,60000*2**Math.min(failures-1,6));
          next={...state,mode:'retry',error:result.error,failures,nextAt:now+delay};
        }else next={...state,mode:'paused',error:result.error||'driveFailed',nextAt:0,rightsCheckAt:['usageSyncData','usageSyncOriginals','usageSignIn'].includes(result.error)?now+300000:0};
        await save(next);if(next.mode==='paused')await clear();else await arm(next);
      });
    })();
    flight=task;try{return await task;}finally{if(flight===task)flight=null;}
  }
  async function recoverAccess(reconnected=false){
    // Let an old auth-fenced transfer finish before inspecting its final pause.
    if(flight)await flight;
    return serial(async()=>{
      const {config,state,includeFiles}=await read();
      if(!valid(config)||state.mode!=='paused'||!['driveExpired','authExpired','authCancelled',...(reconnected===true?['drivePermission']:[])].includes(state.error))return;
      const stamp=generation;await eligibility(config,includeFiles);if(stamp!==generation)return;
      const next={...state,mode:'scheduled',error:null,failures:0,nextAt:Math.max(Date.now()+QUIET,state.lastUploadAt?state.lastUploadAt+UPLOAD_GAP:0)};
      await save(next);await arm(next);
    });
  }
  async function handle(message,sender){
    if(!['KEEPIT_DRIVE_AUTO_STATUS','KEEPIT_DRIVE_AUTO_SET','KEEPIT_DRIVE_DIRTY','KEEPIT_DRIVE_FOREGROUND'].includes(message?.type))return;
    const page=sender?.url?.split(/[?#]/,1)[0];
    const own=sender?.id===browser.runtime.id&&['pages/dashboard.html','pages/documents.html'].some(path=>page===browser.runtime.getURL(path));
    if(!own||(!['KEEPIT_DRIVE_DIRTY','KEEPIT_DRIVE_FOREGROUND'].includes(message.type)&&page!==browser.runtime.getURL('pages/dashboard.html')))return {ok:false,error:'authForbidden'};
    try{
      if(message.type==='KEEPIT_DRIVE_AUTO_STATUS')return {ok:true,...publicState(await serial(read))};
      if(message.type==='KEEPIT_DRIVE_FOREGROUND'){await foreground();return {ok:true};}
      if(message.type==='KEEPIT_DRIVE_DIRTY'){await dirty();return {ok:true};}
      const result=await setEnabled(message.enabled);
      // Dashboard originals reconfiguration must wait for the fenced old transfer.
      // Wait outside the serial queue so the flight can finish its state cleanup.
      if(message.enabled===false&&message.waitForIdle===true&&flight)await flight;
      return result;
    }catch(error){return {ok:false,error:error.authCode||error.code||'driveFailed'};}
  }
  browser.alarms?.onAlarm.addListener(alarm=>{if([DUE,POLL].includes(alarm.name))void run().catch(()=>{});});
  browser.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return;
    if(changes[CONFIG]||changes.keepitDriveIncludeFiles)generation++;
    if(changes[CONFIG])void restore().catch(()=>{});
    else if(changes.keepitDriveIncludeFiles)void dirty().catch(()=>{});
  });
  browser.runtime.onStartup?.addListener(()=>void restore().catch(()=>{}));
  globalThis.KeepitDriveAuto=Object.freeze({handle,dirty,foreground,restore,run,recoverAccess,applyPlan,stop:()=>setEnabled(false)});
  // Reconstruct missing alarms after every worker load; never start network work here.
  void restore().catch(()=>{});
})();