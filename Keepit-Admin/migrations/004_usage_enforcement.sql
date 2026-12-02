-- Keepit usage policy v1. Additive after 003. Installs DISABLED.
-- Enable only after deploying the keepit-usage Edge Function and validating it.
begin;
create table keepit_admin.usage_policy(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into keepit_admin.usage_policy values(true,false);
create table keepit_admin.usage_jobs(
 user_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,
 action text not null check(action in ('pdf','ocr','translate','tts','dictation','shadowing','ai')),
 amount integer not null check(amount>0 and amount<=1000000),
 fingerprint text not null check(length(fingerprint)=64 and fingerprint ~ '^[a-f0-9]+$'),
 entitlement_id uuid,
 day_bucket date not null,
 month_bucket date not null,
 state text not null check(state in ('held','committed','cancelled')),
 expires_at timestamptz not null,
 created_at timestamptz not null,
 result jsonb,
 primary key(user_id,request_id)
);
create index usage_jobs_daily on keepit_admin.usage_jobs(user_id,action,day_bucket) where state<>'cancelled';
create index usage_jobs_monthly on keepit_admin.usage_jobs(user_id,action,month_bucket) where state<>'cancelled';
create index usage_jobs_gift on keepit_admin.usage_jobs(user_id,entitlement_id,action) where state<>'cancelled';
alter table keepit_admin.usage_policy enable row level security;
alter table keepit_admin.usage_jobs enable row level security;
revoke all on keepit_admin.usage_policy,keepit_admin.usage_jobs from public,anon,authenticated,service_role;

create function public.keepit_v1_policy() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 return jsonb_build_object('version',1,'active',(select enabled from keepit_admin.usage_policy),'server_time',clock_timestamp(),'timezone','UTC','online_proxy','keepit-usage');
end $$;

create function keepit_admin.usage_reserve(p_user uuid,p_request uuid,p_action text,p_amount integer,p_fingerprint text) returns jsonb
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
create function keepit_admin.usage_settle(p_user uuid,p_request uuid,p_commit boolean,p_result jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j keepit_admin.usage_jobs;t timestamptz;
begin
 perform keepit_admin.lock_account(p_user);t:=clock_timestamp();
 select * into j from keepit_admin.usage_jobs where user_id=p_user and request_id=p_request for update;
 if not found then raise exception 'usage_not_found';end if;
 if j.state='committed' then return jsonb_build_object('request_id',j.request_id,'state','committed');end if;
 if j.state='cancelled' then return jsonb_build_object('request_id',j.request_id,'state','cancelled');end if;
 if p_commit and j.expires_at<=t then raise exception 'usage_expired';end if;
 if p_result is not null and octet_length(p_result::text)>1048576 then raise exception 'usage_invalid';end if;
 update keepit_admin.usage_jobs set state=case when p_commit then 'committed' else 'cancelled' end,result=case when p_commit then p_result else null end where user_id=p_user and request_id=p_request;
 return jsonb_build_object('request_id',j.request_id,'state',case when p_commit then 'committed' else 'cancelled' end);
end $$;
create function public.keepit_v1_usage_reserve(p_request uuid,p_action text,p_amount integer,p_fingerprint text) returns jsonb
language plpgsql security definer set search_path='' as $$ begin
 if p_action not in ('pdf','ocr','dictation','shadowing') or p_action is null then raise exception 'usage_proxy_required' using errcode='42501';end if;
 return keepit_admin.usage_reserve(auth.uid(),p_request,p_action,p_amount,p_fingerprint);
end $$;
create function public.keepit_v1_usage_settle(p_request uuid,p_commit boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();a text;
begin
 if who is null then raise exception 'verified_login_required' using errcode='42501';end if;
 select action into a from keepit_admin.usage_jobs where user_id=who and request_id=p_request;
 if a is null or a not in ('pdf','ocr','dictation','shadowing') then raise exception 'usage_not_found';end if;
 if p_commit is null then raise exception 'usage_invalid';end if;
 return keepit_admin.usage_settle(who,p_request,p_commit);
end $$;
-- Edge-only functions: authenticated clients cannot claim measured online usage or settle/refund it.
create function public.keepit_service_usage_reserve(p_user uuid,p_request uuid,p_action text,p_amount integer,p_fingerprint text) returns jsonb
language sql security definer set search_path='' as $$select keepit_admin.usage_reserve(p_user,p_request,p_action,p_amount,p_fingerprint)$$;
create function public.keepit_service_usage_settle(p_user uuid,p_request uuid,p_commit boolean,p_result jsonb default null) returns jsonb
language sql security definer set search_path='' as $$select keepit_admin.usage_settle(p_user,p_request,p_commit,p_result)$$;
create function public.keepit_service_usage_result(p_user uuid,p_request uuid) returns jsonb
language sql security definer set search_path='' as $$select case when state='committed' and created_at>clock_timestamp()-interval '1 day' then result else null end from keepit_admin.usage_jobs where user_id=p_user and request_id=p_request$$;
create function public.keepit_v1_usage_status() returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();t timestamptz:=clock_timestamp();items jsonb;e jsonb;gift jsonb:=null;
begin
 if who is null or not exists(select 1 from auth.users where id=who and email_confirmed_at is not null) then raise exception 'verified_login_required' using errcode='42501';end if;
 select coalesce(jsonb_object_agg(action,jsonb_build_object('day',day_amount,'month',month_amount)),'{}') into items from (
 select action,sum(case when day_bucket=(t at time zone 'UTC')::date then case when action in ('dictation','shadowing') then 1 else amount end else 0 end) as day_amount,sum(case when action in ('dictation','shadowing') then 1 else amount end) as month_amount from keepit_admin.usage_jobs where user_id=who and month_bucket=date_trunc('month',t at time zone 'UTC')::date and (state='committed' or(state='held' and expires_at>t)) group by action)x;
 e:=keepit_admin.effective(who,t);
 if e->>'source'='gift' then
  select jsonb_build_object('limits',e->'budget','used',coalesce(jsonb_object_agg(action,spent),'{}')) into gift from (
   select action,sum(amount) as spent from keepit_admin.usage_jobs where user_id=who and entitlement_id=(e->>'entitlement_id')::uuid and action in ('translate','tts','ai') and (state='committed' or(state='held' and expires_at>t)) group by action)x;
 end if;
 return jsonb_build_object('server_time',t,'timezone','UTC','usage',items,'gift_budget',gift);
end $$;
revoke all on function keepit_admin.usage_reserve(uuid,uuid,text,integer,text),keepit_admin.usage_settle(uuid,uuid,boolean,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.keepit_v1_policy(),public.keepit_v1_usage_reserve(uuid,text,integer,text),public.keepit_v1_usage_settle(uuid,boolean),public.keepit_v1_usage_status() from public,anon;
grant execute on function public.keepit_v1_policy(),public.keepit_v1_usage_reserve(uuid,text,integer,text),public.keepit_v1_usage_settle(uuid,boolean),public.keepit_v1_usage_status() to authenticated;
revoke all on function public.keepit_service_usage_reserve(uuid,uuid,text,integer,text),public.keepit_service_usage_settle(uuid,uuid,boolean,jsonb),public.keepit_service_usage_result(uuid,uuid) from public,anon,authenticated;
grant execute on function public.keepit_service_usage_reserve(uuid,uuid,text,integer,text),public.keepit_service_usage_settle(uuid,uuid,boolean,jsonb),public.keepit_service_usage_result(uuid,uuid) to service_role;
grant execute on function public.keepit_v1_policy() to anon;
notify pgrst, 'reload schema';
commit;
