-- Keepit Admin SQL012 (Admin 0.2.17): owner can reset the "already had a trial" mark of an account.
-- Run ONCE in the EXISTING project, after 011, with the database owner (SQL Editor). No Edge deploy.
--  * keepit_admin_v1_reset_trial(user, reason): deletes the trial fingerprints of this account (user id, Google
--    subject hash, email hash — also those left by an earlier deleted account of the same Google account), ends a
--    running trial and clears accounts.trial_claimed_at. The next Keepit sign-in grants a new trial (if trials are ON).
--  * Used by the Admin delete form option "Cho dùng thử lại khi đăng ký lại": reset first, then delete, so the
--    same Google account signs up again exactly like a brand-new account. Account, data and other plans untouched.
--  * Owner only (owner_trial_required), reason required, audited as trial_reset. Idempotent.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_upgrade_012',0));
do $$ begin
 if to_regclass('keepit_admin.trial_claims') is null then raise exception 'keepit_011_required';end if;
 if to_regprocedure('public.keepit_admin_v1_reset_trial(uuid,text)') is not null then raise exception 'keepit_012_already_installed';end if;
end $$;

create function public.keepit_admin_v1_reset_trial(p_user uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;why text;em text;sh text;eh text;n integer;m integer;t timestamptz:=clock_timestamp();
begin
 r:=keepit_admin.require_admin(true);
 if r<>'owner' then raise exception 'owner_trial_required' using errcode='42501';end if;
 why:=keepit_admin.reason(p_reason);
 select u.email into em from auth.users u where u.id=p_user;
 if not found then raise exception 'not_found';end if;
 perform keepit_admin.lock_account(p_user);
 sh:=keepit_admin.fingerprint(keepit_admin.google_sub(p_user));eh:=keepit_admin.fingerprint(em);
 delete from keepit_admin.trial_claims c
  where c.user_id=p_user or (sh is not null and c.google_sub_hash=sh) or (eh is not null and c.email_hash=eh);
 get diagnostics n=row_count;
 update keepit_admin.entitlements set revoked_at=t,revoke_reason=why
  where user_id=p_user and source='trial' and revoked_at is null and ends_at>t;
 get diagnostics m=row_count;
 update keepit_admin.accounts set trial_claimed_at=null where user_id=p_user;
 perform keepit_admin.record(r,'trial_reset',p_user,jsonb_build_object('email',keepit_admin.mask_email(em),'claims_deleted',n,'trials_ended',m),why);
 return jsonb_build_object('user_id',p_user,'claims_deleted',n,'trials_ended',m);
end $$;

revoke all on function public.keepit_admin_v1_reset_trial(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.keepit_admin_v1_reset_trial(uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
select 'keepit_012_trial_reset_ready' as status;
