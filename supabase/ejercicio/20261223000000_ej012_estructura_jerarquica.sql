-- BeeHuman · Ejercicio integral · EJ-012 · Estructura organizacional jerárquica (SOLO beehuman-pruebas)
-- Aprobado por Erik el 23-dic-2026 (13:29):
--   1) Los proyectos siguen siendo el primer nivel.
--   2) Niveles inferiores configurables por cliente, con su clave original.
--   3) Centro de costo asociable a un nivel; no equivale a responsable.
--   4) Responsable independiente: interno (ficha) o externo (texto), o ninguno.
--   5) El personal se asigna a su nivel operativo.
--   6) Los cambios de estructura conservan historial y fecha efectiva.
--   7) Una asignación principal por persona, con asignaciones adicionales o temporales.
-- Aditiva: no modifica tablas ni datos existentes. Reversión: ../ejercicio/reversion/20261223000000_reversion_ej012.sql

-- Guardia: no aplicar dos veces.
do $$ begin
  if to_regclass('public.estructura_nodos') is not null then raise exception 'EJ-012 ya aplicada'; end if;
end $$;

-- 1. Nombres de los niveles por cliente (el nivel 0 es siempre «Proyecto»).
create table public.estructura_niveles (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  orden smallint not null check (orden between 1 and 8),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (tenant_id, orden)
);

-- 2. Nodos de la estructura debajo de cada proyecto.
create table public.estructura_nodos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  proyecto_id uuid not null references public.proyectos(id),
  empresa_id uuid references public.empresas(id),
  padre_id uuid references public.estructura_nodos(id),
  nivel smallint not null check (nivel between 1 and 8),
  clave text not null check (char_length(btrim(clave)) between 1 and 40),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 160),
  centro_costo_id uuid references public.centros_costo(id),
  activo boolean not null default true,
  vigente_desde date not null default public.hoy_mx(),
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz,
  unique (tenant_id, proyecto_id, clave)
);
create index estructura_nodos_padre on public.estructura_nodos (padre_id);
create index estructura_nodos_proyecto on public.estructura_nodos (tenant_id, proyecto_id);

-- 3. Historial de cambios de la estructura, con fecha efectiva.
create table public.estructura_nodos_historial (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  nodo_id uuid not null references public.estructura_nodos(id),
  campo text not null,
  valor_anterior text,
  valor_nuevo text,
  fecha_efectiva date not null,
  usuario_id uuid default auth.uid(),
  creado_en timestamptz not null default now()
);
create index estructura_hist_nodo on public.estructura_nodos_historial (nodo_id, creado_en);

-- 4. Responsable de cada nodo (independiente de la estructura), con vigencia.
create table public.estructura_responsables (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  nodo_id uuid not null references public.estructura_nodos(id),
  personal_id uuid references public.personal(id),
  externo text check (externo is null or char_length(btrim(externo)) between 1 and 160),
  desde date not null default public.hoy_mx(),
  hasta date,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  check ((personal_id is null) <> (externo is null)),
  check (hasta is null or hasta >= desde)
);
create unique index estructura_resp_vigente on public.estructura_responsables (nodo_id) where hasta is null;

-- 5. Asignación del personal a la estructura: una principal vigente; adicionales y temporales.
create table public.personal_asignaciones (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  personal_id uuid not null references public.personal(id),
  nodo_id uuid not null references public.estructura_nodos(id),
  tipo text not null default 'principal' check (tipo in ('principal','adicional','temporal')),
  desde date not null default public.hoy_mx(),
  hasta date,
  motivo text check (motivo is null or char_length(motivo) <= 300),
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  check (hasta is null or hasta >= desde),
  check (tipo <> 'temporal' or hasta is not null)
);
create unique index personal_asig_principal_vigente on public.personal_asignaciones (personal_id) where tipo = 'principal' and hasta is null;
create index personal_asig_nodo on public.personal_asignaciones (nodo_id) where hasta is null;

-- 6. Validaciones (poka-yoke) en la base.
create or replace function public.estructura__validar_nodo()
returns trigger language plpgsql set search_path = '' as $$
declare p record; v_proy_tenant uuid; v_emp_tenant uuid; v_cc_tenant uuid; v_ciclo boolean;
begin
  select tenant_id into v_proy_tenant from public.proyectos where id = new.proyecto_id;
  if v_proy_tenant is distinct from new.tenant_id then raise exception 'BeeHuman: el proyecto no pertenece a este cliente.'; end if;
  if new.empresa_id is not null then
    select tenant_id into v_emp_tenant from public.empresas where id = new.empresa_id;
    if v_emp_tenant is distinct from new.tenant_id then raise exception 'BeeHuman: la empresa no pertenece a este cliente.'; end if;
  end if;
  if new.centro_costo_id is not null then
    select tenant_id into v_cc_tenant from public.centros_costo where id = new.centro_costo_id;
    if v_cc_tenant is distinct from new.tenant_id then raise exception 'BeeHuman: el centro de costo no pertenece a este cliente.'; end if;
  end if;
  if new.padre_id is null then
    if new.nivel <> 1 then raise exception 'BeeHuman: un nivel sin padre debe ser el nivel 1 (debajo del proyecto).'; end if;
  else
    select * into p from public.estructura_nodos where id = new.padre_id;
    if not found or p.tenant_id <> new.tenant_id then raise exception 'BeeHuman: el nivel padre no existe en este cliente.'; end if;
    if p.proyecto_id <> new.proyecto_id then raise exception 'BeeHuman: el nivel padre pertenece a otro proyecto.'; end if;
    if new.nivel <> p.nivel + 1 then raise exception 'BeeHuman: el nivel debe ser el siguiente al de su padre (padre %, hijo %).', p.nivel, new.nivel; end if;
    if tg_op = 'UPDATE' then
      with recursive arriba as (select id, padre_id from public.estructura_nodos where id = new.padre_id
                                union all select n.id, n.padre_id from public.estructura_nodos n join arriba a on n.id = a.padre_id)
      select exists(select 1 from arriba where id = new.id) into v_ciclo;
      if v_ciclo then raise exception 'BeeHuman: un nivel no puede quedar debajo de sí mismo.'; end if;
    end if;
  end if;
  new.clave := btrim(new.clave); new.nombre := upper(regexp_replace(btrim(new.nombre), '\s+', ' ', 'g'));
  if tg_op = 'UPDATE' then new.actualizado_en := now(); end if;
  return new;
end $$;
create trigger trg_estructura_validar before insert or update on public.estructura_nodos
  for each row execute function public.estructura__validar_nodo();

create or replace function public.estructura__historial()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_fecha date := coalesce(case when new.vigente_desde is distinct from old.vigente_desde then new.vigente_desde end, public.hoy_mx());
begin
  if new.nombre is distinct from old.nombre then insert into public.estructura_nodos_historial (tenant_id,nodo_id,campo,valor_anterior,valor_nuevo,fecha_efectiva) values (new.tenant_id,new.id,'nombre',old.nombre,new.nombre,v_fecha); end if;
  if new.clave is distinct from old.clave then insert into public.estructura_nodos_historial (tenant_id,nodo_id,campo,valor_anterior,valor_nuevo,fecha_efectiva) values (new.tenant_id,new.id,'clave',old.clave,new.clave,v_fecha); end if;
  if new.padre_id is distinct from old.padre_id then insert into public.estructura_nodos_historial (tenant_id,nodo_id,campo,valor_anterior,valor_nuevo,fecha_efectiva) values (new.tenant_id,new.id,'padre_id',old.padre_id::text,new.padre_id::text,v_fecha); end if;
  if new.centro_costo_id is distinct from old.centro_costo_id then insert into public.estructura_nodos_historial (tenant_id,nodo_id,campo,valor_anterior,valor_nuevo,fecha_efectiva) values (new.tenant_id,new.id,'centro_costo_id',old.centro_costo_id::text,new.centro_costo_id::text,v_fecha); end if;
  if new.empresa_id is distinct from old.empresa_id then insert into public.estructura_nodos_historial (tenant_id,nodo_id,campo,valor_anterior,valor_nuevo,fecha_efectiva) values (new.tenant_id,new.id,'empresa_id',old.empresa_id::text,new.empresa_id::text,v_fecha); end if;
  if new.activo is distinct from old.activo then insert into public.estructura_nodos_historial (tenant_id,nodo_id,campo,valor_anterior,valor_nuevo,fecha_efectiva) values (new.tenant_id,new.id,'activo',old.activo::text,new.activo::text,v_fecha); end if;
  return new;
end $$;
create trigger trg_estructura_historial after update on public.estructura_nodos
  for each row execute function public.estructura__historial();

create or replace function public.estructura__validar_referencias()
returns trigger language plpgsql set search_path = '' as $$
declare v_nodo_tenant uuid; v_nodo_activo boolean; v_pers_tenant uuid;
begin
  select tenant_id, activo into v_nodo_tenant, v_nodo_activo from public.estructura_nodos where id = new.nodo_id;
  if v_nodo_tenant is distinct from new.tenant_id then raise exception 'BeeHuman: el nivel no pertenece a este cliente.'; end if;
  if tg_op = 'INSERT' and not v_nodo_activo then raise exception 'BeeHuman: el nivel está inactivo.'; end if;
  if new.personal_id is not null then
    select tenant_id into v_pers_tenant from public.personal where id = new.personal_id;
    if v_pers_tenant is distinct from new.tenant_id then raise exception 'BeeHuman: la persona no pertenece a este cliente.'; end if;
  end if;
  if tg_table_name = 'estructura_responsables' and new.externo is not null then
    new.externo := upper(regexp_replace(btrim(new.externo), '\s+', ' ', 'g'));
  end if;
  return new;
end $$;
create trigger trg_estructura_resp_validar before insert or update on public.estructura_responsables
  for each row execute function public.estructura__validar_referencias();
create trigger trg_personal_asig_validar before insert or update on public.personal_asignaciones
  for each row execute function public.estructura__validar_referencias();

-- Cliente automático y bloqueo de cambio de cliente, igual que el resto de tablas.
create trigger trg_asignar_tenant_automatico before insert on public.estructura_niveles for each row execute function public.asignar_tenant_automatico();
create trigger trg_asignar_tenant_automatico before insert on public.estructura_nodos for each row execute function public.asignar_tenant_automatico();
create trigger trg_asignar_tenant_automatico before insert on public.estructura_responsables for each row execute function public.asignar_tenant_automatico();
create trigger trg_asignar_tenant_automatico before insert on public.personal_asignaciones for each row execute function public.asignar_tenant_automatico();
create trigger trg_bloquear_cambio_tenant before update on public.estructura_niveles for each row execute function public.bloquear_cambio_tenant();
create trigger trg_bloquear_cambio_tenant before update on public.estructura_nodos for each row execute function public.bloquear_cambio_tenant();
create trigger trg_bloquear_cambio_tenant before update on public.estructura_responsables for each row execute function public.bloquear_cambio_tenant();
create trigger trg_bloquear_cambio_tenant before update on public.personal_asignaciones for each row execute function public.bloquear_cambio_tenant();

-- 7. Seguridad: RLS y permisos explícitos (regla D14).
alter table public.estructura_niveles enable row level security;
alter table public.estructura_nodos enable row level security;
alter table public.estructura_nodos_historial enable row level security;
alter table public.estructura_responsables enable row level security;
alter table public.personal_asignaciones enable row level security;

create policy estructura_niveles_select on public.estructura_niveles for select using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));
create policy estructura_niveles_insert on public.estructura_niveles for insert with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
create policy estructura_niveles_update on public.estructura_niveles for update using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador')) with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));

create policy estructura_nodos_select on public.estructura_nodos for select using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));
create policy estructura_nodos_insert on public.estructura_nodos for insert with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
create policy estructura_nodos_update on public.estructura_nodos for update using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador')) with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));

create policy estructura_hist_select on public.estructura_nodos_historial for select using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));

create policy estructura_resp_select on public.estructura_responsables for select using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));
create policy estructura_resp_insert on public.estructura_responsables for insert with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
create policy estructura_resp_update on public.estructura_responsables for update using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador')) with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));

create policy personal_asig_select on public.personal_asignaciones for select using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));
create policy personal_asig_insert on public.personal_asignaciones for insert with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));
create policy personal_asig_update on public.personal_asignaciones for update using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina')) with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));

revoke all on public.estructura_niveles, public.estructura_nodos, public.estructura_nodos_historial, public.estructura_responsables, public.personal_asignaciones from public, anon, authenticated;
grant select, insert, update on public.estructura_niveles, public.estructura_nodos, public.estructura_responsables, public.personal_asignaciones to authenticated;
grant select on public.estructura_nodos_historial to authenticated;
grant all on public.estructura_niveles, public.estructura_nodos, public.estructura_nodos_historial, public.estructura_responsables, public.personal_asignaciones to service_role;
revoke all on function public.estructura__validar_nodo(), public.estructura__historial(), public.estructura__validar_referencias() from public, anon, authenticated;

-- Verificación interna: sin DELETE para authenticated y sin acceso de anon.
do $$ begin
  if has_table_privilege('anon','public.estructura_nodos','select') or has_table_privilege('authenticated','public.estructura_nodos','delete')
     or has_table_privilege('authenticated','public.estructura_nodos_historial','insert') then
    raise exception 'EJ-012: permisos distintos a los declarados';
  end if;
end $$;
