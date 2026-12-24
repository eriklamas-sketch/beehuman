-- =====================================================================
-- BeeHuman · EJERCICIO · EJ-012d · Importador compacto: memoria por cliente y «Por completar» (SOLO beehuman-pruebas)
-- Autorizado por Erik el 24-dic-2026 (09:11).
--   · importacion_reglas: lo que el cliente ya decidió (columna → campo, texto → decisión, pares «mismo punto»,
--     texto de empresa → empresa). Aislado por cliente (tenant + RLS); nunca se aplica a otro cliente.
--   · proyectos.empresa_pendiente: texto de empresa del archivo que no existe en el catálogo; el proyecto se importa
--     sin empresa operativa y queda «por completar» (no se inventa ni se bloquea).
--   · estructura_importar: guarda reglas y empresa pendiente en la misma transacción.
-- Nada se borra. Reversión: supabase/ejercicio/reversion/20261224000000_reversion_ej012d.sql
-- =====================================================================
create table public.importacion_reglas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  tipo text not null check (tipo in ('columna','tercero','localidad','par','empresa')),
  contexto text not null default '' check (char_length(contexto) <= 200),
  origen text not null check (char_length(btrim(origen)) between 1 and 300),
  destino jsonb not null,
  activo boolean not null default true,
  importacion_id uuid references public.estructura_importaciones(id),
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz
);
create unique index importacion_reglas_uq on public.importacion_reglas (tenant_id, tipo, contexto, origen) where activo;
create trigger trg_asignar_tenant_automatico before insert on public.importacion_reglas for each row execute function public.asignar_tenant_automatico();
create trigger trg_bloquear_cambio_tenant before update on public.importacion_reglas for each row execute function public.bloquear_cambio_tenant();
alter table public.importacion_reglas enable row level security;
create policy importacion_reglas_select on public.importacion_reglas for select using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador','nomina'));
create policy importacion_reglas_insert on public.importacion_reglas for insert with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
create policy importacion_reglas_update on public.importacion_reglas for update using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador')) with check (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
revoke all on public.importacion_reglas from public, anon, authenticated;
grant select, insert on public.importacion_reglas to authenticated;
grant update (activo, actualizado_en) on public.importacion_reglas to authenticated;
grant all on public.importacion_reglas to service_role;

alter table public.proyectos add column if not exists empresa_pendiente text check (empresa_pendiente is null or char_length(empresa_pendiente) <= 200);
grant insert (empresa_pendiente), update (empresa_pendiente) on public.proyectos to authenticated;

-- estructura_importar v3: + reglas[] y empresa_pendiente en proyectos.
--   reglas[] {tipo, contexto, origen, destino}: si ya existe una regla activa igual, se reemplaza su destino
--   desactivando la anterior (queda en el historial) y creando la nueva.
create or replace function public.estructura_importar(p_plan jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  m jsonb := '{}'::jsonb;
  r jsonb; v_id uuid; v_padre uuid; v_loc uuid; v_proy uuid; v_desde date; v_prev record;
  c_loc int := 0; c_proy_n int := 0; c_proy_u int := 0; c_nod_n int := 0; c_nod_u int := 0;
  c_alias int := 0; c_resp int := 0; c_asig int := 0; c_pend int := 0; c_reg int := 0; v_imp uuid;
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
             empresa_id = coalesce(nullif(r->>'empresa_id','')::uuid, empresa_id),
             empresa_pendiente = case when nullif(r->>'empresa_id','')::uuid is not null or empresa_id is not null then null
                                      else coalesce(nullif(r->>'empresa_pendiente',''), empresa_pendiente) end
       where id = (r->>'id')::uuid returning id into v_id;
      if v_id is null then raise exception 'BeeHuman: el proyecto % ya no existe o no tienes acceso.', r->>'nombre'; end if;
      c_proy_u := c_proy_u + 1;
    else
      insert into public.proyectos (nombre, clave, empresa_id, empresa_pendiente)
        values (r->>'nombre', nullif(r->>'clave',''), nullif(r->>'empresa_id','')::uuid,
                case when nullif(r->>'empresa_id','') is null then nullif(r->>'empresa_pendiente','') end) returning id into v_id;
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
    else
      if exists (select 1 from public.personal_asignaciones where personal_id = (r->>'personal_id')::uuid and nodo_id = v_id and tipo = r->>'tipo' and hasta is null) then continue; end if;
    end if;
    insert into public.personal_asignaciones (personal_id, nodo_id, tipo, desde, hasta, localidad_id, motivo)
      values ((r->>'personal_id')::uuid, v_id, coalesce(r->>'tipo','principal'), v_desde, nullif(r->>'hasta','')::date, v_loc, 'Importación de estructura');
    c_asig := c_asig + 1;
  end loop;

  c_pend := jsonb_array_length(coalesce(p_plan->'pendientes','[]'));
  c_reg := jsonb_array_length(coalesce(p_plan->'reglas','[]'));
  insert into public.estructura_importaciones (archivo, formato, filas, decisiones, resumen)
    values (p_plan->>'archivo', coalesce(p_plan->>'formato','canonico'), coalesce(p_plan->'filas','[]'), coalesce(p_plan->'decisiones','[]'),
            coalesce(p_plan->'resumen','{}') || jsonb_build_object('localidades', c_loc, 'proyectos_nuevos', c_proy_n, 'proyectos_actualizados', c_proy_u,
              'niveles_nuevos', c_nod_n, 'niveles_actualizados', c_nod_u, 'alias', c_alias, 'responsables', c_resp, 'asignaciones', c_asig, 'pendientes', c_pend, 'reglas', c_reg))
    returning id into v_imp;

  for r in select * from jsonb_array_elements(coalesce(p_plan->'pendientes','[]')) loop
    v_id := (m->>(r->>'nodo_ref'))::uuid;
    if v_id is null then raise exception 'BeeHuman: pendiente sin nivel en el plan (%).', r->>'texto'; end if;
    v_loc := case when nullif(r->>'localidad_ref','') is null then null else (m->>(r->>'localidad_ref'))::uuid end;
    if exists (select 1 from public.estructura_pendientes where nodo_id = v_id and texto = upper(regexp_replace(btrim(r->>'texto'), '\s+', ' ', 'g'))
               and rol = coalesce(r->>'rol','trabajador') and estado in ('pendiente','vinculado')) then continue; end if;
    insert into public.estructura_pendientes (importacion_id, nodo_id, texto, rol, tambien_trabaja, localidad_id, filas, fuente, hc_fuente)
      values (v_imp, v_id, r->>'texto', coalesce(r->>'rol','trabajador'), coalesce((r->>'tambien_trabaja')::boolean,false), v_loc,
              coalesce(r->'filas','[]'), coalesce(r->'fuente','[]'), nullif(r->>'hc_fuente','')::numeric);
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_plan->'reglas','[]')) loop
    update public.importacion_reglas set activo = false, actualizado_en = now()
      where tenant_id = public.current_tenant_id() and tipo = r->>'tipo' and contexto = coalesce(r->>'contexto','') and origen = r->>'origen' and activo
        and destino is distinct from r->'destino';
    if not exists (select 1 from public.importacion_reglas where tenant_id = public.current_tenant_id() and tipo = r->>'tipo' and contexto = coalesce(r->>'contexto','') and origen = r->>'origen' and activo) then
      insert into public.importacion_reglas (tipo, contexto, origen, destino, importacion_id)
        values (r->>'tipo', coalesce(r->>'contexto',''), r->>'origen', r->'destino', v_imp);
    end if;
  end loop;

  return jsonb_build_object('importacion', v_imp, 'localidades', c_loc, 'proyectos_nuevos', c_proy_n, 'proyectos_actualizados', c_proy_u,
    'niveles_nuevos', c_nod_n, 'niveles_actualizados', c_nod_u, 'alias', c_alias, 'responsables', c_resp, 'asignaciones', c_asig, 'pendientes', c_pend, 'reglas', c_reg);
end $$;
revoke all on function public.estructura_importar(jsonb) from public, anon;
grant execute on function public.estructura_importar(jsonb) to authenticated;
