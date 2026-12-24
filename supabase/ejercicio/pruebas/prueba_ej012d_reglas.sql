-- BeeHuman · Ejercicio · EJ-012d · Pruebas de memoria por cliente y empresa «por completar» (todo se revierte).
-- Resultado del 24-dic-2026 en beehuman-pruebas: 12/12 (la 12 se verificó aparte: el disparador de cliente fuerza el cliente
-- propio aunque se envíe otro tenant_id; 0 filas en el otro cliente). Regresión el mismo día: EJ-012 13/13, EJ-012b 23/23, EJ-012c 15/15.
begin;
create temp table r(n int, prueba text, ok boolean, det text) on commit drop;
grant all on r to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare pa uuid; pb uuid; res jsonb; res2 jsonb; c int; plan jsonb; per1 uuid;
begin
  select id into per1 from public.personal where fecha_baja is null order by id limit 1;
  insert into public.proyectos (nombre) values ('ZZ 07. PINTURA') returning id into pa;
  plan := jsonb_build_object('archivo','a.xlsx','formato','tabla_dinamica','filas','[]'::jsonb,
    'proyectos', jsonb_build_array(jsonb_build_object('ref','P1','id',pa,'clave','Z07','accion','actualizar','empresa_pendiente','SAMA'),
                                   jsonb_build_object('ref','P2','nombre','ZZ 10. NUBA','clave','Z10','accion','crear','empresa_pendiente','NUBA')),
    'nodos', '[{"ref":"N1","proyecto_ref":"P1","nivel":1,"clave":"Z7.2","nombre":"PINTURA","accion":"crear"}]'::jsonb,
    'pendientes', '[{"nodo_ref":"N1","texto":"PERSONA 38","rol":"responsable","filas":[43]}]'::jsonb,
    'asignaciones', jsonb_build_array(jsonb_build_object('personal_id',per1,'nodo_ref','N1','tipo','adicional')),
    'reglas', '[{"tipo":"tercero","contexto":"Z7|Z7.2","origen":"PERSONA 38","destino":{"decision":"responsable"}},{"tipo":"par","contexto":"Z7|Z7.2","origen":"TEX|TEXCOCO","destino":{"mismo":true}},{"tipo":"columna","contexto":"","origen":"GRUPO OPERATIVO","destino":{"campo":"estructura"}}]'::jsonb);
  res := public.estructura_importar(plan);
  select id into pb from public.proyectos where nombre = 'ZZ 10. NUBA';
  insert into r values (1, 'empresa del archivo no registrada → proyecto sin empresa, con el texto «por completar»', (select empresa_id is null and empresa_pendiente = 'SAMA' and clave = 'Z07' from public.proyectos where id = pa) and (select empresa_id is null and empresa_pendiente = 'NUBA' from public.proyectos where id = pb), res::text);
  insert into r values (2, 'las reglas del cliente se guardan con la importación', (res->>'reglas')::int = 3 and (select count(*) = 3 from public.importacion_reglas where importacion_id = (res->>'importacion')::uuid and activo), null);
  res2 := public.estructura_importar(jsonb_set(jsonb_set(plan, '{nodos}', '[{"ref":"N1","id":"00000000-0000-0000-0000-000000000000","accion":"referencia"}]'::jsonb), '{nodos,0,id}', to_jsonb((select id from public.estructura_nodos where clave = 'Z7.2')::text)) - 'proyectos' || jsonb_build_object('proyectos','[]'::jsonb));
  insert into r values (3, 'reimportar no duplica pendientes, asignaciones ni reglas',
    (select count(*) = 1 from public.estructura_pendientes where texto = 'PERSONA 38') and (select count(*) = 1 from public.personal_asignaciones where personal_id = per1 and tipo = 'adicional' and hasta is null and nodo_id = (select id from public.estructura_nodos where clave = 'Z7.2'))
    and (select count(*) = 3 from public.importacion_reglas where contexto in ('Z7|Z7.2','') and origen in ('PERSONA 38','TEX|TEXCOCO','GRUPO OPERATIVO') and activo), res2::text);
  perform public.estructura_importar('{"formato":"canonico","filas":[],"reglas":[{"tipo":"par","contexto":"Z7|Z7.2","origen":"TEX|TEXCOCO","destino":{"mismo":false}}]}'::jsonb);
  insert into r values (4, 'una decisión distinta reemplaza la regla y conserva la anterior inactiva', (select count(*) = 1 from public.importacion_reglas where origen = 'TEX|TEXCOCO' and activo and destino->>'mismo' = 'false') and (select count(*) = 1 from public.importacion_reglas where origen = 'TEX|TEXCOCO' and not activo), null);
  update public.proyectos set empresa_id = (select id from public.empresas order by nombre limit 1), empresa_pendiente = null where id = pa;
  insert into public.importacion_reglas (tipo, origen, destino) values ('empresa', 'SAMA', jsonb_build_object('empresa_id', (select id from public.empresas order by nombre limit 1)));
  insert into r values (5, 'completar la empresa después y recordar la equivalencia', (select empresa_id is not null and empresa_pendiente is null from public.proyectos where id = pa) and exists (select 1 from public.importacion_reglas where tipo = 'empresa' and origen = 'SAMA' and activo), null);
  begin update public.importacion_reglas set origen = 'OTRO' where origen = 'SAMA'; insert into r values (6,'el texto de origen de una regla no se edita (solo se desactiva)',false,null);
  exception when others then insert into r values (6,'el texto de origen de una regla no se edita (solo se desactiva)',true,sqlerrm); end;
  begin delete from public.importacion_reglas where origen = 'SAMA'; get diagnostics c = row_count; insert into r values (7,'sin DELETE en reglas', c = 0, null);
  exception when others then insert into r values (7,'sin DELETE en reglas',true,sqlerrm); end;
  perform set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000002","role":"authenticated"}', true);
  insert into r values (8, 'Nómina lee las reglas', (select count(*) >= 4 from public.importacion_reglas), null);
  begin update public.importacion_reglas set activo = false where origen = 'SAMA'; get diagnostics c = row_count; insert into r values (9,'Nómina no desactiva reglas', c = 0, null);
  exception when others then insert into r values (9,'Nómina no desactiva reglas',true,sqlerrm); end;
  perform set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000004","role":"authenticated"}', true);
  insert into r values (10, 'Coordinador no ve reglas', (select count(*) = 0 from public.importacion_reglas), null);
  perform set_config('request.jwt.claims', '{"sub":"5d5ea54f-5d2e-4cae-ad0c-6fa64e7cf138","role":"authenticated"}', true);
  insert into r values (11, 'aislamiento: otro cliente no ve ni usa estas reglas', (select count(*) = 0 from public.importacion_reglas where origen in ('SAMA','TEX|TEXCOCO','PERSONA 38','GRUPO OPERATIVO')), null);
  insert into public.importacion_reglas (tenant_id, tipo, origen, destino) values ('19ef5c93-692e-54d8-b2a5-4268f3b7780f', 'columna', 'ZZX', '{"campo":"estructura"}');
  insert into r values (12, 'intentar escribir en otro cliente: la regla queda en el cliente propio (nunca en el otro)', (select count(*) = 1 from public.importacion_reglas where origen = 'ZZX'), null);
end $$;
select n, prueba, ok, left(det, 90) det from r order by n;
rollback;
