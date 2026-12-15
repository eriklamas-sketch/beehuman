-- =====================================================================
-- BeeHuman · Cierre B6 · AJUSTE SOLO PARA beehuman-pruebas: integridad con relaciones de baja
-- Aprobación: claude/Cierre-B6-vacaciones-aprobacion-desarrollo-14dic.md §4 (Erik, 14-dic 19:08).
-- Por qué existe: beehuman-pruebas ya tiene la migración 20261215000000_b6_vacaciones.sql en su versión anterior.
-- Producción NO usa este archivo: en D14 se aplica la migración ya corregida (que contiene estas mismas funciones).
--
-- Qué hace (y nada más):
--   create or replace de 4 funciones, con el MISMO texto que la migración corregida (generado desde ella):
--     vac__saldo                  → puede_solicitar = false y «bloqueo» si la relación no está vigente (regla 2)
--     vac_solicitar               → rechaza si la relación no está vigente (regla 2)
--     vac_autorizar               → rechaza si la relación ya no está vigente; cancelar sigue permitido (reglas 3 y 4)
--     vac_capturar_saldo_inicial  → rechaza si la relación no está vigente (regla 1)
--   Mismas firmas, mismos permisos (se vuelven a declarar) y verificación interna (regla D14).
--   No crea ni cambia tablas, columnas, restricciones, políticas ni datos. No toca otras funciones.
-- Reversión: volver a correr las 4 definiciones de la versión aprobada anterior (commit 5dfc17d) o la reversión completa de B6.
-- =====================================================================
begin;

do $guarda$
begin
  if to_regclass('public.vac_solicitudes') is null or to_regprocedure('public.vac_autorizar(uuid,boolean,text)') is null then
    raise exception 'DETENIDO: B6 (vacaciones) no está aplicada en esta base. No se aplicó nada.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'vac%') <> 23 then
    raise exception 'DETENIDO: se esperaban 23 funciones vac*. Revisa el estado de la base antes de ajustar.';
  end if;
end $guarda$;

create or replace function public.vac__saldo(p_relacion uuid, p_excluir_solicitud uuid default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare rl record; si record; v_base date; v_hoy date := public.hoy_mx(); v_n integer; d record;
        v_der integer := 0; v_tom integer := 0; v_prog integer := 0; v_disp integer := 0; v_ant integer := 0; v_sol integer;
        v_filas jsonb;
begin
  select * into rl from public.relaciones_laborales where id = p_relacion;
  select * into si from public.vac_saldos_iniciales where relacion_laboral_id = p_relacion;
  v_base := coalesce(rl.fecha_reconocimiento_antiguedad, rl.fecha_ingreso);
  v_n := public.vac__anios(v_base, least(v_hoy, coalesce(rl.fecha_baja, v_hoy)));
  select coalesce(jsonb_agg(to_jsonb(x) order by x.orden), '[]'), coalesce(sum(x.dias), 0), coalesce(sum(x.tomados), 0),
         coalesce(sum(x.programados), 0), coalesce(sum(x.pendientes), 0),
         coalesce(sum(case when x.origen = 'anticipo' then -x.pendientes else 0 end), 0)
    into v_filas, v_der, v_tom, v_prog, v_disp, v_ant
    from public.vac_derechos(p_relacion) x;
  select count(*) into v_sol from public.vac_solicitud_dias dd join public.vac_solicitudes s on s.id = dd.solicitud_id
   where s.relacion_laboral_id = p_relacion and s.estado = 'solicitada' and dd.activo
     and s.id is distinct from p_excluir_solicitud;
  return jsonb_build_object(
    'relacion_id', rl.id, 'personal_id', rl.personal_id, 'empresa_id', rl.empresa_id, 'estado_relacion', rl.estado,
    'fecha_ingreso', rl.fecha_ingreso, 'fecha_antiguedad', v_base, 'fecha_baja', rl.fecha_baja,
    'anios_cumplidos', v_n,
    'proximo_aniversario', case when v_base is null or (rl.fecha_baja is not null and rl.fecha_baja < v_hoy) then null
                                else (v_base + make_interval(years => v_n + 1))::date end,
    'dias_proximo', case when v_base is null then null else public.vac_dias_lft(v_n + 1) end,
    'saldo_inicial', case when si.id is null then null else jsonb_build_object('fecha_corte', si.fecha_corte, 'dias', si.dias,
                       'motivo', si.motivo, 'capturado_en', si.capturado_en) end,
    'derecho', v_der, 'usados', v_tom, 'programados', v_prog, 'solicitados', v_sol,
    'disponible', v_disp, 'disponible_tras_solicitudes', v_disp - v_sol, 'anticipo_pendiente', v_ant,
    'sin_base', v_base is null,
    'puede_solicitar', not (v_base is null and si.id is null) and rl.estado = 'vigente',   -- regla 2: solo relaciones vigentes
    'bloqueo', case when rl.estado = 'anulada' then 'La relación laboral está anulada.'
                    when rl.estado <> 'vigente' then 'La relación laboral está dada de baja: no se pueden solicitar vacaciones.'
                    when v_base is null and si.id is null then 'Falta la fecha de antigüedad o un saldo inicial.' end,
    'periodos', v_filas);
end $$;

create or replace function public.vac_solicitar(p_relacion uuid, p_dias date[], p_nota text default null,
                                     p_anticipo boolean default false, p_motivo_anticipo text default null)
returns uuid language plpgsql security definer set search_path to '' as $$
declare rl record; v_dias date[]; v_n integer; v_saldo jsonb; v_tras integer; v_exceso integer := 0; v_id uuid;
        v_admin boolean := public.tiene_rol('administrador', 'nomina'); v_ocupado date;
begin
  if not (v_admin or public.tiene_rol('coordinador')) then
    raise exception 'BeeHuman: sin permiso para solicitar vacaciones.' using errcode = '42501';
  end if;
  select * into rl from public.relaciones_laborales where id = p_relacion and tenant_id = public.current_tenant_id();
  if rl.id is null or not public.vac__ver_persona(rl.personal_id) then
    raise exception 'BeeHuman: sin permiso para solicitar vacaciones de esta persona.' using errcode = '42501';
  end if;
  if rl.estado = 'anulada' then raise exception 'BeeHuman: la relación laboral está anulada.'; end if;
  if rl.estado <> 'vigente' then   -- regla 2
    raise exception 'BeeHuman: La relación laboral está dada de baja: no se pueden solicitar vacaciones.';
  end if;
  select array_agg(distinct x order by x) into v_dias from unnest(p_dias) x where x is not null;
  v_n := coalesce(cardinality(v_dias), 0);
  if v_n = 0 then raise exception 'BeeHuman: elige al menos un día.'; end if;
  if v_n > 120 then raise exception 'BeeHuman: demasiados días en una sola solicitud.'; end if;
  if exists (select 1 from unnest(v_dias) x
              where (rl.fecha_ingreso is not null and x < rl.fecha_ingreso)
                 or (rl.fecha_baja is not null and x > rl.fecha_baja)) then
    raise exception 'BeeHuman: hay días fuera de la relación laboral vigente (ingreso %, baja %).',
      coalesce(to_char(rl.fecha_ingreso, 'DD/MM/YYYY'), 'sin fecha'), coalesce(to_char(rl.fecha_baja, 'DD/MM/YYYY'), 'sin baja');
  end if;
  select d.fecha into v_ocupado from public.vac_solicitud_dias d where d.personal_id = rl.personal_id and d.activo and d.fecha = any (v_dias)
   order by d.fecha limit 1;
  if v_ocupado is not null then
    raise exception 'BeeHuman: el % ya está en otra solicitud de vacaciones de esta persona.', to_char(v_ocupado, 'DD/MM/YYYY');
  end if;
  v_saldo := public.vac__saldo(p_relacion);
  if not (v_saldo->>'puede_solicitar')::boolean then
    raise exception 'BeeHuman: no se puede solicitar. %', v_saldo->>'bloqueo';
  end if;
  if coalesce(p_anticipo, false) and not v_admin then
    raise exception 'BeeHuman: solo Administrador o Nómina pueden registrar un anticipo de vacaciones.' using errcode = '42501';
  end if;
  v_tras := (v_saldo->>'disponible_tras_solicitudes')::integer;
  if v_n > v_tras then
    v_exceso := v_n - greatest(v_tras, 0);
    if not v_admin then
      raise exception 'BeeHuman: la solicitud (% días) rebasa el disponible (% días). Para un anticipo, pídelo a Nómina.', v_n, greatest(v_tras, 0);
    end if;
    if not coalesce(p_anticipo, false) or length(btrim(coalesce(p_motivo_anticipo, ''))) = 0 then
      raise exception 'BeeHuman: la solicitud (% días) rebasa el disponible (% días). Para un anticipo, márcalo y escribe el motivo.', v_n, greatest(v_tras, 0);
    end if;
  end if;
  insert into public.vac_solicitudes (tenant_id, personal_id, relacion_laboral_id, empresa_id, dias, fecha_inicio, fecha_fin, nota,
                                      anticipo, dias_anticipo, motivo_anticipo, anticipo_por, anticipo_en,
                                      solicitada_por, solicitada_rol)
  values (rl.tenant_id, rl.personal_id, rl.id, rl.empresa_id, v_n, v_dias[1], v_dias[v_n], nullif(btrim(coalesce(p_nota, '')), ''),
          v_exceso > 0, v_exceso, case when v_exceso > 0 then btrim(p_motivo_anticipo) end,
          case when v_exceso > 0 then auth.uid() end, case when v_exceso > 0 then now() end,
          auth.uid(), public.current_rol())
  returning id into v_id;
  insert into public.vac_solicitud_dias (tenant_id, solicitud_id, personal_id, fecha)
  select rl.tenant_id, v_id, rl.personal_id, x from unnest(v_dias) x;
  perform public.vac__evento(rl.tenant_id, v_id, rl.id, rl.personal_id, 'solicitar',
    jsonb_build_object('dias', v_n, 'fechas', to_jsonb(v_dias), 'disponible_tras_solicitudes', v_tras));
  if v_exceso > 0 then
    perform public.vac__evento(rl.tenant_id, v_id, rl.id, rl.personal_id, 'anticipo',
      jsonb_build_object('dias_anticipo', v_exceso, 'motivo', btrim(p_motivo_anticipo), 'momento', 'solicitud'));
  end if;
  return v_id;
end $$;

create or replace function public.vac_autorizar(p_solicitud uuid, p_confirmar_anticipo boolean default false, p_motivo_anticipo text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare s record; rl record; v_conf jsonb; d record; v_rest integer; v_falta integer := 0; v_motivo text;
        v_base date; v_hoy date := public.hoy_mx(); v_sig integer; v_asig jsonb; v_v jsonb;
        v_o text[]; v_a integer[]; v_f date[]; v_c integer[]; v_i integer;
begin
  if not public.tiene_rol('administrador', 'nomina') then
    raise exception 'BeeHuman: solo Administrador o Nómina autorizan vacaciones.' using errcode = '42501';
  end if;
  select * into s from public.vac_solicitudes where id = p_solicitud and tenant_id = public.current_tenant_id() for update;
  if s.id is null then raise exception 'BeeHuman: solicitud no encontrada.' using errcode = '42501'; end if;
  if s.estado <> 'solicitada' then raise exception 'BeeHuman: la solicitud ya está %.', s.estado; end if;
  select * into rl from public.relaciones_laborales where id = s.relacion_laboral_id;
  if rl.estado = 'anulada' then raise exception 'BeeHuman: la relación laboral está anulada.'; end if;
  if rl.estado <> 'vigente' then   -- regla 3 (cancelar sigue permitido: regla 4)
    raise exception 'BeeHuman: La relación laboral se dio de baja: esta solicitud ya no se puede autorizar. Puedes cancelarla para cerrar el historial.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('fecha', c.fecha, 'codigo', c.codigo, 'hoja_id', c.hoja_id,
                                               'coordinador', c.coordinador, 'estado', c.estado, 'tipo', c.tipo) order by c.fecha), '[]')
    into v_conf from public.vac_conflictos(p_solicitud) c;
  if jsonb_array_length(v_conf) > 0 then
    perform public.vac__evento(s.tenant_id, s.id, s.relacion_laboral_id, s.personal_id, 'conflicto', jsonb_build_object('conflictos', v_conf));
    return jsonb_build_object('ok', false, 'motivo', 'conflicto', 'conflictos', v_conf);
  end if;

  -- Disponible neto (los anticipos sin compensar ya restan). Lo que no alcance es anticipo confirmado.
  select coalesce(sum(x.pendientes), 0) into v_rest from public.vac_derechos(s.relacion_laboral_id) x;
  v_falta := greatest(s.dias - greatest(v_rest, 0), 0);
  if v_falta > 0 then
    v_motivo := btrim(coalesce(nullif(btrim(coalesce(p_motivo_anticipo, '')), ''), s.motivo_anticipo, ''));
    if not coalesce(p_confirmar_anticipo, false) or v_motivo = '' then
      raise exception 'BeeHuman: faltan % días de saldo para autorizar. Confirma el anticipo y escribe el motivo.', v_falta;
    end if;
  end if;
  -- Cupos por periodo, del más antiguo al más reciente: saldo inicial y luego cada aniversario.
  select coalesce(array_agg(x.origen order by x.orden), '{}'), coalesce(array_agg(x.anio_servicio order by x.orden), '{}'),
         coalesce(array_agg(x.fecha order by x.orden), '{}'), coalesce(array_agg(x.pendientes order by x.orden), '{}')
    into v_o, v_a, v_f, v_c
    from public.vac_derechos(s.relacion_laboral_id) x where x.origen <> 'anticipo' and x.pendientes > 0;
  v_i := 1;
  v_rest := s.dias - v_falta;      -- días que cubre el saldo
  v_base := coalesce(rl.fecha_reconocimiento_antiguedad, rl.fecha_ingreso);
  v_sig := case when v_base is null then null else public.vac__anios(v_base, v_hoy) + 1 end;
  for d in select x.id, x.fecha from public.vac_solicitud_dias x where x.solicitud_id = s.id and x.activo order by x.fecha loop
    while v_i <= cardinality(v_c) and v_c[v_i] <= 0 loop v_i := v_i + 1; end loop;
    if v_rest > 0 and v_i <= cardinality(v_c) then
      update public.vac_solicitud_dias set origen = v_o[v_i], anio_servicio = v_a[v_i],
             fecha_aniversario = case when v_o[v_i] = 'aniversario' then v_f[v_i] end where id = d.id;
      v_c[v_i] := v_c[v_i] - 1; v_rest := v_rest - 1;
    else
      -- Anticipo: lo compensa el siguiente aniversario (sin fecha de antigüedad no hay aniversario que lo compense).
      update public.vac_solicitud_dias set origen = 'anticipo', anio_servicio = v_sig,
             fecha_aniversario = case when v_sig is null then null else (v_base + make_interval(years => v_sig))::date end
       where id = d.id;
    end if;
  end loop;

  update public.vac_solicitudes set estado = 'autorizada', autorizada_por = auth.uid(), autorizada_en = now(),
         anticipo = anticipo or v_falta > 0, dias_anticipo = case when v_falta > 0 then v_falta else 0 end,
         motivo_anticipo = case when v_falta > 0 then v_motivo else null end,
         anticipo_por = case when v_falta > 0 then auth.uid() else null end,
         anticipo_en = case when v_falta > 0 then now() else null end
   where id = s.id;
  -- Un anticipo pedido al solicitar que ya no hace falta se limpia (el saldo alcanzó).
  update public.vac_solicitudes set anticipo = false where id = s.id and dias_anticipo = 0;

  select jsonb_agg(jsonb_build_object('origen', g.origen, 'anio_servicio', g.anio_servicio, 'dias', g.n) order by g.o)
    into v_asig from (select x.origen, x.anio_servicio, count(*) as n,
                             min(case x.origen when 'saldo_inicial' then 0 when 'aniversario' then x.anio_servicio else 9999 end) as o
                        from public.vac_solicitud_dias x where x.solicitud_id = s.id and x.activo group by x.origen, x.anio_servicio) g;
  perform public.vac__evento(s.tenant_id, s.id, s.relacion_laboral_id, s.personal_id, 'autorizar',
    jsonb_build_object('asignacion', v_asig, 'solicitada_por', s.solicitada_por));
  if v_falta > 0 then
    perform public.vac__evento(s.tenant_id, s.id, s.relacion_laboral_id, s.personal_id, 'anticipo',
      jsonb_build_object('dias_anticipo', v_falta, 'motivo', v_motivo, 'momento', 'autorizacion'));
  end if;
  v_v := public.vac__escribir_v(s.id);
  return jsonb_build_object('ok', true, 'asignacion', v_asig, 'dias_anticipo', v_falta) || v_v;
end $$;

create or replace function public.vac_capturar_saldo_inicial(p_relacion uuid, p_fecha_corte date, p_dias integer, p_motivo text) returns void
language plpgsql security definer set search_path to '' as $$
declare rl record; si record; v_base date; v_corte_anios integer;
begin
  if not public.tiene_rol('administrador', 'nomina') then
    raise exception 'BeeHuman: solo Administrador o Nómina capturan el saldo inicial.' using errcode = '42501';
  end if;
  select * into rl from public.relaciones_laborales where id = p_relacion and tenant_id = public.current_tenant_id();
  if rl.id is null then raise exception 'BeeHuman: relación laboral no encontrada.' using errcode = '42501'; end if;
  if rl.estado = 'anulada' then raise exception 'BeeHuman: la relación laboral está anulada.'; end if;
  if rl.estado <> 'vigente' then   -- regla 1
    raise exception 'BeeHuman: La relación laboral está dada de baja: no se puede capturar saldo inicial.';
  end if;
  if p_fecha_corte is null then raise exception 'BeeHuman: indica la fecha de corte.'; end if;
  if p_fecha_corte > public.hoy_mx() then raise exception 'BeeHuman: la fecha de corte no puede ser futura.'; end if;
  if p_dias is null or p_dias < 0 or p_dias > 1000 then raise exception 'BeeHuman: los días deben ser un entero entre 0 y 1000.'; end if;
  if length(btrim(coalesce(p_motivo, ''))) = 0 then raise exception 'BeeHuman: el saldo inicial requiere motivo.'; end if;
  v_base := coalesce(rl.fecha_reconocimiento_antiguedad, rl.fecha_ingreso);
  v_corte_anios := public.vac__anios(v_base, p_fecha_corte);
  -- Días ya asignados a aniversarios que la nueva fecha de corte absorbería: se perdería su rastro.
  if exists (select 1 from public.vac_solicitud_dias d join public.vac_solicitudes s on s.id = d.solicitud_id
              where s.relacion_laboral_id = p_relacion and s.estado = 'autorizada' and d.activo
                and d.origen = 'aniversario' and d.anio_servicio <= v_corte_anios) then
    raise exception 'BeeHuman: hay días autorizados de aniversarios anteriores a esa fecha de corte; cancélalos o elige otra fecha.';
  end if;
  select * into si from public.vac_saldos_iniciales where relacion_laboral_id = p_relacion for update;
  if si.id is null then
    insert into public.vac_saldos_iniciales (tenant_id, relacion_laboral_id, personal_id, fecha_corte, dias, motivo, capturado_por)
    values (rl.tenant_id, rl.id, rl.personal_id, p_fecha_corte, p_dias, btrim(p_motivo), auth.uid());
  else
    update public.vac_saldos_iniciales set fecha_corte = p_fecha_corte, dias = p_dias, motivo = btrim(p_motivo),
           capturado_por = auth.uid(), capturado_en = now() where id = si.id;
  end if;
  perform public.vac__evento(rl.tenant_id, null, rl.id, rl.personal_id, 'saldo_inicial', jsonb_build_object(
    'antes', case when si.id is null then null else jsonb_build_object('fecha_corte', si.fecha_corte, 'dias', si.dias, 'motivo', si.motivo) end,
    'despues', jsonb_build_object('fecha_corte', p_fecha_corte, 'dias', p_dias, 'motivo', btrim(p_motivo))));
end $$;

-- Permisos de las 4 funciones: los mismos que declara la migración (vac__saldo interna; las otras 3, API de la app).
do $perm$
declare f text;
begin
  foreach f in array array['public.vac__saldo(uuid,uuid)', 'public.vac_solicitar(uuid,date[],text,boolean,text)', 'public.vac_autorizar(uuid,boolean,text)', 'public.vac_capturar_saldo_inicial(uuid,date,integer,text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  foreach f in array array['public.vac_solicitar(uuid,date[],text,boolean,text)', 'public.vac_autorizar(uuid,boolean,text)', 'public.vac_capturar_saldo_inicial(uuid,date,integer,text)'] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $perm$;

-- Verificación interna (regla D14), igual a la de la migración para las funciones vac*.
do $verif$
declare r record; m text := ''; v_api text[] := array['vac__ver_persona', 'vac_dias_lft', 'vac_derechos', 'vac_saldo', 'vac_saldo_persona',
  'vac_proponer_dias', 'vac_conflictos', 'vac_solicitar', 'vac_autorizar', 'vac_rechazar', 'vac_cancelar',
  'vac_capturar_saldo_inicial', 'vac_lista'];
begin
  for r in select p.oid, p.proname, p.oid::regprocedure::text as firma from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'vac%' loop
    if has_function_privilege('anon', r.oid, 'execute') then m := m || r.firma || ' anon; '; end if;
    if has_function_privilege('service_role', r.oid, 'execute') then m := m || r.firma || ' service_role; '; end if;
    if exists (select 1 from aclexplode(coalesce((select proacl from pg_proc where oid = r.oid), acldefault('f', (select proowner from pg_proc where oid = r.oid)))) a
                where a.grantee = 0) then m := m || r.firma || ' PUBLIC; '; end if;
    if (r.proname = any (v_api)) <> has_function_privilege('authenticated', r.oid, 'execute') then
      m := m || r.firma || ' authenticated distinto a lo declarado; ';
    end if;
    if r.proname in ('vac__saldo', 'vac_solicitar', 'vac_autorizar', 'vac_capturar_saldo_inicial')
       and not (select prosecdef from pg_proc where oid = r.oid) then m := m || r.firma || ' sin security definer; '; end if;
  end loop;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'vac%') <> 23 then
    m := m || 'se esperaban 23 funciones vac*; ';
  end if;
  if m <> '' then raise exception 'DETENIDO: permisos distintos a los declarados: %', m; end if;
end $verif$;

commit;
