-- BeeHuman · Ejercicio · EJ-012c · Pruebas de pendientes de vincular (cliente sintético; TODO se revierte).
begin;
-- Resultado del 23-dic-2026 en beehuman-pruebas: 15/15. Regresión el mismo día: EJ-012 13/13 y EJ-012b 23/23.
create temp table r(n int, prueba text, ok boolean, det text) on commit drop;
grant all on r to authenticated;
create temp table aj on commit drop as select (select id from public.personal where tenant_id <> '19ef5c93-692e-54d8-b2a5-4268f3b7780f' limit 1) per;
grant select on aj to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare pa uuid; per1 uuid; per2 uuid; per3 uuid; res jsonb; imp uuid; q1 uuid; q2 uuid; q3 uuid; n1 uuid; n2 uuid; c int; ajena uuid;
begin
  select per into ajena from aj;
  select id into per1 from public.personal where fecha_baja is null order by id limit 1;
  select id into per2 from public.personal where fecha_baja is null order by id offset 1 limit 1;
  select id into per3 from public.personal where fecha_baja is null order by id offset 2 limit 1;
  insert into public.proyectos (nombre, clave) values ('ZZ PINTURA', 'Z7') returning id into pa;
  res := public.estructura_importar(jsonb_build_object('archivo','prueba.xlsx','formato','tabla_dinamica',
    'filas', '[{"fila":37,"III. ENCARGADO":"PERSONA 30","LOCALIDAD":"TEX"},{"fila":38,"III. ENCARGADO":"PERSONA 38","LOCALIDAD":"AH"}]'::jsonb,
    'localidades', '[{"ref":"L1","nombre":"ZZ TEX"}]'::jsonb,
    'proyectos', jsonb_build_array(jsonb_build_object('ref','P1','id',pa,'accion','referencia')),
    'nodos', '[{"ref":"N1","proyecto_ref":"P1","nivel":1,"clave":"Z7.2","nombre":"PINTURA","accion":"crear"},{"ref":"N2","proyecto_ref":"P1","padre_ref":"N1","nivel":2,"clave":"Z7.2-TEX","nombre":"TEX","tipo":"localidad","localidad_ref":"L1","accion":"crear"}]'::jsonb,
    'pendientes', '[{"nodo_ref":"N2","texto":" persona 30 ","rol":"trabajador","localidad_ref":"L1","filas":[37],"fuente":[{"fila":37,"III. ENCARGADO":"PERSONA 30","LOCALIDAD":"TEX"}],"hc_fuente":1},
                    {"nodo_ref":"N1","texto":"PERSONA 38","rol":"responsable","tambien_trabaja":true,"filas":[37,38],"fuente":[{"fila":37},{"fila":38}]},
                    {"nodo_ref":"N1","texto":"PERSONA 99","rol":"trabajador","filas":[38],"fuente":[{"fila":38}]}]'::jsonb));
  imp := (res->>'importacion')::uuid;
  select id into n1 from public.estructura_nodos where clave = 'Z7.2'; select id into n2 from public.estructura_nodos where clave = 'Z7.2-TEX';
  select id into q1 from public.estructura_pendientes where texto = 'PERSONA 30'; select id into q2 from public.estructura_pendientes where texto = 'PERSONA 38'; select id into q3 from public.estructura_pendientes where texto = 'PERSONA 99';
  insert into r values (1, 'importar guarda pendientes ligados a la importación', (res->>'pendientes')::int = 3 and (select count(*) = 3 from public.estructura_pendientes where importacion_id = imp), res::text);
  insert into r values (2, 'conserva texto (normalizado), filas, fila original, HC y localidad', (select texto = 'PERSONA 30' and filas = '[37]'::jsonb and fuente->0->>'LOCALIDAD' = 'TEX' and hc_fuente = 1 and localidad_id is not null and nodo_id = n2 from public.estructura_pendientes where id = q1), null);
  insert into r values (3, 'el registro de la importación cuenta los pendientes', (select resumen->>'pendientes' = '3' from public.estructura_importaciones where id = imp), null);
  begin update public.estructura_pendientes set texto = 'OTRO' where id = q1; insert into r values (4,'los datos de origen no se modifican',false,null);
  exception when others then insert into r values (4,'los datos de origen no se modifican',true,sqlerrm); end;
  begin perform public.estructura_resolver_pendiente(q1, 'vincular', ajena); insert into r values (5,'rechaza ficha de otro cliente',false,null);
  exception when others then insert into r values (5,'rechaza ficha de otro cliente',true,sqlerrm); end;
  -- Nómina vincula un trabajador
  perform set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000002","role":"authenticated"}', true);
  res := public.estructura_resolver_pendiente(q1, 'vincular', per1);
  insert into r values (6, 'Nómina vincula trabajador → asignación principal con su localidad', (select count(*) = 1 from public.personal_asignaciones a join public.estructura_pendientes p on p.id = q1 where a.personal_id = per1 and a.nodo_id = n2 and a.tipo = 'principal' and a.hasta is null and a.localidad_id = p.localidad_id) and (select estado = 'vinculado' and personal_id = per1 and resuelto_en is not null from public.estructura_pendientes where id = q1), res::text);
  begin perform public.estructura_resolver_pendiente(q1, 'vincular', per2); insert into r values (7,'no se vincula dos veces',false,null);
  exception when others then insert into r values (7,'no se vincula dos veces',true,sqlerrm); end;
  begin perform public.estructura_resolver_pendiente(q2, 'vincular', per2); insert into r values (8,'Nómina no asigna responsables',false,null);
  exception when others then insert into r values (8,'Nómina no asigna responsables',true,sqlerrm); end;
  -- Administrador vincula el responsable que también trabaja (ya tiene principal en otro nivel → queda adicional)
  perform set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000001","role":"authenticated"}', true);
  insert into public.personal_asignaciones (personal_id, nodo_id, tipo) values (per2, n2, 'principal');
  res := public.estructura_resolver_pendiente(q2, 'vincular', per2);
  insert into r values (9, 'responsable que también trabaja: responsable + asignación (adicional al tener otra principal)',
    (select count(*) = 1 from public.estructura_responsables where nodo_id = n1 and personal_id = per2 and hasta is null)
    and (select count(*) = 1 from public.personal_asignaciones where personal_id = per2 and nodo_id = n1 and tipo = 'adicional' and hasta is null), res::text);
  begin perform public.estructura_resolver_pendiente(q3, 'descartar', null, false, false, '  '); insert into r values (10,'descartar exige motivo',false,null);
  exception when others then insert into r values (10,'descartar exige motivo',true,sqlerrm); end;
  perform public.estructura_resolver_pendiente(q3, 'descartar', null, false, false, 'Ya no trabaja en el proyecto');
  insert into r values (11, 'descartar conserva el registro con motivo', (select estado = 'descartado' and motivo = 'Ya no trabaja en el proyecto' and fuente <> '[]'::jsonb from public.estructura_pendientes where id = q3), null);
  begin delete from public.estructura_pendientes where id = q3; get diagnostics c = row_count; insert into r values (12,'sin DELETE', c = 0, null);
  exception when others then insert into r values (12,'sin DELETE',true,sqlerrm); end;
  perform set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000004","role":"authenticated"}', true);
  insert into r values (13, 'Coordinador no ve pendientes', (select count(*) = 0 from public.estructura_pendientes), null);
  begin perform public.estructura_resolver_pendiente(q3, 'descartar', null, false, false, 'x'); insert into r values (14,'Coordinador no resuelve',false,null);
  exception when others then insert into r values (14,'Coordinador no resuelve',true,sqlerrm); end;
  perform set_config('request.jwt.claims', '{"sub":"5d5ea54f-5d2e-4cae-ad0c-6fa64e7cf138","role":"authenticated"}', true);
  insert into r values (15, 'aislamiento: otro cliente no ve los pendientes', (select count(*) = 0 from public.estructura_pendientes where texto like 'PERSONA %'), null);
end $$;
select n, prueba, ok, left(det, 100) det from r order by n;
rollback;
