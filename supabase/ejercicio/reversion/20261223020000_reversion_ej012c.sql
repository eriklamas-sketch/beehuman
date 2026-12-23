-- Reversión de EJ-012c (SOLO beehuman-pruebas). Respalda antes de quitar. Después, volver a aplicar la función
-- estructura_importar de 20261223010000 (versión sin pendientes).
do $$ declare m text := to_char(now() at time zone 'America/Mexico_City','YYYYMMDD_HH24MI'); begin
  execute 'create schema if not exists respaldo';
  execute format('create table respaldo.%I as table public.estructura_pendientes', 'ej012c_pendientes_'||m);
end $$;
drop function if exists public.estructura_resolver_pendiente(uuid,text,uuid,boolean,boolean,text,date);
drop table if exists public.estructura_pendientes;
drop function if exists public.estructura__validar_pendiente();
