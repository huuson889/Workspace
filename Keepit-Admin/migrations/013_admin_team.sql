-- Keepit Admin SQL013 (Admin 0.2.19): real admin team management.
-- Run ONCE in the EXISTING project, after 012, with the database owner (SQL Editor). No Edge deploy, no extension change.
--  * keepit_admin_v1_team(): real team list (all admins can view) — Google name/photo, role, enabled, verified TOTP,
--    last Admin use, added by; plus invitations (pending / expired).
--  * Invitations (owner): keepit_admin_v1_team_invite(email, role manager|support, reason) — valid 7 days, no e-mail
--    is sent. The invited person opens the Admin site, signs in with Google using exactly that e-mail, sets up TOTP:
--    keepit_admin_v1_access() accepts the invitation (member row + audit admin_invite_accept).
--    keepit_admin_v1_team_cancel_invite(id, reason).
--  * keepit_admin_v1_team_update(user, action, role, reason) (owner): role (manager<->support), disable, enable,
--    remove, reset_mfa (deletes the member's TOTP factors; next Admin sign-in sets up a new one).
--    Only Admin access changes — the person keeps using the Keepit extension (no session revoked).
--  * keepit_admin_v1_team_transfer(user, email, reason) (owner): the target (enabled, verified TOTP, typed e-mail must
--    match) becomes the only owner; the current owner becomes manager — in one transaction.
--  * Rules: only the owner manages the team; nobody acts on themselves; the owner row cannot be changed except by
--    transfer; at most one owner (unique index) and the owner cannot be disabled. Everything audited, reason required.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_upgrade_013',0));
do $$ begin
 if to_regprocedure('public.keepit_admin_v1_reset_trial(uuid,text)') is null then raise exception 'keepit_012_required';end if;
 if to_regclass('keepit_admin.member_invites') is not null then raise exception 'keepit_013_already_installed';end if;
 if to_regclass('auth.mfa_factors') is null then raise exception 'keepit_013_auth_mfa_missing';end if;
 if (select count(*) from keepit_admin.members where role='owner')>1 then raise exception 'keepit_013_multiple_owners';end if;
end $$;

alter table keepit_admin.members add column added_by uuid, add column last_seen_at timestamptz, add column updated_at timestamptz;
create unique index members_single_owner on keepit_admin.members(role) where role='owner';

create table keepit_admin.member_invites(
 id bigint generated always as identity primary key,
 email text not null check(email=lower(btrim(email)) and length(email) between 3 and 254),
 role text not null check(role in ('manager','support')),
 reason text not null,
 invited_by uuid,
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null,
 accepted_at timestamptz,
 accepted_user uuid,
 closed_at timestamptz,
 closed_by uuid
);
create unique index member_invites_open on keepit_admin.member_invites(email) where accepted_at is null and closed_at is null;
alter table keepit_admin.member_invites enable row level security;
revoke all on keepit_admin.member_invites from public,anon,authenticated,service_role;

create function keepit_admin.team_lock() returns void
language sql security definer set search_path='' as $$
 select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_team',0))
$$;
create function keepit_admin.team_owner() returns text
language plpgsql security definer set search_path='' as $$
declare r text;
begin
 r:=keepit_admin.require_admin(true);
 if r<>'owner' then raise exception 'team_owner_required' using errcode='42501';end if;
 return r;
end $$;
create function keepit_admin.has_totp(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.mfa_factors f where f.user_id=p_user and f.status::text='verified')
$$;
revoke all on function keepit_admin.team_lock(),keepit_admin.team_owner(),keepit_admin.has_totp(uuid) from public,anon,authenticated,service_role;

-- Access gate: same contract as SQL002 (role, aal2, user_id); also accepts a pending invitation for the signed-in,
-- verified e-mail and records the last Admin use (MFA sessions only, at most every 5 minutes).
create or replace function public.keepit_admin_v1_access() returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;en boolean;em text;inv keepit_admin.member_invites%rowtype;me uuid:=auth.uid();t timestamptz:=clock_timestamp();
begin
 select m.role,m.enabled into r,en from keepit_admin.members m join auth.users u on u.id=m.user_id
 where m.user_id=me and u.email_confirmed_at is not null;
 if r is null and me is not null then
  select lower(btrim(u.email)) into em from auth.users u where u.id=me and u.email_confirmed_at is not null;
  if em is not null and not exists(select 1 from keepit_admin.account_deletions d where d.user_id=me)
  and not exists(select 1 from keepit_admin.account_bans b where b.user_id=me and b.banned_until>t)
  and exists(select 1 from keepit_admin.member_invites i where i.email=em and i.accepted_at is null and i.closed_at is null and i.expires_at>t) then
   perform keepit_admin.team_lock();
   select * into inv from keepit_admin.member_invites i where i.email=em and i.accepted_at is null and i.closed_at is null and i.expires_at>t
    order by i.id desc limit 1 for update;
   if found and not exists(select 1 from keepit_admin.members m where m.user_id=me) then
    insert into keepit_admin.members(user_id,role,added_by,updated_at) values(me,inv.role,inv.invited_by,t);
    update keepit_admin.member_invites set accepted_at=t,accepted_user=me where id=inv.id;
    perform keepit_admin.record(inv.role,'admin_invite_accept',me,jsonb_build_object('invite_id',inv.id,'email',keepit_admin.mask_email(em),'role',inv.role,'invited_by',inv.invited_by),inv.reason);
    r:=inv.role;en:=true;
   end if;
  end if;
 end if;
 if r is null or not en then raise exception 'admin_forbidden' using errcode='42501'; end if;
 if (auth.jwt()->>'aal')='aal2' then
  update keepit_admin.members set last_seen_at=t where user_id=me and (last_seen_at is null or last_seen_at<t-interval '5 minutes');
 end if;
 return jsonb_build_object('role',r,'aal2',(auth.jwt()->>'aal')='aal2','user_id',me);
end $$;

create function public.keepit_admin_v1_team() returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;t timestamptz:=clock_timestamp();
begin
 r:=keepit_admin.require_admin();
 return jsonb_build_object('me',auth.uid(),'role',r,'can_manage',r='owner','server_time',t,
 'members',coalesce((select jsonb_agg(jsonb_build_object(
   'user_id',m.user_id,'email',u.email,
   'name',left(coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),''),200),
   'avatar_url',left(coalesce(nullif(u.raw_user_meta_data->>'avatar_url',''),nullif(u.raw_user_meta_data->>'picture',''),''),500),
   'role',m.role,'enabled',m.enabled,'mfa',keepit_admin.has_totp(m.user_id),'created_at',m.created_at,
   'last_seen_at',m.last_seen_at,'added_by',(select a.email from auth.users a where a.id=m.added_by),'is_me',m.user_id=auth.uid())
  order by case m.role when 'owner' then 0 when 'manager' then 1 else 2 end,m.created_at)
  from keepit_admin.members m join auth.users u on u.id=m.user_id),'[]'),
 'invites',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'role',i.role,'created_at',i.created_at,
   'expires_at',i.expires_at,'expired',i.expires_at<=t,'invited_by',(select a.email from auth.users a where a.id=i.invited_by),'reason',i.reason,
   'has_account',exists(select 1 from auth.users a where lower(a.email)=i.email)) order by i.created_at desc)
  from keepit_admin.member_invites i where i.accepted_at is null and i.closed_at is null and i.expires_at>t-interval '30 days'),'[]'));
end $$;

create function public.keepit_admin_v1_team_invite(p_email text,p_role text,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;em text:=lower(btrim(coalesce(p_email,'')));target uuid;t timestamptz:=clock_timestamp();new_id bigint;ex timestamptz;
begin
 r:=keepit_admin.team_owner();
 why:=keepit_admin.reason(p_reason);
 if length(em)>254 or em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'invalid_email';end if;
 if p_role is null or p_role not in ('manager','support') then raise exception 'invalid_admin_role';end if;
 perform keepit_admin.team_lock();
 select u.id into target from auth.users u where lower(btrim(u.email))=em order by u.created_at limit 1;
 if target is not null and exists(select 1 from keepit_admin.members m where m.user_id=target) then raise exception 'already_member';end if;
 if target is not null and (exists(select 1 from keepit_admin.account_deletions d where d.user_id=target)
  or exists(select 1 from keepit_admin.account_bans b where b.user_id=target and b.banned_until>t)) then raise exception 'invite_target_blocked';end if;
 -- an expired, never accepted invitation for the same e-mail is closed so a new one can be issued
 update keepit_admin.member_invites set closed_at=t where email=em and accepted_at is null and closed_at is null and expires_at<=t;
 if exists(select 1 from keepit_admin.member_invites i where i.email=em and i.accepted_at is null and i.closed_at is null) then raise exception 'invite_exists';end if;
 ex:=t+interval '7 days';
 insert into keepit_admin.member_invites(email,role,reason,invited_by,created_at,expires_at) values(em,p_role,why,auth.uid(),t,ex) returning member_invites.id into new_id;
 perform keepit_admin.record(r,'admin_invite',target,jsonb_build_object('invite_id',new_id,'email',keepit_admin.mask_email(em),'role',p_role,'expires_at',ex,'has_account',target is not null),why);
 return jsonb_build_object('invite_id',new_id,'email',em,'role',p_role,'expires_at',ex,'has_account',target is not null);
end $$;

create function public.keepit_admin_v1_team_cancel_invite(p_invite bigint,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;inv keepit_admin.member_invites%rowtype;t timestamptz:=clock_timestamp();
begin
 r:=keepit_admin.team_owner();
 why:=keepit_admin.reason(p_reason);
 perform keepit_admin.team_lock();
 select * into inv from keepit_admin.member_invites i where i.id=p_invite for update;
 if not found then raise exception 'invite_not_found';end if;
 if inv.accepted_at is not null or inv.closed_at is not null then return jsonb_build_object('invite_id',inv.id,'changed',false);end if;
 update keepit_admin.member_invites set closed_at=t,closed_by=auth.uid() where id=inv.id;
 perform keepit_admin.record(r,'admin_invite_cancel',(select u.id from auth.users u where lower(btrim(u.email))=inv.email order by u.created_at limit 1),
  jsonb_build_object('invite_id',inv.id,'email',keepit_admin.mask_email(inv.email),'role',inv.role),why);
 return jsonb_build_object('invite_id',inv.id,'changed',true);
end $$;

create function public.keepit_admin_v1_team_update(p_user uuid,p_action text,p_role text,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;m keepit_admin.members%rowtype;em text;t timestamptz:=clock_timestamp();n integer:=0;changed boolean:=true;act text;
begin
 r:=keepit_admin.team_owner();
 why:=keepit_admin.reason(p_reason);
 if p_action is null or p_action not in ('role','disable','enable','remove','reset_mfa') then raise exception 'invalid_team_action';end if;
 if p_user is null then raise exception 'not_found';end if;
 if p_user=auth.uid() then raise exception 'team_self';end if;
 perform keepit_admin.team_lock();
 select * into m from keepit_admin.members x where x.user_id=p_user for update;
 if not found then raise exception 'not_found';end if;
 if m.role='owner' then raise exception 'team_owner_target';end if;
 select u.email into em from auth.users u where u.id=p_user;
 if p_action='role' then
  if p_role is null or p_role not in ('manager','support') then raise exception 'invalid_admin_role';end if;
  changed:=m.role<>p_role;
  if changed then update keepit_admin.members set role=p_role,updated_at=t where user_id=p_user;end if;
  act:='admin_role';
 elsif p_action='disable' then
  changed:=m.enabled;
  if changed then update keepit_admin.members set enabled=false,updated_at=t where user_id=p_user;end if;
  act:='admin_disable';
 elsif p_action='enable' then
  changed:=not m.enabled;
  if changed then update keepit_admin.members set enabled=true,updated_at=t where user_id=p_user;end if;
  act:='admin_enable';
 elsif p_action='remove' then
  delete from keepit_admin.members where user_id=p_user;
  act:='admin_remove';
 else
  delete from auth.mfa_factors f where f.user_id=p_user;
  get diagnostics n=row_count;
  changed:=n>0;
  act:='admin_mfa_reset';
 end if;
 if changed then
  perform keepit_admin.record(r,act,p_user,jsonb_build_object('email',keepit_admin.mask_email(em),'role_before',m.role,
   'role_after',case when p_action='role' then p_role when p_action='remove' then null else m.role end,
   'enabled_before',m.enabled,'factors_removed',n),why);
 end if;
 return jsonb_build_object('user_id',p_user,'action',p_action,'changed',changed,
  'role',case when p_action='remove' then null when p_action='role' then p_role else m.role end,
  'enabled',case when p_action='disable' then false when p_action='enable' then true when p_action='remove' then null else m.enabled end,
  'factors_removed',n);
end $$;

create function public.keepit_admin_v1_team_transfer(p_user uuid,p_email text,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;m keepit_admin.members%rowtype;em text;me uuid:=auth.uid();t timestamptz:=clock_timestamp();
begin
 r:=keepit_admin.team_owner();
 why:=keepit_admin.reason(p_reason);
 if p_user is null then raise exception 'not_found';end if;
 if p_user=me then raise exception 'team_self';end if;
 perform keepit_admin.team_lock();
 select * into m from keepit_admin.members x where x.user_id=p_user for update;
 if not found then raise exception 'not_found';end if;
 perform 1 from keepit_admin.members x where x.user_id=me for update;
 select u.email into em from auth.users u where u.id=p_user and u.email_confirmed_at is not null;
 if em is null then raise exception 'not_found';end if;
 if lower(btrim(coalesce(p_email,'')))<>lower(btrim(em)) then raise exception 'transfer_confirm_mismatch';end if;
 if not m.enabled then raise exception 'transfer_target_disabled';end if;
 if not keepit_admin.has_totp(p_user) then raise exception 'transfer_mfa_required';end if;
 update keepit_admin.members set role='manager',updated_at=t where user_id=me;
 update keepit_admin.members set role='owner',updated_at=t where user_id=p_user;
 perform keepit_admin.record(r,'admin_owner_transfer',p_user,jsonb_build_object('email',keepit_admin.mask_email(em),'role_before',m.role,'previous_owner',me),why);
 return jsonb_build_object('new_owner',p_user,'previous_owner',me,'your_role','manager');
end $$;

revoke all on function public.keepit_admin_v1_team(),public.keepit_admin_v1_team_invite(text,text,text),public.keepit_admin_v1_team_cancel_invite(bigint,text),
 public.keepit_admin_v1_team_update(uuid,text,text,text),public.keepit_admin_v1_team_transfer(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.keepit_admin_v1_team(),public.keepit_admin_v1_team_invite(text,text,text),public.keepit_admin_v1_team_cancel_invite(bigint,text),
 public.keepit_admin_v1_team_update(uuid,text,text,text),public.keepit_admin_v1_team_transfer(uuid,text,text) to authenticated;
revoke all on function public.keepit_admin_v1_access() from public,anon,authenticated,service_role;
grant execute on function public.keepit_admin_v1_access() to authenticated;
notify pgrst,'reload schema';
commit;
select 'keepit_013_admin_team_ready' as status;
