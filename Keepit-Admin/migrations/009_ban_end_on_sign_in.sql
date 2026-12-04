-- Keepit Admin SQL009 (extension 3.5.785): the ban END DATE is shown on every device, also when signing in again.
-- Run ONCE in the EXISTING project, after 008, with the database owner (SQL Editor).
-- Why: with SQL007 a ban was auth.users.banned_until. Supabase Auth then refuses sign-in with only
-- "User is banned" (no date), so a device that never saw the ban could not show "Khoá đến ...".
-- Now:
--  * the ban lives in keepit_admin.account_bans (Supabase Auth's own banned_until is no longer used;
--    active SQL007 bans are moved here and cleared from auth.users);
--  * public.keepit_auth_token_hook = Supabase "Custom Access Token" hook: refuses to issue a token
--    (sign-in AND session refresh) for a banned account with the message
--    'account_banned|<end UTC ISO>|permanent|timed'. Enable it once: Authentication -> Hooks.
--  * every Keepit RPC (account, gift, usage, Edge) keeps refusing with account_banned + DETAIL/HINT (SQL008),
--    so an access token issued before the ban (up to 1 hour) still cannot use anything.
-- Admin web 0.2.12 is unchanged: ban/unban/list/detail return the same fields.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_upgrade_009',0));
do $$ begin
 if to_regprocedure('keepit_admin.require_active_account(uuid)') is null then raise exception 'keepit_008_required';end if;
 if to_regclass('keepit_admin.account_bans') is not null then raise exception 'keepit_009_already_installed';end if;
end $$;

create table keepit_admin.account_bans(
 user_id uuid primary key references auth.users(id) on delete cascade,
 banned_until timestamptz not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table keepit_admin.account_bans enable row level security;
revoke all on keepit_admin.account_bans from public,anon,authenticated,service_role;

-- Move active SQL007 bans; clear them in Supabase Auth so sign-in reaches the hook (which knows the date).
insert into keepit_admin.account_bans(user_id,banned_until)
 select u.id,u.banned_until from auth.users u where u.banned_until>clock_timestamp();
update auth.users u set banned_until=null where u.banned_until is not null
 and exists(select 1 from keepit_admin.account_bans b where b.user_id=u.id);

-- Same signature as SQL007: list/detail/require_* all read the new table.
create or replace function keepit_admin.banned_until(p_user uuid) returns timestamptz
language sql stable security definer set search_path='' as $$
 select b.banned_until from keepit_admin.account_bans b where b.user_id=p_user and b.banned_until>clock_timestamp()
$$;
create or replace function keepit_admin.require_active_account(p_user uuid) returns void
language plpgsql stable security definer set search_path='' as $$
declare b timestamptz;t timestamptz:=clock_timestamp();
begin
 if p_user is null then return;end if;
 if not exists(select 1 from auth.users u where u.id=p_user) then raise exception 'account_deleted' using errcode='42501';end if;
 b:=keepit_admin.banned_until(p_user);
 if b is not null then
  raise exception 'account_banned' using errcode='42501',
   detail=to_char(b at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
   hint=case when b>t+interval '50 years' then 'permanent' else 'timed' end;
 end if;
end $$;

create or replace function public.keepit_admin_v1_ban_user(p_user uuid,p_days integer,p_reason text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;payload jsonb;result jsonb;t timestamptz;until timestamptz;
begin
 r:=keepit_admin.require_admin(true);
 if r not in ('owner','manager') then raise exception 'admin_forbidden' using errcode='42501';end if;
 why:=keepit_admin.reason(p_reason);
 if p_days is not null and p_days not in (1,7,30) then raise exception 'invalid_ban_duration';end if;
 payload:=jsonb_build_object('user',p_user,'days',p_days,'reason',why);
 result:=keepit_admin.moderation_replay(p_request,'ban',payload);
 if result is not null then return result;end if;
 perform keepit_admin.moderation_target(p_user);
 perform keepit_admin.lock_account(p_user);t:=clock_timestamp();
 -- Permanent = 100 years; unban deletes the row.
 until:=case when p_days is null then t+interval '100 years' else t+make_interval(days=>p_days) end;
 insert into keepit_admin.account_bans(user_id,banned_until)values(p_user,until)
  on conflict(user_id) do update set banned_until=excluded.banned_until,created_at=clock_timestamp();
 result:=jsonb_build_object('user_id',p_user,'banned_until',until,'permanent',p_days is null,'days',p_days,'replayed',false);
 insert into keepit_admin.moderation_changes(actor_id,request_key,user_id,action,payload,result)values(auth.uid(),p_request,p_user,'ban',payload,result);
 perform keepit_admin.record(r,'user_ban',p_user,jsonb_build_object('days',p_days,'permanent',p_days is null,'banned_until',until),why);
 return result;
end $$;

create or replace function public.keepit_admin_v1_unban_user(p_user uuid,p_reason text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;payload jsonb;result jsonb;previous timestamptz;
begin
 r:=keepit_admin.require_admin(true);
 if r not in ('owner','manager') then raise exception 'admin_forbidden' using errcode='42501';end if;
 why:=keepit_admin.reason(p_reason);
 payload:=jsonb_build_object('user',p_user,'reason',why);
 result:=keepit_admin.moderation_replay(p_request,'unban',payload);
 if result is not null then return result;end if;
 perform keepit_admin.moderation_target(p_user);
 perform keepit_admin.lock_account(p_user);
 previous:=keepit_admin.banned_until(p_user);
 delete from keepit_admin.account_bans where user_id=p_user;
 -- also lift a ban set directly in Supabase Auth (dashboard), so unban always restores sign-in
 update auth.users set banned_until=null where id=p_user and banned_until is not null;
 result:=jsonb_build_object('user_id',p_user,'changed',previous is not null,'replayed',false);
 insert into keepit_admin.moderation_changes(actor_id,request_key,user_id,action,payload,result)values(auth.uid(),p_request,p_user,'unban',payload,result);
 if previous is not null then perform keepit_admin.record(r,'user_unban',p_user,jsonb_build_object('previous_banned_until',previous),why);end if;
 return result;
end $$;

-- Supabase Auth "Custom Access Token" hook. Runs before every token is issued (sign-in, refresh).
-- Never breaks sign-in for anyone else: any unexpected error returns the event unchanged.
create function public.keepit_auth_token_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare b timestamptz;
begin
 begin
  b:=keepit_admin.banned_until((event->>'user_id')::uuid);
 exception when others then return event;
 end;
 if b is null then return event;end if;
 return jsonb_build_object('error',jsonb_build_object('http_code',403,'message',
  'account_banned|'||to_char(b at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')||'|'||
  case when b>clock_timestamp()+interval '50 years' then 'permanent' else 'timed' end));
end $$;

revoke all on function keepit_admin.banned_until(uuid),keepit_admin.require_active_account(uuid) from public,anon,authenticated,service_role;
revoke all on function public.keepit_auth_token_hook(jsonb) from public,anon,authenticated,service_role;
do $$ begin
 if exists(select 1 from pg_catalog.pg_roles where rolname='supabase_auth_admin') then
  execute 'grant execute on function public.keepit_auth_token_hook(jsonb) to supabase_auth_admin';
 end if;
end $$;
commit;
select 'keepit_009_ban_end_on_sign_in_ready' as status,
 (select count(*) from keepit_admin.account_bans where banned_until>clock_timestamp()) as banned_now;
