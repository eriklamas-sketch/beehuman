-- Reversión de EJ-012d (SOLO beehuman-pruebas). Respalda antes de quitar. Después, volver a aplicar estructura_importar
-- de 20261223020000 (versión sin reglas).
do $$ declare m text := to_char(now() at time zone 'America/Mexico_City','YYYYMMDD_HH24MI'); begin
  execute 'create schema if not exists respaldo';
  execute format('create table respaldo.%I as table public.importacion_reglas', 'ej012d_reglas_'||m);
  execute format('create table respaldo.%I as select id, empresa_pendiente from public.proyectos where empresa_pendiente is not null', 'ej012d_proy_'||m);
end $$;
drop table if exists public.importacion_reglas;
alter table public.proyectos drop column if exists empresa_pendiente;
