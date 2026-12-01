-- =====================================================================
-- B2 · Fecha efectiva y trazabilidad de movimientos (plan de cierre v3.1, autorizado el 1-dic-2026)
--   1. movimientos gana fecha_efectiva y motivo (opcional, máx. 500 caracteres).
--   2. personal_cambiar_organizacion: ÚNICA vía para cambiar puesto, proyecto, área, departamento,
--      centro de costo, localidad, jefe y coordinador. Pide fecha efectiva: pasada o de hoy (México),
--      nunca futura ni anterior al ingreso de la relación principal; el coordinador solo con fecha de hoy
--      (sus hojas de Incidencias se asignan desde hoy). Actualiza la ficha y registra un movimiento por
--      campo en una sola transacción. Es SECURITY INVOKER: aplica las mismas políticas que el guardado
--      de la ficha (Administrador y Nómina, dentro de su alcance).
--   3. personal: esos campos ya no se cambian con un UPDATE directo desde la app (trigger).
--   4. movimientos: la app no puede registrar fecha efectiva ni motivo, ni movimientos de esos campos,
--      por fuera de la función (bitácora confiable).
--   5. laboral_evento_por_ficha: el evento automático de la Historia laboral usa la fecha efectiva y el
--      motivo capturados (antes: la fecha de hoy). Se guarda el texto original para la reversión.
-- Requiere: 20261104000000 (Historia laboral), 20261109000000 (hoy_mx), 20261028000000 (Ola 1).
-- Reversión: reversion/20261202000000_reversion_b2_fecha_efectiva_movimientos.sql
-- =====================================================================
begin;

do $guarda$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'movimientos' and column_name = 'fecha_efectiva') then
    raise exception 'DETENIDO: B2 ya parece aplicada (movimientos.fecha_efectiva existe). No se aplicó nada.';
  end if;
  if to_regprocedure('public.hoy_mx()') is null then
    raise exception 'DETENIDO: requiere 20261109000000_fechas_hora_mexico (public.hoy_mx).';
  end if;
  if to_regprocedure('public.laboral_evento_por_ficha()') is null or to_regprocedure('public.laboral_relacion_principal(uuid)') is null then
    raise exception 'DETENIDO: requiere 20261104000000 (Historia laboral).';
  end if;
  if to_regclass('respaldo.b2_fecha_efectiva_20261202') is not null then
    raise exception 'DETENIDO: ya existe respaldo.b2_fecha_efectiva_20261202.';
  end if;
end $guarda$;

-- ---------------------------------------------------------------------
-- 1. movimientos
-- ---------------------------------------------------------------------
alter table public.movimientos
  add column fecha_efectiva date,
  add column motivo text;
alter table public.movimientos
  add constraint movimientos_motivo_check check (motivo is null or char_length(btrim(motivo)) between 1 and 500);
comment on column public.movimientos.fecha_efectiva is
  'B2: fecha desde la que aplica el cambio (puesto, proyecto, área, departamento, centro de costo, localidad, jefe, coordinador). Nula en los demás datos y en registros anteriores a B2.';
create index movimientos_persona_fecha_idx on public.movimientos (tenant_id, personal_id, fecha_efectiva desc, fecha desc);

-- ---------------------------------------------------------------------
-- 2. Contexto de la función (solo válido dentro de la transacción)
-- ---------------------------------------------------------------------
create function public.cambio_org_en_funcion() returns boolean
language sql stable set search_path to '' as $$
  select coalesce(current_setting('beehuman.cambio_org', true), '') = 'on';
$$;
create function public.cambio_org_fecha() returns date
language sql stable set search_path to '' as $$
  select case when public.cambio_org_en_funcion()
              then nullif(current_setting('beehuman.cambio_org_fecha', true), '')::date end;
$$;
create function public.cambio_org_motivo() returns text
language sql stable set search_path to '' as $$
  select case when public.cambio_org_en_funcion()
              then nullif(current_setting('beehuman.cambio_org_motivo', true), '') end;
$$;
revoke all on function public.cambio_org_en_funcion() from public, anon, authenticated;
revoke all on function public.cambio_org_fecha() from public, anon, authenticated;
revoke all on function public.cambio_org_motivo() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Ficha: los campos de organización solo cambian con la función
-- ---------------------------------------------------------------------
create function public.personal_proteger_organizacion() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  -- Mantenimiento en el servidor (migraciones, scripts) no pasa por la app: sin sesión no se exige.
  if auth.uid() is null or public.cambio_org_en_funcion() then return new; end if;
  if (new.puesto_id, new.proyecto_id, new.area_id, new.departamento_id, new.centro_costo_id,
      new.localidad_id, new.jefe_id, new.coordinador_id, new.coordinador_externo)
     is distinct from
     (old.puesto_id, old.proyecto_id, old.area_id, old.departamento_id, old.centro_costo_id,
      old.localidad_id, old.jefe_id, old.coordinador_id, old.coordinador_externo) then
    raise exception 'BeeHuman: el puesto, proyecto, área, departamento, centro de costo, localidad, jefe y coordinador se cambian con fecha efectiva.'
      using errcode = 'P0001', hint = 'fecha_efectiva';
  end if;
  return new;
end $$;
revoke all on function public.personal_proteger_organizacion() from public, anon, authenticated;
create trigger trg_personal_proteger_organizacion before update on public.personal
  for each row execute function public.personal_proteger_organizacion();

-- ---------------------------------------------------------------------
-- 4. Bitácora: fecha efectiva, motivo y campos de organización solo desde la función
-- ---------------------------------------------------------------------
create function public.movimientos_validar_origen() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null or public.cambio_org_en_funcion() then return new; end if;
  if new.fecha_efectiva is not null or new.motivo is not null
     or new.campo in ('puesto_id','proyecto_id','area_id','departamento_id','centro_costo_id',
                      'localidad_id','jefe_id','coordinador_id','coordinador_externo') then
    raise exception 'BeeHuman: los cambios con fecha efectiva se registran al guardarlos en la ficha.';
  end if;
  return new;
end $$;
revoke all on function public.movimientos_validar_origen() from public, anon, authenticated;
create trigger trg_movimientos_validar_origen before insert on public.movimientos
  for each row execute function public.movimientos_validar_origen();

-- ---------------------------------------------------------------------
-- 5. La función de cambio con fecha efectiva
-- ---------------------------------------------------------------------
create function public.personal_cambiar_organizacion(
  p_personal_id uuid, p_cambios jsonb, p_fecha_efectiva date, p_motivo text default null)
returns integer
language plpgsql security invoker set search_path to '' as $$
declare
  permitidos constant text[] := array['puesto_id','proyecto_id','area_id','departamento_id','centro_costo_id',
                                      'localidad_id','jefe_id','coordinador_id','coordinador_externo'];
  v_hoy date := public.hoy_mx();
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_antes jsonb; v_despues jsonb; v_rel uuid; v_ing date;
  k text; n integer := 0; v_extra text;
begin
  if p_personal_id is null or p_cambios is null or jsonb_typeof(p_cambios) <> 'object' then
    raise exception 'BeeHuman: faltan la persona o los cambios.';
  end if;
  select string_agg(x, ', ') into v_extra from jsonb_object_keys(p_cambios) x where not (x = any(permitidos));
  if v_extra is not null then
    raise exception 'BeeHuman: estos datos no se cambian con fecha efectiva: %.', v_extra;
  end if;
  if p_fecha_efectiva is null then
    raise exception 'BeeHuman: indica la fecha efectiva del cambio.';
  end if;
  if p_fecha_efectiva > v_hoy then
    raise exception 'BeeHuman: la fecha efectiva no puede ser futura (hoy es %).', to_char(v_hoy, 'DD/MM/YYYY');
  end if;
  if v_motivo is not null and char_length(v_motivo) > 500 then
    raise exception 'BeeHuman: el motivo admite hasta 500 caracteres.';
  end if;

  -- Ficha actual (con las políticas de quien llama: rol y alcance).
  select to_jsonb(p) into v_antes from public.personal p where p.id = p_personal_id for update;
  if v_antes is null then
    raise exception 'BeeHuman: sin permiso o la persona no existe.' using errcode = '42501';
  end if;

  -- Solo los campos que realmente cambian.
  v_despues := '{}'::jsonb;
  for k in select jsonb_object_keys(p_cambios) loop
    if (v_antes -> k) is distinct from (case when p_cambios -> k = 'null'::jsonb or nullif(p_cambios ->> k, '') is null
                                             then 'null'::jsonb else p_cambios -> k end) then
      v_despues := v_despues || jsonb_build_object(k, nullif(p_cambios ->> k, ''));
    end if;
  end loop;
  if v_despues = '{}'::jsonb then return 0; end if;

  -- Coordinador: solo con fecha de hoy (sus hojas de Incidencias se asignan desde hoy).
  if (v_despues ? 'coordinador_id' or v_despues ? 'coordinador_externo') and p_fecha_efectiva <> v_hoy then
    raise exception 'BeeHuman: el cambio de coordinador solo se registra con la fecha de hoy (%).', to_char(v_hoy, 'DD/MM/YYYY');
  end if;
  -- No antes del ingreso de la relación laboral principal vigente.
  -- (misma regla que laboral_relacion_principal, leída con las políticas de quien llama)
  select r.id, r.fecha_ingreso into v_rel, v_ing from public.relaciones_laborales r
   where r.personal_id = p_personal_id and r.estado = 'vigente'
   order by (r.empresa_id is not distinct from (v_antes ->> 'empresa_id')::uuid
             and r.registro_patronal_id is not distinct from (v_antes ->> 'registro_patronal_id')::uuid) desc,
            (r.registro_patronal_id is not null) desc, r.fecha_ingreso desc nulls last, r.creado_en desc
   limit 1;
  if v_rel is not null then
    if v_ing is not null and p_fecha_efectiva < v_ing then
      raise exception 'BeeHuman: la fecha efectiva no puede ser anterior al ingreso (%).', to_char(v_ing, 'DD/MM/YYYY');
    end if;
  end if;

  perform set_config('beehuman.cambio_org', 'on', true);
  perform set_config('beehuman.cambio_org_fecha', p_fecha_efectiva::text, true);
  perform set_config('beehuman.cambio_org_motivo', coalesce(v_motivo, ''), true);

  update public.personal p set
    puesto_id           = case when v_despues ? 'puesto_id'           then (v_despues ->> 'puesto_id')::uuid           else p.puesto_id end,
    proyecto_id         = case when v_despues ? 'proyecto_id'         then (v_despues ->> 'proyecto_id')::uuid         else p.proyecto_id end,
    area_id             = case when v_despues ? 'area_id'             then (v_despues ->> 'area_id')::uuid             else p.area_id end,
    departamento_id     = case when v_despues ? 'departamento_id'     then (v_despues ->> 'departamento_id')::uuid     else p.departamento_id end,
    centro_costo_id     = case when v_despues ? 'centro_costo_id'     then (v_despues ->> 'centro_costo_id')::uuid     else p.centro_costo_id end,
    localidad_id        = case when v_despues ? 'localidad_id'        then (v_despues ->> 'localidad_id')::uuid        else p.localidad_id end,
    jefe_id             = case when v_despues ? 'jefe_id'             then (v_despues ->> 'jefe_id')::uuid             else p.jefe_id end,
    coordinador_id      = case when v_despues ? 'coordinador_id'      then (v_despues ->> 'coordinador_id')::uuid      else p.coordinador_id end,
    coordinador_externo = case when v_despues ? 'coordinador_externo' then  v_despues ->> 'coordinador_externo'        else p.coordinador_externo end
  where p.id = p_personal_id;
  if not found then
    raise exception 'BeeHuman: sin permiso para modificar esta ficha.' using errcode = '42501';
  end if;

  for k in select jsonb_object_keys(v_despues) loop
    insert into public.movimientos (personal_id, campo, valor_anterior, valor_nuevo, fecha_efectiva, motivo)
    values (p_personal_id, k, coalesce(v_antes ->> k, ''), coalesce(v_despues ->> k, ''), p_fecha_efectiva, v_motivo);
    n := n + 1;
  end loop;

  perform set_config('beehuman.cambio_org', 'off', true);
  perform set_config('beehuman.cambio_org_fecha', '', true);
  perform set_config('beehuman.cambio_org_motivo', '', true);
  return n;
end $$;
revoke all on function public.personal_cambiar_organizacion(uuid, jsonb, date, text) from public, anon;
grant execute on function public.personal_cambiar_organizacion(uuid, jsonb, date, text) to authenticated;
comment on function public.personal_cambiar_organizacion(uuid, jsonb, date, text) is
  'B2: cambia puesto, proyecto, área, departamento, centro de costo, localidad, jefe o coordinador con fecha efectiva y motivo; registra un movimiento por campo. Mismas políticas que el guardado de la ficha.';

-- ---------------------------------------------------------------------
-- 6. Historia laboral: el evento automático usa la fecha efectiva y el motivo
-- ---------------------------------------------------------------------
create schema if not exists respaldo;
revoke all on schema respaldo from public;
create table respaldo.b2_fecha_efectiva_20261202 (
  objeto       text primary key,
  original     text not null,
  md5_aplicada text
);
do $evento$
declare
  def text; nuevo text;
  a1 constant text := 'v_fecha := greatest(public.hoy_mx(), coalesce(v_ing, public.hoy_mx()));';
  b1 constant text := 'v_fecha := coalesce(public.cambio_org_fecha(), greatest(public.hoy_mx(), coalesce(v_ing, public.hoy_mx())));';
  a2 constant text := 'tipo, fecha_efectiva,';
  b2 constant text := 'tipo, fecha_efectiva, motivo,';
  a3 constant text := 'v_fecha, jsonb_strip_nulls(ant)';
  b3 constant text := 'v_fecha, public.cambio_org_motivo(), jsonb_strip_nulls(ant)';
begin
  def := pg_get_functiondef('public.laboral_evento_por_ficha()'::regprocedure);
  if (length(def) - length(replace(def, a1, ''))) / length(a1) <> 1
     or (length(def) - length(replace(def, a2, ''))) / length(a2) <> 1
     or (length(def) - length(replace(def, a3, ''))) / length(a3) <> 1 then
    raise exception 'DETENIDO: laboral_evento_por_ficha no tiene el texto esperado; revísala antes de aplicar B2.';
  end if;
  insert into respaldo.b2_fecha_efectiva_20261202 (objeto, original) values ('public.laboral_evento_por_ficha()', def);
  nuevo := replace(replace(replace(def, a1, b1), a2, b2), a3, b3);
  execute nuevo;
  update respaldo.b2_fecha_efectiva_20261202 set md5_aplicada = md5(pg_get_functiondef('public.laboral_evento_por_ficha()'::regprocedure))
   where objeto = 'public.laboral_evento_por_ficha()';
end $evento$;

commit;
