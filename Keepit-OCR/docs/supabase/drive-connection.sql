-- 719: run ONLY this migration, not supabase-schema.sql. Secrets never belong here.
begin;
create table if not exists public.keepit_drive_connections (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  version uuid not null default gen_random_uuid(),
  google_sub text,
  cipher text,
  updated_at timestamptz not null default now()
);
alter table public.keepit_drive_connections enable row level security;
revoke all on public.keepit_drive_connections from public, anon, authenticated;
grant select, insert, update, delete on public.keepit_drive_connections to service_role;

create or replace function public.keepit_drive_get(p_owner uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r public.keepit_drive_connections;
begin
  insert into public.keepit_drive_connections(owner_id) values(p_owner) on conflict do nothing;
  select * into r from public.keepit_drive_connections where owner_id=p_owner;
  return jsonb_build_object('version',r.version,'google_sub',r.google_sub,'cipher',r.cipher);
end; $$;

create or replace function public.keepit_drive_put(p_owner uuid,p_version uuid,p_sub text,p_cipher text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_cipher is not null and (length(p_cipher)>24000 or length(p_sub) not between 1 and 256) then
    raise exception 'invalid connection';
  end if;
  update public.keepit_drive_connections set cipher=p_cipher, google_sub=p_sub,
    version=gen_random_uuid(),updated_at=now() where owner_id=p_owner and version=p_version;
  return found;
end; $$;

create or replace function public.keepit_drive_disconnect(p_owner uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r public.keepit_drive_connections;
begin
  insert into public.keepit_drive_connections(owner_id) values(p_owner) on conflict do nothing;
  select * into r from public.keepit_drive_connections where owner_id=p_owner for update;
  update public.keepit_drive_connections set cipher=null,google_sub=null,
    version=gen_random_uuid(),updated_at=now() where owner_id=p_owner;
  return jsonb_build_object('cipher',r.cipher,'google_sub',r.google_sub);
end; $$;

revoke all on function public.keepit_drive_get(uuid) from public,anon,authenticated;
revoke all on function public.keepit_drive_put(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.keepit_drive_disconnect(uuid) from public,anon,authenticated;
grant execute on function public.keepit_drive_get(uuid) to service_role;
grant execute on function public.keepit_drive_put(uuid,uuid,text,text) to service_role;
grant execute on function public.keepit_drive_disconnect(uuid) to service_role;
commit;
