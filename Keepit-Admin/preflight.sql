-- READ ONLY. Run in SQL Editor of the existing Keepit TEST project.
-- Returns metadata only: no user rows, email, cipher, token, password or key.
select jsonb_pretty(jsonb_build_object(
 'database_role',current_user,
 'auth_users_exists',to_regclass('auth.users') is not null,
 'auth_uid_exists',to_regprocedure('auth.uid()') is not null,
 'auth_jwt_exists',to_regprocedure('auth.jwt()') is not null,
 'can_create_schema',has_database_privilege(current_user,current_database(),'CREATE'),
 'can_create_public_functions',has_schema_privilege(current_user,'public','CREATE'),
 'existing_admin_schema',to_regnamespace('keepit_admin') is not null,
 'existing_admin_rpcs',coalesce((select jsonb_agg(p.proname order by p.proname)
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and (starts_with(p.proname,'keepit_admin_v1_') or starts_with(p.proname,'keepit_v1_'))),'[]'::jsonb),
 'standard_roles',(select jsonb_agg(rolname order by rolname) from pg_roles where rolname in ('anon','authenticated','service_role')),
 'drive_vault_exists',to_regclass('public.keepit_drive_connections') is not null
)) as keepit_admin_preflight;
-- If the admin schema or any proposed RPC exists, STOP and inspect first.
-- No Drive migration, old supabase-schema.sql or reset is needed for Admin.
