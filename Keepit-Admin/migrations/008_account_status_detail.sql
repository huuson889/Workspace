-- Keepit Admin SQL008 (extension 3.5.781): tell the extension WHY an account stopped working.
-- Run ONCE in the EXISTING project, after 007, with the database owner (SQL Editor).
-- Changes one private helper only; no table, plan, grant, gift, usage or Drive data is modified.
--  * account_banned now carries DETAIL = ban end (UTC ISO) and HINT = 'permanent' | 'timed',
--    so the extension can show "Khoá đến …" / "Khoá vĩnh viễn".
--  * account_deleted: a still-valid access token of a deleted auth user (up to ~1 hour after
--    deletion) gets this code instead of the generic verified_login_required.
-- Every 007 wrapper (keepit_v1_account, keepit_v1_claim_gift, usage_reserve for user + Edge)
-- already calls keepit_admin.require_not_banned, so replacing it updates all of them at once.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_upgrade_008',0));
do $$ begin
 if to_regclass('keepit_admin.moderation_changes') is null then raise exception 'keepit_007_required';end if;
 if to_regprocedure('keepit_admin.require_active_account(uuid)') is not null then raise exception 'keepit_008_already_installed';end if;
end $$;
create function keepit_admin.require_active_account(p_user uuid) returns void
language plpgsql stable security definer set search_path='' as $$
declare b timestamptz;t timestamptz:=clock_timestamp();
begin
 if p_user is null then return;end if;
 select u.banned_until into b from auth.users u where u.id=p_user;
 if not found then raise exception 'account_deleted' using errcode='42501';end if;
 if b>t then
  raise exception 'account_banned' using errcode='42501',
   detail=to_char(b at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
   hint=case when b>t+interval '50 years' then 'permanent' else 'timed' end;
 end if;
end $$;
create or replace function keepit_admin.require_not_banned(p_user uuid) returns void
language plpgsql stable security definer set search_path='' as $$ begin
 perform keepit_admin.require_active_account(p_user);
end $$;
revoke all on function keepit_admin.require_active_account(uuid),keepit_admin.require_not_banned(uuid) from public,anon,authenticated,service_role;
commit;
select 'keepit_008_account_status_detail_ready' as status;
