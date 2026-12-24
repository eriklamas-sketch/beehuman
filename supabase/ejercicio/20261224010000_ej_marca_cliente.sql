-- BeeHuman · Ejercicio · Logo del cliente (marca) — autorizado por Erik el 24-dic-2026 para el ejercicio (beehuman-pruebas).
-- Un logo por cliente (tenant). Se guarda ya reducido por la pantalla (máx. 640×240 px) como imagen PNG, JPG o WebP
-- en base64. Sin SVG (puede llevar código), sin Storage y sin Edge Function: la imagen pequeña vive en la tabla.
-- Ven el logo todos los usuarios del cliente; solo el Administrador lo sube, cambia o quita.
create table public.tenant_marca (
  tenant_id uuid primary key default public.current_tenant_id() references public.tenants(id) on delete cascade,
  logo text not null,
  ancho integer not null,
  alto integer not null,
  nombre_archivo text,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  constraint tenant_marca_formato check (logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'),
  constraint tenant_marca_peso check (octet_length(logo) <= 400000),
  constraint tenant_marca_medidas check (ancho between 120 and 640 and alto between 40 and 240),
  constraint tenant_marca_archivo check (nombre_archivo is null or char_length(nombre_archivo) <= 120)
);
comment on table public.tenant_marca is 'Logo del cliente que se muestra en la barra lateral y en el resumen. PNG/JPG/WebP reducido (máx. 640×240 px, ≤ ~300 KB).';
alter table public.tenant_marca enable row level security;
create policy tenant_marca_select on public.tenant_marca for select to authenticated using (tenant_id = public.current_tenant_id());
create policy tenant_marca_insert on public.tenant_marca for insert to authenticated with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
create policy tenant_marca_update on public.tenant_marca for update to authenticated using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador')) with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
create policy tenant_marca_delete on public.tenant_marca for delete to authenticated using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
grant select, insert, update, delete on public.tenant_marca to authenticated;
-- Quién y cuándo, aunque la pantalla no lo mande.
create function public.tenant_marca__sellar() returns trigger language plpgsql set search_path = public as $$
begin new.actualizado_en := now(); new.actualizado_por := auth.uid(); return new; end $$;
create trigger trg_tenant_marca_sellar before insert or update on public.tenant_marca for each row execute function public.tenant_marca__sellar();
