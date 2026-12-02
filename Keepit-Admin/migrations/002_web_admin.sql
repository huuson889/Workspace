-- Admin 0.2.0: apply AFTER 001, STAGING only after review/confirmation.
-- No changes to extension, Google OAuth config, Drive vault, billing or usage counters.
begin;
create function public.keepit_admin_v1_access() returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;
begin
 select m.role into r from keepit_admin.members m join auth.users u on u.id=m.user_id
 where m.user_id=auth.uid() and m.enabled and u.email_confirmed_at is not null;
 if r is null then raise exception 'admin_forbidden' using errcode='42501'; end if;
 return jsonb_build_object('role',r,'aal2',(auth.jwt()->>'aal')='aal2','user_id',auth.uid());
end $$;

create function public.keepit_admin_v1_search_users(p_filters jsonb default '{}',p_limit integer default 50,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text;t timestamptz:=clock_timestamp();result jsonb;f jsonb:=coalesce(p_filters,'{}');a date;b date;
begin
 r:=keepit_admin.require_admin();
 if jsonb_typeof(f)<>'object' or exists(select 1 from jsonb_object_keys(f) k where k not in ('search','plan','source','expiry','sync','gift','from','to','sort')) then raise exception 'invalid_filters'; end if;
 if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset<0 or length(coalesce(f->>'search',''))>200 then raise exception 'invalid_pagination';end if;
 if coalesce(f->>'plan','') not in ('','Free','Pro','Ultra') or coalesce(f->>'source','') not in ('','default','manual','gift','trial','paid')
 or coalesce(f->>'expiry','') not in ('','7','30','none','expired') or coalesce(f->>'sync','') not in ('','none','data','full')
 or coalesce(f->>'gift','') not in ('','eligible','blocked') or coalesce(f->>'sort','') not in ('','name','newest','expiry') then raise exception 'invalid_filters';end if;
 a:=nullif(f->>'from','')::date;b:=nullif(f->>'to','')::date;if a>b then raise exception 'invalid_date_range';end if;
 with base as (
  select u.id,u.email,u.created_at,u.email_confirmed_at is not null as email_verified,
  left(coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),u.email,u.id::text),200) as name,
  keepit_admin.effective(u.id,t) as entitlement,keepit_admin.gift_block(u.id,t) as gift_block,
  exists(select 1 from keepit_admin.entitlements e where e.user_id=u.id and e.revoked_at is null and e.ends_at<t) as has_expired
  from auth.users u
 ), matched as (
  select * from base x where
  (coalesce(f->>'search','')='' or strpos(lower(coalesce(x.email,'')||' '||x.name||' '||x.id::text),lower(f->>'search'))>0)
  and (coalesce(f->>'plan','')='' or x.entitlement->>'plan'=f->>'plan')
  and (coalesce(f->>'source','')='' or x.entitlement->>'source'=f->>'source')
  and (coalesce(f->>'expiry','')='' or (f->>'expiry'='none' and x.entitlement->>'ends_at' is null)
   or (f->>'expiry' in ('7','30') and (x.entitlement->>'ends_at')::timestamptz>t and (x.entitlement->>'ends_at')::timestamptz<=t+(case when f->>'expiry' in ('7','30') then (f->>'expiry')::int else null end)*interval '24 hours')
   or (f->>'expiry'='expired' and x.has_expired))
  and (coalesce(f->>'sync','')='' or (case when (x.entitlement->>'sync_originals')::boolean then 'full' when (x.entitlement->>'sync_data')::boolean then 'data' else 'none' end)=f->>'sync')
  and (coalesce(f->>'gift','')='' or (f->>'gift'='eligible' and x.gift_block is null) or (f->>'gift'='blocked' and x.gift_block is not null))
  and (a is null or x.created_at>=(a::timestamp at time zone 'UTC'))
  and (b is null or x.created_at<((b+1)::timestamp at time zone 'UTC'))
 ), paged as (
  select * from matched order by
   case when f->>'sort'='name' then name end asc,
   case when f->>'sort'='expiry' then (entitlement->>'ends_at')::timestamptz end asc nulls last,
   created_at desc,id limit p_limit offset p_offset
 ) select jsonb_build_object('users',coalesce((select jsonb_agg(p) from paged p),'[]'),
 'total',(select count(*) from matched),'all_total',(select count(*) from base),'server_time',t,
 'counts',jsonb_build_object('Free',(select count(*) from base where entitlement->>'plan'='Free'),'Pro',(select count(*) from base where entitlement->>'plan'='Pro'),'Ultra',(select count(*) from base where entitlement->>'plan'='Ultra'))) into result;
 return result;
end $$;
create function public.keepit_admin_v1_user(p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();
 select jsonb_build_object('id',u.id,'email',u.email,'created_at',u.created_at,'email_verified',u.email_confirmed_at is not null,
 'name',left(coalesce(u.raw_user_meta_data->>'full_name',u.raw_user_meta_data->>'name',u.email),200),
 'entitlement',keepit_admin.effective(u.id,clock_timestamp()),'gift_block',keepit_admin.gift_block(u.id,clock_timestamp()),
 'grants',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'plan',e.plan,'source',e.source,'starts_at',e.starts_at,'ends_at',e.ends_at,'reason',e.reason,'revoked_at',e.revoked_at) order by e.starts_at desc) from keepit_admin.entitlements e where e.user_id=u.id),'[]')) into result from auth.users u where u.id=p_user;
 if result is null then raise exception 'not_found';end if;return result;
end $$;
create function public.keepit_admin_v1_plans() returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();select jsonb_agg(p order by rank) into result from keepit_admin.plans p;return result;
end $$;
create function public.keepit_admin_v1_campaigns(p_limit integer default 50,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset<0 then raise exception 'invalid_pagination';end if;
 select jsonb_build_object('total',(select count(*) from keepit_admin.campaigns),'campaigns',coalesce(jsonb_agg(x),'[]')) into result from (
 select c.id,c.name,c.days,c.created_at,
 (select count(*) from keepit_admin.recipients t where t.campaign_id=c.id and t.status='pending') as pending,
 (select count(*) from keepit_admin.recipients t where t.campaign_id=c.id and t.status='skipped') as skipped,
 (select count(*) from keepit_admin.offers o where o.campaign_id=c.id) as sent,
 (select count(*) from keepit_admin.offers o where o.campaign_id=c.id and o.claimed_at is not null) as claimed,
 (select count(*) from keepit_admin.offers o where o.campaign_id=c.id and o.revoked_at is not null) as revoked
 from keepit_admin.campaigns c order by c.created_at desc,c.id limit p_limit offset p_offset) x;return result;
end $$;
create function public.keepit_admin_v1_audit_search(p_search text default '',p_action text default '',p_from date default null,p_to date default null,p_limit integer default 50,p_before timestamptz default null,p_before_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();if p_limit is null or p_limit not between 1 and 200 or length(coalesce(p_search,''))>200 or length(coalesce(p_action,''))>100 then raise exception 'invalid_filters';end if;
 if (p_before is null)<>(p_before_id is null) then raise exception 'invalid_cursor';end if;if p_from>p_to then raise exception 'invalid_date_range';end if;
 select coalesce(jsonb_agg(x),'[]') into result from (
 select * from keepit_admin.audit a where (coalesce(p_search,'')='' or strpos(lower(a.action||' '||coalesce(a.target_id::text,'')||' '||a.detail::text||' '||a.reason||' '||coalesce(a.actor_id::text,'')),lower(p_search))>0)
 and (coalesce(p_action,'')='' or a.action=p_action)
 and (p_from is null or a.time>=(p_from::timestamp at time zone 'UTC'))
 and (p_to is null or a.time<((p_to+1)::timestamp at time zone 'UTC'))
 and (p_before is null or (a.time,a.id)<(p_before,p_before_id)) order by a.time desc,a.id desc limit p_limit) x;return result;
end $$;
create function public.keepit_admin_v1_preview_gifts(p_users uuid[]) returns jsonb
language plpgsql security definer set search_path='' as $$ declare r text;result jsonb;begin
 r:=keepit_admin.require_admin();if p_users is null or cardinality(p_users) not between 1 and 1000 or array_position(p_users,null) is not null then raise exception 'invalid_campaign';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'email',u.email,'name',left(coalesce(u.raw_user_meta_data->>'full_name',u.email),200),'gift_block',keepit_admin.gift_block(u.id,clock_timestamp())) order by u.email),'[]') into result from auth.users u where u.id=any(p_users);
 if jsonb_array_length(result)<>(select count(distinct x) from unnest(p_users) x) then raise exception 'unknown_user';end if;return result;
end $$;
revoke all on function public.keepit_admin_v1_access(),public.keepit_admin_v1_search_users(jsonb,integer,integer),public.keepit_admin_v1_user(uuid),public.keepit_admin_v1_plans(),public.keepit_admin_v1_preview_gifts(uuid[]),public.keepit_admin_v1_campaigns(integer,integer),public.keepit_admin_v1_audit_search(text,text,date,date,integer,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.keepit_admin_v1_access(),public.keepit_admin_v1_search_users(jsonb,integer,integer),public.keepit_admin_v1_user(uuid),public.keepit_admin_v1_plans(),public.keepit_admin_v1_preview_gifts(uuid[]),public.keepit_admin_v1_campaigns(integer,integer),public.keepit_admin_v1_audit_search(text,text,date,date,integer,timestamptz,uuid) to authenticated;
commit;
