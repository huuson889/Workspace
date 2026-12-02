-- Disable enforcement only. Do not delete ledger, entitlements, local data or Drive.
update keepit_admin.usage_policy set enabled=false where singleton=true;
select public.keepit_v1_policy();
