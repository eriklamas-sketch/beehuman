-- =====================================================================
-- BeeHuman · Cierre B6 · Vacaciones (15-dic-2026)
-- Diseño aprobado: claude/Cierre-B6-vacaciones-analisis-14dic.md (v2) · plan v3.2 §5 «B6 · Vacaciones».
-- Autorización de desarrollo: Erik, 14-dic 16:18 (solo local; esta migración NO se ha aplicado en Supabase).
--
-- Qué hace:
--  1. Tablas vac_saldos_iniciales, vac_solicitudes, vac_solicitud_dias y vac_eventos (tenant, RLS, sin borrado,
--     historial de solo inserción). Ninguna escritura directa: todo por funciones security definer.
--  2. Saldo según la LFT art. 76 (reforma DOF 27-dic-2022) por relación laboral, con detalle por periodo de origen
--     (saldo inicial y cada aniversario), anticipo excepcional (Administrador o Nómina, con motivo) y su compensación.
--  3. Flujo D2: solicitada → autorizada | rechazada | cancelada; autorizada → cancelada.
--  4. Incidencias (3 puntos, nada más): inc_celdas.origen + vac_solicitud_id; «V» fija en inc_validar_captura;
--     precarga de la «V» en inc_abrir_hoja (hoja normal y complemento). Originales en respaldo.b6_vacaciones_20261215.
--     La huella del concentrado lee solo codigo, proyecto_id y centro_costo_id: no cambia.
--  5. Permisos declarados explícitamente (regla D14) y verificación interna al final: si queda cualquier permiso
--     distinto al declarado, la migración se detiene y no aplica nada.
--  6. Integridad con relaciones de baja (aprobación del desarrollo, Erik 14-dic 19:08,
--     claude/Cierre-B6-vacaciones-aprobacion-desarrollo-14dic.md §4): con una relación que no está vigente
--     no se captura saldo inicial (regla 1), no se solicita (regla 2) ni se autoriza (regla 3); sí se cancela (regla 4).
-- Requisitos: B1 (usuarios_tenant.activo), B2 (inc_relacion_en por relación), B3 y B4 (orden de liberación).
-- Reversión: supabase/reversion/20261215000000_reversion_b6_vacaciones.sql
-- =====================================================================
begin;

do $guarda$
begin
  if to_regclass('public.vac_solicitudes') is not null or to_regclass('respaldo.b6_vacaciones_20261215') is not null then
    raise exception 'DETENIDO: B6 (vacaciones) ya parece aplicada. No se aplicó nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                 and table_name = 'usuarios_tenant' and column_name = 'activo') then
    raise exception 'DETENIDO: B6 requiere B1 (usuarios_tenant.activo).';
  end if;
  if to_regprocedure('public.inc_relacion_en(uuid,uuid,date)') is null or to_regprocedure('public.inc_abrir_hoja(uuid,uuid)') is null
     or to_regprocedure('public.inc_coordinador_en(uuid,date)') is null or to_regprocedure('public.inc_validar_captura()') is null then
    raise exception 'DETENIDO: faltan funciones de Incidencias (inc_relacion_en, inc_abrir_hoja, inc_coordinador_en, inc_validar_captura).';
  end if;
  if to_regprocedure('public.doc_pendientes(uuid)') is null then
    raise exception 'DETENIDO: B6 se aplica después de B4 (falta doc_pendientes). Orden: B1 → B2 → B3 → B4 → B6.';
  end if;
  if to_regprocedure('public.tiene_rol(text[])') is null or to_regprocedure('public.en_alcance_persona(uuid)') is null
     or to_regprocedure('public.current_tenant_id()') is null or to_regprocedure('public.current_personal_id()') is null
     or to_regprocedure('public.hoy_mx()') is null or to_regprocedure('public.bloquear_cambio_tenant()') is null then
    raise exception 'DETENIDO: faltan funciones base (tiene_rol, en_alcance_persona, current_tenant_id, current_personal_id, hoy_mx, bloquear_cambio_tenant).';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'inc_celdas'
             and column_name in ('origen', 'vac_solicitud_id')) then
    raise exception 'DETENIDO: inc_celdas ya tiene columnas de vacaciones. Revísalo antes de aplicar B6.';
  end if;
end $guarda$;

-- Originales de las dos funciones de Incidencias que cambian (para la reversión).
create schema if not exists respaldo;
create table respaldo.b6_vacaciones_20261215 (objeto text primary key, original text not null);
insert into respaldo.b6_vacaciones_20261215
  select x, pg_get_functiondef(to_regprocedure(x)) from unnest(array['public.inc_abrir_hoja(uuid,uuid)', 'public.inc_validar_captura()']) x;
revoke all on table respaldo.b6_vacaciones_20261215 from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------
-- Saldo inicial: días pendientes de disfrutar a la fecha de corte. Uno por relación laboral.
create table public.vac_saldos_iniciales (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references public.tenants(id),
  relacion_laboral_id uuid not null,
  personal_id         uuid not null,
  fecha_corte         date not null,
  dias                integer not null check (dias >= 0 and dias <= 1000),
  motivo              text not null check (length(btrim(motivo)) > 0),
  capturado_por       uuid,
  capturado_en        timestamptz not null default now(),
  unique (id, tenant_id),
  unique (relacion_laboral_id),
  foreign key (relacion_laboral_id, tenant_id) references public.relaciones_laborales(id, tenant_id),
  foreign key (personal_id, tenant_id) references public.personal(id, tenant_id)
);

create table public.vac_solicitudes (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references public.tenants(id),
  personal_id         uuid not null,
  relacion_laboral_id uuid not null,
  empresa_id          uuid not null,
  estado              text not null default 'solicitada' check (estado in ('solicitada', 'autorizada', 'rechazada', 'cancelada')),
  dias                integer not null check (dias > 0),
  fecha_inicio        date not null,
  fecha_fin           date not null,
  nota                text,
  anticipo            boolean not null default false,
  dias_anticipo       integer not null default 0 check (dias_anticipo >= 0),
  motivo_anticipo     text,
  anticipo_por        uuid,
  anticipo_en         timestamptz,
  solicitada_por      uuid,
  solicitada_rol      text,
  solicitada_en       timestamptz not null default now(),
  autorizada_por      uuid,
  autorizada_en       timestamptz,
  rechazada_por       uuid,
  rechazada_en        timestamptz,
  motivo_rechazo      text,
  cancelada_por       uuid,
  cancelada_en        timestamptz,
  motivo_cancelacion  text,
  unique (id, tenant_id),
  check (fecha_fin >= fecha_inicio),
  check (not anticipo or (dias_anticipo > 0 and length(btrim(coalesce(motivo_anticipo, ''))) > 0)),
  check (estado <> 'autorizada' or autorizada_en is not null),
  check (estado <> 'rechazada' or (rechazada_en is not null and length(btrim(coalesce(motivo_rechazo, ''))) > 0)),
  check (estado <> 'cancelada' or cancelada_en is not null),
  foreign key (personal_id, tenant_id) references public.personal(id, tenant_id),
  foreign key (relacion_laboral_id, tenant_id) references public.relaciones_laborales(id, tenant_id),
  foreign key (empresa_id, tenant_id) references public.empresas(id, tenant_id)
);
create index vac_solicitudes_persona_idx on public.vac_solicitudes (tenant_id, personal_id, fecha_inicio desc);
create index vac_solicitudes_estado_idx on public.vac_solicitudes (tenant_id, estado, fecha_inicio);
create index vac_solicitudes_relacion_idx on public.vac_solicitudes (relacion_laboral_id);

-- Los días exactos. El origen (periodo del que sale cada día) se asigna al autorizar y se conserva como historia.
create table public.vac_solicitud_dias (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references public.tenants(id),
  solicitud_id      uuid not null,
  personal_id       uuid not null,
  fecha             date not null,
  activo            boolean not null default true,
  origen            text check (origen in ('saldo_inicial', 'aniversario', 'anticipo')),
  anio_servicio     integer check (anio_servicio is null or anio_servicio >= 1),
  fecha_aniversario date,
  unique (id, tenant_id),
  unique (solicitud_id, fecha),
  check (origen is distinct from 'aniversario' or (anio_servicio is not null and fecha_aniversario is not null)),
  check (origen is distinct from 'saldo_inicial' or anio_servicio is null),
  foreign key (solicitud_id, tenant_id) references public.vac_solicitudes(id, tenant_id),
  foreign key (personal_id, tenant_id) references public.personal(id, tenant_id)
);
-- Una persona no toma el mismo día dos veces (solicitadas y autorizadas ocupan la fecha).
create unique index vac_solicitud_dias_persona_dia on public.vac_solicitud_dias (personal_id, fecha) where activo;
create index vac_solicitud_dias_solicitud_idx on public.vac_solicitud_dias (solicitud_id);

-- Historial (solo inserción). Sin llave a auth.users: conserva la identidad del actor aunque el usuario cambie.
create table public.vac_eventos (
  id                  bigint generated always as identity primary key,
  tenant_id           uuid not null references public.tenants(id),
  solicitud_id        uuid,
  relacion_laboral_id uuid,
  personal_id         uuid not null,
  accion              text not null check (accion in ('solicitar', 'autorizar', 'rechazar', 'cancelar', 'saldo_inicial', 'anticipo',
                                                      'conflicto', 'v_escrita', 'v_precargada', 'v_retirada', 'aviso_complemento')),
  actor_id            uuid,
  actor_email         text,
  rol                 text,
  detalle             jsonb,
  creado_en           timestamptz not null default now(),
  foreign key (solicitud_id, tenant_id) references public.vac_solicitudes(id, tenant_id),
  foreign key (personal_id, tenant_id) references public.personal(id, tenant_id)
);
create index vac_eventos_solicitud_idx on public.vac_eventos (solicitud_id, creado_en);
create index vac_eventos_persona_idx on public.vac_eventos (tenant_id, personal_id, creado_en desc);

-- Incidencias: de dónde viene la celda. «vacaciones» = «V» escrita por B6 (fija mientras la solicitud siga autorizada).
alter table public.inc_celdas
  add column origen text not null default 'captura' check (origen in ('captura', 'vacaciones')),
  add column vac_solicitud_id uuid references public.vac_solicitudes(id);
alter table public.inc_celdas
  add constraint inc_celdas_origen_vac check ((origen = 'vacaciones') = (vac_solicitud_id is not null)),
  add constraint inc_celdas_origen_vac_codigo check (origen <> 'vacaciones' or codigo = 'V');

-- ---------------------------------------------------------------------
-- 2. Seguridad de tablas: solo lectura filtrada; nada de escritura directa para nadie
-- ---------------------------------------------------------------------
do $seg$
declare t text;
begin
  foreach t in array array['vac_saldos_iniciales', 'vac_solicitudes', 'vac_solicitud_dias', 'vac_eventos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create trigger trg_bloquear_cambio_tenant before update on public.%I for each row execute function public.bloquear_cambio_tenant()', t);
  end loop;
end $seg$;

-- Quién ve a una persona en vacaciones: Administrador y Nómina, todo el cliente; Coordinador, su equipo; Consulta, nadie.
create function public.vac__ver_persona(p_personal uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.personal p where p.id = p_personal and p.tenant_id = public.current_tenant_id())
     and (public.tiene_rol('administrador', 'nomina')
          or (public.tiene_rol('coordinador') and public.en_alcance_persona(p_personal)));
$$;

create policy vac_saldos_iniciales_select on public.vac_saldos_iniciales for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina'));
create policy vac_solicitudes_select on public.vac_solicitudes for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.vac__ver_persona(personal_id));
create policy vac_solicitud_dias_select on public.vac_solicitud_dias for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.vac__ver_persona(personal_id));
create policy vac_eventos_select on public.vac_eventos for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.vac__ver_persona(personal_id));

-- Integridad: nada se borra; el historial no se modifica.
create function public.vac__proteger() returns trigger
language plpgsql set search_path to '' as $$
begin
  raise exception 'BeeHuman: % es parte del historial de vacaciones y no se borra (se cancela o se corrige con motivo).', tg_table_name;
end $$;
create function public.vac__solo_insercion() returns trigger
language plpgsql set search_path to '' as $$
begin
  raise exception 'BeeHuman: % es historial; no se modifica.', tg_table_name;
end $$;
do $prot$
declare t text;
begin
  foreach t in array array['vac_saldos_iniciales', 'vac_solicitudes', 'vac_solicitud_dias', 'vac_eventos'] loop
    execute format('create trigger trg_vac_proteger before delete on public.%I for each row execute function public.vac__proteger()', t);
    execute format('create trigger trg_vac_proteger_truncate before truncate on public.%I for each statement execute function public.vac__proteger()', t);
  end loop;
end $prot$;
create trigger trg_solo_insercion before update on public.vac_eventos for each row execute function public.vac__solo_insercion();
-- La secuencia del historial tampoco se expone (en producción los privilegios por omisión la abrirían).
revoke all on sequence public.vac_eventos_id_seq from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Reglas de saldo
-- ---------------------------------------------------------------------
-- LFT art. 76 (DOF 27-dic-2022): 1→12, 2→14, 3→16, 4→18, 5→20, 6–10→22, 11–15→24, 16–20→26, +2 cada 5 años.
create function public.vac_dias_lft(p_anio integer) returns integer
language sql immutable set search_path to '' as $$
  select case when p_anio is null or p_anio < 1 then 0
              when p_anio <= 5 then 10 + 2 * p_anio
              else 22 + 2 * ((p_anio - 6) / 5) end;
$$;

-- Años de servicio cumplidos a una fecha.
create function public.vac__anios(p_base date, p_al date) returns integer
language sql immutable set search_path to '' as $$
  select case when p_base is null or p_al is null or p_al < p_base then 0
              else extract(year from age(p_al, p_base))::integer end;
$$;

-- Historial: actor, correo y rol de quien llama.
create function public.vac__evento(p_tenant uuid, p_solicitud uuid, p_relacion uuid, p_persona uuid, p_accion text, p_detalle jsonb)
returns void language plpgsql security definer set search_path to '' as $$
begin
  insert into public.vac_eventos (tenant_id, solicitud_id, relacion_laboral_id, personal_id, accion, actor_id, actor_email, rol, detalle)
  values (p_tenant, p_solicitud, p_relacion, p_persona, p_accion, auth.uid(),
          (select email::text from auth.users where id = auth.uid()), public.current_rol(), p_detalle);
end $$;

-- Derechos por periodo de origen (decisión 1). Un renglón por: saldo inicial · cada aniversario cumplido después de la
-- fecha de corte · anticipo aún no compensado. Los días cuentan solo de solicitudes autorizadas y días activos.
create function public.vac_derechos(p_relacion uuid)
returns table (orden integer, origen text, anio_servicio integer, fecha date, dias integer, tomados integer,
               programados integer, compensa_anticipo integer, pendientes integer)
language plpgsql stable security definer set search_path to '' as $$
declare rl record; si record; v_base date; v_hasta date; v_hoy date := public.hoy_mx(); v_n integer; v_desde integer;
begin
  select * into rl from public.relaciones_laborales r where r.id = p_relacion and r.tenant_id = public.current_tenant_id();
  if rl.id is null or not public.vac__ver_persona(rl.personal_id) then
    raise exception 'BeeHuman: sin permiso para ver estas vacaciones.' using errcode = '42501';
  end if;
  select * into si from public.vac_saldos_iniciales s where s.relacion_laboral_id = p_relacion;
  v_base := coalesce(rl.fecha_reconocimiento_antiguedad, rl.fecha_ingreso);
  v_hasta := least(v_hoy, coalesce(rl.fecha_baja, v_hoy));
  v_n := public.vac__anios(v_base, v_hasta);
  v_desde := case when si.id is null then 1 else public.vac__anios(v_base, si.fecha_corte) + 1 end;
  return query
  with usados as (
    select d.origen as o, d.anio_servicio as a,
           count(*) filter (where d.fecha <= v_hoy)::integer as tom, count(*) filter (where d.fecha > v_hoy)::integer as prog
      from public.vac_solicitud_dias d join public.vac_solicitudes s on s.id = d.solicitud_id
     where s.relacion_laboral_id = p_relacion and s.estado = 'autorizada' and d.activo
     group by d.origen, d.anio_servicio
  ), filas as (
    select 0 as orden, 'saldo_inicial'::text as origen, null::integer as anio, si.fecha_corte as fecha, si.dias as dias
     where si.id is not null
    union all
    select n, 'aniversario', n, (v_base + make_interval(years => n))::date, public.vac_dias_lft(n)
      from generate_series(greatest(v_desde, 1), v_n) n where v_base is not null
  )
  select f.orden, f.origen, f.anio, f.fecha, f.dias,
         coalesce(u.tom, 0), coalesce(u.prog, 0), coalesce(c.tom + c.prog, 0)::integer,
         (f.dias - coalesce(u.tom, 0) - coalesce(u.prog, 0) - coalesce(c.tom + c.prog, 0))::integer
    from filas f
    left join usados u on u.o = f.origen and u.a is not distinct from f.anio
    left join usados c on c.o = 'anticipo' and f.origen = 'aniversario' and c.a = f.anio
  union all
  -- Anticipo que todavía no compensa ningún aniversario cumplido: saldo negativo registrado.
  select 9999, 'anticipo', min(u.a), min((v_base + make_interval(years => u.a))::date), 0,
         sum(u.tom)::integer, sum(u.prog)::integer, 0, (-sum(u.tom + u.prog))::integer
    from usados u
   where u.o = 'anticipo' and (u.a is null or u.a > v_n or u.a < greatest(v_desde, 1))
  having count(*) > 0
  order by 1;
end $$;

-- Resumen de saldo de una relación.
create function public.vac__saldo(p_relacion uuid, p_excluir_solicitud uuid default null) returns jsonb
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

create function public.vac_saldo(p_relacion uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_persona uuid;
begin
  select personal_id into v_persona from public.relaciones_laborales where id = p_relacion and tenant_id = public.current_tenant_id();
  if v_persona is null or not public.vac__ver_persona(v_persona) then
    raise exception 'BeeHuman: sin permiso para ver estas vacaciones.' using errcode = '42501';
  end if;
  return public.vac__saldo(p_relacion);
end $$;

-- Saldo de todas las relaciones (no anuladas) de una persona: la ficha y «Solicitar vacaciones» parten de aquí.
create function public.vac_saldo_persona(p_persona uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.vac__ver_persona(p_persona) then
    raise exception 'BeeHuman: sin permiso para ver estas vacaciones.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(public.vac__saldo(rl.id) || jsonb_build_object('empresa', e.nombre)
                                    order by (rl.estado = 'vigente') desc, rl.fecha_ingreso desc nulls last)
                     from public.relaciones_laborales rl join public.empresas e on e.id = rl.empresa_id
                    where rl.personal_id = p_persona and rl.tenant_id = public.current_tenant_id() and rl.estado <> 'anulada'), '[]');
end $$;

-- Propone los días del rango sin los días de descanso de la persona. Los festivos se desmarcan a mano (decisión 4).
create function public.vac_proponer_dias(p_persona uuid, p_inicio date, p_fin date)
returns table (fecha date, laborable boolean)
language plpgsql stable security definer set search_path to '' as $$
declare v_desc text;
begin
  if not public.vac__ver_persona(p_persona) then
    raise exception 'BeeHuman: sin permiso para ver estas vacaciones.' using errcode = '42501';
  end if;
  if p_inicio is null or p_fin is null or p_fin < p_inicio then raise exception 'BeeHuman: rango de fechas inválido.'; end if;
  if p_fin - p_inicio > 92 then raise exception 'BeeHuman: el rango es mayor a 3 meses; divídelo en varias solicitudes.'; end if;
  select lower(translate(coalesce(dias_descanso, ''), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) into v_desc from public.personal where id = p_persona;
  return query
  select g::date, not (array[ 'dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab' ])[extract(dow from g)::integer + 1]
                   = any (select btrim(x) from unnest(string_to_array(v_desc, ',')) x)
    from generate_series(p_inicio, p_fin, interval '1 day') g;
end $$;

-- ---------------------------------------------------------------------
-- 4. Incidencias: dónde cae cada día de una solicitud
-- ---------------------------------------------------------------------
-- Situación por día (interna):
--   sin_coordinador · sin_periodo · sin_hoja (se precarga al abrir) · con_v · conflicto (F/I/D/P) · escribible · cerrada (aviso)
--   Días inactivos (cancelada/rechazada): retirable · v_por_retirar (en hoja enviada o procesada) · libre
create function public.vac__dias_hojas(p_solicitud uuid)
returns table (fecha date, activo boolean, coordinador_id uuid, periodo_id uuid, hoja_raiz_id uuid, celda_id uuid,
               celda_hoja_id uuid, celda_codigo text, celda_estado text, destino_hoja_id uuid, situacion text)
language plpgsql stable security definer set search_path to '' as $$
declare v_persona uuid; v_tenant uuid; v_empresa uuid; d record;
        v_coord uuid; v_pe uuid; v_hid uuid; v_hest text;
        v_cid uuid; v_choja uuid; v_ccod text; v_corig text; v_csol uuid; v_cest text; v_dest uuid;
begin
  select s.personal_id, s.tenant_id, s.empresa_id into v_persona, v_tenant, v_empresa from public.vac_solicitudes s where s.id = p_solicitud;
  for d in select x.fecha, x.activo from public.vac_solicitud_dias x where x.solicitud_id = p_solicitud order by x.fecha loop
    v_pe := null; v_hid := null; v_hest := null; v_cid := null; v_choja := null; v_ccod := null; v_corig := null;
    v_csol := null; v_cest := null; v_dest := null;
    v_coord := public.inc_coordinador_en(v_persona, d.fecha);
    select pe.id into v_pe from public.inc_periodos pe
     where pe.tenant_id = v_tenant and pe.empresa_id = v_empresa and d.fecha between pe.inicio and pe.fin;
    if v_coord is not null and v_pe is not null then
      select h.id, h.estado into v_hid, v_hest from public.inc_hojas h
       where h.periodo_id = v_pe and h.coordinador_id = v_coord and h.tipo = 'normal';
    end if;
    if v_hid is not null then
      select x.id, x.hoja_id, x.codigo, x.origen, x.vac_solicitud_id, h.estado
        into v_cid, v_choja, v_ccod, v_corig, v_csol, v_cest
        from public.inc_celdas x join public.inc_hojas h on h.id = x.hoja_id
       where x.hoja_raiz_id = v_hid and x.personal_id = v_persona and x.fecha = d.fecha;
      if v_cid is null then
        if v_hest in ('borrador', 'devuelta') then v_dest := v_hid;
        else
          select h.id into v_dest from public.inc_hojas h
           where h.hoja_raiz_id = v_hid and h.tipo = 'complemento' and h.estado in ('borrador', 'devuelta')
           order by h.creado_en desc limit 1;
        end if;
      end if;
    end if;
    fecha := d.fecha; activo := d.activo; coordinador_id := v_coord; periodo_id := v_pe; hoja_raiz_id := v_hid;
    celda_id := v_cid; celda_hoja_id := v_choja; celda_codigo := v_ccod; celda_estado := v_cest; destino_hoja_id := v_dest;
    if d.activo then
      situacion := case
        when v_coord is null then 'sin_coordinador'
        when v_pe is null then 'sin_periodo'
        when v_hid is null then 'sin_hoja'
        when v_cid is not null and v_ccod = 'V' then 'con_v'
        when v_cid is not null and v_ccod in ('F', 'I', 'D', 'P') then 'conflicto'
        when v_cid is not null and v_cest in ('borrador', 'devuelta') then 'escribible'
        when v_cid is not null then 'cerrada'
        when v_dest is not null then 'escribible'
        else 'cerrada' end;
    else
      situacion := case
        when v_cid is not null and v_corig = 'vacaciones' and v_csol = p_solicitud
          then case when v_cest in ('borrador', 'devuelta') then 'retirable' else 'v_por_retirar' end
        else 'libre' end;
    end if;
    return next;
  end loop;
end $$;

-- Conflictos con Incidencias (decisión 7): F, I, D o P ese día en cualquier hoja de la persona, en cualquier estado.
create function public.vac_conflictos(p_solicitud uuid)
returns table (fecha date, codigo text, hoja_id uuid, coordinador text, estado text, tipo text)
language plpgsql stable security definer set search_path to '' as $$
declare s record;
begin
  select * into s from public.vac_solicitudes where id = p_solicitud and tenant_id = public.current_tenant_id();
  if s.id is null or not public.vac__ver_persona(s.personal_id) then
    raise exception 'BeeHuman: sin permiso para ver estas vacaciones.' using errcode = '42501';
  end if;
  return query
  select c.fecha, c.codigo, h.id, co.nombre_completo, h.estado, h.tipo
    from public.vac_solicitud_dias d
    join public.inc_celdas c on c.personal_id = d.personal_id and c.fecha = d.fecha and c.tenant_id = s.tenant_id
    join public.inc_hojas h on h.id = c.hoja_id
    left join public.personal co on co.id = h.coordinador_id
   where d.solicitud_id = p_solicitud and d.activo and c.codigo in ('F', 'I', 'D', 'P')
   order by c.fecha, h.creado_en;
end $$;

-- ¿La «V» de esta celda sigue respaldada por una solicitud autorizada? (fija para el coordinador)
create function public.vac__v_vigente(p_solicitud uuid, p_persona uuid, p_fecha date) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.vac_solicitud_dias d join public.vac_solicitudes s on s.id = d.solicitud_id
                  where d.solicitud_id = p_solicitud and d.personal_id = p_persona and d.fecha = p_fecha
                    and d.activo and s.estado = 'autorizada');
$$;

-- Escribe la «V» en las hojas editables y devuelve qué pasó con cada día.
create function public.vac__escribir_v(p_solicitud uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s record; x record; v_esc date[] := '{}'; v_cer date[] := '{}'; v_sin date[] := '{}'; v_pre date[] := '{}';
begin
  select * into s from public.vac_solicitudes where id = p_solicitud;
  perform set_config('beehuman.vac', '1', true);
  for x in select * from public.vac__dias_hojas(p_solicitud) where activo loop
    if x.situacion = 'escribible' then
      if x.celda_id is not null then
        update public.inc_celdas set codigo = 'V', origen = 'vacaciones', vac_solicitud_id = p_solicitud where id = x.celda_id;
      else
        insert into public.inc_celdas (hoja_id, personal_id, fecha, codigo, origen, vac_solicitud_id)
        values (x.destino_hoja_id, s.personal_id, x.fecha, 'V', 'vacaciones', p_solicitud);
      end if;
      v_esc := v_esc || x.fecha;
    elsif x.situacion = 'cerrada' then v_cer := v_cer || x.fecha;
    elsif x.situacion = 'sin_coordinador' then v_sin := v_sin || x.fecha;
    elsif x.situacion in ('sin_periodo', 'sin_hoja') then v_pre := v_pre || x.fecha;
    end if;
  end loop;
  perform set_config('beehuman.vac', '', true);
  if cardinality(v_esc) > 0 then
    perform public.vac__evento(s.tenant_id, s.id, s.relacion_laboral_id, s.personal_id, 'v_escrita', jsonb_build_object('fechas', to_jsonb(v_esc)));
  end if;
  if cardinality(v_cer) > 0 then
    perform public.vac__evento(s.tenant_id, s.id, s.relacion_laboral_id, s.personal_id, 'aviso_complemento',
      jsonb_build_object('fechas', to_jsonb(v_cer), 'motivo', 'hoja enviada o procesada: la «V» va por complemento o devolución'));
  end if;
  return jsonb_build_object('v_escrita', to_jsonb(v_esc), 'aviso_complemento', to_jsonb(v_cer),
                            'sin_coordinador', to_jsonb(v_sin), 'se_precarga_al_abrir', to_jsonb(v_pre));
end $$;

-- Retira la «V» de las hojas editables (cancelación) y avisa las que quedan en hojas enviadas o procesadas.
create function public.vac__retirar_v(p_solicitud uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s record; x record; c record; v_ret date[] := '{}'; v_pend date[] := '{}';
begin
  select * into s from public.vac_solicitudes where id = p_solicitud;
  perform set_config('beehuman.vac', '1', true);
  for x in select * from public.vac__dias_hojas(p_solicitud) where not activo loop
    if x.situacion = 'retirable' then
      select * into c from public.inc_celdas where id = x.celda_id;
      if c.proyecto_id is not null or c.centro_costo_id is not null then
        update public.inc_celdas set codigo = null, origen = 'captura', vac_solicitud_id = null where id = c.id;
      else
        delete from public.inc_celdas where id = c.id;
      end if;
      v_ret := v_ret || x.fecha;
    elsif x.situacion = 'v_por_retirar' then v_pend := v_pend || x.fecha;
    end if;
  end loop;
  perform set_config('beehuman.vac', '', true);
  if cardinality(v_ret) > 0 then
    perform public.vac__evento(s.tenant_id, s.id, s.relacion_laboral_id, s.personal_id, 'v_retirada', jsonb_build_object('fechas', to_jsonb(v_ret)));
  end if;
  if cardinality(v_pend) > 0 then
    perform public.vac__evento(s.tenant_id, s.id, s.relacion_laboral_id, s.personal_id, 'aviso_complemento',
      jsonb_build_object('fechas', to_jsonb(v_pend), 'motivo', 'cancelada con «V» en hoja enviada o procesada: retirar por complemento o devolución'));
  end if;
  return jsonb_build_object('v_retirada', to_jsonb(v_ret), 'aviso_complemento', to_jsonb(v_pend));
end $$;

-- ---------------------------------------------------------------------
-- 5. Flujo D2
-- ---------------------------------------------------------------------
create function public.vac_solicitar(p_relacion uuid, p_dias date[], p_nota text default null,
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

-- Autorizar: Administrador o Nómina (nunca Coordinador). Bloquea con conflicto (deja evento y no cambia nada más).
-- Asigna a cada día su periodo de origen, del más antiguo al más reciente; lo que no alcance es anticipo confirmado.
create function public.vac_autorizar(p_solicitud uuid, p_confirmar_anticipo boolean default false, p_motivo_anticipo text default null)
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

create function public.vac_rechazar(p_solicitud uuid, p_motivo text) returns void
language plpgsql security definer set search_path to '' as $$
declare s record;
begin
  if not public.tiene_rol('administrador', 'nomina') then
    raise exception 'BeeHuman: solo Administrador o Nómina rechazan vacaciones.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) = 0 then raise exception 'BeeHuman: el rechazo requiere motivo.'; end if;
  select * into s from public.vac_solicitudes where id = p_solicitud and tenant_id = public.current_tenant_id() for update;
  if s.id is null then raise exception 'BeeHuman: solicitud no encontrada.' using errcode = '42501'; end if;
  if s.estado <> 'solicitada' then raise exception 'BeeHuman: solo se rechaza una solicitud pendiente (está %).', s.estado; end if;
  update public.vac_solicitud_dias set activo = false where solicitud_id = s.id;
  update public.vac_solicitudes set estado = 'rechazada', rechazada_por = auth.uid(), rechazada_en = now(), motivo_rechazo = btrim(p_motivo)
   where id = s.id;
  perform public.vac__evento(s.tenant_id, s.id, s.relacion_laboral_id, s.personal_id, 'rechazar', jsonb_build_object('motivo', btrim(p_motivo)));
end $$;

-- Cancelar: Coordinador solo las que él solicitó y siguen «solicitada»; Administrador y Nómina cualquiera
-- (autorizada: con motivo; restituye todos los días, libera su periodo y retira la «V» donde se pueda).
create function public.vac_cancelar(p_solicitud uuid, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s record; v_admin boolean := public.tiene_rol('administrador', 'nomina'); v_prev text; v_r jsonb := '{}';
begin
  select * into s from public.vac_solicitudes where id = p_solicitud and tenant_id = public.current_tenant_id() for update;
  if s.id is null or not public.vac__ver_persona(s.personal_id) then
    raise exception 'BeeHuman: sin permiso para cancelar esta solicitud.' using errcode = '42501';
  end if;
  if not v_admin then
    if not public.tiene_rol('coordinador') or s.solicitada_por is distinct from auth.uid() or s.estado <> 'solicitada' then
      raise exception 'BeeHuman: solo puedes retirar las solicitudes que tú hiciste y siguen pendientes.' using errcode = '42501';
    end if;
  end if;
  if s.estado not in ('solicitada', 'autorizada') then raise exception 'BeeHuman: la solicitud ya está %.', s.estado; end if;
  if s.estado = 'autorizada' and length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'BeeHuman: cancelar vacaciones autorizadas requiere motivo.';
  end if;
  v_prev := s.estado;
  update public.vac_solicitud_dias set activo = false where solicitud_id = s.id;
  update public.vac_solicitudes set estado = 'cancelada', cancelada_por = auth.uid(), cancelada_en = now(),
         motivo_cancelacion = nullif(btrim(coalesce(p_motivo, '')), '') where id = s.id;
  perform public.vac__evento(s.tenant_id, s.id, s.relacion_laboral_id, s.personal_id, 'cancelar',
    jsonb_build_object('estado_anterior', v_prev, 'motivo', nullif(btrim(coalesce(p_motivo, '')), ''), 'dias_restituidos',
                       case when v_prev = 'autorizada' then s.dias else 0 end));
  if v_prev = 'autorizada' then v_r := public.vac__retirar_v(s.id); end if;
  return jsonb_build_object('ok', true, 'estado_anterior', v_prev) || v_r;
end $$;

-- Saldo inicial (decisión 3): solo Administrador o Nómina; fecha de corte y motivo; corregir deja «antes → después».
create function public.vac_capturar_saldo_inicial(p_relacion uuid, p_fecha_corte date, p_dias integer, p_motivo text) returns void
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

-- Lista para la vista «Vacaciones», la ficha y «Mi equipo». Filtros opcionales: estado, empresa, persona.
create function public.vac_lista(p_estado text default null, p_empresa uuid default null, p_persona uuid default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_admin boolean := public.tiene_rol('administrador', 'nomina');
begin
  if not (v_admin or public.tiene_rol('coordinador')) then
    raise exception 'BeeHuman: sin permiso para ver vacaciones.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(x.j order by x.o1, x.o2 desc)
      from (select s.fecha_inicio as o1, s.solicitada_en as o2,
                   to_jsonb(s) - 'tenant_id' || jsonb_build_object(
                     'persona', p.nombre_completo, 'empleado_id', p.empleado_id, 'empresa', e.nombre,
                     'solicitada_por_email', (select email::text from auth.users where id = s.solicitada_por),
                     'autorizada_por_email', (select email::text from auth.users where id = s.autorizada_por),
                     'rechazada_por_email', (select email::text from auth.users where id = s.rechazada_por),
                     'cancelada_por_email', (select email::text from auth.users where id = s.cancelada_por),
                     'mia', s.solicitada_por = auth.uid(),
                     'fechas', (select jsonb_agg(d.fecha order by d.fecha) from public.vac_solicitud_dias d where d.solicitud_id = s.id),
                     'asignacion', (select jsonb_agg(jsonb_build_object('origen', g.origen, 'anio_servicio', g.anio_servicio, 'dias', g.n)
                                                     order by g.origen <> 'saldo_inicial', g.anio_servicio nulls last)
                                      from (select d.origen, d.anio_servicio, count(*) n from public.vac_solicitud_dias d
                                             where d.solicitud_id = s.id and d.origen is not null group by 1, 2) g),
                     'dias_hojas', case when s.estado in ('solicitada', 'autorizada', 'cancelada') then
                       (select jsonb_object_agg(h.situacion, h.fechas) from (
                          select z.situacion, jsonb_agg(z.fecha order by z.fecha) fechas from public.vac__dias_hojas(s.id) z
                           where z.situacion not in ('libre', 'con_v') group by z.situacion) h) end) as j
              from public.vac_solicitudes s
              join public.personal p on p.id = s.personal_id
              join public.empresas e on e.id = s.empresa_id
             where s.tenant_id = public.current_tenant_id()
               and (v_admin or public.en_alcance_persona(s.personal_id))
               and (p_estado is null or s.estado = p_estado)
               and (p_empresa is null or s.empresa_id = p_empresa)
               and (p_persona is null or s.personal_id = p_persona)
             order by s.fecha_inicio desc limit 500) x), '[]');
end $$;

-- ---------------------------------------------------------------------
-- 6. Incidencias (2 funciones cambian; originales en respaldo.b6_vacaciones_20261215)
-- ---------------------------------------------------------------------
-- 6a. «V» fija: fuera de las funciones de vacaciones nadie escribe origen «vacaciones», ni cambia o borra una «V»
--     que sigue respaldada por una solicitud autorizada. El resto de la validación queda igual que en B2.
create or replace function public.inc_validar_captura() returns trigger
language plpgsql security definer set search_path to '' as $$
declare h record; pe record; c record; v_rel uuid; v_vac boolean := coalesce(current_setting('beehuman.vac', true), '') = '1';
begin
  if tg_table_name = 'inc_celdas' and not v_vac then
    if tg_op = 'DELETE' then
      if old.origen = 'vacaciones' and public.vac__v_vigente(old.vac_solicitud_id, old.personal_id, old.fecha) then
        raise exception 'BeeHuman: esta «V» viene de vacaciones autorizadas; para quitarla, Nómina cancela la solicitud.';
      end if;
    elsif tg_op = 'INSERT' then
      if new.origen <> 'captura' or new.vac_solicitud_id is not null then
        raise exception 'BeeHuman: solo el módulo de vacaciones escribe una «V» de vacaciones.';
      end if;
    else
      if old.origen = 'vacaciones' and public.vac__v_vigente(old.vac_solicitud_id, old.personal_id, old.fecha) then
        if new.codigo is distinct from old.codigo or new.origen is distinct from old.origen
           or new.vac_solicitud_id is distinct from old.vac_solicitud_id or new.personal_id is distinct from old.personal_id
           or new.fecha is distinct from old.fecha then
          raise exception 'BeeHuman: esta «V» viene de vacaciones autorizadas; para quitarla, Nómina cancela la solicitud.';
        end if;
      elsif old.origen = 'vacaciones' then
        -- Solicitud ya cancelada: la celda vuelve a ser captura normal al cambiar su código.
        if new.codigo is distinct from old.codigo then new.origen := 'captura'; new.vac_solicitud_id := null; end if;
        if new.origen = 'vacaciones' and new.vac_solicitud_id is distinct from old.vac_solicitud_id then
          raise exception 'BeeHuman: solo el módulo de vacaciones escribe una «V» de vacaciones.';
        end if;
      elsif new.origen <> 'captura' or new.vac_solicitud_id is not null then
        raise exception 'BeeHuman: solo el módulo de vacaciones escribe una «V» de vacaciones.';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then
    if not public.inc_hoja_editable(old.hoja_id) then
      raise exception 'BeeHuman: la hoja ya fue enviada; corrige con devolución o complemento.';
    end if;
    return old;
  end if;
  select * into h from public.inc_hojas where id = new.hoja_id;
  if h.estado not in ('borrador','devuelta') then
    raise exception 'BeeHuman: la hoja ya fue enviada; corrige con devolución o complemento.';
  end if;
  select * into pe from public.inc_periodos where id = h.periodo_id;
  new.tenant_id := h.tenant_id; new.hoja_raiz_id := h.hoja_raiz_id;
  new.periodo_id := h.periodo_id; new.es_normal := (h.tipo = 'normal');
  if new.fecha < pe.inicio or new.fecha > pe.fin then
    raise exception 'BeeHuman: la fecha % está fuera del periodo.', new.fecha;
  end if;
  v_rel := public.inc_relacion_en(new.personal_id, pe.empresa_id, new.fecha);
  if v_rel is null then
    raise exception 'BeeHuman: la persona no tiene relación laboral vigente con la empresa del periodo el %.', new.fecha;
  end if;
  new.relacion_laboral_id := v_rel;
  if public.inc_coordinador_en(new.personal_id, new.fecha) is distinct from h.coordinador_id then
    raise exception 'BeeHuman: la persona no estaba asignada a este coordinador el %.', new.fecha;
  end if;
  if tg_table_name = 'inc_cantidades' then
    select * into c from public.inc_conceptos where id = new.concepto_id;
    if c.empresa_id is distinct from pe.empresa_id or not c.activo then
      raise exception 'BeeHuman: el concepto no está activo para esta empresa.';
    end if;
    if c.tipo = 'descuento' and length(trim(coalesce(new.motivo,''))) = 0 then
      raise exception 'BeeHuman: el descuento operativo requiere motivo.';
    end if;
    if new.tipo_linea = 'ajuste' and h.tipo <> 'complemento' then
      raise exception 'BeeHuman: los ajustes solo van en un complemento.';
    end if;
    if coalesce(new.conformidad_declarada, false) and (tg_op = 'INSERT' or not coalesce(old.conformidad_declarada, false)) then
      new.conformidad_por := auth.uid(); new.conformidad_en := now();
    end if;
  end if;
  return new;
end $$;

-- Precarga: «V» de vacaciones autorizadas del equipo al abrir la hoja (normal: días sin celda en el periodo;
-- complemento: días sin celda en la hoja original y sus complementos — la regla «no repite un día» se respeta).
create function public.vac__precargar(p_hoja uuid) returns integer
language plpgsql security definer set search_path to '' as $$
declare h record; pe record; v_j jsonb; r jsonb; v_n integer := 0;
begin
  select * into h from public.inc_hojas where id = p_hoja;
  select * into pe from public.inc_periodos where id = h.periodo_id;
  perform set_config('beehuman.vac', '1', true);
  with cand as (
    select d.solicitud_id, d.personal_id, d.fecha
      from public.vac_solicitud_dias d join public.vac_solicitudes s on s.id = d.solicitud_id
     where d.activo and s.estado = 'autorizada' and s.tenant_id = pe.tenant_id and s.empresa_id = pe.empresa_id
       and d.fecha between pe.inicio and pe.fin
       and public.inc_coordinador_en(d.personal_id, d.fecha) = h.coordinador_id
       and public.inc_relacion_en(d.personal_id, pe.empresa_id, d.fecha) is not null
       and not exists (select 1 from public.inc_celdas c where c.personal_id = d.personal_id and c.fecha = d.fecha
                          and ((h.tipo = 'normal' and c.periodo_id = pe.id and c.es_normal)
                               or c.hoja_raiz_id = h.hoja_raiz_id))
  ), ins as (
    insert into public.inc_celdas (hoja_id, personal_id, fecha, codigo, origen, vac_solicitud_id)
    select p_hoja, personal_id, fecha, 'V', 'vacaciones', solicitud_id from cand
    returning vac_solicitud_id, fecha
  )
  select jsonb_agg(jsonb_build_object('s', g.sid, 'f', g.f, 'n', g.n)) into v_j
    from (select vac_solicitud_id sid, jsonb_agg(fecha order by fecha) f, count(*) n from ins group by 1) g;
  perform set_config('beehuman.vac', '', true);
  for r in select * from jsonb_array_elements(coalesce(v_j, '[]')) loop
    perform public.vac__evento(s.tenant_id, s.id, s.relacion_laboral_id, s.personal_id, 'v_precargada',
                               jsonb_build_object('fechas', r->'f', 'hoja_id', p_hoja, 'tipo_hoja', h.tipo))
       from public.vac_solicitudes s where s.id = (r->>'s')::uuid;
    v_n := v_n + (r->>'n')::integer;
  end loop;
  return v_n;
end $$;

create or replace function public.inc_abrir_hoja(p_periodo uuid, p_complemento_de uuid default null::uuid)
returns uuid language plpgsql security definer set search_path to '' as $$
declare v_id uuid; v_coord uuid := public.current_personal_id(); pe record; raiz record;
begin
  if not public.tiene_rol('coordinador') or v_coord is null then raise exception 'BeeHuman: solo un coordinador abre su hoja.'; end if;
  select * into pe from public.inc_periodos where id = p_periodo and tenant_id = public.current_tenant_id();
  if pe.id is null then raise exception 'BeeHuman: periodo no encontrado.'; end if;
  if p_complemento_de is null then
    if pe.procesado_en is not null then raise exception 'BeeHuman: el periodo ya fue procesado; usa un complemento.'; end if;
    select id into v_id from public.inc_hojas where periodo_id = p_periodo and coordinador_id = v_coord and tipo = 'normal';
    if v_id is not null then return v_id; end if;
    -- D2: sin personal asignado en el periodo no hay hoja que abrir.
    if not public.inc_coordinador_tiene_personal(v_coord, p_periodo) then
      raise exception 'BeeHuman: no tienes personas asignadas en % durante este periodo; no hay hoja que abrir.',
        coalesce((select e.nombre from public.empresas e where e.id = pe.empresa_id), 'esta empresa');
    end if;
    v_id := gen_random_uuid();
    insert into public.inc_hojas (id, tenant_id, periodo_id, coordinador_id, tipo, hoja_raiz_id, creado_por)
    values (v_id, pe.tenant_id, p_periodo, v_coord, 'normal', v_id, auth.uid());
  else
    select * into raiz from public.inc_hojas where id = p_complemento_de and tipo = 'normal' and coordinador_id = v_coord and periodo_id = p_periodo;
    if raiz.id is null then raise exception 'BeeHuman: la hoja original no es tuya.'; end if;
    if raiz.estado not in ('enviada','procesada') then raise exception 'BeeHuman: la hoja original sigue abierta; corrígela directamente.'; end if;
    insert into public.inc_hojas (tenant_id, periodo_id, coordinador_id, tipo, hoja_raiz_id, posterior_procesamiento, creado_por)
    values (pe.tenant_id, p_periodo, v_coord, 'complemento', raiz.id, pe.procesado_en is not null, auth.uid())
    returning id into v_id;
  end if;
  -- B6: precarga de la «V» de vacaciones autorizadas (hoja nueva o complemento nuevo).
  perform public.vac__precargar(v_id);
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 7. Permisos de funciones (declarados explícitamente)
-- ---------------------------------------------------------------------
do $perm$
declare f text;
begin
  -- Todas las funciones nuevas: nadie por omisión.
  foreach f in array array[
    'public.vac__ver_persona(uuid)', 'public.vac__proteger()', 'public.vac__solo_insercion()', 'public.vac_dias_lft(integer)',
    'public.vac__anios(date,date)', 'public.vac__evento(uuid,uuid,uuid,uuid,text,jsonb)',
    'public.vac_derechos(uuid)', 'public.vac__saldo(uuid,uuid)', 'public.vac_saldo(uuid)', 'public.vac_saldo_persona(uuid)',
    'public.vac_proponer_dias(uuid,date,date)', 'public.vac__dias_hojas(uuid)', 'public.vac_conflictos(uuid)',
    'public.vac__v_vigente(uuid,uuid,date)', 'public.vac__escribir_v(uuid)', 'public.vac__retirar_v(uuid)',
    'public.vac_solicitar(uuid,date[],text,boolean,text)', 'public.vac_autorizar(uuid,boolean,text)',
    'public.vac_rechazar(uuid,text)', 'public.vac_cancelar(uuid,text)', 'public.vac_capturar_saldo_inicial(uuid,date,integer,text)',
    'public.vac_lista(text,uuid,uuid)', 'public.vac__precargar(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  -- API de la app (validan rol, tenant y vínculo activo) y la función que usa RLS.
  foreach f in array array[
    'public.vac__ver_persona(uuid)', 'public.vac_dias_lft(integer)', 'public.vac_derechos(uuid)', 'public.vac_saldo(uuid)',
    'public.vac_saldo_persona(uuid)', 'public.vac_proponer_dias(uuid,date,date)', 'public.vac_conflictos(uuid)',
    'public.vac_solicitar(uuid,date[],text,boolean,text)', 'public.vac_autorizar(uuid,boolean,text)', 'public.vac_rechazar(uuid,text)',
    'public.vac_cancelar(uuid,text)', 'public.vac_capturar_saldo_inicial(uuid,date,integer,text)', 'public.vac_lista(text,uuid,uuid)'] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $perm$;

comment on table public.vac_solicitudes is 'BeeHuman B6: solicitudes de vacaciones (D2: solicitada → autorizada | rechazada | cancelada). Solo por RPC.';
comment on table public.vac_solicitud_dias is 'BeeHuman B6: días exactos de cada solicitud con su periodo de origen (asignado al autorizar).';
comment on table public.vac_saldos_iniciales is 'BeeHuman B6: saldo inicial por relación laboral (días pendientes a la fecha de corte).';
comment on table public.vac_eventos is 'BeeHuman B6: historial de vacaciones (solo inserción).';
comment on function public.vac_dias_lft(integer) is 'BeeHuman B6: días de vacaciones por año de servicio cumplido (LFT art. 76, DOF 27-dic-2022).';

-- ---------------------------------------------------------------------
-- 8. Verificación interna (regla D14): cualquier permiso distinto al declarado detiene la migración
-- ---------------------------------------------------------------------
do $verif$
declare r record; m text := ''; v_api text[] := array['vac__ver_persona', 'vac_dias_lft', 'vac_derechos', 'vac_saldo', 'vac_saldo_persona',
  'vac_proponer_dias', 'vac_conflictos', 'vac_solicitar', 'vac_autorizar', 'vac_rechazar', 'vac_cancelar',
  'vac_capturar_saldo_inicial', 'vac_lista'];
begin
  for r in select c.oid, c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'vac\_%' loop
    if not (select relrowsecurity from pg_class where oid = r.oid) then m := m || r.relname || ' sin RLS; '; end if;
    if has_table_privilege('anon', r.oid, 'select,insert,update,delete,truncate,references,trigger') then m := m || r.relname || ' anon; '; end if;
    if has_table_privilege('service_role', r.oid, 'select,insert,update,delete,truncate,references,trigger') then m := m || r.relname || ' service_role; '; end if;
    if has_table_privilege('authenticated', r.oid, 'insert,update,delete,truncate,references,trigger') then m := m || r.relname || ' authenticated escribe; '; end if;
    if not has_table_privilege('authenticated', r.oid, 'select') then m := m || r.relname || ' authenticated sin lectura; '; end if;
    if exists (select 1 from aclexplode((select relacl from pg_class where oid = r.oid)) a where a.grantee = 0) then m := m || r.relname || ' PUBLIC; '; end if;
  end loop;
  if (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'vac\_%') <> 4 then
    m := m || 'se esperaban 4 tablas vac_*; ';
  end if;
  for r in select p.oid, p.proname, p.oid::regprocedure::text as firma from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'vac%' loop
    if has_function_privilege('anon', r.oid, 'execute') then m := m || r.firma || ' anon; '; end if;
    if has_function_privilege('service_role', r.oid, 'execute') then m := m || r.firma || ' service_role; '; end if;
    if exists (select 1 from aclexplode(coalesce((select proacl from pg_proc where oid = r.oid), acldefault('f', (select proowner from pg_proc where oid = r.oid)))) a
                where a.grantee = 0) then m := m || r.firma || ' PUBLIC; '; end if;
    if (r.proname = any (v_api)) <> has_function_privilege('authenticated', r.oid, 'execute') then
      m := m || r.firma || ' authenticated distinto a lo declarado; ';
    end if;
  end loop;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'vac%') <> 23 then
    m := m || 'se esperaban 23 funciones vac*; ';
  end if;
  if has_sequence_privilege('anon', 'public.vac_eventos_id_seq', 'usage,select,update')
     or has_sequence_privilege('authenticated', 'public.vac_eventos_id_seq', 'usage,select,update') then
    m := m || 'secuencia vac_eventos_id_seq expuesta; ';
  end if;
  -- Las funciones de Incidencias que cambian conservan sus permisos originales.
  if has_function_privilege('anon', 'public.inc_abrir_hoja(uuid,uuid)', 'execute') then m := m || 'inc_abrir_hoja anon; '; end if;
  if m <> '' then raise exception 'DETENIDO: permisos distintos a los declarados: %', m; end if;
end $verif$;

commit;
