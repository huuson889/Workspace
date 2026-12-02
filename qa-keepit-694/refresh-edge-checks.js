const fs=require('fs'),vm=require('vm'),assert=require('assert');
const root='/home/user/Workspace/Keepit-OCR',source=fs.readFileSync(root+'/docs/supabase/drive-token-refresh.ts','utf8'),tests=[];
const check=(name,pass)=>{tests.push({name,pass:!!pass});assert(pass,name);};
function boot(fault={}){
 let handler;const calls=[],env={SUPABASE_URL:'https://same-project.example.test',SUPABASE_ANON_KEY:'PUBLIC_ANON',GOOGLE_OAUTH_CLIENT_ID:'SYNTHETIC_CLIENT',GOOGLE_OAUTH_CLIENT_SECRET:'SYNTHETIC_SECRET'};
 if(fault.missing)delete env[fault.missing];
 const user={id:'account-A',email:'a@example.test',email_confirmed_at:'2026-01-01',identities:[{provider:'google',identity_data:{email:'a@example.test'}}]};
 const fetch=async(url,options)=>{calls.push({url,options});if(fault.network)throw Error('do not leak SYNTHETIC_SECRET');
  if(url.endsWith('/auth/v1/user'))return Response.json(fault.user||user,{status:fault.authStatus||200});
  if(url==='https://oauth2.googleapis.com/token')return Response.json(fault.provider||{access_token:'SYNTHETIC_ACCESS',expires_in:3600,...(fault.rotate?{refresh_token:'SYNTHETIC_ROTATED'}:{})},{status:fault.tokenStatus||200});
  if(url.includes('/about?'))return Response.json({user:{emailAddress:fault.email||'a@example.test'}},{status:fault.aboutStatus||200});
  if(url.includes('/files?spaces='))return Response.json(fault.probe||{files:[]},{status:fault.probeStatus||200});
  throw Error('Unexpected URL '+url);
 };
 const ctx=vm.createContext({Deno:{env:{get:k=>env[k]},serve:fn=>handler=fn},Response,Blob,URLSearchParams,AbortController,fetch,setTimeout,clearTimeout});vm.runInContext(source,ctx);
 const send=async({method='POST',body=JSON.stringify({refresh_token:'SYNTHETIC_PROVIDER_REFRESH'}),headers={Authorization:'Bearer '+('a'.repeat(30)),'Content-Type':'application/json'}}={})=>{const response=await handler(new Request('https://edge.example.test',{method,headers,...(['GET','OPTIONS'].includes(method)?{}:{body})}));const text=await response.text();return {status:response.status,text,data:text?JSON.parse(text):null,headers:response.headers};};
 return {calls,send};
}
(async()=>{try{
 let e=boot();let out=await e.send();check('valid verified Google user refreshes',out.status===200&&out.data.access_token==='SYNTHETIC_ACCESS');check('only explicit allowlisted response fields',Object.keys(out.data).sort().join(',')==='access_token,expires_in');check('responses never cache',out.headers.get('Cache-Control')==='no-store');check('server validates same-project Auth before Google',e.calls[0].url==='https://same-project.example.test/auth/v1/user');
 const token=e.calls.find(c=>c.url==='https://oauth2.googleapis.com/token');check('uses matching server-only client secret',token.options.body.get('client_secret')==='SYNTHETIC_SECRET'&&token.options.body.get('grant_type')==='refresh_token');check('no client secret in response',!out.text.includes('SYNTHETIC_SECRET'));check('email and appData permission probes both required',e.calls.length===4);
 e=boot({rotate:true});out=await e.send();check('rotation forwarded only when supplied',out.data.refresh_token==='SYNTHETIC_ROTATED');
 e=boot();check('CORS preflight no network',(await e.send({method:'OPTIONS'})).status===204&&e.calls.length===0);check('GET rejected',(await e.send({method:'GET'})).status===405);
 for(const headers of [{},{Authorization:'Bearer fake'},{Authorization:'Basic aaa'}]){e=boot();out=await e.send({headers});check('missing/malformed Bearer rejected '+tests.length,out.status===401&&e.calls.length===0);}
 for(const status of [401,403,500]){e=boot({authStatus:status});out=await e.send();check('invalid/project JWT or auth error '+status,out.status===(status===500?502:401)&&e.calls.length===1);}
 for(const user of [{id:'x',email:'a@example.test',identities:[]},{id:'x',email:'a@example.test',email_confirmed_at:'yes',identities:[{provider:'email'}]},{id:'x',email:'a@example.test',email_confirmed_at:'yes',identities:[{provider:'google',identity_data:{email:'b@example.test'}}]}]){e=boot({user});out=await e.send();check('unverified/nonGoogle/identity mismatch rejected '+tests.length,out.status===403&&e.calls.length===1);}
 for(const body of ['{bad','{}','{"refresh_token":3}','{"refresh_token":"x","url":"https://evil"}',JSON.stringify({refresh_token:'x'.repeat(17000)})]){e=boot();out=await e.send({body});check('invalid/bounded body '+tests.length,[400,413].includes(out.status)&&e.calls.length===1);}
 for(const missing of ['GOOGLE_OAUTH_CLIENT_ID','GOOGLE_OAUTH_CLIENT_SECRET','SUPABASE_URL','SUPABASE_ANON_KEY']){e=boot({missing});out=await e.send();check('missing config fails safely '+missing,out.status===503&&!e.calls.some(c=>c.url==='https://oauth2.googleapis.com/token'));}
 for(const status of [400,401,429,500]){e=boot({tokenStatus:status});out=await e.send();check('Google token failure '+status,out.status===(status<429?400:502)&&!out.text.includes('SYNTHETIC'));}
 for(const fault of [{email:'b@example.test'},{aboutStatus:401},{probeStatus:403},{probe:{}},{provider:{access_token:'fake',expires_in:10}}]){e=boot(fault);out=await e.send();check('invalid grant/account/permission/provider response '+tests.length,[403,502].includes(out.status)&&!out.text.includes('SYNTHETIC'));}
 e=boot({network:true});out=await e.send();check('network/raw exception sanitized',out.status===502&&!out.text.includes('SECRET'));
 check('function does not use service role or DB',!source.includes('SERVICE_ROLE')&&!source.includes('/rest/v1/')&&!source.includes('console.'));
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}
const result={version:JSON.parse(fs.readFileSync(root+'/manifest.json')).version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,scope:'Exact Edge Function entry in Node VM with Deno/fetch/env mocks, real Request/Response. Not deployed Deno/Google.'};fs.writeFileSync('/home/user/qa-keepit-694/refresh-edge-results.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));if(result.fail)process.exitCode=1;
})();