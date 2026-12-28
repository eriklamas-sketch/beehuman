-- BeeHuman · Ejercicio · Foto del trabajador (pedida por Erik; 28-dic-2026).
-- Una foto por persona, ya recortada en cuadrado y reducida por la pantalla (máx. 320×320 px, JPEG/PNG/WebP, ≤ ~110 KB).
-- Se guarda en la tabla (como el logo): sin Storage ni Edge Function. Cuando exista el espacio de archivos de las
-- credenciales se puede migrar. Es dato personal: la ven y la cambian solo Administrador y Nómina de su cliente.
create table public.personal_foto (
  personal_id uuid primary key references public.personal(id) on delete cascade,
  tenant_id uuid not null default public.current_tenant_id() references public.tenants(id) on delete cascade,
  foto text not null,
  lado integer not null,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  constraint personal_foto_formato check (foto ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'),
  constraint personal_foto_peso check (octet_length(foto) <= 150000),
  constraint personal_foto_lado check (lado between 120 and 320)
);
comment on table public.personal_foto is 'Foto del trabajador (cuadrada, ≤ 320 px). Dato personal: solo Administrador y Nómina.';
create index personal_foto_tenant on public.personal_foto (tenant_id);
alter table public.personal_foto enable row level security;
create policy personal_foto_select on public.personal_foto for select to authenticated using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina'));
create policy personal_foto_insert on public.personal_foto for insert to authenticated with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina'));
create policy personal_foto_update on public.personal_foto for update to authenticated using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina')) with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina'));
create policy personal_foto_delete on public.personal_foto for delete to authenticated using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina'));
grant select, insert, update, delete on public.personal_foto to authenticated;
-- La persona debe ser del mismo cliente; se sella quién y cuándo.
create function public.personal_foto__validar() returns trigger language plpgsql set search_path = public as $$
declare v_t uuid;
begin
  select tenant_id into v_t from public.personal where id = new.personal_id;
  if v_t is distinct from new.tenant_id then raise exception 'BeeHuman: la persona no pertenece a este cliente.'; end if;
  new.actualizado_en := now(); new.actualizado_por := auth.uid(); return new;
end $$;
create trigger trg_personal_foto_validar before insert or update on public.personal_foto for each row execute function public.personal_foto__validar();
