// Deploy separately as keepit-account-purge (SQL010). No dependencies. Turn OFF "Verify JWT".
// Safe to call by anyone: it only carries out deletions that are already due (30-day grace over, or an
// owner's "Delete now") and each call is bounded. A cron job calls it every hour; Admin also pings it.
// Steps: 1) keepit_service_account_purge_due → deletes due accounts (keeps the encrypted Drive grant in a queue);
//        2) for each queued grant: refresh Google token → delete that account's Keepit files in appDataFolder
//           (only files of that Keepit account id, or legacy files without an id) → revoke the grant unless
//           a newer Keepit account of the same Google account still uses it → mark done.
// Secrets: the same project secrets used by drive-connection (GOOGLE_OAUTH_CLIENT_ID/SECRET, DRIVE_TOKEN_KEY_V1).
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, GET, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json"};
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:CORS});
const decode=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
const DRIVE='https://www.googleapis.com/drive/v3/files';
let running=false;
Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:CORS});
  if(!['POST','GET'].includes(request.method))return reply(405,{error:'method'});
  if(running)return reply(202,{busy:true});
  running=true;
  const started=Date.now(),deadline=started+110000;
  try{
    const base=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const client=Deno.env.get('GOOGLE_OAUTH_CLIENT_ID'),secret=Deno.env.get('GOOGLE_OAUTH_CLIENT_SECRET'),rawKey=Deno.env.get('DRIVE_TOKEN_KEY_V1');
    if(!base||!service)return reply(503,{error:'not_configured'});
    const rpc=async(name,args)=>{
      const result=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+service,apikey:service,'Content-Type':'application/json'},body:JSON.stringify(args)});
      if(!result.ok)throw Error('rpc_'+name+'_'+result.status);return result.json();
    };
    const purged=await rpc('keepit_service_account_purge_due',{p_limit:20});
    let key=null;
    if(client&&secret&&rawKey){const bytes=decode(rawKey);if(bytes.length===32)key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);}
    const drive={deleted:0,grant_missing:0,retry:0,files:0};
    if(key){
      const jobs=await rpc('keepit_service_drive_purge_claim',{p_limit:5});
      for(const job of Array.isArray(jobs)?jobs:[]){
        let status='retry';
        try{status=await purgeDrive(job);}catch{status='retry';}
        drive[status]=(drive[status]||0)+1;
        try{await rpc('keepit_service_drive_purge_finish',{p_id:job.id,p_status:status});}catch{}
        if(Date.now()>deadline)break;
      }
    }
    return reply(200,{ok:true,purged:purged?.purged||0,blocked_removed:purged?.blocked_removed||0,drive,drive_configured:!!key,ms:Date.now()-started});

    async function purgeDrive(job){
      const parts=String(job.cipher||'').split('.');
      if(parts.length!==3||parts[0]!=='v1')return 'grant_missing';
      let refresh;
      try{refresh=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(parts[1]),additionalData:new TextEncoder().encode(job.owner_id+'\n'+job.google_sub)},key,decode(parts[2])));}
      catch{return 'grant_missing';}
      const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:client,client_secret:secret,refresh_token:refresh,grant_type:'refresh_token'})});
      if(!token.ok){let f;try{f=await token.json();}catch{}return token.status===400&&f?.error==='invalid_grant'?'grant_missing':'retry';}
      const access=(await token.json())?.access_token;if(typeof access!=='string'||!access)return 'retry';
      const headers={Authorization:'Bearer '+access};
      // Only Keepit's own hidden folder is reachable with the drive.appdata scope.
      const ids=[];let page='',pages=0;
      do{
        const url=new URL(DRIVE);
        for(const [k,v] of Object.entries({spaces:'appDataFolder',pageSize:'1000',fields:'nextPageToken,files(id,appProperties)',...(page?{pageToken:page}:{})}))url.searchParams.set(k,v);
        const list=await fetch(url,{headers,signal:AbortSignal.timeout(20000)});
        if(!list.ok)return list.status===401||list.status===403?'grant_missing':'retry';
        const body=await list.json();
        for(const f of Array.isArray(body?.files)?body.files:[]){const owner=f?.appProperties?.accountId;if(typeof f?.id==='string'&&(!owner||owner===job.owner_id))ids.push(f.id);}
        page=typeof body?.nextPageToken==='string'?body.nextPageToken:'';
      }while(page&&++pages<50&&Date.now()<deadline);
      if(page)return 'retry';
      let failed=false;
      for(let i=0;i<ids.length;i+=8){
        if(Date.now()>deadline)return 'retry';
        const results=await Promise.all(ids.slice(i,i+8).map(id=>fetch(DRIVE+'/'+encodeURIComponent(id),{method:'DELETE',headers,signal:AbortSignal.timeout(15000)}).then(r=>r.ok||r.status===404).catch(()=>false)));
        drive.files+=results.filter(Boolean).length;if(results.some(ok=>!ok))failed=true;
      }
      if(failed)return 'retry';
      if(job.revoke){try{await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:refresh})});}catch{}}
      return 'deleted';
    }
  }catch{return reply(502,{error:'upstream'});}
  finally{running=false;}
});
