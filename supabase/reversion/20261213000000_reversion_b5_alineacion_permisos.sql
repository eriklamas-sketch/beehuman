-- BeeHuman · B5 · Reversión de 20261213000000_b5_alineacion_permisos.sql
--
-- ADVERTENCIA: NO es una reversión integral del esquema ni de todos los permisos.
--  · Solo revierte el endurecimiento de las 6 funciones (parte 2 de la migración).
--  · NO vuelve a conceder REFERENCES/TRIGGER en las 13 tablas inc_* ni DELETE en inc_conceptos/inc_parametros
--    (parte 1): en beehuman-pruebas esos permisos nunca existieron, así que allí la parte 1 no cambió nada.
--  · En un entorno con privilegios por omisión estándar de Supabase (donde sí existían), esta reversión deja
--    esos permisos retirados; si alguna vez hiciera falta devolverlos, sería un cambio aparte y explícito.
--  · Aplicada en beehuman-pruebas el 12-dic-2026 como 20261213024439 b5_alineacion_permisos.
--
-- Devuelve el estado de beehuman-pruebas ANTES de la alineación:
--  · Parte 1 (tablas inc_*): en pruebas esos permisos nunca existieron, así que NO se vuelven a conceder
--    (concederlos agregaría permisos que el entorno no tenía).
--  · Parte 2 (funciones): vuelve EXECUTE a PUBLIC y quita el GRANT explícito a authenticated (que sigue pudiendo
--    ejecutarlas por PUBLIC, como antes). service_role conserva su EXECUTE explícito, como antes.
grant execute on function
  public.admin_usuarios_listar(), public.usuarios_responsables(), public.inc_validar_responsables(),
  public.es_nss_imss_valido(text), public.hoy_mx(), public.fecha_mx(timestamp with time zone)
  to public;
revoke execute on function
  public.admin_usuarios_listar(), public.usuarios_responsables(), public.inc_validar_responsables(),
  public.es_nss_imss_valido(text), public.hoy_mx(), public.fecha_mx(timestamp with time zone)
  from authenticated;
