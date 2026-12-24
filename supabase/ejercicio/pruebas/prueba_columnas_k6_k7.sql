-- BeeHuman · Correlación de columnas · K6/K7 en base de datos (cliente sintético; todo se revierte).
-- Resultado del 24-dic-2026 en beehuman-pruebas: 4/4. No requirió cambios de esquema (usa importacion_reglas de EJ-012d).
begin;
create temp table r(n text, ok boolean, det text) on commit drop;
grant all on r to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$ begin
  perform public.estructura_importar('{"formato":"canonico","filas":[],"reglas":[{"tipo":"columna","contexto":"estructura","origen":"ZZ GRUPO","destino":{"campo":"estructura"}},{"tipo":"columna","contexto":"estructura","origen":"ZZ NOTA","destino":{"campo":null}}]}'::jsonb);
  insert into public.importacion_reglas (tipo, contexto, origen, destino) values ('columna', 'personal', 'ZZ GRUPO', '{"campo":"puesto"}');
  insert into r values ('a', (select count(*) = 2 from public.importacion_reglas where origen = 'ZZ GRUPO' and activo) and (select destino->>'campo' = 'estructura' from public.importacion_reglas where origen = 'ZZ GRUPO' and contexto = 'estructura' and activo) and (select destino->>'campo' = 'puesto' from public.importacion_reglas where origen = 'ZZ GRUPO' and contexto = 'personal' and activo), 'mismo encabezado, dos importadores');
  insert into r values ('b', (select destino ? 'campo' and destino->'campo' = 'null'::jsonb from public.importacion_reglas where origen = 'ZZ NOTA' and activo), '«No usar» se guarda como campo null');
  perform public.estructura_importar('{"formato":"canonico","filas":[],"reglas":[{"tipo":"columna","contexto":"estructura","origen":"ZZ GRUPO","destino":{"campo":"proyecto"}}]}'::jsonb);
  insert into r values ('c', (select count(*) = 1 from public.importacion_reglas where origen = 'ZZ GRUPO' and contexto = 'estructura' and activo and destino->>'campo' = 'proyecto') and (select count(*) = 1 from public.importacion_reglas where origen = 'ZZ GRUPO' and contexto = 'estructura' and not activo) and (select count(*) = 1 from public.importacion_reglas where origen = 'ZZ GRUPO' and contexto = 'personal' and activo), 'cambiar la correlación de estructura no toca la de personal; la anterior queda inactiva');
  perform set_config('request.jwt.claims', '{"sub":"5d5ea54f-5d2e-4cae-ad0c-6fa64e7cf138","role":"authenticated"}', true);
  insert into r values ('d', (select count(*) = 0 from public.importacion_reglas where origen like 'ZZ %'), 'otro cliente no ve ni usa estas correlaciones');
end $$;
select * from r order by n;
rollback;
