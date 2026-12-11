-- =====================================================================
-- Reversión de B4 · doc_pendientes (20261212000000)
-- Quita únicamente la función de lectura doc_pendientes. No hay datos que respaldar: B4 no crea tablas
-- ni guarda información. No toca B3 (tablas, funciones, Storage) ni ninguna otra pieza.
-- Una sola transacción; se detiene sin cambiar nada si la función no existe.
-- =====================================================================
begin;

do $guarda$
begin
  if to_regprocedure('public.doc_pendientes(uuid)') is null then
    raise exception 'DETENIDO: doc_pendientes no existe (B4 no está aplicada). No se revirtió nada.';
  end if;
end $guarda$;

drop function public.doc_pendientes(uuid);

do $verifica$
begin
  if to_regprocedure('public.doc_pendientes(uuid)') is not null then
    raise exception 'La reversión no quitó doc_pendientes.';
  end if;
  if to_regprocedure('public.doc__estado(uuid)') is null or to_regprocedure('public.doc_expediente(uuid)') is null then
    raise exception 'La reversión afectó a B3: falta doc__estado o doc_expediente.';
  end if;
end $verifica$;

commit;
