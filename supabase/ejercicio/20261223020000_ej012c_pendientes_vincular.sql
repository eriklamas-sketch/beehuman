-- =====================================================================
-- BeeHuman · EJERCICIO · EJ-012c · Pendientes de vincular (SOLO beehuman-pruebas)
-- Aprobado por Erik el 23-dic-2026 (15:21), ajuste D.
-- Trabajadores y responsables que vienen en el archivo SIN ficha en BeeHuman: se conservan con su
-- nivel, sus filas de origen (texto íntegro), HC de la fuente y localidad, sin crear fichas ficticias.
-- Después se vinculan a la ficha real (crea la asignación o el responsable) o se descartan con motivo.
-- Nada se borra. Reversión: supabase/ejercicio/reversion/20261223020000_reversion_ej012c.sql
-- =====================================================================
create table public.estructura_pendientes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  importacion_id uuid references public.estructura_importaciones(id),
  nodo_id uuid not null references public.estructura_nodos(id),
  texto text not null check (char_length(btrim(texto)) between 1 and 200),
  rol text not null check (rol in ('trabajador','responsable')),
  tambien_trabaja boolean not null default false,
  localidad_id uuid references public.localidades(id),
  filas jsonb not null default '[]'::jsonb,       -- números de fila del archivo
  fuente jsonb not null default '[]'::jsonb,      -- las filas originales completas
  hc_fuente numeric,
  estado text not null default 'pendiente' check (estado in ('pendiente','vinculado','descartado')),
  personal_id uuid references public.personal(id),
  motivo text check (motivo is null or char_length(motivo) <= 300),
  resuelto_por uuid,
  resuelto_en timestamptz,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  check (estado <> 'vinculado' or personal_id is not null)
);
create index estructura_pend_nodo on public.estructura_pendientes (nodo_id) where estado = 'pendiente';

create or replace function public.estructura__validar_pendiente()
returns trigger language plpgsql set search_path = '' as $$
declare v_t uuid;
begin
  select tenant_id into v_t from public.estructura_nodos where id = new.nodo_id;
  if v_t is distinct from new.tenant_id then raise exception 'BeeHuman: el nivel no pertenece a este cliente.'; end if;
  if new.localidad_id is not null then
    select tenant_id into v_t from public.localidades where id = new.localidad_id;
    if v_t is distinct from new.tenant_id then raise exception 'BeeHuman: la localidad no pertenece a este cliente.'; end if;
  end if;
  if new.personal_id is not null then
    select tenant_id into v_t from public.personal where id = new.personal_id;
    if v_t is distinct from new.tenant_id then raise exception 'BeeHuman: la persona no pertenece a este cliente.'; end if;
  end if;
  if tg_op = 'UPDATE' then
    -- Lo que vino del archivo no cambia; solo el estado de la resolución.
    if new.texto is distinct from old.texto or new.filas is distinct from old.filas or new.fuente is distinct from old.fuente
       or new.nodo_id is distinct from old.nodo_id or new.rol is distinct from old.rol or new.importacion_id is distinct from old.importacion_id then
      raise exception 'BeeHuman: los datos de origen de un pendiente no se modifican.';
    end if;
    if old.estado <> 'pendiente' then raise exception 'BeeHuman: este pendiente ya fue resuelto.'; end if;
  end if;
  new.texto := upper(regexp_replace(btrim(new.texto), '\s+', ' ', 'g'));
  return new;
end $$;
create trigger trg_asignar_tenant_automatico before insert on public.estructura_pendientes for each row execute function public.asignar_tenant_automatico();
create trigger trg_bloquear_cambio_tenant before update on public.estructura_pendientes for each row execute function public.bloquear_cambio_tenant();
create trigger trg_estructura_pend_validar before insert or update on public.estructura_pendientes for each row execute function public.estructura__validar_pendiente();

alter table public.estructura_pendientes enable row level security;
create policy estructura_pend_select on public.estructura_pendientes for select using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));
create policy estructura_pend_insert on public.estructura_pendientes for insert with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
create policy estructura_pend_update on public.estructura_pendientes for update using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina')) with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));
revoke all on public.estructura_pendientes from public, anon, authenticated;
grant select, insert on public.estructura_pendientes to authenticated;
grant update (estado, personal_id, motivo, resuelto_por, resuelto_en) on public.estructura_pendientes to authenticated;
grant all on public.estructura_pendientes to service_role;

-- Vincular o descartar un pendiente (todo o nada).
--   vincular trabajador  → asignación principal (o adicional si ya tiene principal y no se pide cerrarla), con la localidad del pendiente.
--   vincular responsable → responsable del nivel (exige Administrador; si hay otro vigente, solo con p_reemplazar) y,
--                          si «también trabaja», además su asignación en el nivel.
--   descartar            → queda con motivo; no se borra.
create or replace function public.estructura_resolver_pendiente(p_id uuid, p_accion text, p_personal uuid default null,
  p_cerrar_principal boolean default false, p_reemplazar boolean default false, p_motivo text default null, p_desde date default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v record; v_prev record; v_desde date := coalesce(p_desde, public.hoy_mx()); v_tipo text := 'principal';
begin
  if not public.tiene_rol('administrador','nomina') then raise exception 'BeeHuman: tu rol no puede resolver pendientes.'; end if;
  select * into v from public.estructura_pendientes where id = p_id;
  if not found then raise exception 'BeeHuman: el pendiente no existe o no tienes acceso.'; end if;
  if v.estado <> 'pendiente' then raise exception 'BeeHuman: este pendiente ya fue resuelto.'; end if;
  if p_accion = 'descartar' then
    if nullif(btrim(p_motivo),'') is null then raise exception 'BeeHuman: escribe el motivo para descartar.'; end if;
    update public.estructura_pendientes set estado = 'descartado', motivo = btrim(p_motivo), resuelto_por = auth.uid(), resuelto_en = now() where id = p_id;
    return jsonb_build_object('estado','descartado');
  end if;
  if p_accion <> 'vincular' or p_personal is null then raise exception 'BeeHuman: indica la ficha con la que se vincula.'; end if;
  if v.rol = 'responsable' then
    if not public.tiene_rol('administrador') then raise exception 'BeeHuman: solo un Administrador asigna responsables.'; end if;
    select * into v_prev from public.estructura_responsables where nodo_id = v.nodo_id and hasta is null;
    if found then
      if v_prev.personal_id is distinct from p_personal then
        if not p_reemplazar then raise exception 'BeeHuman: el nivel ya tiene otro responsable vigente; confirma si se reemplaza.'; end if;
        update public.estructura_responsables set hasta = greatest(v_prev.desde, v_desde - 1) where id = v_prev.id;
        insert into public.estructura_responsables (nodo_id, personal_id, desde) values (v.nodo_id, p_personal, v_desde);
      end if;
    else
      insert into public.estructura_responsables (nodo_id, personal_id, desde) values (v.nodo_id, p_personal, v_desde);
    end if;
  end if;
  if v.rol = 'trabajador' or v.tambien_trabaja then
    select * into v_prev from public.personal_asignaciones where personal_id = p_personal and tipo = 'principal' and hasta is null;
    if found then
      if v_prev.nodo_id = v.nodo_id then v_tipo := null;
      elsif p_cerrar_principal then update public.personal_asignaciones set hasta = greatest(v_prev.desde, v_desde - 1) where id = v_prev.id;
      else v_tipo := 'adicional'; end if;
    end if;
    if v_tipo is not null then
      insert into public.personal_asignaciones (personal_id, nodo_id, tipo, desde, localidad_id, motivo)
        values (p_personal, v.nodo_id, v_tipo, v_desde, v.localidad_id, 'Vinculación de pendiente «' || v.texto || '»');
    end if;
  end if;
  update public.estructura_pendientes set estado = 'vinculado', personal_id = p_personal, resuelto_por = auth.uid(), resuelto_en = now() where id = p_id;
  return jsonb_build_object('estado','vinculado','asignacion', v_tipo);
end $$;
revoke all on function public.estructura_resolver_pendiente(uuid,text,uuid,boolean,boolean,text,date) from public, anon;
grant execute on function public.estructura_resolver_pendiente(uuid,text,uuid,boolean,boolean,text,date) to authenticated;

-- estructura_importar: ahora también guarda los pendientes (plan.pendientes[]) ligados a la importación.
--   pendientes[] {nodo_ref, texto, rol, tambien_trabaja?, localidad_ref?, filas[], fuente[], hc_fuente?}
create or replace function public.estructura_importar(p_plan jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  m jsonb := '{}'::jsonb;
  r jsonb; v_id uuid; v_padre uuid; v_loc uuid; v_proy uuid; v_desde date; v_prev record;
  c_loc int := 0; c_proy_n int := 0; c_proy_u int := 0; c_nod_n int := 0; c_nod_u int := 0;
  c_alias int := 0; c_resp int := 0; c_asig int := 0; c_pend int := 0; v_imp uuid;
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
      v_id := (r->>'id')::uuid;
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
        continue;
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

  c_pend := jsonb_array_length(coalesce(p_plan->'pendientes','[]'));
  insert into public.estructura_importaciones (archivo, formato, filas, decisiones, resumen)
    values (p_plan->>'archivo', coalesce(p_plan->>'formato','canonico'), coalesce(p_plan->'filas','[]'), coalesce(p_plan->'decisiones','[]'),
            coalesce(p_plan->'resumen','{}') || jsonb_build_object('localidades', c_loc, 'proyectos_nuevos', c_proy_n, 'proyectos_actualizados', c_proy_u,
              'niveles_nuevos', c_nod_n, 'niveles_actualizados', c_nod_u, 'alias', c_alias, 'responsables', c_resp, 'asignaciones', c_asig, 'pendientes', c_pend))
    returning id into v_imp;

  for r in select * from jsonb_array_elements(coalesce(p_plan->'pendientes','[]')) loop
    v_id := (m->>(r->>'nodo_ref'))::uuid;
    if v_id is null then raise exception 'BeeHuman: pendiente sin nivel en el plan (%).', r->>'texto'; end if;
    v_loc := case when nullif(r->>'localidad_ref','') is null then null else (m->>(r->>'localidad_ref'))::uuid end;
    insert into public.estructura_pendientes (importacion_id, nodo_id, texto, rol, tambien_trabaja, localidad_id, filas, fuente, hc_fuente)
      values (v_imp, v_id, r->>'texto', coalesce(r->>'rol','trabajador'), coalesce((r->>'tambien_trabaja')::boolean,false), v_loc,
              coalesce(r->'filas','[]'), coalesce(r->'fuente','[]'), nullif(r->>'hc_fuente','')::numeric);
  end loop;

  return jsonb_build_object('importacion', v_imp, 'localidades', c_loc, 'proyectos_nuevos', c_proy_n, 'proyectos_actualizados', c_proy_u,
    'niveles_nuevos', c_nod_n, 'niveles_actualizados', c_nod_u, 'alias', c_alias, 'responsables', c_resp, 'asignaciones', c_asig, 'pendientes', c_pend);
end $$;
revoke all on function public.estructura_importar(jsonb) from public, anon;
grant execute on function public.estructura_importar(jsonb) to authenticated;
