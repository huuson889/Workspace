(()=>{
 let hub;try{void parent.location.origin;hub=parent;}catch{hub=window;}
 const prior=window.fetch;window.CLOUD_FAULT={};window.CLOUD_CALLS=[];hub.CLOUD_GRANTS ||= {};hub.CLOUD_VERSIONS ||= {};
 window.fetch=async(url,options={})=>{
  const text=String(url),fault=CLOUD_FAULT;
  if(text.includes('/auth/v1/token')){const response=await prior(url,options),data=await response.json();if(!fault.omit&&(new URL(QA.authURLs.at(-1)).searchParams.get('prompt')?.includes('consent')||(!hub.CLOUD_GRANTS[data.access_token.split('SYNTHETIC_SUPABASE_')[1]]&&!fault.grantedWithoutRefresh)))data.provider_refresh_token='SYNTHETIC_SERVER_REFRESH';return Response.json(data);}
  if(text.includes('/functions/v1/drive-connection')){
   const body=JSON.parse(options.body),account=options.headers.Authorization.split('SYNTHETIC_SUPABASE_')[1];
   CLOUD_CALLS.push({body,account});const version=hub.CLOUD_VERSIONS[account]||0;
   if(body.action==='disconnect'){if(fault.disconnectStatus)return Response.json({error:'upstream'},{status:fault.disconnectStatus});delete hub.CLOUD_GRANTS[account];hub.CLOUD_VERSIONS[account]=version+1;return Response.json({connected:false,revoked:true});}
   if(fault.hold){fault.waiting=true;await new Promise(r=>window.CLOUD_RELEASE=r);fault.waiting=false;}
   if(fault.network)throw Error('synthetic network');if(fault.status)return Response.json({error:fault.error||'upstream'},{status:fault.status});
   if(version!==(hub.CLOUD_VERSIONS[account]||0))return Response.json({error:'changed'},{status:409});
   if(body.action==='store'){if(fault.invalid)return Response.json({error:'grant_required'},{status:428});hub.CLOUD_GRANTS[account]=body.refresh_token;}
   if(!hub.CLOUD_GRANTS[account])return Response.json({error:'grant_required'},{status:428});
   return Response.json({access_token:'SYNTHETIC_CLOUD_ACCESS',expires_in:fault.lifetime||3600});
  }
  return prior(url,options);
 };
})();
