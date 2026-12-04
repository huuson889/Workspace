// LOCAL QA ONLY: SQL007 account moderation on PostgreSQL WASM (PGlite), after 001-006.
import { PGlite } from '@electric-sql/pglite';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const sql=f=>readFile(new URL('../migrations/'+f,import.meta.url),'utf8');
const moderationSQL=await sql('007_account_moderation.sql');
const db=new PGlite();const results=[];let fatal;
async function check(name,fn){await fn();results.push({name,pass:true});console.log('PASS',name)}
async function value(q,args=[]){const r=await db.query(q,args);return Object.values(r.rows[0]||{})[0]}
async function fail(q,args=[],match){let error;try{await db.query(q,args)}catch(e){error=e}assert.ok(error,'expected SQL rejection: '+q);if(match)assert.match(error.message,match)}
async function as(id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:id,aal:'aal2'})]);await db.exec(`set role ${role}`)}
async function owner(q,args=[]){await db.exec('reset role');return db.query(q,args)}
const ids=Object.fromEntries(['owner','manager','support','a','b','c','d','e'].map(n=>[n,randomUUID()]));
const ban='select public.keepit_admin_v1_ban_user($1,$2,$3,$4) as x',unban='select public.keepit_admin_v1_unban_user($1,$2,$3) as x',del='select public.keepit_admin_v1_delete_user($1,$2,$3,$4) as x';
try{
await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,created_at timestamptz default now(),email_confirmed_at timestamptz,banned_until timestamptz,raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
grant usage on schema auth to authenticated,anon;grant execute on function auth.jwt() to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;`);
for(const f of ['001_entitlements_draft.sql','002_web_admin.sql','003_plan_editor.sql','004_usage_enforcement.sql','005_manual_plan_security.sql','006_guest_quotas.sql'])await db.exec(await sql(f));
for(const [n,id] of Object.entries(ids))await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,(n==='d'?'Del.User':n)+'@example.test']);
await db.query("insert into keepit_admin.members(user_id,role) values($1,'owner'),($2,'manager'),($3,'support')",[ids.owner,ids.manager,ids.support]);
await db.query("update keepit_admin.usage_policy set enabled=true");
await db.query("insert into keepit_admin.entitlements(user_id,plan,source,starts_at,ends_at,reason) values($1,'Pro','manual',now(),now()+interval '30 days','QA')",[ids.d]);
await check('007 installs once after 001-006',async()=>db.exec(moderationSQL));
await check('007 refuses a second install',async()=>{let e;try{await db.exec(moderationSQL)}catch(x){e=x}assert.match(String(e?.message),/keepit_007_already_installed/);await db.exec('rollback').catch(()=>{})});
await as(null,'anon');
await check('anonymous cannot call moderation RPCs',async()=>{await fail(ban,[ids.a,1,'x',randomUUID()],/permission denied/);await fail(del,[ids.a,'a@example.test','x',randomUUID()],/permission denied/)});
await as(ids.a);
await check('ordinary user cannot ban or delete',async()=>{await fail(ban,[ids.b,1,'x',randomUUID()],/admin_forbidden/);await fail(del,[ids.b,'b@example.test','x',randomUUID()],/admin_forbidden/)});
await check('wrapped originals are not callable by clients',async()=>{await fail('select keepit_admin.keepit_v1_account_006()',[],/permission denied/);await fail('select keepit_admin.require_not_banned(auth.uid())',[],/permission denied/);await fail('select * from keepit_admin.moderation_changes',[],/permission denied/)});
await check('unbanned user account still works through wrapper',async()=>{const x=await value('select public.keepit_v1_account()');assert.equal(x.entitlement.plan,'Free')});
await as(ids.support);
await check('support is read-only: cannot ban/unban',async()=>{await fail(ban,[ids.a,1,'x',randomUUID()],/admin_forbidden/);await fail(unban,[ids.a,'x',randomUUID()],/admin_forbidden/)});
await check('support still sees ban status fields',async()=>{const u=await value('select public.keepit_admin_v1_user($1)',[ids.a]);assert.equal(u.banned_until,null);assert.equal(u.admin_role,null)});
await as(ids.manager);
const k1=randomUUID();let first;
await check('manager bans 7 days with reason, audited',async()=>{first=await value(ban,[ids.a,7,' spam ',k1]);const d=(new Date(first.banned_until)-Date.now())/864e5;assert.ok(d>6.99&&d<=7.01);assert.equal(first.permanent,false);assert.equal(first.replayed,false);
 const a=(await owner("select * from keepit_admin.audit where action='user_ban' and target_id=$1",[ids.a])).rows;assert.equal(a.length,1);assert.equal(a[0].reason,'spam');assert.equal(a[0].actor_role,'manager');await as(ids.manager)});
await check('ban retry with same key replays; changed payload rejected',async()=>{const r=await value(ban,[ids.a,7,'spam',k1]);assert.equal(r.replayed,true);assert.equal(r.banned_until,first.banned_until);await fail(ban,[ids.a,30,'spam',k1],/idempotency_mismatch/);await fail(ban,[ids.b,7,'spam',k1],/idempotency_mismatch/)});
await check('duration and reason validated',async()=>{await fail(ban,[ids.b,3,'x',randomUUID()],/invalid_ban_duration/);await fail(ban,[ids.b,1,'  ',randomUUID()],/reason_required/);await fail(ban,[ids.b,1,'x',null],/invalid_request/)});
await check('cannot moderate self or any admin member',async()=>{await fail(ban,[ids.manager,1,'x',randomUUID()],/moderation_self/);await fail(ban,[ids.owner,1,'x',randomUUID()],/moderation_admin_target/);await fail(ban,[ids.support,1,'x',randomUUID()],/moderation_admin_target/);await fail(ban,[randomUUID(),1,'x',randomUUID()],/not_found/)});
await check('manager cannot delete',()=>fail(del,[ids.b,'b@example.test','x',randomUUID()],/owner_delete_required/));
await check('list and detail expose banned_until',async()=>{const s=await value("select public.keepit_admin_v1_search_users($1::jsonb,200,0)",[{search:'example.test'}]);const row=s.users.find(u=>u.id===ids.a);assert.ok(row.banned_until);assert.equal(s.users.find(u=>u.id===ids.b).banned_until,null);assert.equal(s.users.length,s.total);const u=await value('select public.keepit_admin_v1_user($1)',[ids.a]);assert.ok(u.banned_until);assert.equal((await value('select public.keepit_admin_v1_user($1)',[ids.support])).admin_role,'support')});
await as(ids.a);
await check('banned user: account, gift claim and usage reserve refuse with account_banned',async()=>{await fail('select public.keepit_v1_account()',[],/account_banned/);await fail('select public.keepit_v1_claim_gift($1)',[randomUUID()],/account_banned/);await fail("select public.keepit_v1_usage_reserve($1,'ocr',1,$2)",[randomUUID(),'a'.repeat(64)],/account_banned/)});
await check('Edge service path is also refused for a banned user',async()=>{await owner("select keepit_admin.usage_reserve($1,$2,'translate',10,$3)",[ids.a,randomUUID(),'a'.repeat(64)]).then(()=>assert.fail('accepted'),e=>assert.match(e.message,/account_banned/))});
await check('unbanned user can still reserve usage',async()=>{await as(ids.b);const r=await value("select public.keepit_v1_usage_reserve($1,'ocr',1,$2)",[randomUUID(),'b'.repeat(64)]);assert.equal(r.state,'held')});
await check('expired ban no longer blocks',async()=>{await owner("update auth.users set banned_until=now()-interval '1 minute' where id=$1",[ids.c]);await as(ids.c);assert.equal((await value('select public.keepit_v1_account()')).entitlement.plan,'Free')});
await as(ids.owner);
await check('owner permanent ban is ~100 years',async()=>{const r=await value(ban,[ids.c,null,'abuse',randomUUID()]);assert.equal(r.permanent,true);assert.ok(new Date(r.banned_until).getFullYear()>=new Date().getFullYear()+99)});
await check('unban restores access, audited once; second unban is a no-op',async()=>{const r=await value(unban,[ids.a,'appeal ok',randomUUID()]);assert.equal(r.changed,true);await as(ids.a);assert.equal((await value('select public.keepit_v1_account()')).entitlement.plan,'Free');await as(ids.owner);
 assert.equal((await value(unban,[ids.a,'again',randomUUID()])).changed,false);assert.equal(Number((await owner("select count(*) from keepit_admin.audit where action='user_unban' and target_id=$1",[ids.a])).rows[0].count),1);await as(ids.owner)});
await check('delete requires exact target email',async()=>{await fail(del,[ids.d,'other@example.test','x',randomUUID()],/delete_confirm_mismatch/);await fail(del,[ids.d,'','x',randomUUID()],/delete_confirm_mismatch/)});
const kd=randomUUID();
await check('owner delete removes auth user and cascades Keepit rows; audit kept with masked email',async()=>{const r=await value(del,[ids.d,' del.user@EXAMPLE.test ','requested by user',kd]);assert.equal(r.deleted,true);
 const left=(await owner('select (select count(*) from auth.users where id=$1) u,(select count(*) from keepit_admin.entitlements where user_id=$1) e,(select count(*) from keepit_admin.accounts where user_id=$1) a',[ids.d])).rows[0];assert.deepEqual([Number(left.u),Number(left.e),Number(left.a)],[0,0,0]);
 const a=(await owner("select * from keepit_admin.audit where action='user_delete' and target_id=$1",[ids.d])).rows;assert.equal(a.length,1);assert.equal(a[0].detail.email,'De***@example.test');assert.equal(a[0].detail.entitlement,'Pro');
 const led=(await owner('select payload from keepit_admin.moderation_changes where request_key=$1',[kd])).rows[0].payload;assert.ok(!JSON.stringify(led).includes('del.user@'));await as(ids.owner)});
await check('delete retry replays after the user is gone',async()=>{assert.equal((await value(del,[ids.d,'del.user@example.test','requested by user',kd])).replayed,true);await fail(del,[ids.d,'del.user@example.test','other reason',kd],/idempotency_mismatch/);await fail(del,[ids.d,'del.user@example.test','x',randomUUID()],/not_found/)});
await check('owner cannot delete self or another admin',async()=>{await fail(del,[ids.owner,'owner@example.test','x',randomUUID()],/moderation_self/);await fail(del,[ids.manager,'manager@example.test','x',randomUUID()],/moderation_admin_target/)});
const statusSQL=await sql('008_account_status_detail.sql');
async function err(q,args=[]){try{await db.query(q,args)}catch(e){return e}assert.fail('expected rejection')}
await check('008 installs once after 007',async()=>{await db.exec('reset role');await db.exec(statusSQL);let e;try{await db.exec(statusSQL)}catch(x){e=x}assert.match(String(e?.message),/keepit_008_already_installed/);await db.exec('rollback').catch(()=>{})});
await check('008 timed ban returns end time in detail and hint timed',async()=>{await as(ids.manager);await value(ban,[ids.b,30,'QA 008',randomUUID()]);const until=(await owner('select banned_until from auth.users where id=$1',[ids.b])).rows[0].banned_until;await as(ids.b);const e=await err('select public.keepit_v1_account()');assert.match(e.message,/account_banned/);assert.equal(e.hint,'timed');assert.ok(Math.abs(Date.parse(e.detail)-new Date(until).getTime())<1500,e.detail);assert.match(e.detail,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)});
await check('008 permanent ban hint permanent on gift and usage paths too',async()=>{await as(ids.c);for(const q of ['select public.keepit_v1_account()',"select public.keepit_v1_claim_gift('"+randomUUID()+"')","select public.keepit_v1_usage_reserve('"+randomUUID()+"','ocr',1,'"+'c'.repeat(64)+"')"]){const e=await err(q);assert.match(e.message,/account_banned/);assert.equal(e.hint,'permanent')}});
await check('008 deleted user with a still-valid token gets account_deleted',async()=>{await as(ids.d);for(const q of ['select public.keepit_v1_account()',"select public.keepit_v1_usage_reserve('"+randomUUID()+"','ocr',1,'"+'d'.repeat(64)+"')"])assert.match((await err(q)).message,/account_deleted/)});
await check('008 active users unaffected; anonymous still gets the old login error',async()=>{await as(ids.e);assert.equal((await value('select public.keepit_v1_account()')).entitlement.plan,'Free');await as(null);assert.match((await err('select public.keepit_v1_account()')).message,/verified_login_required/)});
await check('008 helper is private',async()=>{await as(ids.e);assert.match((await err("select keepit_admin.require_active_account(auth.uid())")).message,/permission denied/)});
await db.exec('reset role');
await check('private tables keep RLS and no client grants',async()=>{assert.equal(await value("select bool_and(relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='keepit_admin' and c.relkind='r'"),true);assert.equal(await value("select has_function_privilege('authenticated','keepit_admin.usage_reserve(uuid,uuid,text,integer,text)','execute')"),false)});
await check('public RPCs keep fixed empty search_path',async()=>assert.equal(await value("select bool_and(proconfig @> array['search_path=\"\"']) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (proname like 'keepit_admin_v1_%' or proname like 'keepit_v1_%')"),true));
}catch(e){fatal=e;console.error(e.message,e.stack)}
const report={artifact:'Keepit Admin SQL007 + SQL008',engine:'PGlite PostgreSQL WASM',migration_sha256:{'007':createHash('sha256').update(moderationSQL).digest('hex'),'008':createHash('sha256').update(await sql('008_account_status_detail.sql')).digest('hex')},pass:results.length,fail:fatal?1:0,tests:results,...(fatal?{error:fatal.message}:{})};
await writeFile(new URL('./moderation-validation.json',import.meta.url),JSON.stringify(report,null,2));await db.close();
console.log(`${report.pass} PASS / ${report.fail} FAIL`);if(fatal)process.exitCode=1;
