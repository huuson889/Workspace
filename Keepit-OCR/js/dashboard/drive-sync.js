// Real Drive controls and post-login automatic-sync setup on the existing Settings card.
(() => {
  'use strict';
  function create(hooks){
    const $=id=>document.getElementById(id),modal=$('settingsDriveDemoDialog');
    const t=(key,vars={})=>LHN_LANGUAGES.t(key,vars,document.documentElement.lang);
    let connected=false,email='',busy=false,includeFiles=false,filesTouched=false,status='driveReady',vars={},finishConsent=null,revision=0,progress=null,progressRequest=null,progressSequence=0,auto={enabled:false,mode:'off'},autoBusy=false,autoRequested=null,manualAt=0,autoNoticeAt=0,autoRevision=0;
    let loginRevision=0,loginCurrent=null,policyRevision=0,policy={active:true,syncData:false,syncOriginals:false};
    const idleWaiters=[];
    const idle=()=>busy||autoBusy?new Promise(resolve=>idleWaiters.push(resolve)):Promise.resolve();
    const settled=()=>{if(!busy&&!autoBusy)for(const resolve of idleWaiters.splice(0))resolve();};
    function cancelLoginDefaults(){loginRevision++;if(loginCurrent)autoRequested=null;}
    const text=(id,value)=>{const el=$(id);el.removeAttribute('data-i18n');el.textContent=value;};
    const toneFor=key=>['driveDone','driveAutoDone'].includes(key)?'ok':['driveNeedsReview','driveWaitingOriginals','driveConsent','driveBusy','driveRate'].includes(key)?'warn':['driveReady','driveConnectedHelp','driveCancelled','scope-signed-out'].includes(key)?'neutral':'error';
    function visibleStatus(){
      const local={key:status,values:vars,tone:toneFor(status)},completed=Number(auto.completedAt)||0;
      if(policy.active&&!policy.syncData)return {key:'usageSyncData',tone:'neutral'};
      if(policy.active&&!policy.syncOriginals&&['usageSyncOriginals'].includes(status))return {key:'driveConnectedHelp',tone:'neutral'};
      if(busy||progress||autoBusy)return {key:'driveWorking',tone:'busy'};
      if(auto.enabled&&auto.mode==='running')return {key:'driveAutoRunning',tone:'busy'};
      if(auto.enabled&&['retry','paused'].includes(auto.mode)&&autoNoticeAt>=manualAt&&!(auto.error==='usageSyncOriginals'&&policy.active&&!policy.syncOriginals)){
        if(auto.mode==='retry')return {key:'driveAutoRetryStatus',tone:'warn'};
        const key=auto.error==='driveNeedsReview'?'driveAutoReview':LHN_LANGUAGES.MESSAGES.en[auto.error]?auto.error:'driveFailed';
        return {key:'driveAutoPausedStatus',values:{reason:t(key,{code:auto.error||''})},tone:toneFor(auto.error)==='neutral'?'warn':toneFor(auto.error)};
      }
      if(!connected)return ['ok','warn'].includes(local.tone)?{key:'driveReady',tone:'neutral'}:local;
      if(auto.enabled&&auto.mode==='scheduled'&&auto.dirtyAt&&autoNoticeAt>=manualAt)return {key:'driveAutoPending',tone:'warn'};
      if(completed>0&&completed>=manualAt){
        return {key:auto.waiting?'driveAutoWaiting':'driveAutoDone',values:{waiting:auto.waiting||0,date:new Date(completed).toLocaleString(document.documentElement.lang)},tone:auto.waiting?'warn':'ok'};
      }
      if(auto.enabled&&!completed&&!manualAt)return {key:'driveAutoPending',tone:'warn'};
      return local;
    }
    function render(){
      text('settingsDriveAccountName',connected?email:t('settingsDriveDisconnected'));
      text('settingsDriveAccountHelp',t(connected?'driveConnectedHelp':'driveConnectHelp'));
      const label=$('settingsDriveSync').querySelector('span');label.removeAttribute('data-i18n');label.textContent=t(busy?'driveWorking':connected?'driveSyncNow':'driveConnect');
      $('settingsDriveSync').disabled=busy||autoBusy||(policy.active&&!policy.syncData);$('settingsDriveDisconnect').hidden=!connected;$('settingsDriveDisconnect').disabled=busy||autoBusy;
      $('settingsDriveAuto').disabled=busy||autoBusy||(!connected&&!auto.enabled)||(policy.active&&!policy.syncData);$('settingsDriveAuto').checked=(!policy.active||policy.syncData)&&(autoRequested===null?auto.enabled===true:autoRequested);
      const autoHelp=auto.mode==='paused'?t('driveAutoPaused',{reason:t(auto.error==='driveNeedsReview'?'driveAutoReview':LHN_LANGUAGES.MESSAGES.en[auto.error]?auto.error:'driveFailed',{code:auto.error||''})}):t(auto.mode==='running'?'driveAutoRunning':auto.mode==='retry'?'driveAutoRetry':auto.enabled?'driveAutoEnabled':'driveAutoHelp');
      const autoHelpNode=document.querySelector('[data-i18n="driveAutoHelp"], #settingsDriveAutoHelp');
      if(autoHelpNode){autoHelpNode.id='settingsDriveAutoHelp';autoHelpNode.removeAttribute('data-i18n');autoHelpNode.textContent=autoHelp;}
      $('settingsDriveFiles').disabled=busy||autoBusy||(policy.active&&(!policy.syncData||!policy.syncOriginals));$('settingsDriveFiles').checked=(!policy.active||(policy.syncData&&policy.syncOriginals))&&includeFiles;
      for(const id of ['settingsDriveAuto','settingsDriveFiles'])$(id).closest('.settings-preference-row').classList.toggle('is-disabled',$(id).disabled);
      const track=$('settingsDriveProgress'),fill=$('settingsDriveProgressFill');
      track.hidden=!progress;track.classList.toggle('is-indeterminate',!!progress&&!progress.total);
      if(progress){
        const phase=t('drivePhase_'+progress.phase),label=progress.total?t('drivePacketCount',{phase,count:progress.completed,total:progress.total}):phase;
        track.setAttribute('aria-label',t('driveTransferProgress'));track.setAttribute('aria-valuetext',label);
        if(progress.total){track.setAttribute('aria-valuenow',String(progress.completed));track.setAttribute('aria-valuemax',String(progress.total));fill.style.width=(100*progress.completed/progress.total)+'%';}
        else{track.removeAttribute('aria-valuenow');track.removeAttribute('aria-valuemax');fill.style.width='';}
      }else{track.removeAttribute('aria-valuenow');fill.style.width='0%';}
      $('settingsFlowConflict').hidden=true;$('settingsFlowReview').hidden=true;
      const view=visibleStatus(),dot=$('settingsDriveDot');
      dot.className='settings-drive-dot'+(view.tone==='neutral'?'':' '+view.tone);
      dot.dataset.state=view.tone;
      dot.style.setProperty('--kp-drive-status-color',LHN_THEME.TOKENS[`drive-${view.tone==='busy'?'warn':view.tone}-${document.documentElement.classList.contains('dark')?'d':'l'}`]);
      const phase=progress?t('drivePhase_'+progress.phase):'';
      text('settingsDriveStatus',progress?(progress.total?t('drivePacketCount',{phase,count:progress.completed,total:progress.total}):phase):t(view.key,view.values||{}));
    }
    async function send(type,extra={}){
      const tracked=['KEEPIT_DRIVE_PREPARE','KEEPIT_DRIVE_RUN'].includes(type),requestId=tracked?crypto.randomUUID():null;
      if(tracked){progressRequest=requestId;progressSequence=0;progress={phase:'checking',completed:0,total:0};render();}
      try{
        const result=await LHN_MESSAGING.sendMessage({type,...extra,...(tracked?{requestId}:{})});
        if(!result?.ok)throw Object.assign(new Error('driveFailed'),{code:result?.error||'driveFailed'});return result;
      }finally{if(tracked&&progressRequest===requestId){progressRequest=null;progress=null;render();}}
    }
    function error(error){
      const code=error.code||'driveFailed',key=LHN_LANGUAGES.MESSAGES.en[code]?code:'driveFailed';
      status=key;vars={code};manualAt=Date.now();
      if(['driveExpired','driveAccount','drivePermission','scope-signed-out','authExpired','authBanned','authDeleted','authPendingDeletion'].includes(code)){connected=false;email='';}
      render();
    }
    function updatePolicy(rights){
      ++policyRevision;
      const valid=rights?.ok&&typeof rights.active==='boolean'&&(!rights.active||(typeof rights.accountId==='string'&&!!rights.accountId&&rights.accountId===hooks.profile?.()?.id&&typeof rights.syncData==='boolean'&&typeof rights.syncOriginals==='boolean'));
      policy=valid?rights:{active:true,syncData:false,syncOriginals:false};
      if(valid&&policy.active){
        if(!policy.syncData||!policy.syncOriginals){filesTouched=true;includeFiles=false;}
        if(!policy.syncData){auto={...auto,enabled:false};autoRequested=null;}
      }
      render();
    }
    async function refresh(){
      if(busy||autoBusy)return;
      const stamp=++revision,policyStamp=policyRevision;
      try{
        const rights=await send('KEEPIT_POLICY_STATUS');if(stamp!==revision)return;if(policyStamp===policyRevision)updatePolicy(rights);
        const result=await send('KEEPIT_AUTH_DRIVE_STATUS');if(stamp!==revision)return;
        connected=!!result.connected;email=result.email||'';
        const autoStamp=autoRevision,automatic=await send('KEEPIT_DRIVE_AUTO_STATUS');if(stamp!==revision)return;if(autoStamp===autoRevision)auto={enabled:false,mode:'off',...automatic};
        if(connected&&['driveReady','scope-signed-out'].includes(status)){status='driveConnectedHelp';vars={};}
        if(!connected&&!busy){status=Object.hasOwn(LHN_LANGUAGES.MESSAGES.en,result.reason)?result.reason:'driveReady';vars={};}
        render();
      }catch(e){if(stamp===revision&&!busy){if(policyStamp===policyRevision)updatePolicy(null);error(e);}}
    }
    function consent(title,paragraphs,accept){
      if(finishConsent)finishConsent(false);
      return new Promise(resolve=>{
        const body=$('settingsDriveDemoBody');body.replaceChildren();text('settingsDriveDemoTitle',t(title));
        for(const content of paragraphs){const p=document.createElement('p');p.className='settings-flow-explainer';p.textContent=content;body.append(p);}
        const actions=document.createElement('div');actions.className='settings-drive-demo-actions';
        const no=document.createElement('button'),yes=document.createElement('button');
        for(const button of [no,yes])button.type='button';
        no.textContent=t('settingsDriveDemoCancel');yes.textContent=t(accept);yes.className='preferred';actions.append(no,yes);body.append(actions);
        const root=document.documentElement,old=root.style.overflow;root.style.overflow='hidden';const focus=document.activeElement;
        const cancel=event=>{event?.preventDefault();finish(false);};
        // Ignore a queued close from an earlier consent after this dialog reopens.
        const closed=event=>{if(!modal.open)cancel(event);};
        const finish=value=>{
          if(finishConsent!==finish)return;finishConsent=null;
          modal.removeEventListener('cancel',cancel);modal.removeEventListener('close',closed);modal.close();root.style.overflow=old;focus?.focus({preventScroll:true});resolve(value);
        };
        finishConsent=finish;no.onclick=cancel;yes.onclick=()=>finish(true);$('settingsDriveDemoClose').onclick=cancel;
        modal.addEventListener('cancel',cancel);modal.addEventListener('close',closed);modal.showModal();no.focus();
      });
    }
    async function execute(current=()=>true){
      if(busy||!current())return;
      if(!hooks.profile?.()){hooks.openAuth?.();return;}
      revision++;busy=true;render();
      try{
        if(!connected){
          if(!await consent('driveConnect',[t('drivePermissionHelp')],'driveConnect'))return;
          status='driveWorking';render();const result=await send('KEEPIT_AUTH_DRIVE_CONNECT');connected=result.connected;email=result.email||'';status='driveConnectedHelp';vars={};
          // Connecting grants permission only. A separate click/consent starts the first merge.
          return;
        }
        status='drivePreparing';vars={};render();
        const plan=await send('KEEPIT_DRIVE_PREPARE',{includeFiles:includeFiles&&(!policy.active||policy.syncOriginals)});
        if(!current())return;
        // Sync now / enabling automatic sync is the user's approval of this setup.
        // Keep PREPARE/RUN nonce, identity and dataset checks; do not ask again.
        status='driveWorking';render();const result=await send('KEEPIT_DRIVE_RUN',{nonce:plan.nonce,confirmed:plan.requiresConsent!==false});
        if(!current())return;
        status=result.conflicts||result.blocked?'driveNeedsReview':result.waiting?'driveWaitingOriginals':'driveDone';
        vars={count:result.conflicts,blocked:result.blocked,waiting:result.waiting||0,date:new Date(result.completedAt).toLocaleString(document.documentElement.lang)};manualAt=result.completedAt;
        return result;
      }catch(e){if(current())error(e);}
      finally{busy=false;render();settled();}
    }
    $('settingsDriveSync').onclick=()=>void execute();
    $('settingsDriveDisconnect').onclick=async()=>{
      if(busy)return;revision++;busy=true;render();
      try{if(await consent('settingsDriveDemoDisconnect',[t('driveDisconnectHelp')],'settingsDriveDemoDisconnect')){await send('KEEPIT_AUTH_DRIVE_DISCONNECT');connected=false;email='';status='driveReady';vars={};}}
      catch(e){error(e);}finally{busy=false;render();settled();}
    };
    async function setAutomatic(enabled,waitForIdle=false){
      try{auto=await send('KEEPIT_DRIVE_AUTO_SET',{enabled,...(waitForIdle?{waitForIdle:true}:{})});}
      catch(e){
        if(!enabled||e.code!=='driveConsent')throw e;
        // A fresh install or new originals preference needs the user-requested setup.
        const initial=await execute();
        if(!initial||initial.conflicts||initial.blocked)return;
        auto=await send('KEEPIT_DRIVE_AUTO_SET',{enabled:true});
      }
      autoRevision++;
    }
    async function afterLogin(profileId){
      let rights;try{rights=await send('KEEPIT_POLICY_STATUS');if(typeof rights.active!=='boolean')throw {code:'usageUnavailable'};}catch(e){error(e);return;}policy=rights;if(rights.active&&!rights.syncData){render();return;}
      const ticket=++loginRevision,current=()=>ticket===loginRevision&&hooks.profile?.()?.id===profileId;
      await idle();if(!current())return;
      const previous=includeFiles;let saved=false;
      loginCurrent=current;revision++;filesTouched=true;includeFiles=rights.syncOriginals===true;autoRequested=true;autoBusy=true;render();
      try{
        // Same stop/drain -> originals preference -> initial transfer -> enable path
        // as the existing controls. Only explicit verified sign-in requests this.
        await setAutomatic(false,true);if(!current())return;
        await browser.storage.local.set({keepitDriveIncludeFiles:includeFiles});saved=true;if(!current())return;
        const access=await send('KEEPIT_AUTH_DRIVE_STATUS');if(!current())return;
        if(!access.connected)throw Object.assign(new Error('driveExpired'),{code:access.reason||'driveExpired'});
        connected=true;email=access.email||'';
        const initial=await execute(current);if(!current()||!initial||initial.conflicts||initial.blocked)return;
        await setAutomatic(true);
      }catch(e){if(current()){if(!saved)includeFiles=previous&&(!policy.active||(policy.syncData&&policy.syncOriginals));error(e);}}
      finally{
        if(loginCurrent===current)loginCurrent=null;
        autoRequested=null;autoBusy=false;render();settled();void refresh();
      }
    }
    $('settingsDriveAuto').onchange=async()=>{
      if(autoBusy||busy||$('settingsDriveAuto').disabled){render();return;}revision++;const enabled=$('settingsDriveAuto').checked;autoRequested=enabled;autoBusy=true;render();
      try{await setAutomatic(enabled);}
      catch(e){error(e);hooks.toast?.(t(e.code||'driveFailed',{code:e.code||''}));}
      finally{autoRequested=null;autoBusy=false;render();settled();}
    };
    browser.storage.onChanged.addListener((changes,area)=>{
      if(area!=='local')return;
      if(changes.keepitDriveIncludeFiles&&!autoBusy){filesTouched=true;includeFiles=changes.keepitDriveIncludeFiles.newValue===true;render();}
      if(changes.keepitDriveAutoStateV1||changes.keepitDriveAutoV1){
        if(changes.keepitDriveAutoStateV1)auto={...auto,...changes.keepitDriveAutoStateV1.newValue};
        if(changes.keepitDriveAutoV1)auto={...auto,enabled:changes.keepitDriveAutoV1.newValue?.enabled===true};
        autoRevision++;
        if(['running','retry','paused'].includes(auto.mode)||auto.dirtyAt)autoNoticeAt=Date.now();
        render();
      }
    });
    $('settingsDriveFiles').onchange=async()=>{
      if(autoBusy||busy||$('settingsDriveFiles').disabled){render();return;}
      const previous=includeFiles,resume=auto.enabled===true;let saved=false;
      filesTouched=true;includeFiles=$('settingsDriveFiles').checked;revision++;autoBusy=true;autoRequested=resume?true:null;render();
      try{
        if(includeFiles){const rights=await send('KEEPIT_POLICY_STATUS');policy=rights;if(rights.active&&!rights.syncOriginals)throw {code:'usageSyncOriginals'};}
        // Fence old scheduled/in-flight work before changing its originals preference.
        if(resume)await setAutomatic(false,true);
        await browser.storage.local.set({keepitDriveIncludeFiles:includeFiles});saved=true;
        if(resume)await setAutomatic(true);
      }catch(e){if(!saved)includeFiles=previous&&(!policy.active||(policy.syncData&&policy.syncOriginals));error(e);}
      finally{autoRequested=null;autoBusy=false;render();settled();}
    };
    LHN_MESSAGING.onMessage.addListener((message,sender)=>{
      if(message?.type==='KEEPIT_DRIVE_PROGRESS'){
        if(sender?.id!==browser.runtime.id||!progressRequest||message.requestId!==progressRequest||!Number.isSafeInteger(message.sequence)||message.sequence<=progressSequence||!['checking','downloading','merging','preparing','uploading'].includes(message.phase)||!Number.isSafeInteger(message.completed)||!Number.isSafeInteger(message.total)||message.completed<0||message.total<0||message.completed>message.total)return;
        progressSequence=message.sequence;progress={phase:message.phase,completed:message.completed,total:message.total};render();return;
      }
      if(message?.type==='KEEPIT_AUTH_CHANGED'){if(loginCurrent?.())return;progressRequest=null;progress=null;revision++;finishConsent?.(false);connected=false;email='';status='driveReady';vars={};manualAt=Date.now();auto={enabled:false,mode:'off'};autoRequested=null;autoRevision++;void refresh();}
    });
    addEventListener('pagehide',()=>{cancelLoginDefaults();finishConsent?.(false);});
    void browser.storage.local.get('keepitDriveIncludeFiles').then(value=>{if(!filesTouched)includeFiles=value.keepitDriveIncludeFiles===true;render();}).catch(()=>{});
    render();void refresh();
    return {updatePolicy,sync(){render();void refresh();},runFromMenu:execute,afterLogin,cancelLoginDefaults};
  }
  globalThis.KeepitDriveControls=Object.freeze({create});
})();
