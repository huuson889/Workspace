-- Keepit Admin 0.2.12: account moderation (ban / unban / delete).
-- Run ONCE in the EXISTING project, after 001-006, with the database owner (SQL Editor).
-- Additive: never reinstall 001-006. Plans, grants, gifts, usage and Drive are not modified.
-- Ban = auth.users.banned_until (Supabase Auth refuses sign-in/refresh) + server checks
-- on Keepit RPCs, so an already-issued access token cannot use account/gift/usage either.
-- Delete = delete from auth.users; every keepit_admin per-user row cascades, audit stays.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_upgrade_007',0));
do $$ begin
 if to_regclass('keepit_admin.manual_changes') is null then raise exception 'keepit_005_required';end if;
 if to_regclass('keepit_admin.moderation_changes') is not null then raise exception 'keepit_007_already_installed';end if;
 if not exists(select 1 from pg_catalog.pg_attribute where attrelid='auth.users'::regclass and attname='banned_until' and not attisdropped) then raise exception 'keepit_007_auth_banned_until_missing';end if;
end $$;

-- Idempotency ledger. No FK to auth.users: a delete must keep its replay result.
create table keepit_admin.moderation_changes(
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 request_key uuid not null,
 user_id uuid not null,
 action text not null check(action in ('ban','unban','delete')),
 payload jsonb not null,
 result jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 unique(actor_id,request_key)
);
alter table keepit_admin.moderation_changes enable row level security;
revoke all on keepit_admin.moderation_changes from public,anon,authenticated,service_role;

create function keepit_admin.banned_until(p_user uuid) returns timestamptz
language sql stable security definer set search_path='' as $$
 select u.banned_until from auth.users u where u.id=p_user and u.banned_until>clock_timestamp()
$$;
create function keepit_admin.require_not_banned(p_user uuid) returns void
language plpgsql stable security definer set search_path='' as $$ begin
 if p_user is not null and keepit_admin.banned_until(p_user) is not null then raise exception 'account_banned' using errcode='42501';end if;
end $$;
-- Shared target guard: exists, not self, not any admin member (enabled or not).
create function keepit_admin.moderation_target(p_user uuid) returns auth.users
language plpgsql security definer set search_path='' as $$
declare u auth.users;
begin
 if p_user is null then raise exception 'invalid_request';end if;
 if p_user=auth.uid() then raise exception 'moderation_self';end if;
 if exists(select 1 from keepit_admin.members where user_id=p_user) then raise exception 'moderation_admin_target';end if;
 select * into u from auth.users where id=p_user;
 if not found then raise exception 'not_found';end if;
 return u;
end $$;
create function keepit_admin.mask_email(p_email text) returns text
language sql immutable set search_path='' as $$
 select case when p_email is null or strpos(p_email,'@')<2 then null
  else left(p_email,2)||'***'||substr(p_email,strpos(p_email,'@')) end
$$;
-- Delete stores only the masked email, so replay compares against the same shape.
create function keepit_admin.moderation_replay(p_request uuid,p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old keepit_admin.moderation_changes;expected jsonb:=p_payload;
begin
 if p_request is null then raise exception 'invalid_request';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_moderation:'||auth.uid()::text||p_request::text,0));
 select * into old from keepit_admin.moderation_changes where actor_id=auth.uid() and request_key=p_request;
 if not found then return null;end if;
 if p_action='delete' then expected:=p_payload||jsonb_build_object('email',keepit_admin.mask_email(p_payload->>'email'));end if;
 if old.action<>p_action or old.payload<>expected then raise exception 'idempotency_mismatch';end if;
 return old.result||jsonb_build_object('replayed',true);
end $$;


create function public.keepit_admin_v1_ban_user(p_user uuid,p_days integer,p_reason text,p_request uuid) returns jsonb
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
 -- Permanent = 100 years (Supabase Auth cannot store infinity); unban clears it.
 until:=case when p_days is null then t+interval '100 years' else t+make_interval(days=>p_days) end;
 update auth.users set banned_until=until where id=p_user;
 result:=jsonb_build_object('user_id',p_user,'banned_until',until,'permanent',p_days is null,'days',p_days,'replayed',false);
 insert into keepit_admin.moderation_changes(actor_id,request_key,user_id,action,payload,result)values(auth.uid(),p_request,p_user,'ban',payload,result);
 perform keepit_admin.record(r,'user_ban',p_user,jsonb_build_object('days',p_days,'permanent',p_days is null,'banned_until',until),why);
 return result;
end $$;

create function public.keepit_admin_v1_unban_user(p_user uuid,p_reason text,p_request uuid) returns jsonb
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
 update auth.users set banned_until=null where id=p_user and banned_until is not null;
 result:=jsonb_build_object('user_id',p_user,'changed',previous is not null,'replayed',false);
 insert into keepit_admin.moderation_changes(actor_id,request_key,user_id,action,payload,result)values(auth.uid(),p_request,p_user,'unban',payload,result);
 if previous is not null then perform keepit_admin.record(r,'user_unban',p_user,jsonb_build_object('previous_banned_until',previous),why);end if;
 return result;
end $$;

-- Owner only. Immediate and permanent: the caller must repeat the target email.
create function public.keepit_admin_v1_delete_user(p_user uuid,p_email text,p_reason text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;payload jsonb;result jsonb;u auth.users;
begin
 r:=keepit_admin.require_admin(true);
 if r<>'owner' then raise exception 'owner_delete_required' using errcode='42501';end if;
 why:=keepit_admin.reason(p_reason);
 payload:=jsonb_build_object('user',p_user,'email',lower(btrim(coalesce(p_email,''))),'reason',why);
 result:=keepit_admin.moderation_replay(p_request,'delete',payload);
 if result is not null then return result;end if;
 u:=keepit_admin.moderation_target(p_user);
 if u.email is null or lower(u.email)<>lower(btrim(coalesce(p_email,''))) then raise exception 'delete_confirm_mismatch';end if;
 perform keepit_admin.lock_account(p_user);
 -- Audit first (no FK, append-only); store only a masked email after deletion.
 perform keepit_admin.record(r,'user_delete',p_user,jsonb_build_object('email',keepit_admin.mask_email(u.email),'created_at',u.created_at,'entitlement',keepit_admin.effective(p_user,clock_timestamp())->>'plan'),why);
 delete from auth.users where id=p_user;
 result:=jsonb_build_object('user_id',p_user,'deleted',true,'replayed',false);
 insert into keepit_admin.moderation_changes(actor_id,request_key,user_id,action,payload,result)values(auth.uid(),p_request,p_user,'delete',payload||jsonb_build_object('email',keepit_admin.mask_email(payload->>'email')),result);
 return result;
end $$;

-- Wrap existing RPCs instead of copying them: originals move to the private schema
-- unchanged, public names keep their signatures and add the ban/moderation layer.
alter function public.keepit_v1_account() rename to keepit_v1_account_006;
alter function public.keepit_v1_account_006() set schema keepit_admin;
create function public.keepit_v1_account() returns jsonb
language plpgsql security definer set search_path='' as $$ begin
 perform keepit_admin.require_not_banned(auth.uid());
 return keepit_admin.keepit_v1_account_006();
end $$;
alter function public.keepit_v1_claim_gift(uuid) rename to keepit_v1_claim_gift_006;
alter function public.keepit_v1_claim_gift_006(uuid) set schema keepit_admin;
create function public.keepit_v1_claim_gift(p_offer uuid) returns jsonb
language plpgsql security definer set search_path='' as $$ begin
 perform keepit_admin.require_not_banned(auth.uid());
 return keepit_admin.keepit_v1_claim_gift_006(p_offer);
end $$;
-- Used by both keepit_v1_usage_reserve (user JWT) and keepit_service_usage_reserve (Edge).
alter function keepit_admin.usage_reserve(uuid,uuid,text,integer,text) rename to usage_reserve_005;
create function keepit_admin.usage_reserve(p_user uuid,p_request uuid,p_action text,p_amount integer,p_fingerprint text) returns jsonb
language plpgsql security definer set search_path='' as $$ begin
 perform keepit_admin.require_not_banned(p_user);
 return keepit_admin.usage_reserve_005(p_user,p_request,p_action,p_amount,p_fingerprint);
end $$;
alter function public.keepit_admin_v1_user(uuid) rename to keepit_admin_v1_user_006;
alter function public.keepit_admin_v1_user_006(uuid) set schema keepit_admin;
create function public.keepit_admin_v1_user(p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$ declare result jsonb;begin
 result:=keepit_admin.keepit_admin_v1_user_006(p_user);
 return result||jsonb_build_object('banned_until',keepit_admin.banned_until(p_user),
  'admin_role',(select m.role from keepit_admin.members m where m.user_id=p_user));
end $$;
alter function public.keepit_admin_v1_search_users(jsonb,integer,integer) rename to keepit_admin_v1_search_users_006;
alter function public.keepit_admin_v1_search_users_006(jsonb,integer,integer) set schema keepit_admin;
create function public.keepit_admin_v1_search_users(p_filters jsonb default '{}',p_limit integer default 50,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$ declare result jsonb;begin
 result:=keepit_admin.keepit_admin_v1_search_users_006(p_filters,p_limit,p_offset);
 return jsonb_set(result,'{users}',coalesce((select jsonb_agg(x.u||jsonb_build_object('banned_until',keepit_admin.banned_until((x.u->>'id')::uuid)) order by x.n)
  from jsonb_array_elements(result->'users') with ordinality x(u,n)),'[]'::jsonb));
end $$;

revoke all on all functions in schema keepit_admin from public,anon,authenticated,service_role;
revoke all on function public.keepit_v1_account(),public.keepit_v1_claim_gift(uuid),public.keepit_admin_v1_user(uuid),public.keepit_admin_v1_search_users(jsonb,integer,integer),
 public.keepit_admin_v1_ban_user(uuid,integer,text,uuid),public.keepit_admin_v1_unban_user(uuid,text,uuid),public.keepit_admin_v1_delete_user(uuid,text,text,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.keepit_v1_account(),public.keepit_v1_claim_gift(uuid),public.keepit_admin_v1_user(uuid),public.keepit_admin_v1_search_users(jsonb,integer,integer),
 public.keepit_admin_v1_ban_user(uuid,integer,text,uuid),public.keepit_admin_v1_unban_user(uuid,text,uuid),public.keepit_admin_v1_delete_user(uuid,text,text,uuid)
 to authenticated;
notify pgrst,'reload schema';
commit;
select 'keepit_007_account_moderation_ready' as status,
 (select count(*) from auth.users where banned_until>clock_timestamp()) as banned_now;
