// Shared account display cache. Execution quotas and fresh sync authorization live in entitlements.js.
(() => {
  const QUOTAS = ['pdf_day','ocr_pages_day','translate_day','translate_month','tts_day','tts_month','lessons_day','lesson_max_minutes','ai_minutes_day','ai_minutes_month'];
  const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  function create({browser, auth = () => globalThis.LHN_AUTH, now = () => Date.now()}) {
    let cached = null, flight = null, failed = null;
    const DISPLAY_TTL=300000,RETRY_TTL=60000;
    const claims = new Map();
    const empty = (state,error=null) => ({state,planId:state==='guest'?'free':'unknown',accountId:null,entitlement:null,pendingGifts:[],giftBlock:null,error,quotaEnforced:false,trialActive:false,dailyLimit:null,usage:{translate:0,googleTts:0},keyActive:false});
    function parse(data) {
      const e=data?.entitlement, server=Date.parse(data?.server_time);
      if (!Number.isFinite(server) || !['Free','Pro','Ultra'].includes(e?.plan) || !['default','manual','paid','trial','gift'].includes(e.source) || typeof e.sync_data!=='boolean' || typeof e.sync_originals!=='boolean' || (e.sync_originals&&!e.sync_data)) throw Error('invalid');
      if (!e.quotas || QUOTAS.some(k=>!Object.hasOwn(e.quotas,k)||(e.quotas[k]!==null&&(!Number.isSafeInteger(e.quotas[k])||e.quotas[k]<0)))) throw Error('invalid');
      if(e.starts_at!==null&&(!Number.isFinite(Date.parse(e.starts_at))||Date.parse(e.starts_at)>server))throw Error('invalid');
      if (e.ends_at!==null&&(!Number.isFinite(Date.parse(e.ends_at))||Date.parse(e.ends_at)<=server)) throw Error('invalid');
      if (!Array.isArray(data.pending_gifts)||data.pending_gifts.length>1000) throw Error('invalid');
      const gifts=data.pending_gifts.map(g=>{if(!uuid(g.id)||typeof g.name!=='string'||g.name.length>200||![2,3].includes(g.days)||!Number.isFinite(Date.parse(g.claim_by)))throw Error('invalid');return {id:g.id,name:g.name,days:g.days,claimBy:g.claim_by};}).filter(g=>Date.parse(g.claimBy)>server);
      const blocks={email_unverified:'accountVerifiedRequired',ultra_unlimited:'accountGiftUnlimited',claimed_within_90_days:'accountGiftCooldown'};
      if(data.gift_block!=null&&!Object.hasOwn(blocks,data.gift_block))throw Error('invalid');
      return {server,giftBlock:blocks[data.gift_block]||null,entitlement:{plan:e.plan,source:e.source,startsAt:e.starts_at,endsAt:e.ends_at,syncData:e.sync_data,syncOriginals:e.sync_originals,quotas:Object.fromEntries(QUOTAS.map(k=>[k,e.quotas[k]]))},gifts};
    }
    function view(value) {
      const elapsed=Math.max(0,now()-value.fetched),server=value.server+elapsed;
      const refreshAfterMs=Math.max(0,Math.min(DISPLAY_TTL-elapsed,value.entitlement.endsAt?Date.parse(value.entitlement.endsAt)-server:DISPLAY_TTL));
      return {...empty('ready'),accountId:value.identity.accountId,planId:value.entitlement.plan.toLowerCase(),entitlement:structuredClone(value.entitlement),pendingGifts:value.gifts.filter(g=>Date.parse(g.claimBy)>server).map(g=>({...g})),giftBlock:value.giftBlock,refreshAfterMs,fetchedAt:value.fetched,serverTime:new Date(server).toISOString(),trialActive:value.entitlement.source==='trial'};
    }
    function valid(value,who) {return value&&auth().isIdentityCurrent(value.identity)&&value.identity.accountId===who.accountId&&value.identity.sessionEpoch===who.sessionEpoch;}
    async function status(force=false) {
      const api=auth();
      let who;
      try {who=await (api.accountIdentity?api.accountIdentity():api.localIdentity());}catch {return empty('unavailable','accountUnavailable');}
      if (!who){cached=null;failed=null;return empty('guest');}
      if (cached&&!valid(cached,who)) cached=null;
      if (!force&&valid(cached,who)&&now()-cached.fetched>=0&&now()-cached.fetched<DISPLAY_TTL&&(!cached.entitlement.endsAt||Date.parse(cached.entitlement.endsAt)>cached.server+now()-cached.fetched))return view(cached);
      if(!force&&valid(failed,who)&&now()>=failed.at&&now()<failed.until)return {...empty('unavailable','accountUnavailable'),accountId:who.accountId,refreshAfterMs:failed.until-now()};
      if (flight&&valid(flight,who))return flight.promise;
      const holder={identity:who,promise:null};
      holder.promise=(async()=>{
        try {
          const result=await api.accountRequest('account');
          if (!api.isIdentityCurrent(who)||!api.isIdentityCurrent(result.identity)||result.identity.accountId!==who.accountId) return empty('unavailable','authCancelled');
          const parsed=parse(result.data),value={...parsed,identity:result.identity,fetched:now()};
          await globalThis.KeepitDriveAuto?.applyPlan?.({accountId:who.accountId,syncData:value.entitlement.syncData,syncOriginals:value.entitlement.syncOriginals},()=>api.isIdentityCurrent(who));
          if(!api.isIdentityCurrent(who))return empty('unavailable','authCancelled');
          const changed=!valid(cached,who)||JSON.stringify(cached.entitlement)!==JSON.stringify(value.entitlement);
          cached=value;failed=null;
          // Local extension notification, not a server subscription. Do not await:
          // listeners read this cache and may already be awaiting the current flight.
          if(changed)try{Promise.resolve(browser.runtime.sendMessage?.({type:'KEEPIT_PLAN_CHANGED',accountId:who.accountId})).catch(()=>{});}catch{}
          return view(value);
        } catch {if(api.isIdentityCurrent(who)){cached=null;failed={identity:who,at:now(),until:now()+RETRY_TTL};}return {...empty('unavailable','accountUnavailable'),accountId:api.isIdentityCurrent(who)?who.accountId:null,refreshAfterMs:RETRY_TTL};}
        finally {if(flight===holder)flight=null;}
      })();
      flight=holder;return holder.promise;
    }
    async function claim(offer) {
      if (!uuid(offer))return {ok:false,error:'accountGiftUnavailable'};
      const api=auth();let who;try{who=await (api.accountIdentity?api.accountIdentity():api.localIdentity());}catch{return {ok:false,error:'accountUnavailable'};}
      if(!who)return {ok:false,error:'accountSignIn'};
      const key=who.sessionEpoch+':'+offer;
      if(claims.has(key))return claims.get(key);
      const promise=(async()=>{try{
        const result=await api.accountRequest('claim',offer);
        if(!api.isIdentityCurrent(who)||!api.isIdentityCurrent(result.identity)||result.identity.accountId!==who.accountId)return {ok:false,error:'authCancelled'};
        cached=null;
        const current=await status(true);
        if(!api.isIdentityCurrent(who))return {ok:false,error:'authCancelled'};
        return {ok:true,status:current,queued:Date.parse(result.data?.starts_at)>Date.parse(current.serverTime||'')};
      }catch(error){return {ok:false,error:['accountGiftUnavailable','accountGiftCooldown','accountVerifiedRequired','accountGiftUnlimited','accountSignIn','authCancelled','authBanned','authDeleted','authPendingDeletion'].includes(error.authCode)?error.authCode:'accountUnavailable'};}
      finally{claims.delete(key);}})();claims.set(key,promise);return promise;
    }
    async function handle(message,sender) {
      const page=String(sender?.url||'').split(/[?#]/)[0],dashboard=page===browser.runtime.getURL('pages/dashboard.html'),home=page===browser.runtime.getURL('pages/home.html');
      if(sender?.id!==browser.runtime.id||(!dashboard&&!home)||(message.type==='ACCOUNT_CLAIM_GIFT'&&!dashboard))return {ok:false,error:'authForbidden'};
      if(message.type==='ACCOUNT_CLAIM_GIFT')return claim(message.offer);
      return status(message.type==='ACCOUNT_REFRESH');
    }
    // Preserve existing tool behavior while server reservation/commit is not yet deployed.
    const consume=async service=>({allowed:['translate','googleTts'].includes(service),quotaEnforced:false});
    return Object.freeze({initialize:async()=>empty('guest'),status,handle,consume,activate:async()=>({activated:false,reason:'not-supported'})});
  }
  globalThis.LHN_USAGE_LIMITS=Object.freeze({create});
})();
