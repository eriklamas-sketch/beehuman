-- Reversión de 20261202000000_b2_fecha_efectiva_movimientos.
-- Restaura laboral_evento_por_ficha con su texto original (guardado en respaldo); elimina la función de cambio,
-- los disparadores de protección y las auxiliares. La bitácora NO se pierde: los movimientos con fecha efectiva o
-- motivo se copian a respaldo.movimientos_b2 antes de quitar las columnas (los movimientos en sí se quedan).
-- Los eventos de Historia laboral ya registrados conservan su fecha efectiva y su motivo.
begin;

do $guarda$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'movimientos' and column_name = 'fecha_efectiva') then
    raise exception 'DETENIDO: B2 no está aplicada. No se revirtió nada.';
  end if;
  if to_regclass('respaldo.b2_fecha_efectiva_20261202') is null
     or not exists (select 1 from respaldo.b2_fecha_efectiva_20261202 where objeto = 'public.laboral_evento_por_ficha()') then
    raise exception 'DETENIDO: falta el respaldo de laboral_evento_por_ficha. No se revirtió nada.';
  end if;
  if to_regclass('respaldo.movimientos_b2') is not null then
    raise exception 'DETENIDO: ya existe respaldo.movimientos_b2 (¿reversión previa?). Revísalo antes.';
  end if;
end $guarda$;

-- 1. Historia laboral: texto original
do $evento$
declare def text;
begin
  select original into def from respaldo.b2_fecha_efectiva_20261202 where objeto = 'public.laboral_evento_por_ficha()';
  execute def;
end $evento$;

-- 2. Función, disparadores y auxiliares
drop function public.personal_cambiar_organizacion(uuid, jsonb, date, text);
drop trigger trg_movimientos_validar_origen on public.movimientos;
drop function public.movimientos_validar_origen();
drop trigger trg_personal_proteger_organizacion on public.personal;
drop function public.personal_proteger_organizacion();
drop function public.cambio_org_motivo();
drop function public.cambio_org_fecha();
drop function public.cambio_org_en_funcion();

-- 3. Bitácora: se conserva la fecha efectiva y el motivo en respaldo, luego se quitan las columnas
create table respaldo.movimientos_b2 as
  select id, tenant_id, personal_id, campo, fecha_efectiva, motivo
    from public.movimientos where fecha_efectiva is not null or motivo is not null;
drop index public.movimientos_persona_fecha_idx;
alter table public.movimientos drop constraint movimientos_motivo_check;
alter table public.movimientos drop column motivo, drop column fecha_efectiva;

do $fin$
begin
  raise notice 'B2 revertida: % movimiento(s) con fecha efectiva o motivo quedaron en respaldo.movimientos_b2.',
    (select count(*) from respaldo.movimientos_b2);
end $fin$;
commit;
