-- Reversión de EJ-012b (SOLO beehuman-pruebas). Respalda antes de quitar.
do $$ declare m text := to_char(now() at time zone 'America/Mexico_City','YYYYMMDD_HH24MI'); begin
  execute 'create schema if not exists respaldo';
  execute format('create table respaldo.%I as table public.estructura_alias', 'ej012b_alias_'||m);
  execute format('create table respaldo.%I as table public.estructura_importaciones', 'ej012b_importaciones_'||m);
  execute format('create table respaldo.%I as select id, clave, empresa_id, activo from public.proyectos', 'ej012b_proyectos_'||m);
  execute format('create table respaldo.%I as select id, tipo, localidad_id from public.estructura_nodos', 'ej012b_nodos_'||m);
  execute format('create table respaldo.%I as select id, localidad_id from public.personal_asignaciones', 'ej012b_asig_'||m);
  execute format('create table respaldo.%I as select id, clave from public.localidades', 'ej012b_localidades_'||m);
end $$;
drop function if exists public.estructura_importar(jsonb);
drop table if exists public.estructura_importaciones;
drop table if exists public.estructura_alias;
drop function if exists public.estructura__validar_alias();
drop trigger if exists trg_estructura_historial_ej012b on public.estructura_nodos;
drop function if exists public.estructura__historial_ej012b();
drop trigger if exists trg_estructura_validar_localidad on public.estructura_nodos;
drop trigger if exists trg_personal_asig_validar_localidad on public.personal_asignaciones;
drop function if exists public.estructura__validar_localidad();
alter table public.personal_asignaciones drop column if exists localidad_id;
alter table public.estructura_nodos drop column if exists localidad_id, drop column if exists tipo;
alter table public.localidades drop column if exists clave;
drop trigger if exists trg_proyectos_validar_ej012b on public.proyectos;
drop function if exists public.proyectos__validar_ej012b();
drop index if exists public.proyectos_clave_uq;
alter table public.proyectos drop column if exists activo, drop column if exists empresa_id, drop column if exists clave;
