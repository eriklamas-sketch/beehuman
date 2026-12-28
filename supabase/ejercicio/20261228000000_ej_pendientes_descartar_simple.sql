-- BeeHuman · Ejercicio · Pendientes de vincular más simples (decisión de Erik, 26/28-dic): descartar sin motivo obligatorio
-- y «Restaurar» (descartado → pendiente) para poder deshacer.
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
    -- Excepción (26-dic): un descartado puede volver a pendiente («Restaurar» / «Deshacer»).
    if old.estado <> 'pendiente' and not (old.estado = 'descartado' and new.estado = 'pendiente') then raise exception 'BeeHuman: este pendiente ya fue resuelto.'; end if;
  end if;
  new.texto := upper(regexp_replace(btrim(new.texto), '\s+', ' ', 'g'));
  return new;
end $$;

create or replace function public.estructura_resolver_pendiente(p_id uuid, p_accion text, p_personal uuid default null,
  p_cerrar_principal boolean default false, p_reemplazar boolean default false, p_motivo text default null, p_desde date default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v record; v_prev record; v_desde date := coalesce(p_desde, public.hoy_mx()); v_tipo text := 'principal';
begin
  if not public.tiene_rol('administrador','nomina') then raise exception 'BeeHuman: tu rol no puede resolver pendientes.'; end if;
  select * into v from public.estructura_pendientes where id = p_id;
  if not found then raise exception 'BeeHuman: el pendiente no existe o no tienes acceso.'; end if;
  if p_accion = 'restaurar' then
    if v.estado <> 'descartado' then raise exception 'BeeHuman: solo se puede restaurar un pendiente descartado.'; end if;
    update public.estructura_pendientes set estado = 'pendiente', motivo = null, resuelto_por = null, resuelto_en = null where id = p_id;
    return jsonb_build_object('estado','pendiente');
  end if;
  if v.estado <> 'pendiente' then raise exception 'BeeHuman: este pendiente ya fue resuelto.'; end if;
  if p_accion = 'descartar' then
    -- El motivo es opcional (26-dic): descartar es un toque; se puede deshacer con «Restaurar».
    update public.estructura_pendientes set estado = 'descartado', motivo = coalesce(nullif(btrim(p_motivo),''), 'Descartado sin motivo'), resuelto_por = auth.uid(), resuelto_en = now() where id = p_id;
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
