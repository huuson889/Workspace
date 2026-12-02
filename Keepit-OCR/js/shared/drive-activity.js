// Visible, focused app pages hint the opt-in scheduler. No token, data or timer in the worker.
(() => {
  'use strict';
  const runtime=globalThis.browser?.runtime;
  if(!runtime?.sendMessage||!['pages/dashboard.html','pages/documents.html'].some(path=>location.href.split(/[?#]/,1)[0]===runtime.getURL(path)))return;
  let last=0;
  function check(){
    if(document.visibilityState!=='visible'||!document.hasFocus()||Date.now()-last<30000)return;
    last=Date.now();runtime.sendMessage({type:'KEEPIT_DRIVE_FOREGROUND'}).catch(()=>{});
  }
  document.addEventListener('visibilitychange',check);
  addEventListener('focus',check);addEventListener('pageshow',check);
  setInterval(check,30000);check();
})();
