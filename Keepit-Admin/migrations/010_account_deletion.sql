-- Keepit Admin SQL010 (Admin 0.2.13, extension 3.5.786): account deletion with a 30-day grace period.
-- Run ONCE in the EXISTING project, after 009, with the database owner (SQL Editor).
--  * The user can delete their own account in the extension (Settings -> Account). Everything is deleted
--    after 30 days (account, plan, gifts, usage history and the Keepit backup in Google Drive). Signing in
--    again before that date offers "Restore account".
--  * An admin (owner) delete also waits 30 days, but only an admin can restore it. "Delete now" (owner) skips
--    the wait. Optional "block sign-up again": a fingerprint (SHA-256 of the email and of the Google subject,
--    never the plain email) refuses a new account with the same Google account.
--  * The account row and Drive grant stay until the purge, so a restore brings back everything.
--  * Purge: Edge Function keepit-account-purge (hourly) calls keepit_service_account_purge_due and then
--    deletes the Drive appData files of each purged account with the grant kept in drive_purge_queue.
--  * Tombstones (keepit_admin.deleted_accounts) keep: masked email, fingerprints, who/when/why, block flag.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_upgrade_010',0));
do $$ begin
 if to_regclass('keepit_admin.account_bans') is null then raise exception 'keepit_009_required';end if;
 if to_regclass('keepit_admin.account_deletions') is not null then raise exception 'keepit_010_already_installed';end if;
end $$;

alter table keepit_admin.moderation_changes drop constraint if exists moderation_changes_action_check;
alter table keepit_admin.moderation_changes add constraint moderation_changes_action_check
 check(action in ('ban','unban','delete','restore','unblock'));

-- Pending deletion (account still exists). source user = the user asked (they may restore by signing in);
-- source admin = an owner deleted it (only an admin may restore).
create table keepit_admin.account_deletions(
 user_id uuid primary key references auth.users(id) on delete cascade,
 source text not null check(source in ('user','admin')),
 requested_at timestamptz not null default clock_timestamp(),
 purge_after timestamptz not null,
 block_signup boolean not null default false,
 reason text,
 requested_by uuid
);
create index account_deletions_due on keepit_admin.account_deletions(purge_after);
-- Deleted accounts (after purge). No FK: the auth user is gone.
create table keepit_admin.deleted_accounts(
 id bigint generated always as identity primary key,
 user_id uuid not null,
 masked_email text,
 email_hash text,
 google_sub_hash text,
 source text not null check(source in ('user','admin')),
 reason text,
 requested_at timestamptz,
 deleted_at timestamptz not null default clock_timestamp(),
 deleted_by uuid,
 blocked boolean not null default false,
 unblocked_at timestamptz,
 unblocked_by uuid,
 drive_status text not null default 'none' check(drive_status in ('none','queued','deleted','grant_missing','failed'))
);
create index deleted_accounts_user on keepit_admin.deleted_accounts(user_id);
create index deleted_accounts_email on keepit_admin.deleted_accounts(email_hash) where blocked;
create index deleted_accounts_sub on keepit_admin.deleted_accounts(google_sub_hash) where blocked;
create index deleted_accounts_time on keepit_admin.deleted_accounts(deleted_at desc,id desc);
-- Encrypted Drive grant (same cipher as public.keepit_drive_connections, AAD = owner id + Google sub),
-- kept only until the Edge function has deleted the Keepit appData files.
create table keepit_admin.drive_purge_queue(
 id bigint generated always as identity primary key,
 tombstone_id bigint references keepit_admin.deleted_accounts(id) on delete set null,
 owner_id uuid not null,
 google_sub text not null,
 cipher text not null,
 queued_at timestamptz not null default clock_timestamp(),
 attempts integer not null default 0,
 claimed_until timestamptz
);
alter table keepit_admin.account_deletions enable row level security;
alter table keepit_admin.deleted_accounts enable row level security;
alter table keepit_admin.drive_purge_queue enable row level security;
revoke all on keepit_admin.account_deletions,keepit_admin.deleted_accounts,keepit_admin.drive_purge_queue from public,anon,authenticated,service_role;

create function keepit_admin.iso(p_at timestamptz) returns text
language sql immutable set search_path='' as $$ select to_char(p_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') $$;
create function keepit_admin.fingerprint(p_value text) returns text
language sql immutable set search_path='' as $$
 select case when nullif(btrim(coalesce(p_value,'')),'') is null then null
  else encode(sha256(convert_to(lower(btrim(p_value)),'UTF8')),'hex') end
$$;
create function keepit_admin.google_sub(p_user uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare s text;
begin
 select coalesce(nullif(i.identity_data->>'sub',''),i.provider_id) into s from auth.identities i
  where i.user_id=p_user and i.provider='google' order by i.created_at nulls last limit 1;
 return s;
exception when others then return null;
end $$;
-- A NEW account that matches a blocked deleted account (email or Google subject).
create function keepit_admin.blocked_signup(p_email text,p_sub text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from keepit_admin.deleted_accounts t where t.blocked and
  ((t.email_hash is not null and t.email_hash=keepit_admin.fingerprint(p_email)) or
   (t.google_sub_hash is not null and t.google_sub_hash=keepit_admin.fingerprint(p_sub))))
$$;
create function keepit_admin.blocked_user(p_user uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare e text;
begin
 if not exists(select 1 from keepit_admin.deleted_accounts where blocked) then return false;end if;
 select u.email into e from auth.users u where u.id=p_user;
 if not found then return false;end if;
 return keepit_admin.blocked_signup(e,keepit_admin.google_sub(p_user));
end $$;

-- Every Keepit RPC (account, gift, usage for user and Edge) goes through this helper (SQL007/008/009).
create or replace function keepit_admin.require_active_account(p_user uuid) returns void
language plpgsql stable security definer set search_path='' as $$
declare b timestamptz;t timestamptz:=clock_timestamp();d keepit_admin.account_deletions;gone boolean;
begin
 if p_user is null then return;end if;
 if not exists(select 1 from auth.users u where u.id=p_user) then
  select x.blocked into gone from keepit_admin.deleted_accounts x where x.user_id=p_user order by x.id desc limit 1;
  raise exception 'account_deleted' using errcode='42501',hint=case when gone then 'blocked' else 'deleted' end;
 end if;
 select * into d from keepit_admin.account_deletions where user_id=p_user;
 if found then
  if d.source='user' then
   raise exception 'account_pending_deletion' using errcode='42501',detail=keepit_admin.iso(d.purge_after),hint='user';
  end if;
  raise exception 'account_deleted' using errcode='42501',detail=keepit_admin.iso(d.purge_after),
   hint=case when d.block_signup then 'blocked' else 'admin' end;
 end if;
 b:=keepit_admin.banned_until(p_user);
 if b is not null then
  raise exception 'account_banned' using errcode='42501',detail=keepit_admin.iso(b),
   hint=case when b>t+interval '50 years' then 'permanent' else 'timed' end;
 end if;
end $$;

-- Hard delete now: tombstone, keep the encrypted Drive grant for the Edge purge, delete the auth user
-- (every per-user Keepit row cascades). Returns the tombstone id.
create function keepit_admin.purge_account(p_user uuid,p_by uuid,p_source text,p_reason text,p_block boolean,p_requested timestamptz) returns bigint
language plpgsql security definer set search_path='' as $$
declare u auth.users;tid bigint;n integer:=0;
begin
 select * into u from auth.users where id=p_user for update;
 if not found then return null;end if;
 insert into keepit_admin.deleted_accounts(user_id,masked_email,email_hash,google_sub_hash,source,reason,requested_at,deleted_by,blocked)
 values(p_user,keepit_admin.mask_email(u.email),keepit_admin.fingerprint(u.email),keepit_admin.fingerprint(keepit_admin.google_sub(p_user)),
  coalesce(p_source,'admin'),p_reason,coalesce(p_requested,clock_timestamp()),p_by,coalesce(p_block,false)) returning id into tid;
 if to_regclass('public.keepit_drive_connections') is not null then
  execute 'insert into keepit_admin.drive_purge_queue(tombstone_id,owner_id,google_sub,cipher)
   select $1,c.owner_id,c.google_sub,c.cipher from public.keepit_drive_connections c
   where c.owner_id=$2 and c.cipher is not null and c.google_sub is not null' using tid,p_user;
  get diagnostics n=row_count;
  if n>0 then update keepit_admin.deleted_accounts set drive_status='queued' where id=tid;end if;
 end if;
 delete from auth.users where id=p_user;
 return tid;
end $$;

-- Owner only. Default: schedule (30 days, only an admin can restore). p_immediate: delete now.
create function public.keepit_admin_v2_delete_user(p_user uuid,p_email text,p_reason text,p_request uuid,p_block boolean default false,p_immediate boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;payload jsonb;result jsonb;u auth.users;d keepit_admin.account_deletions;t timestamptz:=clock_timestamp();tid bigint;block boolean;
begin
 r:=keepit_admin.require_admin(true);
 if r<>'owner' then raise exception 'owner_delete_required' using errcode='42501';end if;
 why:=keepit_admin.reason(p_reason);
 payload:=jsonb_build_object('user',p_user,'email',lower(btrim(coalesce(p_email,''))),'reason',why,'block',coalesce(p_block,false),'immediate',coalesce(p_immediate,false));
 result:=keepit_admin.moderation_replay(p_request,'delete',payload);
 if result is not null then return result;end if;
 u:=keepit_admin.moderation_target(p_user);
 if u.email is null or lower(u.email)<>lower(btrim(coalesce(p_email,''))) then raise exception 'delete_confirm_mismatch';end if;
 perform keepit_admin.lock_account(p_user);
 select * into d from keepit_admin.account_deletions where user_id=p_user for update;
 block:=coalesce(p_block,false) or coalesce(d.block_signup,false);
 if coalesce(p_immediate,false) then
  perform keepit_admin.record(r,'user_delete_now',p_user,jsonb_build_object('email',keepit_admin.mask_email(u.email),'created_at',u.created_at,
   'entitlement',keepit_admin.effective(p_user,t)->>'plan','blocked',block,'was_pending',d.user_id is not null),why);
  tid:=keepit_admin.purge_account(p_user,auth.uid(),coalesce(d.source,'admin'),why,block,d.requested_at);
  result:=jsonb_build_object('user_id',p_user,'deleted',true,'scheduled',false,'blocked',block,'tombstone',tid,'replayed',false);
 else
  insert into keepit_admin.account_deletions(user_id,source,requested_at,purge_after,block_signup,reason,requested_by)
  values(p_user,'admin',t,t+interval '30 days',block,why,auth.uid())
  on conflict(user_id) do update set source='admin',block_signup=excluded.block_signup,reason=excluded.reason,requested_by=excluded.requested_by
  returning * into d;
  perform keepit_admin.record(r,'user_delete',p_user,jsonb_build_object('email',keepit_admin.mask_email(u.email),'purge_after',d.purge_after,'blocked',block),why);
  result:=jsonb_build_object('user_id',p_user,'deleted',false,'scheduled',true,'purge_after',d.purge_after,'blocked',block,'replayed',false);
 end if;
 insert into keepit_admin.moderation_changes(actor_id,request_key,user_id,action,payload,result)
 values(auth.uid(),p_request,p_user,'delete',payload||jsonb_build_object('email',keepit_admin.mask_email(payload->>'email')),result);
 return result;
end $$;
-- Admin 0.2.12 keeps working: its delete now schedules (30 days, no block).
create or replace function public.keepit_admin_v1_delete_user(p_user uuid,p_email text,p_reason text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$ begin
 return public.keepit_admin_v2_delete_user(p_user,p_email,p_reason,p_request,false,false);
end $$;

-- Owner only: cancel a pending deletion (user or admin source). Everything is still there.
create function public.keepit_admin_v1_restore_user(p_user uuid,p_reason text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;payload jsonb;result jsonb;d keepit_admin.account_deletions;
begin
 r:=keepit_admin.require_admin(true);
 if r<>'owner' then raise exception 'owner_delete_required' using errcode='42501';end if;
 why:=keepit_admin.reason(p_reason);
 payload:=jsonb_build_object('user',p_user,'reason',why);
 result:=keepit_admin.moderation_replay(p_request,'restore',payload);
 if result is not null then return result;end if;
 perform keepit_admin.moderation_target(p_user);
 perform keepit_admin.lock_account(p_user);
 delete from keepit_admin.account_deletions where user_id=p_user returning * into d;
 result:=jsonb_build_object('user_id',p_user,'changed',d.user_id is not null,'replayed',false);
 insert into keepit_admin.moderation_changes(actor_id,request_key,user_id,action,payload,result)values(auth.uid(),p_request,p_user,'restore',payload,result);
 if d.user_id is not null then perform keepit_admin.record(r,'user_restore',p_user,jsonb_build_object('source',d.source,'purge_after',d.purge_after),why);end if;
 return result;
end $$;

-- Any admin role may read. Search: full email (fingerprint), masked email, UUID or reason.
create function public.keepit_admin_v1_deleted_accounts(p_search text default '',p_limit integer default 50,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r text;s text:=btrim(coalesce(p_search,''));h text;result jsonb;
begin
 r:=keepit_admin.require_admin();
 if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset<0 or length(s)>200 then raise exception 'invalid_pagination';end if;
 h:=case when strpos(s,'@')>1 then keepit_admin.fingerprint(s) end;
 with m as (
  select * from keepit_admin.deleted_accounts x where s='' or x.email_hash=h
   or strpos(lower(coalesce(x.masked_email,'')||' '||x.user_id::text||' '||coalesce(x.reason,'')),lower(s))>0
 ) select jsonb_build_object(
  'rows',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'user_id',p.user_id,'masked_email',p.masked_email,'source',p.source,'reason',p.reason,
   'requested_at',p.requested_at,'deleted_at',p.deleted_at,'blocked',p.blocked,'unblocked_at',p.unblocked_at,'drive_status',p.drive_status) order by p.deleted_at desc,p.id desc)
   from (select * from m order by deleted_at desc,id desc limit p_limit offset p_offset) p),'[]'::jsonb),
  'total',(select count(*) from m),'all_total',(select count(*) from keepit_admin.deleted_accounts),
  'blocked_total',(select count(*) from keepit_admin.deleted_accounts where blocked)) into result;
 return result;
end $$;

-- Owner only: allow a blocked deleted account to sign up again (as a new account).
create function public.keepit_admin_v1_unblock_deleted(p_id bigint,p_reason text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;payload jsonb;result jsonb;x keepit_admin.deleted_accounts;
begin
 r:=keepit_admin.require_admin(true);
 if r<>'owner' then raise exception 'owner_delete_required' using errcode='42501';end if;
 why:=keepit_admin.reason(p_reason);
 if p_id is null then raise exception 'invalid_request';end if;
 payload:=jsonb_build_object('tombstone',p_id,'reason',why);
 result:=keepit_admin.moderation_replay(p_request,'unblock',payload);
 if result is not null then return result;end if;
 select * into x from keepit_admin.deleted_accounts where id=p_id for update;
 if not found then raise exception 'not_found';end if;
 update keepit_admin.deleted_accounts set blocked=false,unblocked_at=clock_timestamp(),unblocked_by=auth.uid() where id=p_id and blocked;
 result:=jsonb_build_object('id',p_id,'changed',x.blocked,'replayed',false);
 insert into keepit_admin.moderation_changes(actor_id,request_key,user_id,action,payload,result)values(auth.uid(),p_request,x.user_id,'unblock',payload,result);
 if x.blocked then perform keepit_admin.record(r,'user_unblock',x.user_id,jsonb_build_object('email',x.masked_email,'tombstone',p_id),why);end if;
 return result;
end $$;

-- The user deletes their own account (extension Settings). Must repeat the account email.
create function public.keepit_v1_account_delete_request(p_email text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();u auth.users;d keepit_admin.account_deletions;t timestamptz:=clock_timestamp();
begin
 if me is null then raise exception 'verified_login_required' using errcode='42501';end if;
 select * into d from keepit_admin.account_deletions where user_id=me;
 if found and d.source='user' then return jsonb_build_object('purge_after',d.purge_after,'requested_at',d.requested_at,'replayed',true);end if;
 perform keepit_admin.require_active_account(me);
 select * into u from auth.users where id=me;
 if u.email is null or lower(u.email)<>lower(btrim(coalesce(p_email,''))) then raise exception 'delete_confirm_mismatch';end if;
 if exists(select 1 from keepit_admin.members where user_id=me) then raise exception 'moderation_admin_target';end if;
 perform keepit_admin.lock_account(me);
 insert into keepit_admin.account_deletions(user_id,source,requested_at,purge_after,block_signup,reason,requested_by)
 values(me,'user',t,t+interval '30 days',false,'Người dùng tự yêu cầu xoá',me) returning * into d;
 perform keepit_admin.record('user','user_self_delete',me,jsonb_build_object('email',keepit_admin.mask_email(u.email),'purge_after',d.purge_after),'Người dùng tự yêu cầu xoá trong extension');
 return jsonb_build_object('purge_after',d.purge_after,'requested_at',d.requested_at,'replayed',false);
end $$;
-- Signing in again during the 30 days: the user restores their own (user-source) deletion.
create function public.keepit_v1_account_restore() returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();d keepit_admin.account_deletions;
begin
 if me is null then raise exception 'verified_login_required' using errcode='42501';end if;
 select * into d from keepit_admin.account_deletions where user_id=me for update;
 if not found then perform keepit_admin.require_active_account(me);return jsonb_build_object('restored',false);end if;
 if d.source<>'user' then perform keepit_admin.require_active_account(me);end if;
 delete from keepit_admin.account_deletions where user_id=me;
 perform keepit_admin.record('user','user_self_restore',me,jsonb_build_object('purge_after',d.purge_after),'Người dùng khôi phục tài khoản khi đăng nhập lại');
 return jsonb_build_object('restored',true);
end $$;

-- Admin list/detail: deletion state + account status filter (server side, before pagination).
create function keepit_admin.deletion_json(p_user uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('source',d.source,'requested_at',d.requested_at,'purge_after',d.purge_after,'blocked',d.block_signup,'reason',d.reason)
 from keepit_admin.account_deletions d where d.user_id=p_user
$$;
create or replace function public.keepit_admin_v1_user(p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$ declare result jsonb;begin
 result:=keepit_admin.keepit_admin_v1_user_006(p_user);
 return result||jsonb_build_object('banned_until',keepit_admin.banned_until(p_user),
  'admin_role',(select m.role from keepit_admin.members m where m.user_id=p_user),
  'deletion',keepit_admin.deletion_json(p_user));
end $$;
create or replace function public.keepit_admin_v1_search_users(p_filters jsonb default '{}',p_limit integer default 50,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;t timestamptz:=clock_timestamp();result jsonb;f jsonb:=coalesce(p_filters,'{}');a date;b date;
begin
 r:=keepit_admin.require_admin();
 if jsonb_typeof(f)<>'object' or exists(select 1 from jsonb_object_keys(f) k where k not in ('search','plan','source','expiry','sync','gift','from','to','sort','status')) then raise exception 'invalid_filters'; end if;
 if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset<0 or length(coalesce(f->>'search',''))>200 then raise exception 'invalid_pagination';end if;
 if coalesce(f->>'plan','') not in ('','Free','Pro','Ultra') or coalesce(f->>'source','') not in ('','default','manual','gift','trial','paid')
 or coalesce(f->>'expiry','') not in ('','7','30','none','expired') or coalesce(f->>'sync','') not in ('','none','data','full')
 or coalesce(f->>'gift','') not in ('','eligible','blocked') or coalesce(f->>'sort','') not in ('','name','newest','expiry')
 or coalesce(f->>'status','') not in ('','active','banned','banned_timed','banned_permanent','pending') then raise exception 'invalid_filters';end if;
 a:=nullif(f->>'from','')::date;b:=nullif(f->>'to','')::date;if a>b then raise exception 'invalid_date_range';end if;
 with base as (
  select u.id,u.email,u.created_at,u.email_confirmed_at is not null as email_verified,
  left(coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),u.email,u.id::text),200) as name,
  keepit_admin.effective(u.id,t) as entitlement,keepit_admin.gift_block(u.id,t) as gift_block,
  exists(select 1 from keepit_admin.entitlements e where e.user_id=u.id and e.revoked_at is null and e.ends_at<t) as has_expired,
  bn.banned_until,
  case when d.user_id is null then null else jsonb_build_object('source',d.source,'requested_at',d.requested_at,'purge_after',d.purge_after,'blocked',d.block_signup) end as deletion
  from auth.users u
  left join keepit_admin.account_bans bn on bn.user_id=u.id and bn.banned_until>t
  left join keepit_admin.account_deletions d on d.user_id=u.id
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
  and (coalesce(f->>'status','')=''
   or (f->>'status'='active' and x.banned_until is null and x.deletion is null)
   or (f->>'status'='banned' and x.banned_until is not null and x.deletion is null)
   or (f->>'status'='banned_timed' and x.banned_until is not null and x.banned_until<=t+interval '50 years' and x.deletion is null)
   or (f->>'status'='banned_permanent' and x.banned_until>t+interval '50 years' and x.deletion is null)
   or (f->>'status'='pending' and x.deletion is not null))
  and (a is null or x.created_at>=(a::timestamp at time zone 'UTC'))
  and (b is null or x.created_at<((b+1)::timestamp at time zone 'UTC'))
 ), paged as (
  select * from matched order by
   case when f->>'status'='pending' then (deletion->>'purge_after')::timestamptz end asc nulls last,
   case when f->>'status' in ('banned','banned_timed') then banned_until end asc nulls last,
   case when f->>'sort'='name' then name end asc,
   case when f->>'sort'='expiry' then (entitlement->>'ends_at')::timestamptz end asc nulls last,
   created_at desc,id limit p_limit offset p_offset
 ) select jsonb_build_object('users',coalesce((select jsonb_agg(p) from paged p),'[]'),
 'total',(select count(*) from matched),'all_total',(select count(*) from base),'server_time',t,
 'counts',jsonb_build_object('Free',(select count(*) from base where entitlement->>'plan'='Free'),'Pro',(select count(*) from base where entitlement->>'plan'='Pro'),'Ultra',(select count(*) from base where entitlement->>'plan'='Ultra')),
 'status_counts',jsonb_build_object('active',(select count(*) from base where banned_until is null and deletion is null),
  'banned',(select count(*) from base where banned_until is not null and deletion is null),
  'banned_timed',(select count(*) from base where banned_until is not null and banned_until<=t+interval '50 years' and deletion is null),
  'banned_permanent',(select count(*) from base where banned_until>t+interval '50 years' and deletion is null),
  'pending',(select count(*) from base where deletion is not null),
  'deleted',(select count(*) from keepit_admin.deleted_accounts))) into result;
 return result;
end $$;

-- Supabase Auth "Custom Access Token" hook (replaces SQL009's). Sign-in/refresh is refused for:
--  admin-pending deletion  -> 'account_deleted|<purge UTC>|admin|blocked'
--  ban                     -> 'account_banned|<end UTC>|permanent|timed' (SQL009)
--  new account of a blocked deleted account -> 'account_blocked'
-- A user-pending deletion is allowed (the extension then offers "Restore account").
create or replace function public.keepit_auth_token_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid;d keepit_admin.account_deletions;b timestamptz;deny text;
begin
 begin
  u:=(event->>'user_id')::uuid;
  select * into d from keepit_admin.account_deletions where user_id=u;
  if found and d.source='admin' then
   deny:='account_deleted|'||keepit_admin.iso(d.purge_after)||'|'||case when d.block_signup then 'blocked' else 'admin' end;
  else
   b:=keepit_admin.banned_until(u);
   if b is not null then
    deny:='account_banned|'||keepit_admin.iso(b)||'|'||case when b>clock_timestamp()+interval '50 years' then 'permanent' else 'timed' end;
   elsif keepit_admin.blocked_user(u) then
    deny:='account_blocked';
   end if;
  end if;
 exception when others then return event;
 end;
 if deny is null then return event;end if;
 return jsonb_build_object('error',jsonb_build_object('http_code',403,'message',deny));
end $$;
-- Supabase Auth "Before User Created" hook: refuses the sign-up of a blocked deleted account
-- before any auth user is created. Optional (the token hook above also refuses).
create function public.keepit_before_user_created_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare e text;s text;
begin
 begin
  e:=event->'user'->>'email';
  select coalesce(nullif(i->'identity_data'->>'sub',''),nullif(i->>'provider_id','')) into s
   from jsonb_array_elements(coalesce(event->'user'->'identities','[]'::jsonb)) i where i->>'provider'='google' limit 1;
  s:=coalesce(s,nullif(event->'user'->'user_metadata'->>'sub',''),nullif(event->'user'->'user_metadata'->>'provider_id',''));
  if keepit_admin.blocked_signup(e,s) then
   return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','account_blocked'));
  end if;
 exception when others then return '{}'::jsonb;
 end;
 return '{}'::jsonb;
end $$;

-- Edge keepit-account-purge (service role only).
create function public.keepit_service_account_purge_due(p_limit integer default 20) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d keepit_admin.account_deletions;n integer:=0;o integer:=0;x record;
begin
 if p_limit is null or p_limit not between 1 and 200 then raise exception 'invalid_request';end if;
 for d in select * from keepit_admin.account_deletions where purge_after<=clock_timestamp() order by purge_after limit p_limit for update skip locked loop
  perform keepit_admin.record('system','account_purge',d.user_id,jsonb_build_object('source',d.source,'blocked',d.block_signup,'purge_after',d.purge_after),'Hết 30 ngày chờ xoá');
  perform keepit_admin.purge_account(d.user_id,null,d.source,d.reason,d.block_signup,d.requested_at);
  n:=n+1;
 end loop;
 -- New accounts of a blocked deleted account (created while the Before User Created hook was off).
 if exists(select 1 from keepit_admin.deleted_accounts where blocked) then
  for x in select u.id from auth.users u join keepit_admin.deleted_accounts t on t.blocked and u.created_at>t.deleted_at
    and (t.email_hash=keepit_admin.fingerprint(u.email) or t.google_sub_hash=keepit_admin.fingerprint(keepit_admin.google_sub(u.id)))
   where not exists(select 1 from keepit_admin.members m where m.user_id=u.id) group by u.id limit p_limit loop
   perform keepit_admin.record('system','blocked_signup_removed',x.id,'{}'::jsonb,'Tài khoản đã xoá bị chặn đăng ký lại');
   delete from auth.users where id=x.id;
   o:=o+1;
  end loop;
 end if;
 return jsonb_build_object('purged',n,'blocked_removed',o,'drive_queue',(select count(*) from keepit_admin.drive_purge_queue));
end $$;
create function public.keepit_service_drive_purge_claim(p_limit integer default 5) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if p_limit is null or p_limit not between 1 and 50 then raise exception 'invalid_request';end if;
 with c as (
  select q.id from keepit_admin.drive_purge_queue q where q.claimed_until is null or q.claimed_until<clock_timestamp()
  order by q.queued_at limit p_limit for update skip locked
 ), u as (
  update keepit_admin.drive_purge_queue q set attempts=q.attempts+1,claimed_until=clock_timestamp()+interval '15 minutes'
  from c where q.id=c.id returning q.*
 ) select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'owner_id',u.owner_id,'google_sub',u.google_sub,'cipher',u.cipher,'attempts',u.attempts,
   -- Revoking would also cut the Drive grant of a NEW Keepit account of the same Google account.
   'revoke',to_regclass('public.keepit_drive_connections') is null or not keepit_admin.live_drive_grant(u.google_sub,u.owner_id))),'[]'::jsonb) into result from u;
 return result;
end $$;
create function keepit_admin.live_drive_grant(p_sub text,p_owner uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare found_it boolean:=false;
begin
 if to_regclass('public.keepit_drive_connections') is null then return false;end if;
 execute 'select exists(select 1 from public.keepit_drive_connections where google_sub=$1 and owner_id<>$2 and cipher is not null)' into found_it using p_sub,p_owner;
 return found_it;
end $$;
create function public.keepit_service_drive_purge_finish(p_id bigint,p_status text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare q keepit_admin.drive_purge_queue;final text;
begin
 if p_status not in ('deleted','grant_missing','retry','failed') then raise exception 'invalid_request';end if;
 select * into q from keepit_admin.drive_purge_queue where id=p_id for update;
 if not found then return jsonb_build_object('done',true);end if;
 if p_status='retry' and q.attempts<8 then
  update keepit_admin.drive_purge_queue set claimed_until=clock_timestamp()+make_interval(hours=>q.attempts) where id=p_id;
  return jsonb_build_object('done',false,'attempts',q.attempts);
 end if;
 final:=case when p_status='retry' then 'failed' else p_status end;
 delete from keepit_admin.drive_purge_queue where id=p_id;
 update keepit_admin.deleted_accounts set drive_status=final where id=q.tombstone_id;
 return jsonb_build_object('done',true,'status',final);
end $$;

revoke all on all functions in schema keepit_admin from public,anon,authenticated,service_role;
revoke all on function public.keepit_admin_v2_delete_user(uuid,text,text,uuid,boolean,boolean),public.keepit_admin_v1_restore_user(uuid,text,uuid),
 public.keepit_admin_v1_deleted_accounts(text,integer,integer),public.keepit_admin_v1_unblock_deleted(bigint,text,uuid),
 public.keepit_v1_account_delete_request(text),public.keepit_v1_account_restore(),
 public.keepit_admin_v1_user(uuid),public.keepit_admin_v1_search_users(jsonb,integer,integer),public.keepit_admin_v1_delete_user(uuid,text,text,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.keepit_admin_v2_delete_user(uuid,text,text,uuid,boolean,boolean),public.keepit_admin_v1_restore_user(uuid,text,uuid),
 public.keepit_admin_v1_deleted_accounts(text,integer,integer),public.keepit_admin_v1_unblock_deleted(bigint,text,uuid),
 public.keepit_v1_account_delete_request(text),public.keepit_v1_account_restore(),
 public.keepit_admin_v1_user(uuid),public.keepit_admin_v1_search_users(jsonb,integer,integer),public.keepit_admin_v1_delete_user(uuid,text,text,uuid)
 to authenticated;
revoke all on function public.keepit_service_account_purge_due(integer),public.keepit_service_drive_purge_claim(integer),public.keepit_service_drive_purge_finish(bigint,text)
 from public,anon,authenticated;
grant execute on function public.keepit_service_account_purge_due(integer),public.keepit_service_drive_purge_claim(integer),public.keepit_service_drive_purge_finish(bigint,text)
 to service_role;
revoke all on function public.keepit_auth_token_hook(jsonb),public.keepit_before_user_created_hook(jsonb) from public,anon,authenticated,service_role;
do $$ begin
 if exists(select 1 from pg_catalog.pg_roles where rolname='supabase_auth_admin') then
  execute 'grant execute on function public.keepit_auth_token_hook(jsonb),public.keepit_before_user_created_hook(jsonb) to supabase_auth_admin';
 end if;
end $$;
notify pgrst,'reload schema';
commit;
select 'keepit_010_account_deletion_ready' as status,
 (select count(*) from keepit_admin.account_deletions) as pending_deletions;
