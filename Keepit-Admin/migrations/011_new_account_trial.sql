-- Keepit Admin SQL011 (Admin 0.2.14): Ultra trial for new accounts.
-- Run ONCE in the EXISTING project, after 010, with the database owner (SQL Editor). No Edge deploy.
--  * The first keepit_v1_account call of a verified account (= first Keepit sign-in) grants Ultra for N days
--    (entitlement source 'trial'). Default N = 7, ON. Daily quotas = the Ultra plan quotas (no separate budget).
--  * Owner-only setting in Admin (on/off + 1..30 days), audited. A change applies to trials granted AFTER it;
--    running trials keep their end date.
--  * Once per Google account, ever: keepit_admin.trial_claims keeps SHA-256 of the Google subject and of the
--    email (never plain text, no FK), so deleting the account and signing in again gives no second trial.
--  * Existing accounts that never had a trial also get it on their next sign-in (no trial existed before 011).
--    An account that currently has an active Ultra (manual/paid/gift) keeps its trial for later.
--  * Accounts pending deletion or banned never receive a trial (the 007/010 checks run first).
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_upgrade_011',0));
do $$ begin
 if to_regclass('keepit_admin.account_deletions') is null then raise exception 'keepit_010_required';end if;
 if to_regclass('keepit_admin.trial_settings') is not null then raise exception 'keepit_011_already_installed';end if;
end $$;

create table keepit_admin.trial_settings(
 id boolean primary key default true check(id),
 enabled boolean not null default true,
 days smallint not null default 7 check(days between 1 and 30),
 updated_at timestamptz not null default clock_timestamp(),
 updated_by uuid
);
insert into keepit_admin.trial_settings(id) values(true);
create table keepit_admin.trial_claims(
 id bigint generated always as identity primary key,
 user_id uuid not null,
 google_sub_hash text,
 email_hash text,
 claimed_at timestamptz not null default clock_timestamp(),
 days smallint not null,
 entitlement_id uuid
);
create index trial_claims_sub on keepit_admin.trial_claims(google_sub_hash) where google_sub_hash is not null;
create index trial_claims_email on keepit_admin.trial_claims(email_hash) where email_hash is not null;
alter table keepit_admin.trial_settings enable row level security;
alter table keepit_admin.trial_claims enable row level security;

create function keepit_admin.ensure_trial(p_user uuid) returns void
language plpgsql security definer set search_path='' as $$
declare s keepit_admin.trial_settings;t timestamptz:=clock_timestamp();em text;sh text;eh text;prior timestamptz;eid uuid;
begin
 if p_user is null then return;end if;
 select * into s from keepit_admin.trial_settings where id;
 if not found or not s.enabled then return;end if;
 select u.email into em from auth.users u where u.id=p_user and u.email_confirmed_at is not null;
 if not found then return;end if;
 -- Fast path (no lock) for the common case: trial already handled.
 if exists(select 1 from keepit_admin.accounts a where a.user_id=p_user and a.trial_claimed_at is not null) then return;end if;
 if exists(select 1 from keepit_admin.account_deletions d where d.user_id=p_user) then return;end if;
 perform keepit_admin.lock_account(p_user);
 select a.trial_claimed_at into prior from keepit_admin.accounts a where a.user_id=p_user;
 if prior is not null then return;end if;
 sh:=keepit_admin.fingerprint(keepit_admin.google_sub(p_user));eh:=keepit_admin.fingerprint(em);
 -- Serialise two new accounts of the same Google account (fingerprint), not only the same user id.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_trial:'||coalesce(sh,eh,p_user::text),0));
 select min(c.claimed_at) into prior from keepit_admin.trial_claims c
  where (sh is not null and c.google_sub_hash=sh) or (eh is not null and c.email_hash=eh) or c.user_id=p_user;
 if prior is not null then update keepit_admin.accounts set trial_claimed_at=prior where user_id=p_user;return;end if;
 -- An active Ultra already gives everything; keep the trial for when it ends.
 if exists(select 1 from keepit_admin.entitlements x where x.user_id=p_user and x.plan='Ultra' and x.revoked_at is null
  and x.starts_at<=t and (x.ends_at is null or x.ends_at>t)) then return;end if;
 insert into keepit_admin.entitlements(user_id,plan,source,starts_at,ends_at,reason,request_payload)
  values(p_user,'Ultra','trial',t,t+make_interval(days=>s.days),'Ultra dùng thử cho tài khoản mới ('||s.days||' ngày)',jsonb_build_object('days',s.days))
  returning id into eid;
 update keepit_admin.accounts set trial_claimed_at=t where user_id=p_user;
 insert into keepit_admin.trial_claims(user_id,google_sub_hash,email_hash,claimed_at,days,entitlement_id) values(p_user,sh,eh,t,s.days,eid);
 perform keepit_admin.record('user','trial_claim',p_user,jsonb_build_object('entitlement',eid,'days',s.days,'ends_at',t+make_interval(days=>s.days)),
  'Tự kích hoạt Ultra dùng thử khi đăng nhập');
end $$;

-- Wrap the 007 public wrapper again (same signature). The ban/deletion check runs BEFORE the trial.
alter function public.keepit_v1_account() rename to keepit_v1_account_010;
alter function public.keepit_v1_account_010() set schema keepit_admin;
create function public.keepit_v1_account() returns jsonb
language plpgsql security definer set search_path='' as $$ begin
 perform keepit_admin.require_not_banned(auth.uid());
 -- A trial problem must never block sign-in; the next call retries.
 begin perform keepit_admin.ensure_trial(auth.uid()); exception when others then null; end;
 return keepit_admin.keepit_v1_account_010();
end $$;

create function public.keepit_admin_v1_trial_settings() returns jsonb
language plpgsql stable security definer set search_path='' as $$ declare r text;s keepit_admin.trial_settings;t timestamptz:=clock_timestamp();begin
 r:=keepit_admin.require_admin();
 select * into s from keepit_admin.trial_settings where id;
 return jsonb_build_object('enabled',s.enabled,'days',s.days,'updated_at',s.updated_at,
  'updated_by',(select u.email from auth.users u where u.id=s.updated_by),'can_edit',r='owner',
  'active',(select count(*) from keepit_admin.entitlements e where e.source='trial' and e.revoked_at is null and e.starts_at<=t and e.ends_at>t),
  'claimed',(select count(*) from keepit_admin.trial_claims));
end $$;
create function public.keepit_admin_v1_trial_update(p_enabled boolean,p_days integer,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;why text;s keepit_admin.trial_settings;n keepit_admin.trial_settings;begin
 r:=keepit_admin.require_admin(true);
 if r<>'owner' then raise exception 'owner_trial_required' using errcode='42501';end if;
 if p_enabled is null or p_days is null or p_days not between 1 and 30 then raise exception 'invalid_trial_days';end if;
 why:=keepit_admin.reason(p_reason);
 select * into s from keepit_admin.trial_settings where id for update;
 if s.enabled=p_enabled and s.days=p_days then return jsonb_build_object('enabled',s.enabled,'days',s.days,'changed',false);end if;
 update keepit_admin.trial_settings set enabled=p_enabled,days=p_days,updated_at=clock_timestamp(),updated_by=auth.uid() where id returning * into n;
 perform keepit_admin.record(r,'trial_settings',null,jsonb_build_object('before',jsonb_build_object('enabled',s.enabled,'days',s.days),
  'after',jsonb_build_object('enabled',n.enabled,'days',n.days)),why);
 return jsonb_build_object('enabled',n.enabled,'days',n.days,'changed',true);
end $$;

revoke all on all tables in schema keepit_admin from public,anon,authenticated,service_role;
revoke all on all functions in schema keepit_admin from public,anon,authenticated,service_role;
revoke all on function public.keepit_v1_account(),public.keepit_admin_v1_trial_settings(),public.keepit_admin_v1_trial_update(boolean,integer,text)
 from public,anon,authenticated,service_role;
grant execute on function public.keepit_v1_account(),public.keepit_admin_v1_trial_settings(),public.keepit_admin_v1_trial_update(boolean,integer,text)
 to authenticated;
notify pgrst,'reload schema';
commit;
select 'keepit_011_new_account_trial_ready' as status,
 (select enabled from keepit_admin.trial_settings) as trial_enabled,(select days from keepit_admin.trial_settings) as trial_days;
