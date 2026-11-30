-- =====================================================================
-- B1 · Usuarios y accesos (plan de cierre 2-feb-2027, autorizado en rama local el 30-nov-2026)
--   1. usuarios_tenant: activo, nombre visible y fecha de actualización. Una ficha
--      se vincula a un solo usuario; el Coordinador siempre tiene ficha.
--   2. current_tenant_id / current_rol / current_personal_id ignoran los vínculos
--      inactivos: desactivar corta el acceso a TODA la base en la siguiente consulta.
--   3. usuarios_eventos: historial de solo inserción (quién, qué, antes, después).
--   4. admin_usuarios_listar (Administrador) y usuarios_responsables (Admin y Nómina).
--   5. admin_usuarios_operar: ÚNICA vía para crear, cambiar, revocar y desactivar accesos. Solo la ejecuta
--      service_role (la Edge Function «admin-usuarios»); valida al actor y todas las reglas.
--   6. inc_parametros: el responsable que firma debe ser Administrador o Nómina activo.
--   7. inc_nombre_usuario usa el nombre visible cuando el usuario no tiene ficha.
-- La app no puede escribir en usuarios_tenant ni usuario_alcances (sin cambios en eso).
-- =====================================================================
begin;

do $guarda$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'usuarios_tenant' and column_name = 'activo') then
    raise exception 'DETENIDO: B1 ya parece aplicada (usuarios_tenant.activo existe). No se aplicó nada.';
  end if;
  if exists (select 1 from public.usuarios_tenant where rol = 'coordinador' and personal_id is null) then
    raise exception 'DETENIDO: hay coordinadores sin ficha vinculada. Vincúlalos antes de aplicar B1.';
  end if;
  if exists (select 1 from public.usuarios_tenant where personal_id is not null
             group by tenant_id, personal_id having count(*) > 1) then
    raise exception 'DETENIDO: una ficha está vinculada a más de un usuario. Corrígelo antes de aplicar B1.';
  end if;
end $guarda$;

-- ---------------------------------------------------------------------
-- 1. usuarios_tenant
-- ---------------------------------------------------------------------
alter table public.usuarios_tenant
  add column activo boolean not null default true,
  add column nombre text,
  add column actualizado_en timestamptz;
alter table public.usuarios_tenant
  add constraint usuarios_tenant_nombre_check check (nombre is null or char_length(btrim(nombre)) between 1 and 120),
  add constraint usuarios_tenant_coordinador_ficha check (rol <> 'coordinador' or personal_id is not null);
create unique index usuarios_tenant_personal_uq on public.usuarios_tenant (tenant_id, personal_id) where personal_id is not null;
comment on column public.usuarios_tenant.activo is 'B1: false = acceso desactivado. current_tenant_id() y current_rol() lo ignoran.';
comment on column public.usuarios_tenant.nombre is 'B1: nombre visible del usuario (encabezado, listas, firmas cuando no tiene ficha).';

-- La app solo LEE su propio vínculo (política ver_propio_vinculo). Escribir es exclusivo de admin_usuarios_operar.
revoke insert, update, delete, truncate on public.usuarios_tenant from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Sesión: solo vínculos activos
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_tenant_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select tenant_id from public.usuarios_tenant where user_id = auth.uid() and activo;
$function$;
CREATE OR REPLACE FUNCTION public.current_rol()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select rol from public.usuarios_tenant where user_id = auth.uid() and activo; $function$;
CREATE OR REPLACE FUNCTION public.current_personal_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select personal_id from public.usuarios_tenant where user_id = auth.uid() and activo; $function$;

-- El nombre del cliente tampoco se muestra a un usuario desactivado.
drop policy ver_tenant_propio on public.tenants;
create policy ver_tenant_propio on public.tenants as permissive for select to public
  using (id = public.current_tenant_id());

-- ---------------------------------------------------------------------
-- 3. Historial de accesos (solo inserción)
-- ---------------------------------------------------------------------
create table public.usuarios_eventos (
  id         bigint generated always as identity primary key,
  tenant_id  uuid not null references public.tenants(id),
  user_id    uuid not null,     -- usuario afectado (sin FK: el historial sobrevive aunque el usuario de Auth se elimine)
  actor_id   uuid,              -- quien hizo el cambio
  accion     text not null check (accion in ('invitar', 'reenviar', 'actualizar', 'desactivar', 'reactivar', 'revocar')),
  antes      jsonb,
  despues    jsonb,
  motivo     text check (motivo is null or char_length(motivo) <= 500),
  creado_en  timestamptz not null default now()
);
create index usuarios_eventos_usuario_idx on public.usuarios_eventos (tenant_id, user_id, creado_en desc);
comment on table public.usuarios_eventos is 'B1: historial de accesos. Lo escribe solo admin_usuarios_operar; lo lee el Administrador del mismo cliente.';
alter table public.usuarios_eventos enable row level security;
revoke all on public.usuarios_eventos from anon, authenticated;
grant select on public.usuarios_eventos to authenticated;
create policy usuarios_eventos_select on public.usuarios_eventos for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));

-- ---------------------------------------------------------------------
-- 4. Lectura
-- ---------------------------------------------------------------------
create function public.usuarios__ficha(p_user uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  -- Fotografía del acceso de un usuario (para el historial y la Edge Function).
  select jsonb_build_object(
    'user_id', u.user_id, 'email', au.email, 'nombre', u.nombre, 'rol', u.rol, 'activo', u.activo,
    'personal_id', u.personal_id,
    'alcances', coalesce((select jsonb_agg(jsonb_build_object('empresa_id', a.empresa_id, 'proyecto_id', a.proyecto_id)
                                            order by a.empresa_id nulls first, a.proyecto_id nulls first)
                          from public.usuario_alcances a where a.user_id = u.user_id), '[]'::jsonb))
  from public.usuarios_tenant u join auth.users au on au.id = u.user_id
  where u.user_id = p_user
$$;
revoke execute on function public.usuarios__ficha(uuid) from public, anon, authenticated;

create function public.admin_usuarios_listar()
returns table(user_id uuid, email text, nombre text, rol text, activo boolean, personal_id uuid,
              persona_nombre text, persona_empleado_id text, alcances jsonb, estado text,
              ultimo_acceso timestamptz, creado_en timestamptz, responsable_de jsonb, es_yo boolean)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.tiene_rol('administrador') then
    raise exception 'BeeHuman: solo el Administrador puede ver los usuarios.' using errcode = '42501';
  end if;
  return query
  select u.user_id, au.email::text, u.nombre, u.rol, u.activo, u.personal_id,
         p.nombre_completo, p.empleado_id,
         coalesce((select jsonb_agg(jsonb_build_object('empresa_id', a.empresa_id, 'empresa', e.nombre,
                                                       'proyecto_id', a.proyecto_id, 'proyecto', pr.nombre)
                                    order by e.nombre nulls first, pr.nombre nulls first)
                   from public.usuario_alcances a
                   left join public.empresas e on e.id = a.empresa_id and e.tenant_id = a.tenant_id
                   left join public.proyectos pr on pr.id = a.proyecto_id and pr.tenant_id = a.tenant_id
                   where a.user_id = u.user_id and a.tenant_id = u.tenant_id), '[]'::jsonb),
         case when not u.activo then 'desactivado'
              when au.last_sign_in_at is null then 'pendiente'
              else 'activo' end,
         au.last_sign_in_at, u.created_at,
         coalesce((select jsonb_agg(jsonb_build_object('empresa', e.nombre, 'area', x.area) order by e.nombre, x.area)
                   from public.inc_parametros prm
                   join public.empresas e on e.id = prm.empresa_id and e.tenant_id = prm.tenant_id
                   cross join lateral (values ('nomina', prm.responsable_nomina_user), ('rh', prm.responsable_rh_user)) x(area, resp)
                   where prm.tenant_id = u.tenant_id and x.resp = u.user_id), '[]'::jsonb),
         u.user_id = auth.uid()
  from public.usuarios_tenant u
  join auth.users au on au.id = u.user_id
  left join public.personal p on p.id = u.personal_id and p.tenant_id = u.tenant_id
  where u.tenant_id = public.current_tenant_id()
  order by u.activo desc, lower(coalesce(u.nombre, au.email::text));
end $$;

-- Quién puede firmar como responsable (Administrador y Nómina del cliente). Lo usan
-- Configuración de Incidencias (designar) y la vista de responsables (mostrar el nombre).
create function public.usuarios_responsables()
returns table(user_id uuid, nombre text, rol text, activo boolean)
language sql stable security definer set search_path to '' as $$
  select u.user_id, coalesce(nullif(btrim(u.nombre), ''), p.nombre_completo, au.email::text), u.rol, u.activo
  from public.usuarios_tenant u
  join auth.users au on au.id = u.user_id
  left join public.personal p on p.id = u.personal_id and p.tenant_id = u.tenant_id
  where u.tenant_id = public.current_tenant_id()
    and public.tiene_rol('administrador', 'nomina')
    and u.rol in ('administrador', 'nomina')
  order by 2
$$;

-- ---------------------------------------------------------------------
-- 5. Escritura: solo la Edge Function (service_role)
-- ---------------------------------------------------------------------
create function public.usuarios__validar(p_tenant uuid, p_rol text, p_personal uuid, p_alcances jsonb, p_nombre text, p_excluir uuid)
returns void language plpgsql stable security definer set search_path to '' as $$
declare a jsonb;
begin
  if p_rol is null or p_rol not in ('administrador', 'nomina', 'consulta', 'coordinador') then
    raise exception 'BeeHuman: rol no válido.';
  end if;
  if p_nombre is not null and char_length(btrim(p_nombre)) not between 1 and 120 then
    raise exception 'BeeHuman: el nombre debe tener entre 1 y 120 caracteres.';
  end if;
  if p_rol = 'coordinador' and p_personal is null then
    raise exception 'BeeHuman: el Coordinador debe estar vinculado a su ficha de personal.';
  end if;
  if p_personal is not null then
    if not exists (select 1 from public.personal where id = p_personal and tenant_id = p_tenant) then
      raise exception 'BeeHuman: la ficha de personal no existe en esta cuenta.';
    end if;
    if exists (select 1 from public.usuarios_tenant where tenant_id = p_tenant and personal_id = p_personal
               and user_id is distinct from p_excluir) then
      raise exception 'BeeHuman: esa ficha ya está vinculada a otro usuario.';
    end if;
  end if;
  if p_rol = 'consulta' then
    if p_alcances is null or jsonb_typeof(p_alcances) <> 'array' or jsonb_array_length(p_alcances) = 0 then
      raise exception 'BeeHuman: el rol Consulta necesita al menos un alcance (empresa o proyecto).';
    end if;
    for a in select * from jsonb_array_elements(p_alcances) loop
      if nullif(a->>'empresa_id', '') is null and nullif(a->>'proyecto_id', '') is null then
        raise exception 'BeeHuman: cada alcance necesita una empresa, un proyecto o ambos.';
      end if;
      if nullif(a->>'empresa_id', '') is not null and not exists
         (select 1 from public.empresas where id = (a->>'empresa_id')::uuid and tenant_id = p_tenant) then
        raise exception 'BeeHuman: la empresa del alcance no existe en esta cuenta.';
      end if;
      if nullif(a->>'proyecto_id', '') is not null and not exists
         (select 1 from public.proyectos where id = (a->>'proyecto_id')::uuid and tenant_id = p_tenant) then
        raise exception 'BeeHuman: el proyecto del alcance no existe en esta cuenta.';
      end if;
    end loop;
  end if;
end $$;
revoke execute on function public.usuarios__validar(uuid, text, uuid, jsonb, text, uuid) from public, anon, authenticated;

create function public.usuarios__guardar_alcances(p_tenant uuid, p_user uuid, p_rol text, p_alcances jsonb)
returns void language plpgsql security definer set search_path to '' as $$
begin
  delete from public.usuario_alcances where user_id = p_user and tenant_id = p_tenant;
  if p_rol = 'consulta' then
    insert into public.usuario_alcances (tenant_id, user_id, empresa_id, proyecto_id)
    select distinct p_tenant, p_user, nullif(a->>'empresa_id', '')::uuid, nullif(a->>'proyecto_id', '')::uuid
    from jsonb_array_elements(p_alcances) a;
  end if;
end $$;
revoke execute on function public.usuarios__guardar_alcances(uuid, uuid, text, jsonb) from public, anon, authenticated;

create function public.admin_usuarios_operar(p_actor uuid, p_accion text, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_tenant uuid; v_actor_rol text; v_actor_activo boolean;
  v_email text := lower(btrim(coalesce(p_datos->>'email', '')));
  v_user uuid := nullif(p_datos->>'user_id', '')::uuid;
  v_rol text := nullif(p_datos->>'rol', '');
  v_personal uuid := nullif(p_datos->>'personal_id', '')::uuid;
  v_alc jsonb := coalesce(p_datos->'alcances', '[]'::jsonb);
  v_nombre text := nullif(btrim(coalesce(p_datos->>'nombre', '')), '');
  v_motivo text := nullif(btrim(coalesce(p_datos->>'motivo', '')), '');
  v_auth uuid; v_otro uuid; v_obj public.usuarios_tenant%rowtype; v_antes jsonb; v_desp jsonb;
begin
  -- Actor: Administrador activo. Su cliente define el alcance de TODA la operación.
  select tenant_id, rol, activo into v_tenant, v_actor_rol, v_actor_activo
    from public.usuarios_tenant where user_id = p_actor;
  if v_tenant is null or not v_actor_activo or v_actor_rol <> 'administrador' then
    raise exception 'BeeHuman: solo un Administrador activo puede administrar usuarios.' using errcode = '42501';
  end if;
  if v_motivo is not null and char_length(v_motivo) > 500 then raise exception 'BeeHuman: el motivo es demasiado largo.'; end if;

  if p_accion in ('validar_invitacion', 'registrar_invitacion') then
    if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or char_length(v_email) > 255 then
      raise exception 'BeeHuman: escribe un correo válido.';
    end if;
    perform public.usuarios__validar(v_tenant, v_rol, v_personal, v_alc, v_nombre, null);
    select id into v_auth from auth.users where lower(email) = v_email;
    if v_auth is not null then
      select tenant_id into v_otro from public.usuarios_tenant where user_id = v_auth;
      if v_otro = v_tenant then raise exception 'BeeHuman: ese correo ya es usuario de esta cuenta.'; end if;
      if v_otro is not null then
        raise exception 'BeeHuman: ese correo ya está registrado en BeeHuman con otra cuenta y no puede agregarse.';
      end if;
    end if;
    if p_accion = 'validar_invitacion' then
      return jsonb_build_object('ok', true, 'existe_en_auth', v_auth is not null, 'user_id', v_auth);
    end if;
    -- registrar_invitacion: la Edge Function ya creó (o encontró) el usuario de Auth con ese correo.
    if v_user is null or v_auth is distinct from v_user then
      raise exception 'BeeHuman: el usuario de acceso no coincide con el correo.';
    end if;
    insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id, nombre, activo)
      values (v_user, v_tenant, v_rol, v_personal, v_nombre, true);
    perform public.usuarios__guardar_alcances(v_tenant, v_user, v_rol, v_alc);
    v_desp := public.usuarios__ficha(v_user);
    insert into public.usuarios_eventos (tenant_id, user_id, actor_id, accion, despues, motivo)
      values (v_tenant, v_user, p_actor, 'invitar', v_desp, v_motivo);
    return v_desp;
  end if;

  -- El resto de las acciones opera sobre un usuario del MISMO cliente.
  if p_accion not in ('reenviar', 'actualizar', 'desactivar', 'reactivar', 'revocar_invitacion') then
    raise exception 'BeeHuman: acción no reconocida.';
  end if;
  -- Bloquea a los administradores del cliente: dos desactivaciones simultáneas no pueden dejarlo sin Administrador.
  perform 1 from public.usuarios_tenant where tenant_id = v_tenant and rol = 'administrador' and activo for update;
  select * into v_obj from public.usuarios_tenant where user_id = v_user and tenant_id = v_tenant for update;
  if not found then raise exception 'BeeHuman: usuario no encontrado.'; end if;
  v_antes := public.usuarios__ficha(v_user);

  -- Revocar una invitación que nunca se usó: se marca inactiva y se registra; la Edge Function elimina después el
  -- usuario de Auth, con lo que el enlace deja de funcionar. Quien ya entró alguna vez se desactiva, no se revoca.
  if p_accion = 'revocar_invitacion' then
    if v_user = p_actor then raise exception 'BeeHuman: no puedes revocar tu propio acceso.'; end if;
    if not v_obj.activo then raise exception 'BeeHuman: el acceso ya está desactivado.'; end if;
    if exists (select 1 from auth.users where id = v_user and last_sign_in_at is not null) then
      raise exception 'BeeHuman: esta persona ya entró a BeeHuman; usa «Desactivar».';
    end if;
    update public.inc_parametros set responsable_nomina_user = null where tenant_id = v_tenant and responsable_nomina_user = v_user;
    update public.inc_parametros set responsable_rh_user = null where tenant_id = v_tenant and responsable_rh_user = v_user;
    update public.usuarios_tenant set activo = false, actualizado_en = now() where user_id = v_user and tenant_id = v_tenant;
    insert into public.usuarios_eventos (tenant_id, user_id, actor_id, accion, antes, motivo)
      values (v_tenant, v_user, p_actor, 'revocar', v_antes, v_motivo);
    return v_antes;
  end if;

  if p_accion = 'reenviar' then
    if not v_obj.activo then raise exception 'BeeHuman: el acceso está desactivado; reactívalo antes de reenviar.'; end if;
    insert into public.usuarios_eventos (tenant_id, user_id, actor_id, accion, antes, motivo)
      values (v_tenant, v_user, p_actor, 'reenviar', v_antes, v_motivo);
    return v_antes;
  end if;

  if p_accion = 'actualizar' then
    if v_user = p_actor and v_rol is distinct from v_obj.rol then
      raise exception 'BeeHuman: no puedes cambiar tu propio rol.';
    end if;
    perform public.usuarios__validar(v_tenant, v_rol, v_personal, v_alc, v_nombre, v_user);
    if v_obj.rol = 'administrador' and v_obj.activo and v_rol <> 'administrador'
       and (select count(*) from public.usuarios_tenant where tenant_id = v_tenant and rol = 'administrador' and activo) <= 1 then
      raise exception 'BeeHuman: la cuenta debe conservar al menos un Administrador activo.';
    end if;
    update public.usuarios_tenant set rol = v_rol, personal_id = v_personal, nombre = v_nombre, actualizado_en = now()
      where user_id = v_user and tenant_id = v_tenant;
    perform public.usuarios__guardar_alcances(v_tenant, v_user, v_rol, v_alc);
    v_desp := public.usuarios__ficha(v_user);
    if v_desp = v_antes then return v_desp; end if;   -- sin cambios: no ensucia el historial
    insert into public.usuarios_eventos (tenant_id, user_id, actor_id, accion, antes, despues, motivo)
      values (v_tenant, v_user, p_actor, 'actualizar', v_antes, v_desp, v_motivo);
    return v_desp;
  end if;

  if p_accion = 'desactivar' then
    if v_user = p_actor then raise exception 'BeeHuman: no puedes desactivar tu propio acceso.'; end if;
    if not v_obj.activo then raise exception 'BeeHuman: el acceso ya está desactivado.'; end if;
    if v_obj.rol = 'administrador'
       and (select count(*) from public.usuarios_tenant where tenant_id = v_tenant and rol = 'administrador' and activo) <= 1 then
      raise exception 'BeeHuman: la cuenta debe conservar al menos un Administrador activo.';
    end if;
    update public.usuarios_tenant set activo = false, actualizado_en = now() where user_id = v_user and tenant_id = v_tenant;
  else  -- reactivar
    if v_obj.activo then raise exception 'BeeHuman: el acceso ya está activo.'; end if;
    update public.usuarios_tenant set activo = true, actualizado_en = now() where user_id = v_user and tenant_id = v_tenant;
  end if;
  v_desp := public.usuarios__ficha(v_user);
  insert into public.usuarios_eventos (tenant_id, user_id, actor_id, accion, antes, despues, motivo)
    values (v_tenant, v_user, p_actor, p_accion, v_antes, v_desp, v_motivo);
  return v_desp;
end $$;
revoke execute on function public.admin_usuarios_operar(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.admin_usuarios_operar(uuid, text, jsonb) to service_role;
comment on function public.admin_usuarios_operar(uuid, text, jsonb) is
  'B1: única vía para invitar, cambiar, revocar, desactivar y reactivar accesos. Solo service_role (Edge Function admin-usuarios), que pasa como p_actor el usuario verificado del JWT.';

-- ---------------------------------------------------------------------
-- 6. Responsables que firman: Administrador o Nómina activo del mismo cliente
-- ---------------------------------------------------------------------
create function public.inc_validar_responsables() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_col text; v_uid uuid;
begin
  foreach v_col in array array['responsable_nomina_user', 'responsable_rh_user'] loop
    v_uid := case v_col when 'responsable_nomina_user' then new.responsable_nomina_user else new.responsable_rh_user end;
    if v_uid is null then continue; end if;
    if tg_op = 'UPDATE' and v_uid is not distinct from
       (case v_col when 'responsable_nomina_user' then old.responsable_nomina_user else old.responsable_rh_user end) then
      continue;   -- sin cambio: no bloquea otros ajustes aunque el responsable ya esté desactivado
    end if;
    if not exists (select 1 from public.usuarios_tenant where user_id = v_uid and tenant_id = new.tenant_id
                   and activo and rol in ('administrador', 'nomina')) then
      raise exception 'BeeHuman: el responsable debe ser un usuario activo con rol Administrador o Nómina.';
    end if;
  end loop;
  return new;
end $$;
create trigger trg_inc_validar_responsables before insert or update of responsable_nomina_user, responsable_rh_user
  on public.inc_parametros for each row execute function public.inc_validar_responsables();

-- ---------------------------------------------------------------------
-- 7. Nombre en firmas e historial de Incidencias: ficha → nombre visible → correo
-- ---------------------------------------------------------------------
create or replace function public.inc_nombre_usuario() returns text
language sql stable security definer set search_path to '' as $$
  select coalesce((select p.nombre_completo from public.usuarios_tenant u join public.personal p on p.id = u.personal_id
                   where u.user_id = auth.uid()),
                  (select nullif(btrim(u.nombre), '') from public.usuarios_tenant u where u.user_id = auth.uid()),
                  (select email from auth.users where id = auth.uid()))
$$;

commit;
