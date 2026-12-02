-- SQL EDITOR TEMPLATE — KEEPIT TEST PROJECT ONLY, database-owner console.
-- Replace ONLY the email placeholder below with your verified Keepit admin email.
-- Do not paste passwords, tokens, keys or connection strings into this file/chat.
begin;
select set_config('keepit.bootstrap_owner_email','<EMAIL_ADMIN_KEEPIT_CUA_BAN>',true);
lock table keepit_admin.members in exclusive mode;
do $$
declare who uuid;n integer;
begin
 if exists(select 1 from keepit_admin.members) then raise exception 'bootstrap_already_completed';end if;
 select count(*),min(id::text)::uuid into n,who from auth.users
 where lower(email)=lower(current_setting('keepit.bootstrap_owner_email')) and email_confirmed_at is not null;
 if n<>1 then raise exception 'exactly_one_verified_keepit_user_required';end if;
 insert into keepit_admin.members(user_id,role) values(who,'owner');
 insert into keepit_admin.audit(actor_id,actor_role,action,target_id,detail,reason)
 values(null,'database_owner','owner_bootstrap',who,jsonb_build_object('database_role',current_user),'Initial owner provisioned through trusted Keepit test database console');
end $$;
commit;
-- Do not rerun after provisioning. Role membership still requires real MFA AAL2.

-- Verification without disclosing email, UUID or credentials.
select role, enabled from keepit_admin.members where role='owner';
