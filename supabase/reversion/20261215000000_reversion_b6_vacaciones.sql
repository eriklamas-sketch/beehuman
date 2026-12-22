-- BeeHuman · Reversión de Cierre B6 · Vacaciones (20261215000000_b6_vacaciones).
-- Restaura inc_abrir_hoja e inc_validar_captura (versión anterior a B6, desde respaldo.b6_vacaciones_20261215),
-- quita las columnas origen y vac_solicitud_id de inc_celdas y borra tablas y funciones vac_*.
-- ADVERTENCIA: se pierden las solicitudes, saldos iniciales e historial de vacaciones. Las «V» ya escritas en
-- Incidencias se conservan como captura normal (código V), sin marca de origen. Antes de revertir en un entorno con
-- datos reales, exportar vac_* (respaldo) y obtener autorización.
begin;
do $$
begin
  if to_regclass('respaldo.b6_vacaciones_20261215') is null or to_regclass('public.vac_solicitudes') is null then
    raise exception 'DETENIDO: B6 (vacaciones) no está aplicada (falta respaldo.b6_vacaciones_20261215 o vac_solicitudes).';
  end if;
end $$;
do $$ declare o text; begin for o in select original from respaldo.b6_vacaciones_20261215 order by objeto loop execute o; end loop; end $$;
alter table public.inc_celdas drop constraint inc_celdas_origen_vac_codigo, drop constraint inc_celdas_origen_vac;
alter table public.inc_celdas drop column vac_solicitud_id, drop column origen;
drop table public.vac_eventos;
drop table public.vac_solicitud_dias;
drop table public.vac_saldos_iniciales;
drop table public.vac_solicitudes;
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'vac%' loop
    execute 'drop function ' || f;
  end loop;
end $$;
drop table respaldo.b6_vacaciones_20261215;
commit;
