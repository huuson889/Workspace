(() => {
  const runtime = globalThis.browser?.runtime;
  if (!runtime?.sendMessage || !runtime?.onMessage) return;

  function sendMessage(message, options) {
    return runtime.sendMessage(message, options);
  }

  const error=code=>{let label=code;try{label=globalThis.LHN_LANGUAGES?.t(code,{},document.documentElement.lang)||code;}catch{}return Object.assign(new Error(label),{code});};
  globalThis.LHN_QUOTA=Object.freeze({
    async run(action,amount,resource,work){
      const requestId=typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),(b,i)=>(i===6?(b&15)|64:i===8?(b&63)|128:b).toString(16).padStart(2,'0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5'),reply=await sendMessage({type:'KEEPIT_QUOTA_RESERVE',requestId,action,amount,resource});
      if(!reply?.ok||typeof reply.active!=='boolean')throw error(reply?.error||'usageUnavailable');
      if(!reply.active||reply.prepaid===true)return work();
      let committing=false;
      try{
        const result=await work();committing=true;
        const done=await sendMessage({type:'KEEPIT_QUOTA_COMMIT',requestId});if(!done?.ok)throw error(done?.error||'usageUnavailable');
        return result;
      }catch(failure){if(!committing)await sendMessage({type:'KEEPIT_QUOTA_CANCEL',requestId}).catch(()=>{});throw failure;}
    }
  });
  globalThis.LHN_MESSAGING = Object.freeze({
    sendMessage,
    onMessage: runtime.onMessage
  });
})();