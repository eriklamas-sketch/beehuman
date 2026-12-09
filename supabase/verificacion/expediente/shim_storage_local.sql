-- Solo para la base LOCAL de pruebas (nunca en Supabase): imita lo mínimo del esquema storage de Supabase
-- que usa B3 (buckets y objects con RLS activa y los permisos por omisión de Supabase).
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    raise exception 'shim_storage_local: el esquema storage ya existe; esto es solo para la base local.';
  end if;
end $$;
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (
  id text primary key, name text not null unique, owner uuid, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now(), updated_at timestamptz default now());
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid,
  metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now(),
  unique (bucket_id, name));
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
create or replace function auth.role() returns text language sql stable as
  $$ select coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') $$;
-- Igual que Supabase: el borrado directo en SQL se rechaza salvo storage.allow_delete_query = true.
create function storage.protect_delete() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('storage.allow_delete_query', true), 'false') != 'true' then
    raise exception 'Direct deletion from storage tables is not allowed. Use the Storage API instead.' using errcode = '42501';
  end if;
  return null;
end $$;
create trigger protect_objects_delete before delete on storage.objects for each statement execute function storage.protect_delete();
create trigger protect_buckets_delete before delete on storage.buckets for each statement execute function storage.protect_delete();
