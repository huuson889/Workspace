// Deploy separately as drive-connection. No dependencies, logs or client-readable token storage.
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json"};
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:CORS});
const encode=bytes=>btoa(String.fromCharCode(...bytes));
const decode=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:CORS});
  if(request.method!=='POST')return reply(405,{error:'method'});
  const authorization=request.headers.get('Authorization')||'';
  if(!/^Bearer [A-Za-z0-9_.-]{20,16384}$/.test(authorization))return reply(401,{error:'unauthorized'});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
  const options={credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal};
  try{
    const base=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const client=Deno.env.get('GOOGLE_OAUTH_CLIENT_ID'),secret=Deno.env.get('GOOGLE_OAUTH_CLIENT_SECRET'),rawKey=Deno.env.get('DRIVE_TOKEN_KEY_V1');
    if(!base||!anon||!service||!client||!secret||!rawKey)return reply(503,{error:'not_configured'});
    const keyBytes=decode(rawKey);if(keyBytes.length!==32)return reply(503,{error:'not_configured'});
    const key=await crypto.subtle.importKey('raw',keyBytes,'AES-GCM',false,['encrypt','decrypt']);
    const checked=await fetch(base+'/auth/v1/user',{...options,headers:{Authorization:authorization,apikey:anon}});
    if(!checked.ok)return reply(checked.status>=500?502:401,{error:'unauthorized'});
    const user=await checked.json();
    const identities=Array.isArray(user?.identities)?user.identities.filter(i=>i.provider==='google'&&typeof i.identity_data?.email==='string'&&i.identity_data.email.toLowerCase()===user.email?.toLowerCase()):[];
    const sub=identities[0]?.identity_data?.sub;
    if(!user?.id||!user.email_confirmed_at||typeof user.email!=='string'||identities.length!==1||typeof sub!=='string'||!sub||sub.length>256)return reply(403,{error:'google_identity_required'});
    if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return reply(400,{error:'body'});
    if(Number(request.headers.get('Content-Length'))>16384)return reply(413,{error:'body'});
    const reader=request.body?.getReader();if(!reader)return reply(400,{error:'body'});
    const chunks=[];let bytes=0;
    try{for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>16384){await reader.cancel();return reply(413,{error:'body'});}chunks.push(part.value);}}
    finally{reader.releaseLock();}
    let body;try{body=JSON.parse(await new Blob(chunks).text());}catch{return reply(400,{error:'body'});}
    if(!body||!['access','store','disconnect'].includes(body.action)||Object.keys(body).some(k=>!['action','refresh_token'].includes(k))||(body.action!=='store'&&Object.keys(body).length!==1)||(body.action==='store'&&(typeof body.refresh_token!=='string'||!body.refresh_token||body.refresh_token.length>8192)))return reply(400,{error:'body'});
    const rpc=async(name,args)=>{
      const result=await fetch(base+'/rest/v1/rpc/'+name,{...options,method:'POST',headers:{Authorization:'Bearer '+service,apikey:service,'Content-Type':'application/json'},body:JSON.stringify(args)});
      if(!result.ok)throw Error('storage');return result.json();
    };
    const aad=new TextEncoder().encode(user.id+'\n'+sub);
    const seal=async token=>{const iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,new TextEncoder().encode(token));return 'v1.'+encode(iv)+'.'+encode(new Uint8Array(cipher));};
    const open=async row=>{
      if(row.google_sub!==sub)throw Error('identity');
      const parts=row.cipher.split('.');if(parts.length!==3||parts[0]!=='v1')throw Error('cipher');
      return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(parts[1]),additionalData:aad},key,decode(parts[2])));
    };
    if(body.action==='disconnect'){
      // Tombstone commits BEFORE any network revoke; concurrent refresh/store CAS cannot resurrect it.
      const old=await rpc('keepit_drive_disconnect',{p_owner:user.id});let revoked=!old?.cipher;
      if(old?.cipher){try{const token=await open(old);const result=await fetch('https://oauth2.googleapis.com/revoke',{...options,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token})});revoked=result.ok;}catch{revoked=false;}}
      return reply(200,{connected:false,revoked});
    }
    const row=await rpc('keepit_drive_get',{p_owner:user.id});
    if(!row?.version)throw Error('storage');
    if(body.action==='access'&&!row.cipher)return reply(428,{error:'grant_required'});
    if(body.action==='access'&&row.google_sub!==sub)return reply(403,{error:'account_mismatch'});
    const refresh=body.action==='store'?body.refresh_token:await open(row);
    const result=await fetch('https://oauth2.googleapis.com/token',{...options,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:client,client_secret:secret,refresh_token:refresh,grant_type:'refresh_token'})});
    if(!result.ok){
      let failure;try{failure=await result.json();}catch{}
      if(result.status===400&&failure?.error==='invalid_grant'){
        if(body.action==='access'){
          const cleared=await rpc('keepit_drive_put',{p_owner:user.id,p_version:row.version,p_sub:sub,p_cipher:null});
          if(!cleared)return reply(409,{error:'changed'});
        }
        return reply(428,{error:'grant_required'});
      }
      return reply(502,{error:'provider_unavailable'});
    }
    const data=await result.json();
    if(typeof data.access_token!=='string'||!data.access_token||!Number.isFinite(data.expires_in)||data.expires_in<300||data.expires_in>86400)return reply(502,{error:'provider_response'});
    const headers={Authorization:'Bearer '+data.access_token};
    // Verify immutable Google subject as well as Drive email and appData permission.
    const info=await fetch('https://www.googleapis.com/oauth2/v3/userinfo',{...options,headers});
    if(!info.ok)return reply(info.status>=500?502:403,{error:'google_identity_required'});
    if((await info.json())?.sub!==sub)return reply(403,{error:'account_mismatch'});
    const about=await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',{...options,headers});
    if(!about.ok)return reply(about.status>=500?502:403,{error:'drive_access'});
    const account=await about.json();
    if(typeof account?.user?.emailAddress!=='string'||account.user.emailAddress.toLowerCase()!==user.email.toLowerCase())return reply(403,{error:'account_mismatch'});
    const probe=await fetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&pageSize=1&fields=files(id)',{...options,headers});
    if(!probe.ok)return reply(probe.status>=500?502:403,{error:'drive_access'});
    if(!Array.isArray((await probe.json())?.files))return reply(502,{error:'provider_response'});
    const next=typeof data.refresh_token==='string'&&data.refresh_token?data.refresh_token:refresh;
    if(next.length>8192)return reply(502,{error:'provider_response'});
    const saved=await rpc('keepit_drive_put',{p_owner:user.id,p_version:row.version,p_sub:sub,p_cipher:await seal(next)});
    if(!saved)return reply(409,{error:'changed'});
    return reply(200,{access_token:data.access_token,expires_in:data.expires_in});
  }catch{return reply(502,{error:'upstream'});}
  finally{clearTimeout(timer);}
});
