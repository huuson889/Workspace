-- KEEPIT ADMIN INSTALL 0.2.1 — EXISTING KEEPIT TEST PROJECT
-- User approved using the current Keepit test project (not a separate project).
-- Run this ENTIRE file ONCE in that project's trusted SQL Editor as postgres.
-- Adds only keepit_admin schema + new public RPCs. No owner is auto-provisioned.
-- No DROP/DELETE/UPDATE on existing Auth/Drive/pages/annotations data.
-- No change to OAuth settings, Drive functions/grants, or extension 3.5.724.
-- If any statement fails, the transaction must roll back; stop and share the error.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_install_v1',0));
do $preflight$
begin
 if to_regclass('auth.users') is null or to_regprocedure('auth.uid()') is null or to_regprocedure('auth.jwt()') is null then
  raise exception 'keepit_auth_dependencies_missing';
 end if;
 if to_regclass('public.keepit_drive_connections') is null then raise exception 'keepit_drive_vault_missing_check_project';end if;
 if to_regnamespace('keepit_admin') is not null then raise exception 'keepit_admin_already_exists_do_not_rerun';end if;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  (starts_with(p.proname,'keepit_admin_v1_') or starts_with(p.proname,'keepit_v1_'))) then raise exception 'keepit_admin_rpc_name_conflict';end if;
 if (select count(*) from pg_roles where rolname in ('anon','authenticated','service_role'))<>3 then raise exception 'supabase_roles_missing';end if;
 if not has_database_privilege(current_user,current_database(),'CREATE') or not has_schema_privilege(current_user,'public','CREATE') then raise exception 'trusted_migration_role_required';end if;
end $preflight$;

-- SOURCE: 001_entitlements_draft.sql
-- SHA256: 88dd3695b1f0539caa93e20fa25b1cfba2e4ab027a8e81de7ee10184e6a6680b
-- Additive migration. Does not alter Drive, pages, annotations or extension auth.
-- Run once with a database-owner migration connection, never from a browser.
create schema keepit_admin;
revoke all on schema keepit_admin from public, anon, authenticated, service_role;

create table keepit_admin.members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','manager','support')),
 enabled boolean not null default true,
 created_at timestamptz not null default clock_timestamp()
);
create table keepit_admin.plans (
 code text primary key check(code in ('Free','Pro','Ultra')),
 rank smallint not null unique,
 sync_data boolean not null,
 sync_originals boolean not null,
 quotas jsonb not null,
 check(not sync_originals or sync_data)
);
insert into keepit_admin.plans values
('Free',0,false,false,'{"pdf_day":5,"ocr_pages_day":30,"translate_day":10000,"translate_month":100000,"tts_day":5000,"tts_month":30000,"lessons_day":5,"lesson_max_minutes":5,"ai_minutes_day":2,"ai_minutes_month":10}'),
('Pro',1,true,false,'{"pdf_day":50,"ocr_pages_day":500,"translate_day":100000,"translate_month":1000000,"tts_day":30000,"tts_month":300000,"lessons_day":40,"lesson_max_minutes":5,"ai_minutes_day":15,"ai_minutes_month":120}'),
('Ultra',2,true,true,'{"pdf_day":null,"ocr_pages_day":2000,"translate_day":300000,"translate_month":3000000,"tts_day":100000,"tts_month":1000000,"lessons_day":100,"lesson_max_minutes":5,"ai_minutes_day":45,"ai_minutes_month":400}');
create table keepit_admin.accounts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 last_gift_claim_at timestamptz,
 trial_claimed_at timestamptz
);
create table keepit_admin.campaigns (
 id uuid primary key default gen_random_uuid(),
 created_by uuid not null,
 request_key uuid not null,
 request_payload jsonb not null,
 name text not null check(length(btrim(name)) between 1 and 80),
 reason text not null check(length(btrim(reason)) between 1 and 400),
 days smallint not null check(days in (2,3)),
 translate_chars integer not null default 20000 check(translate_chars between 0 and 20000),
 tts_chars integer not null default 5000 check(tts_chars between 0 and 5000),
 ai_minutes integer not null default 5 check(ai_minutes between 0 and 5),
 created_at timestamptz not null default clock_timestamp(),
 unique(created_by,request_key)
);
create table keepit_admin.recipients (
 campaign_id uuid not null references keepit_admin.campaigns(id),
 user_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','sent','skipped')),
 skip_reason text,
 primary key(campaign_id,user_id)
);
create table keepit_admin.offers (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null,
 user_id uuid not null,
 sent_at timestamptz not null,
 claim_by timestamptz not null,
 claimed_at timestamptz,
 revoked_at timestamptz,
 revoke_reason text,
 foreign key(campaign_id,user_id) references keepit_admin.recipients(campaign_id,user_id) on delete cascade,
 unique(campaign_id,user_id),
 check(claim_by=sent_at+interval '168 hours'),
 check(claimed_at is null or revoked_at is null),
 check(revoked_at is null or length(btrim(revoke_reason)) between 1 and 400)
);
create index offers_account_pending on keepit_admin.offers(user_id,claim_by) where claimed_at is null and revoked_at is null;
create table keepit_admin.entitlements (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 plan text not null references keepit_admin.plans(code) check(plan<>'Free'),
 source text not null check(source in ('manual','trial','gift','paid')),
 starts_at timestamptz not null,
 ends_at timestamptz,
 created_by uuid,
 request_key uuid,
 request_payload jsonb,
 reason text not null check(length(btrim(reason)) between 1 and 400),
 revoked_at timestamptz,
 revoke_reason text,
 gift_id uuid unique references keepit_admin.offers(id),
 budget jsonb,
 check(ends_at is null or ends_at>starts_at),
 check((source='gift')=(gift_id is not null)),
 check(source<>'gift' or (plan='Ultra' and ends_at is not null and budget is not null)),
 unique(created_by,request_key)
);
create index entitlements_account on keepit_admin.entitlements(user_id,starts_at,ends_at) where revoked_at is null;
create table keepit_admin.audit (
 id uuid primary key default gen_random_uuid(),
 time timestamptz not null default clock_timestamp(),
 actor_id uuid,
 actor_role text not null,
 action text not null,
 target_id uuid,
 detail jsonb not null default '{}',
 reason text not null check(length(btrim(reason)) between 1 and 1000),
 ref uuid references keepit_admin.audit(id)
);
create index audit_time on keepit_admin.audit(time desc,id);
-- No ordinary role has direct table access. All writes go through checked RPCs.
revoke all on all tables in schema keepit_admin from public,anon,authenticated,service_role;
alter table keepit_admin.members enable row level security;
alter table keepit_admin.plans enable row level security;
alter table keepit_admin.accounts enable row level security;
alter table keepit_admin.campaigns enable row level security;
alter table keepit_admin.recipients enable row level security;
alter table keepit_admin.offers enable row level security;
alter table keepit_admin.entitlements enable row level security;
alter table keepit_admin.audit enable row level security;

create function keepit_admin.protect_audit() returns trigger
language plpgsql set search_path='' as $$ begin raise exception 'audit_append_only'; end $$;
create trigger audit_immutable before update or delete or truncate on keepit_admin.audit
for each statement execute function keepit_admin.protect_audit();

create function keepit_admin.require_admin(p_write boolean default false) returns text
language plpgsql security definer set search_path='' as $$
declare r text;
begin
 select m.role into r from keepit_admin.members m join auth.users u on u.id=m.user_id
 where m.user_id=auth.uid() and m.enabled and u.email_confirmed_at is not null;
 if r is null or (p_write and r='support') then raise exception 'admin_forbidden' using errcode='42501'; end if;
 if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'admin_mfa_required' using errcode='42501'; end if;
 return r;
end $$;
create function keepit_admin.reason(p_reason text) returns text
language plpgsql immutable set search_path='' as $$ begin
 if p_reason is null or length(btrim(p_reason)) not between 1 and 400 then raise exception 'reason_required'; end if;
 return btrim(p_reason);
end $$;
create function keepit_admin.lock_account(p_user uuid) returns void
language plpgsql security definer set search_path='' as $$ begin
 insert into keepit_admin.accounts(user_id) values(p_user) on conflict do nothing;
 perform 1 from keepit_admin.accounts where user_id=p_user for update;
end $$;
create function keepit_admin.record(p_role text,p_action text,p_target uuid,p_detail jsonb,p_reason text,p_ref uuid default null) returns void
language sql security definer set search_path='' as $$
 insert into keepit_admin.audit(actor_id,actor_role,action,target_id,detail,reason,ref)
 values(auth.uid(),p_role,p_action,p_target,p_detail,p_reason,p_ref)
$$;
create function keepit_admin.effective(p_user uuid,p_at timestamptz) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('plan',p.code,'source',coalesce(e.source,'default'),'starts_at',e.starts_at,'ends_at',e.ends_at,
 'entitlement_id',e.id,'sync_data',p.sync_data,'sync_originals',p.sync_originals,'quotas',p.quotas,'budget',e.budget)
 from keepit_admin.plans p left join lateral (
  select x.* from keepit_admin.entitlements x join keepit_admin.plans q on q.code=x.plan
  where x.user_id=p_user and x.revoked_at is null and x.starts_at<=p_at and (x.ends_at is null or x.ends_at>p_at)
  order by q.rank desc,x.ends_at desc nulls first,x.id limit 1
 ) e on true where p.code=coalesce(e.plan,'Free')
$$;
create function keepit_admin.gift_block(p_user uuid,p_at timestamptz,p_pending boolean default true) returns text
language plpgsql stable security definer set search_path='' as $$ begin
 if not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null) then return 'email_unverified'; end if;
 if exists(select 1 from keepit_admin.entitlements where user_id=p_user and plan='Ultra' and revoked_at is null and ends_at is null) then return 'ultra_unlimited'; end if;
 if exists(select 1 from keepit_admin.accounts where user_id=p_user and last_gift_claim_at>p_at-interval '2160 hours') then return 'claimed_within_90_days'; end if;
 if p_pending and exists(select 1 from keepit_admin.offers where user_id=p_user and claimed_at is null and revoked_at is null and claim_by>p_at) then return 'gift_pending'; end if;
 return null;
end $$;

create function public.keepit_admin_v1_users(p_search text default '',p_limit integer default 50,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text; t timestamptz; result jsonb; begin
 r:=keepit_admin.require_admin(); t:=clock_timestamp();
 if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset<0 or coalesce(length(p_search),0)>200 then raise exception 'invalid_pagination'; end if;
 select coalesce(jsonb_agg(x),'[]') into result from (
  select u.id,u.email,u.created_at,u.email_confirmed_at is not null as email_verified,
   keepit_admin.effective(u.id,t) as entitlement,keepit_admin.gift_block(u.id,t) as gift_block
  from auth.users u where coalesce(p_search,'')='' or strpos(lower(coalesce(u.email,'')),lower(p_search))>0 or u.id::text=p_search
  order by u.created_at desc,u.id limit p_limit offset p_offset
 ) x;
 return jsonb_build_object('users',result,'server_time',t,'limit',p_limit,'offset',p_offset);
end $$;
create function public.keepit_admin_v1_grant(p_user uuid,p_plan text,p_end timestamptz,p_reason text,p_request uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare r text; why text; t timestamptz; payload jsonb; old keepit_admin.entitlements; result uuid;
begin
 r:=keepit_admin.require_admin(true); why:=keepit_admin.reason(p_reason);
 if p_user is null or p_request is null or p_plan is null or p_plan not in ('Pro','Ultra') then raise exception 'invalid_grant'; end if;
 perform keepit_admin.lock_account(p_user); t:=clock_timestamp();
 payload:=jsonb_build_object('user',p_user,'plan',p_plan,'end',p_end,'reason',why);
 -- Same actor/request is serialized independently of target to reject key reuse safely.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||p_request::text,0));
 select * into old from keepit_admin.entitlements where created_by=auth.uid() and request_key=p_request;
 if found then if old.request_payload<>payload then raise exception 'idempotency_mismatch'; end if; return old.id; end if;
 if p_end is not null and p_end<=t then raise exception 'invalid_end'; end if;
 insert into keepit_admin.entitlements(user_id,plan,source,starts_at,ends_at,created_by,request_key,request_payload,reason)
 values(p_user,p_plan,'manual',t,p_end,auth.uid(),p_request,payload,why) returning id into result;
 perform keepit_admin.record(r,'manual_grant',p_user,jsonb_build_object('id',result,'plan',p_plan,'ends_at',p_end),why);
 return result;
end $$;
create function public.keepit_admin_v1_revoke_grant(p_id uuid,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
declare r text; why text; e keepit_admin.entitlements;
begin
 r:=keepit_admin.require_admin(true);why:=keepit_admin.reason(p_reason);
 select * into e from keepit_admin.entitlements where id=p_id;
 if not found then raise exception 'not_found'; end if;
 perform keepit_admin.lock_account(e.user_id);
 if e.source<>'manual' then raise exception 'manual_only'; end if;
 update keepit_admin.entitlements set revoked_at=clock_timestamp(),revoke_reason=why where id=p_id and revoked_at is null;
 if not found then return false; end if;
 perform keepit_admin.record(r,'manual_revoke',e.user_id,jsonb_build_object('id',p_id),why);return true;
end $$;
create function public.keepit_admin_v1_campaign(p_name text,p_days integer,p_users uuid[],p_reason text,p_request uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare r text; why text; ids uuid[]; payload jsonb; old keepit_admin.campaigns; result uuid;
begin
 r:=keepit_admin.require_admin(true);why:=keepit_admin.reason(p_reason);
 if p_request is null or p_name is null or length(btrim(p_name)) not between 1 and 80 or p_days is null or p_days not in (2,3)
 or p_users is null or cardinality(p_users) not between 1 and 1000 or array_position(p_users,null) is not null then raise exception 'invalid_campaign'; end if;
 select array_agg(distinct id order by id) into ids from unnest(p_users) id;
 if exists(select 1 from unnest(ids) as candidate(user_id) where not exists(select 1 from auth.users u where u.id=candidate.user_id)) then raise exception 'unknown_user'; end if;
 payload:=jsonb_build_object('name',btrim(p_name),'days',p_days,'users',ids,'reason',why);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||p_request::text,0));
 select * into old from keepit_admin.campaigns where created_by=auth.uid() and request_key=p_request;
 if found then if old.request_payload<>payload then raise exception 'idempotency_mismatch'; end if; return old.id; end if;
 insert into keepit_admin.campaigns(created_by,request_key,request_payload,name,reason,days)
 values(auth.uid(),p_request,payload,btrim(p_name),why,p_days) returning id into result;
 insert into keepit_admin.recipients(campaign_id,user_id) select result,unnest(ids);
 perform keepit_admin.record(r,'campaign_create',result,jsonb_build_object('recipients',cardinality(ids),'days',p_days),why);
 return result;
end $$;
create function public.keepit_admin_v1_send(p_campaign uuid,p_limit integer default 100) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text; c keepit_admin.campaigns; item record; t timestamptz; block text; sent integer:=0; skipped integer:=0;
begin
 r:=keepit_admin.require_admin(true);
 if p_limit is null or p_limit not between 1 and 100 then raise exception 'invalid_batch'; end if;
 select * into c from keepit_admin.campaigns where id=p_campaign;
 if not found then raise exception 'not_found'; end if;
 for item in select * from keepit_admin.recipients where campaign_id=p_campaign and status='pending'
 order by user_id limit p_limit for update skip locked loop
  perform keepit_admin.lock_account(item.user_id);t:=clock_timestamp();block:=keepit_admin.gift_block(item.user_id,t);
  if block is null then
   insert into keepit_admin.offers(campaign_id,user_id,sent_at,claim_by) values(p_campaign,item.user_id,t,t+interval '168 hours');
   update keepit_admin.recipients set status='sent' where campaign_id=p_campaign and user_id=item.user_id;sent:=sent+1;
  else
   update keepit_admin.recipients set status='skipped',skip_reason=block where campaign_id=p_campaign and user_id=item.user_id;skipped:=skipped+1;
  end if;
 end loop;
 if sent+skipped>0 then perform keepit_admin.record(r,'campaign_send',p_campaign,jsonb_build_object('sent',sent,'skipped',skipped),c.reason); end if;
 return jsonb_build_object('sent',sent,'skipped',skipped,'pending',(select count(*) from keepit_admin.recipients where campaign_id=p_campaign and status='pending'));
end $$;
create function public.keepit_admin_v1_revoke_offers(p_campaign uuid,p_reason text) returns integer
language plpgsql security definer set search_path='' as $$
declare r text; why text; n integer;
begin
 r:=keepit_admin.require_admin(true);why:=keepit_admin.reason(p_reason);
 update keepit_admin.offers set revoked_at=clock_timestamp(),revoke_reason=why
 where campaign_id=p_campaign and claimed_at is null and revoked_at is null and claim_by>clock_timestamp();
 get diagnostics n=row_count;
 if n>0 then perform keepit_admin.record(r,'offers_revoke',p_campaign,jsonb_build_object('count',n),why); end if;
 return n;
end $$;
create function public.keepit_v1_claim_gift(p_offer uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); o keepit_admin.offers; c keepit_admin.campaigns; block text; t timestamptz; starts timestamptz; result uuid;
begin
 if who is null then raise exception 'login_required' using errcode='42501'; end if;
 select * into o from keepit_admin.offers where id=p_offer and user_id=who for update;
 if not found then raise exception 'not_found'; end if;
 perform keepit_admin.lock_account(who);t:=clock_timestamp();
 if o.claimed_at is not null then
  select id into result from keepit_admin.entitlements where gift_id=o.id;
  return jsonb_build_object('entitlement_id',result,'already_claimed',true);
 end if;
 if o.revoked_at is not null or o.claim_by<=t then raise exception 'gift_unavailable'; end if;
 block:=keepit_admin.gift_block(who,t,false);if block is not null then raise exception '%',block; end if;
 select * into c from keepit_admin.campaigns where id=o.campaign_id;
 select greatest(t,coalesce(max(ends_at),t)) into starts from keepit_admin.entitlements
 where user_id=who and plan='Ultra' and revoked_at is null and ends_at>t;
 insert into keepit_admin.entitlements(user_id,plan,source,starts_at,ends_at,reason,gift_id,budget)
 values(who,'Ultra','gift',starts,starts+make_interval(hours=>c.days*24),c.name,o.id,
 jsonb_build_object('translate',c.translate_chars,'tts',c.tts_chars,'ai_minutes',c.ai_minutes)) returning id into result;
 update keepit_admin.offers set claimed_at=t where id=o.id;
 update keepit_admin.accounts set last_gift_claim_at=t where user_id=who;
 perform keepit_admin.record('user','gift_claim',who,jsonb_build_object('gift',o.id,'entitlement',result,'starts_at',starts,'days',c.days),c.name);
 return jsonb_build_object('entitlement_id',result,'starts_at',starts,'ends_at',starts+make_interval(hours=>c.days*24),'already_claimed',false);
end $$;
create function public.keepit_v1_account() returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();t timestamptz:=clock_timestamp();items jsonb;
begin
 if who is null or not exists(select 1 from auth.users where id=who and email_confirmed_at is not null) then raise exception 'verified_login_required' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',c.name,'days',c.days,'claim_by',o.claim_by) order by o.sent_at),'[]') into items
 from keepit_admin.offers o join keepit_admin.campaigns c on c.id=o.campaign_id
 where o.user_id=who and o.claimed_at is null and o.revoked_at is null and o.claim_by>t;
 return jsonb_build_object('server_time',t,'entitlement',keepit_admin.effective(who,t),'pending_gifts',items,'gift_block',keepit_admin.gift_block(who,t,false));
end $$;
create function public.keepit_admin_v1_audit(p_limit integer default 50,p_before timestamptz default null,p_before_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();if p_limit is null or p_limit not between 1 and 200 then raise exception 'invalid_limit'; end if;
 if (p_before is null)<>(p_before_id is null) then raise exception 'invalid_cursor'; end if;
 select coalesce(jsonb_agg(x),'[]') into result from (select * from keepit_admin.audit where p_before is null or (time,id)<(p_before,p_before_id) order by time desc,id desc limit p_limit) x;
 return result;
end $$;
create function public.keepit_admin_v1_annotate(p_ref uuid,p_note text) returns void
language plpgsql security definer set search_path='' as $$ declare r text;begin
 r:=keepit_admin.require_admin(true);if p_note is null or length(btrim(p_note)) not between 1 and 1000 then raise exception 'note_required'; end if;
 if not exists(select 1 from keepit_admin.audit where id=p_ref) then raise exception 'not_found'; end if;
 perform keepit_admin.record(r,'audit_annotation',p_ref,'{}',btrim(p_note),p_ref);
end $$;
create function public.keepit_admin_v1_campaign_detail(p_campaign uuid) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;c keepit_admin.campaigns;rows jsonb;begin
 r:=keepit_admin.require_admin();select * into c from keepit_admin.campaigns where id=p_campaign;
 if not found then raise exception 'not_found'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('user_id',t.user_id,'email',u.email,'status',t.status,'skip_reason',t.skip_reason,
 'gift_id',o.id,'sent_at',o.sent_at,'claim_by',o.claim_by,'claimed_at',o.claimed_at,'revoked_at',o.revoked_at,
 'eligibility_now',keepit_admin.gift_block(t.user_id,clock_timestamp())) order by t.user_id),'[]') into rows
 from keepit_admin.recipients t join auth.users u on u.id=t.user_id left join keepit_admin.offers o on o.campaign_id=t.campaign_id and o.user_id=t.user_id
 where t.campaign_id=p_campaign;
 return jsonb_build_object('id',c.id,'name',c.name,'days',c.days,'reason',c.reason,'created_at',c.created_at,'recipients',rows);
end $$;
-- Revoke default PUBLIC execution, then expose only the explicit client API.
revoke all on all functions in schema keepit_admin from public,anon,authenticated,service_role;
revoke all on function public.keepit_admin_v1_users(text,integer,integer),public.keepit_admin_v1_grant(uuid,text,timestamptz,text,uuid),
 public.keepit_admin_v1_revoke_grant(uuid,text),public.keepit_admin_v1_campaign(text,integer,uuid[],text,uuid),
 public.keepit_admin_v1_send(uuid,integer),public.keepit_admin_v1_revoke_offers(uuid,text),public.keepit_v1_claim_gift(uuid),
 public.keepit_v1_account(),public.keepit_admin_v1_audit(integer,timestamptz,uuid),public.keepit_admin_v1_annotate(uuid,text),public.keepit_admin_v1_campaign_detail(uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.keepit_admin_v1_users(text,integer,integer),public.keepit_admin_v1_grant(uuid,text,timestamptz,text,uuid),
 public.keepit_admin_v1_revoke_grant(uuid,text),public.keepit_admin_v1_campaign(text,integer,uuid[],text,uuid),
 public.keepit_admin_v1_send(uuid,integer),public.keepit_admin_v1_revoke_offers(uuid,text),public.keepit_v1_claim_gift(uuid),
 public.keepit_v1_account(),public.keepit_admin_v1_audit(integer,timestamptz,uuid),public.keepit_admin_v1_annotate(uuid,text),public.keepit_admin_v1_campaign_detail(uuid)
 to authenticated;


-- SOURCE: 002_web_admin.sql
-- SHA256: 26a50de4e6206e9cd7bed0df2c4ac6d676d6903159d4127787a0b313add24e3b
-- No changes to extension, Google OAuth config, Drive vault, billing or usage counters.
create function public.keepit_admin_v1_access() returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;
begin
 select m.role into r from keepit_admin.members m join auth.users u on u.id=m.user_id
 where m.user_id=auth.uid() and m.enabled and u.email_confirmed_at is not null;
 if r is null then raise exception 'admin_forbidden' using errcode='42501'; end if;
 return jsonb_build_object('role',r,'aal2',(auth.jwt()->>'aal')='aal2','user_id',auth.uid());
end $$;

create function public.keepit_admin_v1_search_users(p_filters jsonb default '{}',p_limit integer default 50,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;t timestamptz:=clock_timestamp();result jsonb;f jsonb:=coalesce(p_filters,'{}');a date;b date;
begin
 r:=keepit_admin.require_admin();
 if jsonb_typeof(f)<>'object' or exists(select 1 from jsonb_object_keys(f) k where k not in ('search','plan','source','expiry','sync','gift','from','to','sort')) then raise exception 'invalid_filters'; end if;
 if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset<0 or length(coalesce(f->>'search',''))>200 then raise exception 'invalid_pagination';end if;
 if coalesce(f->>'plan','') not in ('','Free','Pro','Ultra') or coalesce(f->>'source','') not in ('','default','manual','gift','trial','paid')
 or coalesce(f->>'expiry','') not in ('','7','30','none','expired') or coalesce(f->>'sync','') not in ('','none','data','full')
 or coalesce(f->>'gift','') not in ('','eligible','blocked') or coalesce(f->>'sort','') not in ('','name','newest','expiry') then raise exception 'invalid_filters';end if;
 a:=nullif(f->>'from','')::date;b:=nullif(f->>'to','')::date;if a>b then raise exception 'invalid_date_range';end if;
 with base as (
  select u.id,u.email,u.created_at,u.email_confirmed_at is not null as email_verified,
  left(coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),u.email,u.id::text),200) as name,
  keepit_admin.effective(u.id,t) as entitlement,keepit_admin.gift_block(u.id,t) as gift_block,
  exists(select 1 from keepit_admin.entitlements e where e.user_id=u.id and e.revoked_at is null and e.ends_at<t) as has_expired
  from auth.users u
 ), matched as (
  select * from base x where
  (coalesce(f->>'search','')='' or strpos(lower(coalesce(x.email,'')||' '||x.name||' '||x.id::text),lower(f->>'search'))>0)
  and (coalesce(f->>'plan','')='' or x.entitlement->>'plan'=f->>'plan')
  and (coalesce(f->>'source','')='' or x.entitlement->>'source'=f->>'source')
  and (coalesce(f->>'expiry','')='' or (f->>'expiry'='none' and x.entitlement->>'ends_at' is null)
   or (f->>'expiry' in ('7','30') and (x.entitlement->>'ends_at')::timestamptz>t and (x.entitlement->>'ends_at')::timestamptz<=t+(case when f->>'expiry' in ('7','30') then (f->>'expiry')::int else null end)*interval '24 hours')
   or (f->>'expiry'='expired' and x.has_expired))
  and (coalesce(f->>'sync','')='' or (case when (x.entitlement->>'sync_originals')::boolean then 'full' when (x.entitlement->>'sync_data')::boolean then 'data' else 'none' end)=f->>'sync')
  and (coalesce(f->>'gift','')='' or (f->>'gift'='eligible' and x.gift_block is null) or (f->>'gift'='blocked' and x.gift_block is not null))
  and (a is null or x.created_at>=(a::timestamp at time zone 'UTC'))
  and (b is null or x.created_at<((b+1)::timestamp at time zone 'UTC'))
 ), paged as (
  select * from matched order by
   case when f->>'sort'='name' then name end asc,
   case when f->>'sort'='expiry' then (entitlement->>'ends_at')::timestamptz end asc nulls last,
   created_at desc,id limit p_limit offset p_offset
 ) select jsonb_build_object('users',coalesce((select jsonb_agg(p) from paged p),'[]'),
 'total',(select count(*) from matched),'all_total',(select count(*) from base),'server_time',t,
 'counts',jsonb_build_object('Free',(select count(*) from base where entitlement->>'plan'='Free'),'Pro',(select count(*) from base where entitlement->>'plan'='Pro'),'Ultra',(select count(*) from base where entitlement->>'plan'='Ultra'))) into result;
 return result;
end $$;
create function public.keepit_admin_v1_user(p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();
 select jsonb_build_object('id',u.id,'email',u.email,'created_at',u.created_at,'email_verified',u.email_confirmed_at is not null,
 'name',left(coalesce(u.raw_user_meta_data->>'full_name',u.raw_user_meta_data->>'name',u.email),200),
 'entitlement',keepit_admin.effective(u.id,clock_timestamp()),'gift_block',keepit_admin.gift_block(u.id,clock_timestamp()),
 'grants',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'plan',e.plan,'source',e.source,'starts_at',e.starts_at,'ends_at',e.ends_at,'reason',e.reason,'revoked_at',e.revoked_at) order by e.starts_at desc) from keepit_admin.entitlements e where e.user_id=u.id),'[]')) into result from auth.users u where u.id=p_user;
 if result is null then raise exception 'not_found';end if;return result;
end $$;
create function public.keepit_admin_v1_plans() returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();select jsonb_agg(p order by rank) into result from keepit_admin.plans p;return result;
end $$;
create function public.keepit_admin_v1_campaigns(p_limit integer default 50,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset<0 then raise exception 'invalid_pagination';end if;
 select jsonb_build_object('total',(select count(*) from keepit_admin.campaigns),'campaigns',coalesce(jsonb_agg(x),'[]')) into result from (
 select c.id,c.name,c.days,c.created_at,
 (select count(*) from keepit_admin.recipients t where t.campaign_id=c.id and t.status='pending') as pending,
 (select count(*) from keepit_admin.recipients t where t.campaign_id=c.id and t.status='skipped') as skipped,
 (select count(*) from keepit_admin.offers o where o.campaign_id=c.id) as sent,
 (select count(*) from keepit_admin.offers o where o.campaign_id=c.id and o.claimed_at is not null) as claimed,
 (select count(*) from keepit_admin.offers o where o.campaign_id=c.id and o.revoked_at is not null) as revoked
 from keepit_admin.campaigns c order by c.created_at desc,c.id limit p_limit offset p_offset) x;return result;
end $$;
create function public.keepit_admin_v1_audit_search(p_search text default '',p_action text default '',p_from date default null,p_to date default null,p_limit integer default 50,p_before timestamptz default null,p_before_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();if p_limit is null or p_limit not between 1 and 200 or length(coalesce(p_search,''))>200 or length(coalesce(p_action,''))>100 then raise exception 'invalid_filters';end if;
 if (p_before is null)<>(p_before_id is null) then raise exception 'invalid_cursor';end if;if p_from>p_to then raise exception 'invalid_date_range';end if;
 select coalesce(jsonb_agg(x),'[]') into result from (
 select * from keepit_admin.audit a where (coalesce(p_search,'')='' or strpos(lower(a.action||' '||coalesce(a.target_id::text,'')||' '||a.detail::text||' '||a.reason||' '||coalesce(a.actor_id::text,'')),lower(p_search))>0)
 and (coalesce(p_action,'')='' or a.action=p_action)
 and (p_from is null or a.time>=(p_from::timestamp at time zone 'UTC'))
 and (p_to is null or a.time<((p_to+1)::timestamp at time zone 'UTC'))
 and (p_before is null or (a.time,a.id)<(p_before,p_before_id)) order by a.time desc,a.id desc limit p_limit) x;return result;
end $$;
create function public.keepit_admin_v1_preview_gifts(p_users uuid[]) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();if p_users is null or cardinality(p_users) not between 1 and 1000 or array_position(p_users,null) is not null then raise exception 'invalid_campaign';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'email',u.email,'name',left(coalesce(u.raw_user_meta_data->>'full_name',u.email),200),'gift_block',keepit_admin.gift_block(u.id,clock_timestamp())) order by u.email),'[]') into result from auth.users u where u.id=any(p_users);
 if jsonb_array_length(result)<>(select count(distinct x) from unnest(p_users) x) then raise exception 'unknown_user';end if;return result;
end $$;
revoke all on function public.keepit_admin_v1_access(),public.keepit_admin_v1_search_users(jsonb,integer,integer),public.keepit_admin_v1_user(uuid),public.keepit_admin_v1_plans(),public.keepit_admin_v1_preview_gifts(uuid[]),public.keepit_admin_v1_campaigns(integer,integer),public.keepit_admin_v1_audit_search(text,text,date,date,integer,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.keepit_admin_v1_access(),public.keepit_admin_v1_search_users(jsonb,integer,integer),public.keepit_admin_v1_user(uuid),public.keepit_admin_v1_plans(),public.keepit_admin_v1_preview_gifts(uuid[]),public.keepit_admin_v1_campaigns(integer,integer),public.keepit_admin_v1_audit_search(text,text,date,date,integer,timestamptz,uuid) to authenticated;


-- Request PostgREST to refresh only its schema cache after commit.
notify pgrst, 'reload schema';
commit;
-- Installation status only, no credentials or user rows.
select 'keepit_admin_0_2_1_installed' as status,
 (select count(*) from pg_tables where schemaname='keepit_admin') as admin_table_count,
 (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (starts_with(p.proname,'keepit_admin_v1_') or starts_with(p.proname,'keepit_v1_'))) as admin_rpc_count,
 (select count(*) from keepit_admin.members) as admin_member_count,
 to_regclass('public.keepit_drive_connections') as drive_vault;
