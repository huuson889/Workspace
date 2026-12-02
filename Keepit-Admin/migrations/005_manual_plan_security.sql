-- Keepit Admin 0.2.9 / extension 3.5.731.
-- Run once in the EXISTING project, after 001-004. Never reinstall/activate004.
-- Replaces manual grants only; paid/trial/claimed gifts, usage and Drive are retained.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('keepit_admin_upgrade_005',0));
do $$ begin
 if to_regprocedure('keepit_admin.usage_reserve(uuid,uuid,text,integer,text)') is null then raise exception 'keepit_004_required';end if;
 if to_regclass('keepit_admin.manual_changes') is not null then raise exception 'keepit_005_already_installed';end if;
end $$;
create table keepit_admin.manual_changes(
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 request_key uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 payload jsonb not null,
 result_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 unique(actor_id,request_key)
);
alter table keepit_admin.manual_changes enable row level security;
revoke all on keepit_admin.manual_changes from public,anon,authenticated,service_role;
create function public.keepit_admin_v1_set_manual_plan(p_user uuid,p_plan text,p_end timestamptz,p_reason text,p_request uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare r text;why text;t timestamptz;payload jsonb;previous keepit_admin.manual_changes;legacy keepit_admin.entitlements;result uuid:=gen_random_uuid();replaced jsonb;
begin
 r:=keepit_admin.require_admin(true);why:=keepit_admin.reason(p_reason);
 if p_user is null or p_request is null or p_plan is null or p_plan not in ('Free','Pro','Ultra') or(p_plan='Free' and p_end is not null) then raise exception 'invalid_grant';end if;
 payload:=jsonb_build_object('user',p_user,'plan',p_plan,'end',p_end,'reason',why);
 -- Same request key cannot be replayed against another target or changed payload.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||p_request::text,0));
 select * into previous from keepit_admin.manual_changes where actor_id=auth.uid() and request_key=p_request;
 if found then if previous.payload<>payload then raise exception 'idempotency_mismatch';end if;return previous.result_id;end if;
 select * into legacy from keepit_admin.entitlements where created_by=auth.uid() and request_key=p_request;
 if found then if legacy.request_payload<>payload then raise exception 'idempotency_mismatch';end if;return legacy.id;end if;
 perform keepit_admin.lock_account(p_user);t:=clock_timestamp();
 if not exists(select 1 from auth.users where id=p_user) then raise exception 'not_found';end if;
 if p_end is not null and p_end<=t then raise exception 'invalid_end';end if;
 -- Close every still-live/future manual grant, so removing the new one cannot
 -- resurrect an older manual grant. Leave already-ended history untouched.
 select coalesce(jsonb_agg(id),'[]') into replaced from keepit_admin.entitlements where user_id=p_user and source='manual' and revoked_at is null and(ends_at is null or ends_at>t);
 update keepit_admin.entitlements set revoked_at=t,revoke_reason=why where user_id=p_user and source='manual' and revoked_at is null and(ends_at is null or ends_at>t);
 if p_plan<>'Free' then
  insert into keepit_admin.entitlements(id,user_id,plan,source,starts_at,ends_at,created_by,request_key,request_payload,reason)
  values(result,p_user,p_plan,'manual',t,p_end,auth.uid(),p_request,payload,why);
 end if;
 insert into keepit_admin.manual_changes(actor_id,request_key,user_id,payload,result_id)values(auth.uid(),p_request,p_user,payload,result);
 perform keepit_admin.record(r,'manual_plan_set',p_user,jsonb_build_object('id',result,'plan',p_plan,'ends_at',p_end,'replaced',replaced,'effective',keepit_admin.effective(p_user,t)->>'plan'),why);
 return result;
end $$;
-- Old web versions cannot keep stacking manual grants through the previous RPC.
create or replace function public.keepit_admin_v1_grant(p_user uuid,p_plan text,p_end timestamptz,p_reason text,p_request uuid) returns uuid
language sql security definer set search_path='' as $$select public.keepit_admin_v1_set_manual_plan(p_user,p_plan,p_end,p_reason,p_request)$$;
create or replace function public.keepit_admin_v1_revoke_grant(p_id uuid,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
declare r text;why text;e keepit_admin.entitlements;t timestamptz;closed jsonb;
begin
 r:=keepit_admin.require_admin(true);why:=keepit_admin.reason(p_reason);
 select * into e from keepit_admin.entitlements where id=p_id;
 if not found then raise exception 'not_found';end if;
 if e.source<>'manual' then raise exception 'manual_only';end if;
 perform keepit_admin.lock_account(e.user_id);t:=clock_timestamp();
 -- A stale revoke button must never revoke a newer selection.
 select * into e from keepit_admin.entitlements where id=p_id;
 if e.revoked_at is not null or(e.ends_at is not null and e.ends_at<=t) then return false;end if;
 select coalesce(jsonb_agg(id),'[]') into closed from keepit_admin.entitlements where user_id=e.user_id and source='manual' and revoked_at is null and(ends_at is null or ends_at>t);
 update keepit_admin.entitlements set revoked_at=t,revoke_reason=why where user_id=e.user_id and source='manual' and revoked_at is null and(ends_at is null or ends_at>t);
 perform keepit_admin.record(r,'manual_revoke',e.user_id,jsonb_build_object('id',p_id,'closed',closed),why);return true;
end $$;
revoke all on function public.keepit_admin_v1_set_manual_plan(uuid,text,timestamptz,text,uuid),public.keepit_admin_v1_grant(uuid,text,timestamptz,text,uuid),public.keepit_admin_v1_revoke_grant(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.keepit_admin_v1_set_manual_plan(uuid,text,timestamptz,text,uuid),public.keepit_admin_v1_grant(uuid,text,timestamptz,text,uuid),public.keepit_admin_v1_revoke_grant(uuid,text) to authenticated;
-- Online admission hardening follows below, in the same atomic upgrade.
create index usage_jobs_recent on keepit_admin.usage_jobs(user_id,created_at);
create index usage_jobs_online_held on keepit_admin.usage_jobs(user_id,expires_at) where state='held' and action in ('translate','tts');
create or replace function keepit_admin.usage_reserve(p_user uuid,p_request uuid,p_action text,p_amount integer,p_fingerprint text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t timestamptz;d date;m date;e jsonb;old keepit_admin.usage_jobs;daily text;monthly text;cap bigint;spent bigint;gift_cap bigint;eid uuid;units integer:=p_amount;
begin
 if p_user is null or not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null) then raise exception 'verified_login_required' using errcode='42501';end if;
 if not coalesce((select enabled from keepit_admin.usage_policy),false) then raise exception 'usage_not_ready';end if;
 if p_request is null or p_action is null or p_action not in ('pdf','ocr','translate','tts','dictation','shadowing','ai') or p_amount is null or p_amount not between 1 and 1000000 or p_fingerprint is null or length(p_fingerprint)<>64 or p_fingerprint !~ '^[a-f0-9]+$' then raise exception 'usage_invalid';end if;
 if p_action in ('pdf','ocr') and p_amount<>1 then raise exception 'usage_invalid';end if;
 -- One lock shared with grants/claims: multi-device requests and entitlement changes serialize.
 perform keepit_admin.lock_account(p_user);t:=clock_timestamp();
 update keepit_admin.usage_jobs set result=null where user_id=p_user and created_at<t-interval '1 day' and result is not null;
 d:=(t at time zone 'UTC')::date;m:=date_trunc('month',t at time zone 'UTC')::date;
 select * into old from keepit_admin.usage_jobs where user_id=p_user and request_id=p_request for update;
 if found then
  if (old.action,old.amount,old.fingerprint) is distinct from (p_action,p_amount,p_fingerprint) then raise exception 'usage_idempotency';end if;
  if old.state='cancelled' or (old.state='held' and old.expires_at<=t) then raise exception 'usage_expired';end if;
  return jsonb_build_object('request_id',old.request_id,'state',old.state,'existing',true,'expires_at',old.expires_at);
 end if;
 -- Rate admission counts failed/cancelled work too, preventing refund abuse.
 if p_action in ('translate','tts') then
  if(select count(*) from keepit_admin.usage_jobs where user_id=p_user and action in ('translate','tts') and created_at>t-interval '1 minute')>=60 then raise exception 'usage_rate_limit';end if;
  if(select count(*) from keepit_admin.usage_jobs where user_id=p_user and action in ('translate','tts') and state='held' and expires_at>t)>=12 then raise exception 'usage_rate_limit';end if;
 end if;
 e:=keepit_admin.effective(p_user,t);eid:=nullif(e->>'entitlement_id','')::uuid;
 if p_action in ('dictation','shadowing') then
  if p_amount>(e->'quotas'->>'lesson_max_minutes')::numeric*60 then raise exception 'usage_lesson_length';end if;
  units:=1;
  -- Resuming the same source/mode on the same UTC day is not a new lesson.
  select * into old from keepit_admin.usage_jobs where user_id=p_user and action=p_action and day_bucket=d and fingerprint=p_fingerprint and (state='committed' or(state='held' and expires_at>t)) order by created_at limit 1;
  if found then
   if old.state='held' then raise exception 'usage_in_progress';end if;
   return jsonb_build_object('request_id',old.request_id,'state','committed','existing',true,'expires_at',old.expires_at);
  end if;
 end if;
 daily:=case p_action when 'pdf' then 'pdf_day' when 'ocr' then 'ocr_pages_day' when 'translate' then 'translate_day' when 'tts' then 'tts_day' when 'dictation' then 'lessons_day' when 'shadowing' then 'lessons_day' when 'ai' then 'ai_minutes_day' end;
 monthly:=case p_action when 'translate' then 'translate_month' when 'tts' then 'tts_month' when 'ai' then 'ai_minutes_month' end;
 cap:=(e->'quotas'->>daily)::bigint;if p_action='ai' then cap:=cap*60;end if;
 select coalesce(sum(case when action in ('dictation','shadowing') then 1 else amount end),0) into spent from keepit_admin.usage_jobs where user_id=p_user and action=p_action and day_bucket=d and (state='committed' or (state='held' and expires_at>t));
 if cap is not null and spent+units>cap then raise exception 'usage_daily_limit';end if;
 if monthly is not null then
  cap:=(e->'quotas'->>monthly)::bigint;if p_action='ai' then cap:=cap*60;end if;
  select coalesce(sum(amount),0) into spent from keepit_admin.usage_jobs where user_id=p_user and action=p_action and month_bucket=m and (state='committed' or (state='held' and expires_at>t));
  if cap is not null and spent+units>cap then raise exception 'usage_monthly_limit';end if;
 end if;
 -- Gift budgets are finite across the whole entitlement, in addition to day/month catalog.
 if e->>'source'='gift' and p_action in ('translate','tts','ai') then
  gift_cap:=coalesce((e->'budget'->>(case p_action when 'translate' then 'translate' when 'tts' then 'tts' else 'ai_minutes' end))::bigint,0);
  if p_action='ai' then gift_cap:=gift_cap*60;end if;
  select coalesce(sum(amount),0) into spent from keepit_admin.usage_jobs where user_id=p_user and entitlement_id=eid and action=p_action and (state='committed' or (state='held' and expires_at>t));
  if spent+units>gift_cap then raise exception 'usage_gift_limit';end if;
 end if;
 insert into keepit_admin.usage_jobs(user_id,request_id,action,amount,fingerprint,entitlement_id,day_bucket,month_bucket,state,expires_at,created_at)values(p_user,p_request,p_action,p_amount,p_fingerprint,eid,d,m,'held',t+interval '15 minutes',t);
 return jsonb_build_object('request_id',p_request,'state','held','existing',false,'expires_at',t+interval '15 minutes');
end $$;
revoke all on function keepit_admin.usage_reserve(uuid,uuid,text,integer,text) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
select 'keepit_005_manual_plan_security_ready' as status,
 (select enabled from keepit_admin.usage_policy where singleton) as policy_active;
