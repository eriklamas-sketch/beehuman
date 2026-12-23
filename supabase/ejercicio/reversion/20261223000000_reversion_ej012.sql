-- BeeHuman · Ejercicio · Reversión de EJ-012 (SOLO beehuman-pruebas).
-- Respalda en el esquema «respaldo» lo capturado y quita tablas y funciones. No toca otras tablas.
create schema if not exists respaldo;
do $$ declare s text := to_char(now(), 'YYYYMMDDHH24MISS'); begin
  if to_regclass('public.estructura_nodos') is null then raise notice 'EJ-012 no está aplicada'; return; end if;
  execute format('create table respaldo.ej012_niveles_%s as table public.estructura_niveles', s);
  execute format('create table respaldo.ej012_nodos_%s as table public.estructura_nodos', s);
  execute format('create table respaldo.ej012_historial_%s as table public.estructura_nodos_historial', s);
  execute format('create table respaldo.ej012_responsables_%s as table public.estructura_responsables', s);
  execute format('create table respaldo.ej012_asignaciones_%s as table public.personal_asignaciones', s);
end $$;
drop table if exists public.personal_asignaciones, public.estructura_responsables, public.estructura_nodos_historial, public.estructura_nodos, public.estructura_niveles;
drop function if exists public.estructura__validar_nodo(), public.estructura__historial(), public.estructura__validar_referencias();
