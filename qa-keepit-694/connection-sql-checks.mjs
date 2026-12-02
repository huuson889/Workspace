import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PGlite} from '/home/user/qa-deps/node_modules/@electric-sql/pglite/dist/index.js';
const root='/home/user/Workspace/Keepit-OCR',sql=fs.readFileSync(root+'/docs/supabase/drive-connection.sql','utf8'),tests=[];
const check=(name,pass)=>{tests.push({name,pass:!!pass});assert(pass,name);};
const db=new PGlite();
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const scalar=async(q,args)=>(await db.query(q,args)).rows[0].value;
async function denied(q,args){try{await db.query(q,args);return false;}catch(e){return e.message.includes('permission denied');}}
try{
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);');
 await db.query('insert into auth.users values($1),($2)',[A,B]);
 await db.exec(sql);check('exact migration executes on PostgreSQL WASM',true);await db.exec(sql);check('migration rerun preserves schema',true);
 for(const role of ['anon','authenticated']){
  await db.exec('set role '+role);
  check(role+' cannot read table',await denied('select * from public.keepit_drive_connections'));
  check(role+' cannot insert',await denied('insert into public.keepit_drive_connections(owner_id) values($1)',[A]));
  check(role+' cannot delete',await denied('delete from public.keepit_drive_connections'));
  check(role+' cannot invoke get',await denied('select public.keepit_drive_get($1)',[A]));
  check(role+' cannot invoke put',await denied('select public.keepit_drive_put($1,$2,$3,$4)',[A,A,'sub','cipher']));
  check(role+' cannot invoke disconnect',await denied('select public.keepit_drive_disconnect($1)',[A]));await db.exec('reset role');
 }
 await db.exec('set role service_role');
 let row=await scalar('select public.keepit_drive_get($1) as value',[A]);check('service can create tombstone',row.version&&!row.cipher);
 const first=row.version;check('verified service can CAS store',await scalar('select public.keepit_drive_put($1,$2,$3,$4) as value',[A,first,'subject-A','v1.synthetic.cipher']));
 row=await scalar('select public.keepit_drive_get($1) as value',[A]);check('store changes version',row.version!==first);check('store preserves cipher and subject',row.cipher==='v1.synthetic.cipher'&&row.google_sub==='subject-A');
 check('stale version cannot overwrite',!(await scalar('select public.keepit_drive_put($1,$2,$3,$4) as value',[A,first,'subject-A','stale'])));
 const before=row.version,old=await scalar('select public.keepit_drive_disconnect($1) as value',[A]);check('disconnect returns prior encrypted grant only',old.cipher==='v1.synthetic.cipher'&&old.google_sub==='subject-A');
 row=await scalar('select public.keepit_drive_get($1) as value',[A]);check('disconnect tombstones cipher and subject',row.cipher===null&&row.google_sub===null&&row.version!==before);
 check('inflight refresh cannot resurrect after disconnect',!(await scalar('select public.keepit_drive_put($1,$2,$3,$4) as value',[A,before,'subject-A','late-refresh'])));
 const b=await scalar('select public.keepit_drive_get($1) as value',[B]);check('different user distinct version/tombstone',b.version!==row.version&&b.cipher===null);
 check('A version cannot update B',!(await scalar('select public.keepit_drive_put($1,$2,$3,$4) as value',[B,row.version,'subject-A','bad'])));
 check('new deliberate connection can write after tombstone',await scalar('select public.keepit_drive_put($1,$2,$3,$4) as value',[A,row.version,'subject-A','new-encrypted']));
 await db.exec('reset role');await db.exec(sql);check('rerun migration does not clear grant',(await scalar('select public.keepit_drive_get($1) as value',[A])).cipher==='new-encrypted');
 await db.query('delete from auth.users where id=$1',[A]);check('Auth account deletion cascades vault grant',(await db.query('select * from public.keepit_drive_connections where owner_id=$1',[A])).rows.length===0);
 check('table RLS enabled',(await db.query("select relrowsecurity from pg_class where oid='public.keepit_drive_connections'::regclass")).rows[0].relrowsecurity);
}catch(error){tests.push({name:'unexpected',pass:false,error:error.stack});}finally{await db.close();}
const result={version:JSON.parse(fs.readFileSync(root+'/manifest.json')).version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,scope:'Exact migration executed in PGlite PostgreSQL WASM, roles/ACL/RLS/service RPC/CAS/tombstone/FK/idempotency. Not hosted Supabase/PostgREST or concurrent multi-connection integration.'};fs.writeFileSync('/home/user/qa-keepit-694/connection-sql-results.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));if(result.fail)process.exitCode=1;
