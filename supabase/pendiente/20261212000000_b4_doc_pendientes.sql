-- =====================================================================
-- B4 · Pendientes y vencimientos de documentos (doc_pendientes)
-- Alcance: claude/B4-pendientes-vencimientos-alcance-11dic.md (aprobado por Erik, 11-dic-2026).
-- Solo agrega UNA función de lectura. Sin tablas, sin políticas, sin cambios a B3.
-- Reutiliza las reglas de B3: doc__estado (estado de cada documento) y la regla efectiva por empresa
-- (misma lógica que doc__regla, escrita en línea para no llamarla miles de veces).
--
-- Reglas (sección 5 del alcance):
--   R1  Población: personas Activo y Suspendido del cliente (sin estatus = Activo, como en la app; las Bajas no cuentan).
--   R2  Tipos activos; los de baja (de_baja) no se exigen a personas vigentes.
--   R3  Regla efectiva por empresa; «no aplica» excluye el tipo. Tipos por persona → empresa actual;
--       tipos por relación → empresa de la relación laboral vigente.
--   R4  Falta: obligatorio sin documento entregado (sin documento, sin archivo o subida incompleta).
--   R5  Con alerta: archivo vigente no disponible o alterado (pendiente, no cumplido).
--   R6  Vencido: vence antes de hoy_mx(). Por vencer: hoy o dentro de dias_aviso. Aplica a obligatorios y opcionales.
--   R7  Varios documentos del mismo tipo: cuenta el MEJOR estado (cumplido si alguno está vigente). Anulados no cuentan.
--   R8  % de cumplimiento = obligatorios cumplidos (entregado o por vencer) ÷ obligatorios exigibles.
--   R10 Persona vigente sin relación laboral vigente: «sin relación» informativo; sus tipos por relación no cuentan.
--   R11 La firma pendiente no es pendiente de B4.
-- Seguridad: solo Administrador y Nómina (tiene_rol); solo el cliente del usuario (current_tenant_id).
-- Devuelve UN jsonb (no depende del límite de 1,000 filas de la API):
--   { hoy, empresa_id, tipos:[{id,clave,nombre,categoria}],
--     empresas:[{id,nombre,personas,exigibles,cumplidos,porcentaje,personas_pendientes,faltan,vencidos,por_vencer,alertas,sin_relacion}],
--     personas:[{id,nombre,empleado_id,numero_interno,empresa_id,proyecto_id,estatus,sin_relacion,
--                pendientes:[{tipo_id,regla,estado,fecha_vencimiento,dias,documento_id}]}] }   ← solo personas con algo pendiente
-- =====================================================================
begin;

do $guarda$
begin
  if to_regprocedure('public.doc__estado(uuid)') is null or to_regclass('public.doc_tipos_empresa') is null then
    raise exception 'DETENIDO: B3 (20261203000000) no está aplicada. No se cambió nada.';
  end if;
  if to_regprocedure('public.doc_pendientes(uuid)') is not null then
    raise exception 'DETENIDO: doc_pendientes ya existe. No se cambió nada.';
  end if;
end $guarda$;

create function public.doc_pendientes(p_empresa uuid default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  v_tenant uuid := public.current_tenant_id();
  v_hoy date := public.hoy_mx();
  v jsonb;
begin
  if not public.tiene_rol('administrador', 'nomina') then
    raise exception 'BeeHuman: sin permiso para los expedientes.' using errcode = '42501';
  end if;
  if p_empresa is not null and not exists (select 1 from public.empresas e where e.id = p_empresa and e.tenant_id = v_tenant) then
    raise exception 'BeeHuman: empresa no encontrada.' using errcode = '42501';
  end if;

  with pers as (                                   -- R1
    select p.id, p.empresa_id, p.proyecto_id, p.estatus, p.nombre_completo, p.empleado_id, p.numero_interno_trabajador
      from public.personal p
     where p.tenant_id = v_tenant and coalesce(p.estatus, 'Activo') in ('Activo', 'Suspendido')   -- sin estatus = Activo (igual que la app)
       and (p_empresa is null or p.empresa_id = p_empresa)
  ),
  rel as (                                         -- relación vigente: la de su empresa actual; si no, la más reciente
    select distinct on (r.personal_id) r.personal_id, r.id, r.empresa_id
      from public.relaciones_laborales r join pers on pers.id = r.personal_id
     where r.tenant_id = v_tenant and r.estado = 'vigente'
     order by r.personal_id, (r.empresa_id = pers.empresa_id) desc, r.fecha_ingreso desc nulls last, r.id
  ),
  tip as (                                         -- R2
    select t.* from public.doc_tipos t where t.tenant_id = v_tenant and t.activo and not t.de_baja
  ),
  par as (                                         -- persona × tipo con su contexto (R3, R10)
    select pers.id as personal_id, pers.empresa_id as empresa_persona, t.id as tipo_id, t.obligatorio, t.ambito,
           case when t.ambito = 'relacion' then rel.empresa_id else pers.empresa_id end as empresa_ctx,
           case when t.ambito = 'relacion' then rel.id end as relacion_id,
           (t.ambito = 'relacion' and rel.id is null) as sin_relacion
      from pers cross join tip t left join rel on rel.personal_id = pers.id
  ),
  par_regla as (
    select par.*, coalesce(te.regla, case when par.obligatorio then 'obligatorio' else 'opcional' end) as regla
      from par left join public.doc_tipos_empresa te
        on te.tenant_id = v_tenant and te.tipo_id = par.tipo_id and te.empresa_id = par.empresa_ctx
     where not par.sin_relacion
  ),
  mejor as (                                       -- R7: el mejor estado del tipo (un solo recorrido, sin cruzar CTEs)
    select distinct on (pr.personal_id, pr.tipo_id)
           pr.personal_id, pr.empresa_persona, pr.tipo_id, pr.regla, d.id as documento_id, d.fecha_vencimiento,
           case when d.id is not null then public.doc__estado(d.id) end as estado_doc
      from par_regla pr
      left join public.documentos d
        on d.tenant_id = v_tenant and d.personal_id = pr.personal_id and d.tipo_id = pr.tipo_id and d.estado = 'activo'
       and ((pr.ambito = 'persona' and d.relacion_laboral_id is null) or (pr.ambito = 'relacion' and d.relacion_laboral_id = pr.relacion_id))
     where pr.regla <> 'no_aplica'
     order by pr.personal_id, pr.tipo_id,
              array_position(array['entregado', 'por_vencer', 'vencido', 'modificado', 'no_disponible', 'subida_incompleta', 'falta'],
                             case when d.id is not null then public.doc__estado(d.id) end) nulls last,
              d.fecha_vencimiento desc nulls first, d.id
  ),
  eval as (                                        -- estado de cada par exigible
    select m.personal_id, m.empresa_persona, m.tipo_id, m.regla, m.fecha_vencimiento,
           m.documento_id,
           case
             when m.estado_doc = 'entregado' then 'cumplido'
             when m.estado_doc = 'por_vencer' then 'por_vencer'                               -- R6 (cumplido y pendiente)
             when m.estado_doc = 'vencido' then 'vencido'                                     -- R6
             when m.estado_doc in ('modificado', 'no_disponible') then 'alerta'               -- R5
             when m.regla = 'obligatorio' then 'falta'                                        -- R4 (sin doc, sin archivo, incompleta)
             else 'sin_cargar' end as estado
      from mejor m
  ),
  pend as (
    select * from eval where estado in ('falta', 'vencido', 'por_vencer', 'alerta')
  ),
  sinrel as (
    select distinct par.personal_id, par.empresa_persona from par where par.sin_relacion
  ),
  pend_persona as (                                -- pendientes agrupados por persona (una pasada)
    select e.personal_id, jsonb_agg(jsonb_build_object(
             'tipo_id', e.tipo_id, 'regla', e.regla, 'estado', e.estado, 'fecha_vencimiento', e.fecha_vencimiento,
             'dias', case when e.fecha_vencimiento is not null then e.fecha_vencimiento - v_hoy end,
             'documento_id', e.documento_id)) as pendientes
      from pend e group by e.personal_id
  ),
  emp as (                                         -- R8, por empresa actual de la persona (una pasada por conjunto)
    select b.empresa_id, b.personas,
           coalesce(a.exigibles, 0) as exigibles, coalesce(a.cumplidos, 0) as cumplidos,
           coalesce(a.personas_pendientes, 0) as personas_pendientes, coalesce(a.faltan, 0) as faltan,
           coalesce(a.vencidos, 0) as vencidos, coalesce(a.por_vencer, 0) as por_vencer, coalesce(a.alertas, 0) as alertas,
           coalesce(s.sin_relacion, 0) as sin_relacion
      from (select pers.empresa_id, count(*) as personas from pers group by pers.empresa_id) b
      left join (select e.empresa_persona,
                        count(*) filter (where e.regla = 'obligatorio') as exigibles,
                        count(*) filter (where e.regla = 'obligatorio' and e.estado in ('cumplido', 'por_vencer')) as cumplidos,
                        count(distinct e.personal_id) filter (where e.estado in ('falta', 'vencido', 'por_vencer', 'alerta')) as personas_pendientes,
                        count(*) filter (where e.estado = 'falta') as faltan,
                        count(*) filter (where e.estado = 'vencido') as vencidos,
                        count(*) filter (where e.estado = 'por_vencer') as por_vencer,
                        count(*) filter (where e.estado = 'alerta') as alertas
                   from eval e group by e.empresa_persona) a on a.empresa_persona is not distinct from b.empresa_id
      left join (select s.empresa_persona, count(*) as sin_relacion from sinrel s group by s.empresa_persona) s
             on s.empresa_persona is not distinct from b.empresa_id
  )
  select jsonb_build_object(
    'hoy', v_hoy,
    'empresa_id', p_empresa,
    'tipos', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'clave', t.clave, 'nombre', t.nombre, 'categoria', t.categoria,
                                                           'ambito', t.ambito, 'dias_aviso', t.dias_aviso) order by t.orden, t.nombre)
                         from tip t), '[]'),
    'empresas', coalesce((select jsonb_agg(jsonb_build_object(
                             'id', emp.empresa_id, 'nombre', e.nombre, 'personas', emp.personas, 'exigibles', emp.exigibles,
                             'cumplidos', emp.cumplidos,
                             'porcentaje', case when emp.exigibles > 0 then round(100.0 * emp.cumplidos / emp.exigibles, 1) end,
                             'personas_pendientes', emp.personas_pendientes, 'faltan', emp.faltan, 'vencidos', emp.vencidos,
                             'por_vencer', emp.por_vencer, 'alertas', emp.alertas, 'sin_relacion', emp.sin_relacion) order by e.nombre)
                           from emp left join public.empresas e on e.id = emp.empresa_id), '[]'),
    'personas', coalesce((select jsonb_agg(jsonb_build_object(
                               'id', pers.id, 'nombre', pers.nombre_completo, 'empleado_id', pers.empleado_id,
                               'numero_interno', pers.numero_interno_trabajador, 'empresa_id', pers.empresa_id,
                               'proyecto_id', pers.proyecto_id, 'estatus', pers.estatus,
                               'sin_relacion', (sr.personal_id is not null),
                               'pendientes', coalesce(pp.pendientes, '[]')) order by pers.nombre_completo)
                           from pers
                           left join pend_persona pp on pp.personal_id = pers.id
                           left join (select distinct personal_id from sinrel) sr on sr.personal_id = pers.id
                          where pp.personal_id is not null or sr.personal_id is not null), '[]')
  ) into v;
  return v;
end $$;

revoke execute on function public.doc_pendientes(uuid) from public, anon, service_role;
grant execute on function public.doc_pendientes(uuid) to authenticated;

commit;
