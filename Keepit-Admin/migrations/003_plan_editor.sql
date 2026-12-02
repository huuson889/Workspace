-- KEEPIT ADMIN 0.2.5 — ADD PLAN EDITOR TO THE EXISTING KEEPIT PROJECT.
-- Run the ENTIRE file ONCE as postgres in the trusted SQL Editor.
-- Does not reinstall 001/002, change any existing plan value, provision an owner,
-- or modify Auth, Drive or the extension. Only adds one guarded public RPC.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_upgrade_003',0));
do $$ begin
 if to_regclass('keepit_admin.plans') is null or to_regprocedure('keepit_admin.require_admin(boolean)') is null then raise exception 'keepit_admin_install_required';end if;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='keepit_admin_v1_plan_update') then raise exception 'keepit_admin_003_already_installed';end if;
end $$;
create function public.keepit_admin_v1_plan_update(
 p_code text default null,p_quotas jsonb default null,p_sync_data boolean default null,
 p_sync_originals boolean default null,p_expected jsonb default null,p_reason text default null,
 p_request uuid default null,p_check boolean default true
) returns jsonb language plpgsql security definer set search_path='' as $$
declare r text;q record;k text;before_row jsonb;after_row jsonb;payload jsonb;previous jsonb;why text;
 allowed constant text[]:=array['pdf_day','ocr_pages_day','translate_day','translate_month','tts_day','tts_month','lessons_day','lesson_max_minutes','ai_minutes_day','ai_minutes_month'];
begin
 r:=keepit_admin.require_admin();
 if p_check is distinct from false then return jsonb_build_object('available',true,'can_edit',r='owner','schema_version',3);end if;
 if r<>'owner' then raise exception 'admin_owner_required' using errcode='42501';end if;
 why:=keepit_admin.reason(p_reason);
 if p_code is null or p_code not in ('Free','Pro','Ultra') or p_request is null or p_sync_data is null or p_sync_originals is null or p_expected is null
 or jsonb_typeof(p_quotas) is distinct from 'object' then raise exception 'invalid_plan';end if;
 if p_sync_originals and not p_sync_data then raise exception 'originals_requires_sync';end if;
 if (select count(*) from jsonb_object_keys(p_quotas))<>10 or exists(select 1 from unnest(allowed) x where not p_quotas?x) then raise exception 'invalid_quotas';end if;
 for q in select * from jsonb_each(p_quotas) loop
  if q.value='null'::jsonb then continue;end if;
  if jsonb_typeof(q.value)<>'number' then raise exception 'invalid_quotas';end if;
  if (q.value::text)::numeric<>trunc((q.value::text)::numeric) or (q.value::text)::numeric not between 0 and 100000000 then raise exception 'invalid_quotas';end if;
 end loop;
 if p_quotas->'lesson_max_minutes'='null'::jsonb or (p_quotas->>'lesson_max_minutes')::numeric not between 1 and 5 then raise exception 'lesson_max_five_minutes';end if;
 foreach k in array array['translate','tts','ai_minutes'] loop
  if p_quotas->(k||'_day')<>'null'::jsonb and p_quotas->(k||'_month')<>'null'::jsonb
   and (p_quotas->>(k||'_day'))::numeric>(p_quotas->>(k||'_month'))::numeric then raise exception 'daily_exceeds_monthly';end if;
 end loop;
 payload:=jsonb_build_object('code',p_code,'quotas',p_quotas,'sync_data',p_sync_data,'sync_originals',p_sync_originals,'expected',p_expected,'reason',why);
 -- Serialize retries across different plan codes as well as concurrent edits to one plan.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('plan-request:'||auth.uid()::text||':'||p_request::text,0));
 select a.detail into previous from keepit_admin.audit a where a.actor_id=auth.uid() and a.action='plan_update' and a.detail->>'request'=p_request::text limit 1;
 if found then
  if previous->'payload' is distinct from payload then raise exception 'idempotency_mismatch';end if;
  return jsonb_build_object('plan',previous->'after','replayed',true);
 end if;
 select to_jsonb(p) into before_row from keepit_admin.plans p where p.code=p_code for update;
 if before_row is null then raise exception 'not_found';end if;
 if before_row is distinct from p_expected then raise exception 'plan_conflict';end if;
 update keepit_admin.plans set quotas=p_quotas,sync_data=p_sync_data,sync_originals=p_sync_originals where code=p_code;
 select to_jsonb(p) into after_row from keepit_admin.plans p where p.code=p_code;
 perform keepit_admin.record(r,'plan_update',null,jsonb_build_object('plan',p_code,'before',before_row,'after',after_row,'request',p_request,'payload',payload),why);
 return jsonb_build_object('plan',after_row,'replayed',false);
end $$;
revoke all on function public.keepit_admin_v1_plan_update(text,jsonb,boolean,boolean,jsonb,text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.keepit_admin_v1_plan_update(text,jsonb,boolean,boolean,jsonb,text,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
select 'keepit_admin_003_plan_editor_ready' as status,
 (select count(*) from keepit_admin.plans) as plan_count,
 (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (starts_with(p.proname,'keepit_admin_v1_') or starts_with(p.proname,'keepit_v1_'))) as admin_rpc_count;
