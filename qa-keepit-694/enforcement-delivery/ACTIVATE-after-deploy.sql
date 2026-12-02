-- ONLY after deploying keepit-usage and updating the extension to 3.5.727.
-- Run in the SAME existing Keepit project SQL Editor. No credentials here.
begin;
do $$ begin
 if to_regprocedure('public.keepit_v1_policy()') is null or to_regprocedure('public.keepit_service_usage_reserve(uuid,uuid,text,integer,text)') is null then raise exception 'Install migration004 first';end if;
end $$;
update keepit_admin.usage_policy set enabled=true where singleton=true;
notify pgrst, 'reload schema';
commit;
select public.keepit_v1_policy();
