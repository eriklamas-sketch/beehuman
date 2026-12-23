-- =====================================================================
-- BeeHuman · EJERCICIO · EJ-012b · Estructura v2 (SOLO beehuman-pruebas)
-- Aprobado por Erik el 23-dic-2026 (14:53). Rama ejercicio/operacion-integral.
--   A1) Proyecto con clave y empresa operativa (y estado activo).
--   A2) Tipo de cada nivel: área, actividad, localidad o grupo (informativo).
--   A3) Localidad asignable a cualquier nivel (heredable) y excepción por asignación.
--   A4) Nombres alternos de un nivel (para importaciones y conciliación de nómina).
--   +  Registro de importaciones: conserva las filas originales (claves, HC e importes de la fuente)
--      y las decisiones tomadas en la simulación.
--   +  estructura_importar(jsonb): aplica una importación confirmada en una sola transacción.
-- Reglas: nada se borra; nada se fusiona sin una decisión explícita en el plan; el responsable
-- no excluye ser trabajador (son tablas distintas); los grupos pueden no tener responsable.
-- Reversión: supabase/ejercicio/reversion/20261223010000_reversion_ej012b.sql
-- =====================================================================

-- A1 · Proyectos
alter table public.proyectos
  add column if not exists clave text check (clave is null or char_length(btrim(clave)) between 1 and 20),
  add column if not exists empresa_id uuid references public.empresas(id),
  add column if not exists activo boolean not null default true;
create unique index if not exists proyectos_clave_uq on public.proyectos (tenant_id, clave) where clave is not null;
grant insert (clave, empresa_id, activo), update (clave, empresa_id, activo) on public.proyectos to authenticated;

create or replace function public.proyectos__validar_ej012b()
returns trigger language plpgsql set search_path = '' as $$
declare v_t uuid;
begin
  if new.empresa_id is not null then
    select tenant_id into v_t from public.empresas where id = new.empresa_id;
    if v_t is distinct from new.tenant_id then raise exception 'BeeHuman: la empresa operativa no pertenece a este cliente.'; end if;
  end if;
  if new.clave is not null then new.clave := btrim(new.clave); end if;
  return new;
end $$;
-- después del disparador que asigna el cliente («trg_asignar…» < «trg_proyectos…» en orden alfabético)
create trigger trg_proyectos_validar_ej012b before insert or update on public.proyectos
  for each row execute function public.proyectos__validar_ej012b();

-- A3 · Clave opcional en el catálogo de localidades
alter table public.localidades
  add column if not exists clave text check (clave is null or char_length(btrim(clave)) between 1 and 20);
grant insert (clave), update (clave) on public.localidades to authenticated;

-- A2 + A3 · Nodos
alter table public.estructura_nodos
  add column if not exists tipo text not null default 'area' check (tipo in ('area','actividad','localidad','grupo')),
  add column if not exists localidad_id uuid references public.localidades(id);

-- A3 · Excepción de localidad en la asignación de una persona
alter table public.personal_asignaciones
  add column if not exists localidad_id uuid references public.localidades(id);

create or replace function public.estructura__validar_localidad()
returns trigger language plpgsql set search_path = '' as $$
declare v_t uuid;
begin
  if new.localidad_id is not null then
    select tenant_id into v_t from public.localidades where id = new.localidad_id;
    if v_t is distinct from new.tenant_id then raise exception 'BeeHuman: la localidad no pertenece a este cliente.'; end if;
  end if;
  return new;
end $$;
create trigger trg_estructura_validar_localidad before insert or update on public.estructura_nodos
  for each row execute function public.estructura__validar_localidad();
create trigger trg_personal_asig_validar_localidad before insert or update on public.personal_asignaciones
  for each row execute function public.estructura__validar_localidad();

-- Historial: también tipo y localidad del nivel.
create or replace function public.estructura__historial_ej012b()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_fecha date := coalesce(case when new.vigente_desde is distinct from old.vigente_desde then new.vigente_desde end, public.hoy_mx());
begin
  if new.tipo is distinct from old.tipo then insert into public.estructura_nodos_historial (tenant_id,nodo_id,campo,valor_anterior,valor_nuevo,fecha_efectiva) values (new.tenant_id,new.id,'tipo',old.tipo,new.tipo,v_fecha); end if;
  if new.localidad_id is distinct from old.localidad_id then insert into public.estructura_nodos_historial (tenant_id,nodo_id,campo,valor_anterior,valor_nuevo,fecha_efectiva) values (new.tenant_id,new.id,'localidad_id',old.localidad_id::text,new.localidad_id::text,v_fecha); end if;
  return new;
end $$;
create trigger trg_estructura_historial_ej012b after update on public.estructura_nodos
  for each row execute function public.estructura__historial_ej012b();
revoke all on function public.estructura__historial_ej012b() from public, anon, authenticated;

-- A4 · Nombres alternos
create table public.estructura_alias (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  nodo_id uuid not null references public.estructura_nodos(id),
  texto text not null check (char_length(btrim(texto)) between 1 and 200),
  fuente text check (fuente is null or char_length(fuente) <= 200),
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  unique (tenant_id, nodo_id, texto)
);
create index estructura_alias_texto on public.estructura_alias (tenant_id, texto);

create or replace function public.estructura__validar_alias()
returns trigger language plpgsql set search_path = '' as $$
declare v_t uuid;
begin
  select tenant_id into v_t from public.estructura_nodos where id = new.nodo_id;
  if v_t is distinct from new.tenant_id then raise exception 'BeeHuman: el nivel no pertenece a este cliente.'; end if;
  new.texto := upper(regexp_replace(btrim(new.texto), '\s+', ' ', 'g'));
  return new;
end $$;
create trigger trg_estructura_alias_validar before insert or update on public.estructura_alias
  for each row execute function public.estructura__validar_alias();

-- Registro de importaciones (fuente íntegra: claves, HC e importes tal como venían)
create table public.estructura_importaciones (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  archivo text check (archivo is null or char_length(archivo) <= 200),
  formato text not null check (formato in ('tabla_dinamica','canonico')),
  filas jsonb not null,
  decisiones jsonb not null default '[]'::jsonb,
  resumen jsonb not null default '{}'::jsonb,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now()
);

create trigger trg_asignar_tenant_automatico before insert on public.estructura_alias for each row execute function public.asignar_tenant_automatico();
create trigger trg_asignar_tenant_automatico before insert on public.estructura_importaciones for each row execute function public.asignar_tenant_automatico();
create trigger trg_bloquear_cambio_tenant before update on public.estructura_alias for each row execute function public.bloquear_cambio_tenant();
create trigger trg_bloquear_cambio_tenant before update on public.estructura_importaciones for each row execute function public.bloquear_cambio_tenant();

alter table public.estructura_alias enable row level security;
alter table public.estructura_importaciones enable row level security;
create policy estructura_alias_select on public.estructura_alias for select using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));
create policy estructura_alias_insert on public.estructura_alias for insert with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
create policy estructura_imp_select on public.estructura_importaciones for select using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));
create policy estructura_imp_insert on public.estructura_importaciones for insert with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
revoke all on public.estructura_alias, public.estructura_importaciones from public, anon, authenticated;
grant select, insert on public.estructura_alias, public.estructura_importaciones to authenticated;
grant all on public.estructura_alias, public.estructura_importaciones to service_role;

-- =====================================================================
-- estructura_importar(plan): aplica una importación ya confirmada en la simulación.
-- SECURITY INVOKER: corre con los permisos (RLS) de quien importa; exige Administrador.
-- Todo o nada (una sola transacción). Solo crea o actualiza; nunca borra ni fusiona por su cuenta.
-- Plan (jsonb):
--   archivo, formato, filas[], decisiones[], resumen{}
--   localidades[]  {ref, nombre, clave?}                       → se crean si no existen (por nombre)
--   proyectos[]    {ref, id?, clave, nombre, empresa_id?}      → id = existente (se completa clave/empresa)
--   nodos[]        {ref, id?, proyecto_ref, padre_ref?, nivel, clave, nombre, tipo, localidad_ref?,
--                   renombrar?: bool}                          → en orden padre → hijo
--   alias[]        {nodo_ref, texto, fuente?}
--   responsables[] {nodo_ref, personal_id? | externo?, desde?, reemplazar?: bool}
--   asignaciones[] {personal_id, nodo_ref, tipo, desde?, hasta?, localidad_ref?, cerrar_principal?: bool}
-- =====================================================================
create or replace function public.estructura_importar(p_plan jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  m jsonb := '{}'::jsonb;              -- ref → uuid
  r jsonb; v_id uuid; v_padre uuid; v_loc uuid; v_proy uuid; v_desde date; v_prev record;
  c_loc int := 0; c_proy_n int := 0; c_proy_u int := 0; c_nod_n int := 0; c_nod_u int := 0;
  c_alias int := 0; c_resp int := 0; c_asig int := 0; v_imp uuid;
begin
  if not public.tiene_rol('administrador') then raise exception 'BeeHuman: solo un Administrador puede importar la estructura.'; end if;

  for r in select * from jsonb_array_elements(coalesce(p_plan->'localidades','[]')) loop
    select id into v_id from public.localidades
      where tenant_id = public.current_tenant_id() and upper(btrim(nombre)) = upper(btrim(r->>'nombre')) limit 1;
    if v_id is null then
      insert into public.localidades (nombre, clave) values (upper(btrim(r->>'nombre')), nullif(btrim(r->>'clave'),'')) returning id into v_id;
      c_loc := c_loc + 1;
    end if;
    m := m || jsonb_build_object(r->>'ref', v_id);
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_plan->'proyectos','[]')) loop
    if nullif(r->>'id','') is not null and r->>'accion' = 'referencia' then
      v_id := (r->>'id')::uuid;
    elsif nullif(r->>'id','') is not null then
      update public.proyectos set clave = coalesce(clave, nullif(r->>'clave','')),
             empresa_id = coalesce(nullif(r->>'empresa_id','')::uuid, empresa_id)
       where id = (r->>'id')::uuid returning id into v_id;
      if v_id is null then raise exception 'BeeHuman: el proyecto % ya no existe o no tienes acceso.', r->>'nombre'; end if;
      c_proy_u := c_proy_u + 1;
    else
      insert into public.proyectos (nombre, clave, empresa_id)
        values (r->>'nombre', nullif(r->>'clave',''), nullif(r->>'empresa_id','')::uuid) returning id into v_id;
      c_proy_n := c_proy_n + 1;
    end if;
    m := m || jsonb_build_object(r->>'ref', v_id);
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_plan->'nodos','[]')) loop
    v_proy := coalesce((m->>(r->>'proyecto_ref'))::uuid, nullif(r->>'proyecto_id','')::uuid);
    v_padre := case when nullif(r->>'padre_ref','') is null then null else (m->>(r->>'padre_ref'))::uuid end;
    if nullif(r->>'padre_ref','') is not null and v_padre is null then raise exception 'BeeHuman: el nivel padre de % no está en el plan.', r->>'clave'; end if;
    v_loc := case when nullif(r->>'localidad_ref','') is null then null else (m->>(r->>'localidad_ref'))::uuid end;
    if nullif(r->>'id','') is not null and r->>'accion' = 'referencia' then
      v_id := (r->>'id')::uuid;   -- nivel existente sin cambios: solo se usa como referencia
    elsif nullif(r->>'id','') is not null then
      update public.estructura_nodos set
          nombre = case when coalesce((r->>'renombrar')::boolean, false) then r->>'nombre' else nombre end,
          tipo = coalesce(nullif(r->>'tipo',''), tipo),
          localidad_id = coalesce(v_loc, localidad_id)
        where id = (r->>'id')::uuid returning id into v_id;
      if v_id is null then raise exception 'BeeHuman: el nivel % ya no existe o no tienes acceso.', r->>'clave'; end if;
      c_nod_u := c_nod_u + 1;
    else
      insert into public.estructura_nodos (proyecto_id, padre_id, nivel, clave, nombre, tipo, localidad_id)
        values (v_proy, v_padre, (r->>'nivel')::smallint, r->>'clave', r->>'nombre', coalesce(nullif(r->>'tipo',''),'area'), v_loc)
        returning id into v_id;
      c_nod_n := c_nod_n + 1;
    end if;
    m := m || jsonb_build_object(r->>'ref', v_id);
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_plan->'alias','[]')) loop
    v_id := (m->>(r->>'nodo_ref'))::uuid;
    if v_id is null then raise exception 'BeeHuman: nombre alterno sin nivel en el plan.'; end if;
    insert into public.estructura_alias (nodo_id, texto, fuente) values (v_id, r->>'texto', r->>'fuente')
      on conflict (tenant_id, nodo_id, texto) do nothing;
    if found then c_alias := c_alias + 1; end if;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_plan->'responsables','[]')) loop
    v_id := (m->>(r->>'nodo_ref'))::uuid;
    v_desde := coalesce(nullif(r->>'desde','')::date, public.hoy_mx());
    select * into v_prev from public.estructura_responsables where nodo_id = v_id and hasta is null;
    if found then
      if v_prev.personal_id is not distinct from nullif(r->>'personal_id','')::uuid
         and v_prev.externo is not distinct from upper(regexp_replace(btrim(nullif(r->>'externo','')), '\s+', ' ', 'g')) then
        continue;  -- ya es el responsable vigente
      end if;
      if not coalesce((r->>'reemplazar')::boolean, false) then
        raise exception 'BeeHuman: el nivel % ya tiene otro responsable vigente; la simulación debe indicar si se reemplaza.', r->>'nodo_ref';
      end if;
      update public.estructura_responsables set hasta = greatest(v_prev.desde, v_desde - 1) where id = v_prev.id;
    end if;
    insert into public.estructura_responsables (nodo_id, personal_id, externo, desde)
      values (v_id, nullif(r->>'personal_id','')::uuid, nullif(btrim(r->>'externo'),''), v_desde);
    c_resp := c_resp + 1;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_plan->'asignaciones','[]')) loop
    v_id := (m->>(r->>'nodo_ref'))::uuid;
    v_desde := coalesce(nullif(r->>'desde','')::date, public.hoy_mx());
    v_loc := case when nullif(r->>'localidad_ref','') is null then null else (m->>(r->>'localidad_ref'))::uuid end;
    if coalesce(r->>'tipo','principal') = 'principal' then
      select * into v_prev from public.personal_asignaciones where personal_id = (r->>'personal_id')::uuid and tipo = 'principal' and hasta is null;
      if found then
        if v_prev.nodo_id = v_id then continue; end if;
        if not coalesce((r->>'cerrar_principal')::boolean, false) then
          raise exception 'BeeHuman: una persona ya tiene asignación principal vigente; la simulación debe indicar si se cierra.';
        end if;
        update public.personal_asignaciones set hasta = greatest(v_prev.desde, v_desde - 1) where id = v_prev.id;
      end if;
    end if;
    insert into public.personal_asignaciones (personal_id, nodo_id, tipo, desde, hasta, localidad_id, motivo)
      values ((r->>'personal_id')::uuid, v_id, coalesce(r->>'tipo','principal'), v_desde, nullif(r->>'hasta','')::date, v_loc, 'Importación de estructura');
    c_asig := c_asig + 1;
  end loop;

  insert into public.estructura_importaciones (archivo, formato, filas, decisiones, resumen)
    values (p_plan->>'archivo', coalesce(p_plan->>'formato','canonico'), coalesce(p_plan->'filas','[]'), coalesce(p_plan->'decisiones','[]'),
            coalesce(p_plan->'resumen','{}') || jsonb_build_object('localidades', c_loc, 'proyectos_nuevos', c_proy_n, 'proyectos_actualizados', c_proy_u,
              'niveles_nuevos', c_nod_n, 'niveles_actualizados', c_nod_u, 'alias', c_alias, 'responsables', c_resp, 'asignaciones', c_asig))
    returning id into v_imp;

  return jsonb_build_object('importacion', v_imp, 'localidades', c_loc, 'proyectos_nuevos', c_proy_n, 'proyectos_actualizados', c_proy_u,
    'niveles_nuevos', c_nod_n, 'niveles_actualizados', c_nod_u, 'alias', c_alias, 'responsables', c_resp, 'asignaciones', c_asig);
end $$;
revoke all on function public.estructura_importar(jsonb) from public, anon;
grant execute on function public.estructura_importar(jsonb) to authenticated;

-- Corrección de EJ-012 (detectada por las pruebas de EJ-012b): en PL/pgSQL «tg_table_name = … and new.externo»
-- evalúa new.externo aunque la tabla sea personal_asignaciones (que no tiene esa columna), así que TODA asignación
-- fallaba. La prueba 11 de EJ-012 esperaba un rechazo y lo obtenía por esta causa equivocada. Se separa en IF anidados.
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
  if tg_table_name = 'estructura_responsables' then
    if new.externo is not null then
      new.externo := upper(regexp_replace(btrim(new.externo), '\s+', ' ', 'g'));
    end if;
  end if;
  return new;
end $$;
