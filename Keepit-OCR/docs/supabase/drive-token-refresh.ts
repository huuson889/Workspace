// Deploy separately as drive-token-refresh. No database, service-role key or token logging.
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json"};
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:CORS});
Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:CORS});
  if(request.method!=='POST')return reply(405,{error:'method'});
  const authorization=request.headers.get('Authorization')||'';
  if(!/^Bearer [A-Za-z0-9_.-]{20,16384}$/.test(authorization))return reply(401,{error:'unauthorized'});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  const options={credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal};
  try{
    const base=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_ANON_KEY');
    if(!base||!key)return reply(503,{error:'not_configured'});
    // Verify with this project's Auth server, not by decoding an unverified JWT.
    const verified=await fetch(base+'/auth/v1/user',{...options,headers:{Authorization:authorization,apikey:key}});
    if(!verified.ok)return reply(verified.status>=500?502:401,{error:'unauthorized'});
    const user=await verified.json();
    if(!user?.id||!user.email_confirmed_at||typeof user.email!=='string'||!user.identities?.some(identity=>identity.provider==='google'&&typeof identity.identity_data?.email==='string'&&identity.identity_data.email.toLowerCase()===user.email.toLowerCase()))return reply(403,{error:'google_identity_required'});
    if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return reply(400,{error:'body'});
    if(Number(request.headers.get('Content-Length'))>16384)return reply(413,{error:'body'});
    const reader=request.body?.getReader();if(!reader)return reply(400,{error:'body'});
    const chunks=[];let bytes=0;
    try{for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>16384){await reader.cancel();return reply(413,{error:'body'});}chunks.push(part.value);}}
    finally{reader.releaseLock();}
    let body;try{body=JSON.parse(await new Blob(chunks).text());}catch{return reply(400,{error:'body'});}
    if(!body||Object.keys(body).length!==1||typeof body.refresh_token!=='string'||body.refresh_token.length<1||body.refresh_token.length>8192)return reply(400,{error:'body'});
    const clientId=Deno.env.get('GOOGLE_OAUTH_CLIENT_ID'),secret=Deno.env.get('GOOGLE_OAUTH_CLIENT_SECRET');
    if(!clientId||!secret)return reply(503,{error:'not_configured'});
    const result=await fetch('https://oauth2.googleapis.com/token',{...options,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:secret,refresh_token:body.refresh_token,grant_type:'refresh_token'})});
    if(!result.ok)return reply([400,401].includes(result.status)?400:502,{error:'refresh_failed'});
    const data=await result.json();
    if(typeof data.access_token!=='string'||!data.access_token||!Number.isFinite(data.expires_in)||data.expires_in<300||data.expires_in>86400)return reply(502,{error:'provider_response'});
    const headers={Authorization:'Bearer '+data.access_token};
    const about=await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',{...options,headers});
    if(!about.ok)return reply(403,{error:'drive_access'});
    const account=await about.json();
    if(typeof account?.user?.emailAddress!=='string'||account.user.emailAddress.toLowerCase()!==user.email.toLowerCase())return reply(403,{error:'account_mismatch'});
    const probe=await fetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&pageSize=1&fields=files(id)',{...options,headers});
    if(!probe.ok||!Array.isArray((await probe.json())?.files))return reply(403,{error:'drive_access'});
    return reply(200,{access_token:data.access_token,expires_in:data.expires_in,...(typeof data.refresh_token==='string'&&data.refresh_token?{refresh_token:data.refresh_token}:{})});
  }catch{return reply(502,{error:'upstream'});}
  finally{clearTimeout(timer);}
});
