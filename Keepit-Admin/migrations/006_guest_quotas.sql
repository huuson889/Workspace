-- Keepit v3.5.758: allowance for people who are not signed in (guests).
-- Guests get half of the Free plan (rounded down; unlimited stays unlimited), counted on the device.
-- keepit_v1_policy() (already callable without login) now also returns `guest_quotas`, read live from the
-- Free plan, so editing Free in Admin changes the guest allowance too. Nothing else changes.
-- Run once: Supabase → SQL Editor → paste → Run.
begin;
create or replace function public.keepit_v1_policy() returns jsonb
language plpgsql security definer set search_path='' as $$
declare q jsonb;
begin
 select coalesce(jsonb_object_agg(e.k, case when jsonb_typeof(e.v)='number' then to_jsonb(floor(e.v::numeric/2)::bigint) else 'null'::jsonb end),'{}'::jsonb)
   into q from keepit_admin.plans p cross join lateral jsonb_each(p.quotas) as e(k,v) where p.code='Free';
 return jsonb_build_object('version',1,'active',(select enabled from keepit_admin.usage_policy),'server_time',clock_timestamp(),'timezone','UTC','online_proxy','keepit-usage','guest_quotas',coalesce(q,'{}'::jsonb));
end $$;
revoke all on function public.keepit_v1_policy() from public;
grant execute on function public.keepit_v1_policy() to anon, authenticated;
notify pgrst, 'reload schema';
commit;
