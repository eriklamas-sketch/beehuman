-- =====================================================================
-- BeeHuman · B5 · Alineación de permisos del repositorio con lo instalado en beehuman-pruebas
-- (diagnóstico del 12-dic-2026: claude/B5-diagnostico-esquema-repositorio-vs-pruebas-12dic.md)
--
-- Por qué: varias migraciones dependían de los privilegios POR OMISIÓN del entorno. En beehuman-pruebas `postgres`
-- crea tablas dando a `authenticated` solo SELECT/INSERT/UPDATE y funciones solo a postgres/service_role; un Supabase
-- con privilegios estándar da TODO a anon/authenticated. Con esta migración el resultado ya no depende del entorno.
--
-- Solo QUITA permisos (y hace explícito uno que hoy llega por PUBLIC). No toca políticas RLS, dueños, cuerpos de
-- funciones ni estructura de tablas. Idempotente: en beehuman-pruebas la parte 1 no cambia nada (esos permisos ya no
-- existen allí); la parte 2 sí cambia pruebas (quita EXECUTE a PUBLIC/anon).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tablas de incidencias: permisos sobrantes de `authenticated`
--    REFERENCES (x): permitiría crear llaves foráneas que apunten a estas tablas. authenticated no crea tablas
--                    (sin CREATE en ningún esquema), así que hoy no se usa; se retira por mínimo privilegio.
--    TRIGGER (t):    permitiría crear disparadores sobre la tabla si además fuera dueño; no se usa; se retira.
--    DELETE (d) en inc_conceptos e inc_parametros: la app no borra conceptos ni parámetros (se desactivan);
--                    en beehuman-pruebas authenticated nunca lo tuvo y las pantallas funcionan. Se retira.
--    Efecto: ninguno en la app; authenticated conserva exactamente lo que tiene en beehuman-pruebas.
-- ---------------------------------------------------------------------
revoke references, trigger on
  public.inc_asignaciones, public.inc_cantidades, public.inc_celdas, public.inc_conceptos, public.inc_eventos,
  public.inc_hojas, public.inc_importes, public.inc_observaciones, public.inc_parametros, public.inc_periodos,
  public.inc_sueldos_manuales, public.inc_tarifas_area, public.inc_versiones
  from authenticated;
revoke delete on public.inc_conceptos, public.inc_parametros from authenticated;

-- ---------------------------------------------------------------------
-- 2. Endurecimiento: EXECUTE ya no para PUBLIC (que incluye anon); explícito para authenticated.
--    admin_usuarios_listar  SECURITY DEFINER · la app la llama en Usuarios (con sesión); dentro exige Administrador.
--    usuarios_responsables  SECURITY DEFINER · la app la llama en Incidencias › Configuración (con sesión); dentro
--                           filtra por tenant y exige Administrador o Nómina.
--    hoy_mx, fecha_mx       usadas en valores por omisión (inc_parametros, personal, personal_registros_pago:
--                           anon no puede insertar en ellas) y dentro de funciones; personal_cambiar_organizacion
--                           (invocador) la ejecuta como authenticated.
--    es_nss_imss_valido     la usa idse_validar (SECURITY DEFINER, corre como el dueño).
--    inc_validar_responsables  función de disparador: PostgreSQL no revisa EXECUTE al dispararse; el GRANT a
--                           authenticated es inocuo (una función de disparador no puede llamarse directamente).
--    service_role y postgres conservan su EXECUTE explícito.
-- ---------------------------------------------------------------------
revoke execute on function
  public.admin_usuarios_listar(), public.usuarios_responsables(), public.inc_validar_responsables(),
  public.es_nss_imss_valido(text), public.hoy_mx(), public.fecha_mx(timestamp with time zone)
  from public, anon;
grant execute on function
  public.admin_usuarios_listar(), public.usuarios_responsables(), public.inc_validar_responsables(),
  public.es_nss_imss_valido(text), public.hoy_mx(), public.fecha_mx(timestamp with time zone)
  to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Comprobación: si algo quedó distinto, la migración falla y no se aplica nada.
-- ---------------------------------------------------------------------
do $$
declare v text;
begin
  select string_agg(c.relname || ':' || p, ', ') into v
    from pg_class c cross join unnest(array['REFERENCES', 'TRIGGER']) p
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'inc\_%'
     and has_table_privilege('authenticated', c.oid, p)
     and c.relname in ('inc_asignaciones','inc_cantidades','inc_celdas','inc_conceptos','inc_eventos','inc_hojas','inc_importes',
                       'inc_observaciones','inc_parametros','inc_periodos','inc_sueldos_manuales','inc_tarifas_area','inc_versiones');
  if v is not null then raise exception 'B5 alineación: authenticated conserva %', v; end if;
  if has_table_privilege('authenticated', 'public.inc_conceptos', 'DELETE') or has_table_privilege('authenticated', 'public.inc_parametros', 'DELETE') then
    raise exception 'B5 alineación: authenticated conserva DELETE en inc_conceptos/inc_parametros';
  end if;
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('admin_usuarios_listar','usuarios_responsables','inc_validar_responsables','es_nss_imss_valido','hoy_mx','fecha_mx')
     and (has_function_privilege('anon', p.oid, 'EXECUTE') or not has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  if v is not null then raise exception 'B5 alineación: EXECUTE incorrecto en %', v; end if;
end $$;
