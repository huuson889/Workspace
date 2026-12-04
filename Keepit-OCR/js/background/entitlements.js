// Server-authoritative policy. No local counters and no cached allowance while offline.
(() => {
 function create({browser,auth=()=>globalThis.LHN_AUTH,account=()=>globalThis.KeepitAccount,now=()=>Date.now(),signIn=()=>{}}){
  const tickets=new Map(),onlineIds=new Map();
  const fail=code=>{throw Object.assign(new Error(code),{code});};
  const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
  const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
  let policyCache=null,policyFlight=null;
  // Not signed in: half of the Free plan (policy.guest_quotas from the server), counted on this device per UTC day/month.
  // Out of allowance (or no guest allowance published) -> the Login popup opens and the work stops.
  const GUEST_KEY='keepitGuestUsage',GUEST_QUOTAS={pdf:['pdf_day'],ocr:['ocr_pages_day'],translate:['translate_day','translate_month'],tts:['tts_day','tts_month'],dictation:['lessons_day'],shadowing:['lessons_day'],ai:['ai_minutes_day','ai_minutes_month']};
  let guestQueue=Promise.resolve();
  function guestLimit(){try{signIn();}catch{}fail('usageGuestLimit');}
  function guestUse(p,action,amount,resource=''){
   const task=guestQueue.then(async()=>{
    const q=p.guest_quotas&&typeof p.guest_quotas==='object'?p.guest_quotas:null,keys=GUEST_QUOTAS[action];if(!q||!keys)guestLimit();
    const day=new Date(now()).toISOString().slice(0,10),month=day.slice(0,7),saved=(await browser.storage.local.get(GUEST_KEY))[GUEST_KEY]||{};
    const u={day,month,d:saved.day===day&&saved.d&&typeof saved.d==='object'?saved.d:{},m:saved.month===month&&saved.m&&typeof saved.m==='object'?saved.m:{},lessons:saved.day===day&&Array.isArray(saved.lessons)?saved.lessons:[]};
    let units=amount;
    if(action==='dictation'||action==='shadowing'){
     const max=q.lesson_max_minutes;if(max!==null&&(!Number.isFinite(max)||amount>max*60))guestLimit();
     const id=await hash(JSON.stringify([action,String(resource||'').slice(0,2000)]));if(u.lessons.includes(id))return; // same lesson again today
     u.lessons=[...u.lessons,id].slice(-200);units=1;
    }
    for(const k of keys){const cap=q[k],used=(k.endsWith('_month')?u.m:u.d)[k]||0;if(cap===null)continue;if(!Number.isFinite(cap)||used+units>cap)guestLimit();}
    for(const k of keys){const box=k.endsWith('_month')?u.m:u.d;box[k]=(box[k]||0)+units;}
    await browser.storage.local.set({[GUEST_KEY]:u});
   });
   guestQueue=task.catch(()=>{});return task;
  }
  async function policy(force=false){
   if(!force&&policyCache&&now()>=policyCache.at&&now()<policyCache.until)return {...policyCache.data};
   if(policyFlight)return policyFlight;
   const task=(async()=>{const r=await auth().quotaRequest('policy');if(!r.data||![0,1].includes(r.data.version)||typeof r.data.active!=='boolean')fail('usageUnavailable');policyCache={data:r.data,at:now(),until:now()+300000};return {...r.data};})();
   policyFlight=task;try{return await task;}catch(error){policyCache=null;throw error;}finally{if(policyFlight===task)policyFlight=null;}
  }
  // Active quota work still reaches its trusted RPC/proxy every time. Never use a
  // cached disabled rollout as permission to bypass admission after activation.
  async function operationPolicy(){const p=await policy();return p.active?p:policy(true);}
  async function rights(fresh=false,forcePolicy=false){const p=fresh?await operationPolicy():await policy(forcePolicy);if(!p.active)return {active:false,syncData:true,syncOriginals:true};const s=await account().status(fresh);if(s.state!=='ready')fail(s.state==='guest'?'usageSignIn':'usageUnavailable');return {active:true,accountId:s.accountId,syncData:s.entitlement.syncData,syncOriginals:s.entitlement.syncOriginals};}
  async function sync(includeFiles){const r=await rights(true);if(!r.syncData)fail('usageSyncData');if(includeFiles&&!r.syncOriginals)fail('usageSyncOriginals');return r;}
  const owner=s=>[s?.url?.split(/[?#]/)[0],s?.tab?.id??null,s?.frameId??null,s?.documentId??null].join('|');
  function allowed(sender,action){if(sender?.id!==browser.runtime.id)return false;const url=String(sender?.url||'').split(/[?#]/)[0];if(['ocr','pdf'].includes(action)&&url===browser.runtime.getURL('pages/documents.html'))return true;if(['dictation','shadowing','pdf'].includes(action)){try{const u=new URL(url);return ['https:','http:'].includes(u.protocol)&&Number.isInteger(sender.tab?.id);}catch{}}return false;}
  async function reserve(message,sender){
   if(!allowed(sender,message.action)||!Number.isSafeInteger(message.amount)||message.amount<1||message.amount>1000000||!uuid(message.requestId))fail('usageInvalid');
   const p=await operationPolicy();if(!p.active)return {ok:true,active:false,requestId:null};
   const who=await auth().accountIdentity();if(!who){await guestUse(p,message.action,message.amount,message.resource);return {ok:true,active:false,requestId:null};}
   const key=message.requestId,existing=tickets.get(key);
   if(existing&&(existing.owner!==owner(sender)||existing.identity.sessionEpoch!==who.sessionEpoch))fail('usageInvalid');
   const fingerprint=await hash(JSON.stringify([message.action,message.amount,String(message.resource||'').slice(0,2000)]));
   const result=await auth().quotaRequest('reserve',{p_request:key,p_action:message.action,p_amount:message.amount,p_fingerprint:fingerprint});
   if(!auth().isIdentityCurrent(who)||!auth().isIdentityCurrent(result.identity))fail('authCancelled');
   if(['dictation','shadowing'].includes(message.action)&&result.data?.state==='committed'&&result.data.existing===true)return {ok:true,active:true,prepaid:true,requestId:result.data.request_id};
   if(result.data?.state!=='held'||!Number.isFinite(Date.parse(result.data.expires_at)))fail('usageExpired');
   for(const [id,t]of tickets)if(t.expires<=Date.now())tickets.delete(id);
   tickets.set(key,{owner:owner(sender),identity:result.identity,expires:Date.parse(result.data.expires_at)});
   return {ok:true,active:true,requestId:key};
  }
  async function settle(message,sender){
   const t=tickets.get(message.requestId);if(!t||t.owner!==owner(sender)||!auth().isIdentityCurrent(t.identity)||t.expires<=Date.now())fail('usageExpired');
   const result=await auth().quotaRequest('settle',{p_request:message.requestId,p_commit:message.type==='KEEPIT_QUOTA_COMMIT'});
   if(!auth().isIdentityCurrent(t.identity))fail('authCancelled');
   if(result.data?.state!==(message.type==='KEEPIT_QUOTA_COMMIT'?'committed':'cancelled'))fail('usageExpired');
   tickets.delete(message.requestId);return {ok:true};
  }
  const ONLINE_STOPS=new Set(['usageQuotaDaily','usageMonthlyLimit','usageGiftLimit','usageRateLimit','authBanned','authDeleted','authPendingDeletion']);
  async function online(action,text,language){
    const p=await operationPolicy();if(!p.active)return null;
    const who=await auth().accountIdentity();if(!who){await guestUse(p,action,Array.from(String(text||'')).length);return null;}
    const key=await hash(JSON.stringify([who.accountId,action,text,language]));
    let ticket=onlineIds.get(key);if(!ticket||ticket.until<=Date.now()){ticket={id:crypto.randomUUID(),until:Date.now()+23*60*60*1000};onlineIds.set(key,ticket);}
    if(onlineIds.size>512)onlineIds.delete(onlineIds.keys().next().value);
    try{const result=await auth().quotaRequest('online',{requestId:ticket.id,action,text,language});if(!auth().isIdentityCurrent(who))fail('authCancelled');
      if(action==='translate'?typeof result.data?.translated!=='string':typeof result.data?.audioBase64!=='string')fail('usageUnavailable');return result.data;
    }catch(error){if(error.authCode==='usageExpired')onlineIds.delete(key);
      // Only a real quota stop blocks; proxy/network/session trouble falls back to the direct translate/TTS path.
      if(ONLINE_STOPS.has(error.code||error.authCode))throw error;console.warn('Keepit online proxy failed; using direct path',error?.code||error?.authCode||error);return null;}
  }
  // Nói/Chép: the plan's longest lesson in minutes (null = no limit / quotas off) so the overlay charges only the part studied.
  async function lessonLimit(){
   const p=await policy();if(!p.active)return null;
   if(!await auth().accountIdentity()){const m=p.guest_quotas?.lesson_max_minutes;return m===null||Number.isFinite(m)?m:5;}
   const s=await account().status();const m=s?.entitlement?.quotas?.lesson_max_minutes;return m===null||Number.isFinite(m)?m:5;
  }
  async function handle(message,sender){try{
   if(message.type==='KEEPIT_QUOTA_RESERVE')return await reserve(message,sender);
   if(message.type==='KEEPIT_LESSON_LIMIT'){if(sender?.id!==browser.runtime.id)fail('authForbidden');return {ok:true,minutes:await lessonLimit()};}
   if(['KEEPIT_QUOTA_COMMIT','KEEPIT_QUOTA_CANCEL'].includes(message.type))return await settle(message,sender);
   const page=String(sender?.url||'').split(/[?#]/)[0];if(sender?.id!==browser.runtime.id||!['pages/dashboard.html','pages/home.html'].some(p=>page===browser.runtime.getURL(p)))fail('authForbidden');
   if(message.type==='KEEPIT_POLICY_STATUS')return {ok:true,...await rights(false,message.force===true)};
   if(message.type==='KEEPIT_USAGE_STATUS')return {ok:true,...(await auth().quotaRequest('usage')).data};
   return {ok:false,error:'usageInvalid'};
  }catch(error){return {ok:false,error:error.code||error.authCode||'usageUnavailable'};}}
  return Object.freeze({policy,operationPolicy,rights,sync,online,handle});
 }
 globalThis.LHN_ENTITLEMENTS=Object.freeze({create});
})();
