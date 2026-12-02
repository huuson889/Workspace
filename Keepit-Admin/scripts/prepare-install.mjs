// Build one atomic SQL install from the reviewed migrations; no remote calls.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url);let body='';
for(const file of ['001_entitlements_draft.sql','002_web_admin.sql']){
 const sql=await readFile(new URL('migrations/'+file,root),'utf8');
 if((sql.match(/^begin;$/gm)||[]).length!==1||(sql.match(/^commit;$/gm)||[]).length!==1)throw Error('Unexpected migration wrapper: '+file);
 const inner=sql.replace(/^begin;\r?\n/m,'').replace(/^commit;\s*$/m,'').replace(/^-- .*STAGING.*\r?\n/gm,'');
 body+=`\n-- SOURCE: ${file}\n-- SHA256: ${createHash('sha256').update(sql).digest('hex')}\n`+inner+'\n';
}
const header=`-- KEEPIT ADMIN INSTALL 0.2.1 — EXISTING KEEPIT TEST PROJECT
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
`;
const footer=`\n-- Request PostgREST to refresh only its schema cache after commit.
notify pgrst, 'reload schema';
commit;
-- Installation status only, no credentials or user rows.
select 'keepit_admin_0_2_1_installed' as status,
 (select count(*) from pg_tables where schemaname='keepit_admin') as admin_table_count,
 (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (starts_with(p.proname,'keepit_admin_v1_') or starts_with(p.proname,'keepit_v1_'))) as admin_rpc_count,
 (select count(*) from keepit_admin.members) as admin_member_count,
 to_regclass('public.keepit_drive_connections') as drive_vault;
`;
await writeFile(new URL('Keepit-Admin-Install-v0.2.1.sql',root),header+body+footer);
console.log('Prepared one atomic install; no SQL executed.');
