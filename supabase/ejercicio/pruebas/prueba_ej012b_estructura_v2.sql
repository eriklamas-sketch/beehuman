-- BeeHuman · Ejercicio · EJ-012b · Pruebas de la estructura v2 y del importador.
-- Sesión simulada del administrador del cliente sintético (PILOTO SINTETICO 500, personas ficticias); TODO se revierte.
-- Resultado del 23-dic-2026 en beehuman-pruebas: 23/23.
begin;
create temp table otros on commit drop as
  select (select id from public.empresas where tenant_id <> '19ef5c93-692e-54d8-b2a5-4268f3b7780f' limit 1) emp,
         (select id from public.proyectos where tenant_id <> '19ef5c93-692e-54d8-b2a5-4268f3b7780f' limit 1) proy;
select set_config('request.jwt.claims', '{"sub":"5d5ea54f-5d2e-4cae-ad0c-6fa64e7cf138","role":"authenticated"}', true);
insert into public.localidades (nombre) values ('ZZ LOCALIDAD AJENA');  -- en el cliente del ejercicio (se revierte)
alter table otros add column loc uuid; update otros set loc = (select id from public.localidades where nombre = 'ZZ LOCALIDAD AJENA');
grant select on otros to authenticated;
create temp table r(n int, prueba text, ok boolean, det text) on commit drop;
grant all on r to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare pa uuid; pb uuid; e1 uuid; per1 uuid; per2 uuid; l1 uuid; l2 uuid; n1 uuid; n2 uuid; res jsonb; c0 int; c1 int; o record; v text;
begin
  select * into o from otros;
  select id into e1 from public.empresas order by nombre limit 1;
  select id into per1 from public.personal where fecha_baja is null order by id limit 1;
  select id into per2 from public.personal where fecha_baja is null order by id offset 1 limit 1;
  insert into public.proyectos (nombre, clave, empresa_id) values ('ZZ PINTURA', '7', e1) returning id into pa;
  insert into r values (1, 'proyecto con clave y empresa operativa', (select clave = '7' and empresa_id = e1 from public.proyectos where id = pa), null);
  begin insert into public.proyectos (nombre, clave) values ('ZZ OTRO', ' 7 '); insert into r values (2,'clave de proyecto única por cliente',false,null);
  exception when others then insert into r values (2,'clave de proyecto única por cliente',true,sqlerrm); end;
  begin insert into public.proyectos (nombre, empresa_id) values ('ZZ AJENA', o.emp); insert into r values (3,'rechaza empresa operativa de otro cliente',false,null);
  exception when others then insert into r values (3,'rechaza empresa operativa de otro cliente',true,sqlerrm); end;
  insert into public.localidades (nombre) values ('ZZ TEXCOCO') returning id into l1;
  insert into public.localidades (nombre) values ('ZZ COZUMEL') returning id into l2;
  insert into public.estructura_nodos (proyecto_id, nivel, clave, nombre, tipo) values (pa, 1, '7.2', 'pintura', 'area') returning id into n1;
  insert into public.estructura_nodos (proyecto_id, padre_id, nivel, clave, nombre, tipo, localidad_id) values (pa, n1, 2, '7.2.1', 'tex', 'localidad', l1) returning id into n2;
  insert into r values (4, 'nivel con tipo y localidad propia', (select tipo = 'localidad' and localidad_id = l1 from public.estructura_nodos where id = n2), null);
  begin insert into public.estructura_nodos (proyecto_id, nivel, clave, nombre, tipo) values (pa, 1, '7.9', 'X', 'sucursal'); insert into r values (5,'rechaza tipo no válido',false,null);
  exception when others then insert into r values (5,'rechaza tipo no válido',true,sqlerrm); end;
  begin update public.estructura_nodos set localidad_id = o.loc where id = n1; insert into r values (6,'rechaza localidad de otro cliente',false,null);
  exception when others then insert into r values (6,'rechaza localidad de otro cliente',true,sqlerrm); end;
  update public.estructura_nodos set tipo = 'grupo', localidad_id = l2, vigente_desde = '2027-01-11' where id = n2;
  insert into r values (7, 'historial registra tipo y localidad con fecha efectiva',
    (select count(*) = 2 and min(fecha_efectiva) = '2027-01-11' from public.estructura_nodos_historial where nodo_id = n2 and campo in ('tipo','localidad_id')), null);
  insert into public.estructura_alias (nodo_id, texto, fuente) values (n2, '  texcoco ', 'prueba');
  insert into r values (8, 'nombre alterno normalizado', (select texto = 'TEXCOCO' from public.estructura_alias where nodo_id = n2), null);
  begin insert into public.estructura_alias (nodo_id, texto) values (n2, 'TEXCOCO'); insert into r values (9,'nombre alterno no se repite en el mismo nivel',false,null);
  exception when others then insert into r values (9,'nombre alterno no se repite en el mismo nivel',true,sqlerrm); end;
  -- Responsable que también es trabajador (no se excluyen) y trabajador suelto sin responsable
  insert into public.estructura_responsables (nodo_id, personal_id) values (n1, per1);
  insert into public.personal_asignaciones (personal_id, nodo_id, tipo) values (per1, n1, 'principal');
  insert into public.personal_asignaciones (personal_id, nodo_id, tipo, localidad_id) values (per2, n2, 'principal', l1);
  insert into r values (10, 'responsable también trabajador del mismo nivel', (select count(*) = 1 from public.personal_asignaciones a join public.estructura_responsables x on x.nodo_id = a.nodo_id and x.personal_id = a.personal_id where a.hasta is null and x.hasta is null and a.nodo_id = n1), null);
  insert into r values (11, 'excepción de localidad en la asignación', (select localidad_id = l1 from public.personal_asignaciones where personal_id = per2 and hasta is null), null);
  begin insert into public.personal_asignaciones (personal_id, nodo_id, tipo, localidad_id) values (per2, n1, 'adicional', o.loc); insert into r values (12,'rechaza localidad ajena en la asignación',false,null);
  exception when others then insert into r values (12,'rechaza localidad ajena en la asignación',true,sqlerrm); end;

  -- Importador: proyecto existente (completa clave), niveles padre → hijo, alias, localidad nueva, responsable sin ficha, registro con la fuente
  select count(*) into c0 from public.estructura_nodos;
  res := public.estructura_importar(jsonb_build_object(
    'archivo','prueba.xlsx','formato','tabla_dinamica',
    'filas', jsonb_build_array(jsonb_build_object('I. PROYECTO','8. OBRA','II. ESTRUCTURA','8.3 HUATULCO','III. ENCARGADO','SOLDADORES','HC',10,'IMSS',35376.77)),
    'resumen', jsonb_build_object('fuente_por_nivel', jsonb_build_object('8 / 8.3', jsonb_build_object('hc',11,'montos',jsonb_build_object('IMSS',40146.32)))),
    'localidades', jsonb_build_array(jsonb_build_object('ref','L1','nombre','zz huatulco')),
    'proyectos', jsonb_build_array(jsonb_build_object('ref','P1','nombre','ZZ OBRA','clave','8')),
    'nodos', jsonb_build_array(
       jsonb_build_object('ref','N1','proyecto_ref','P1','nivel',1,'clave','8.3','nombre','HUATULCO','tipo','area','localidad_ref','L1','accion','crear'),
       jsonb_build_object('ref','N2','proyecto_ref','P1','padre_ref','N1','nivel',2,'clave','8.3-SOLDADORES','nombre','SOLDADORES','tipo','grupo','accion','crear'),
       jsonb_build_object('ref','N3','id',n2,'accion','referencia','clave','7.2.1')),
    'alias', jsonb_build_array(jsonb_build_object('nodo_ref','N1','texto','HUATULCO OBRA','fuente','prueba.xlsx'), jsonb_build_object('nodo_ref','N3','texto','TEX','fuente','prueba.xlsx')),
    'responsables', jsonb_build_array(jsonb_build_object('nodo_ref','N1','externo','persona 07')),
    'asignaciones', '[]'::jsonb));
  select count(*) into c1 from public.estructura_nodos;
  insert into r values (13, 'importa proyecto, niveles, alias, localidad y responsable sin ficha',
    c1 = c0 + 2 and (res->>'niveles_nuevos')::int = 2 and (res->>'alias')::int = 2 and (res->>'localidades')::int = 1 and (res->>'responsables')::int = 1
    and exists(select 1 from public.estructura_nodos where clave = '8.3-SOLDADORES' and tipo = 'grupo' and not exists(select 1 from public.estructura_responsables x where x.nodo_id = estructura_nodos.id)), res::text);
  insert into r values (14, 'el registro conserva filas, HC e importes de la fuente',
    (select filas->0->>'HC' = '10' and resumen->'fuente_por_nivel'->'8 / 8.3'->>'hc' = '11' and resumen->>'niveles_nuevos' = '2' from public.estructura_importaciones where id = (res->>'importacion')::uuid), null);
  -- Todo o nada
  select count(*) into c0 from public.estructura_nodos;
  begin
    perform public.estructura_importar(jsonb_build_object('formato','canonico','filas','[]'::jsonb,
      'proyectos', jsonb_build_array(jsonb_build_object('ref','P1','id',pa,'accion','referencia')),
      'nodos', jsonb_build_array(jsonb_build_object('ref','A','proyecto_ref','P1','nivel',1,'clave','7.5','nombre','NUEVO','accion','crear'),
                                 jsonb_build_object('ref','B','proyecto_ref','P1','padre_ref','NOEXISTE','nivel',2,'clave','7.5.1','nombre','HIJO','accion','crear'))));
    insert into r values (15,'importación todo o nada',false,'no falló');
  exception when others then
    insert into r values (15,'importación todo o nada', (select count(*) from public.estructura_nodos) = c0 and not exists(select 1 from public.estructura_nodos where clave = '7.5'), sqlerrm);
  end;
  -- No reemplaza responsable ni cierra principal sin decisión explícita
  begin
    perform public.estructura_importar(jsonb_build_object('formato','canonico','filas','[]'::jsonb,
      'nodos', jsonb_build_array(jsonb_build_object('ref','N','id',n1,'accion','referencia','clave','7.2')),
      'responsables', jsonb_build_array(jsonb_build_object('nodo_ref','N','externo','OTRO'))));
    insert into r values (16,'no reemplaza responsable sin decisión',false,null);
  exception when others then insert into r values (16,'no reemplaza responsable sin decisión', (select personal_id = per1 from public.estructura_responsables where nodo_id = n1 and hasta is null), sqlerrm); end;
  begin
    perform public.estructura_importar(jsonb_build_object('formato','canonico','filas','[]'::jsonb,
      'nodos', jsonb_build_array(jsonb_build_object('ref','N','id',n2,'accion','referencia','clave','7.2.1')),
      'asignaciones', jsonb_build_array(jsonb_build_object('personal_id',per1,'nodo_ref','N','tipo','principal'))));
    insert into r values (17,'no cierra la principal sin decisión',false,null);
  exception when others then insert into r values (17,'no cierra la principal sin decisión', (select nodo_id = n1 from public.personal_asignaciones where personal_id = per1 and tipo = 'principal' and hasta is null), sqlerrm); end;
  res := public.estructura_importar(jsonb_build_object('formato','canonico','filas','[]'::jsonb,
      'nodos', jsonb_build_array(jsonb_build_object('ref','N','id',n2,'accion','referencia','clave','7.2.1')),
      'asignaciones', jsonb_build_array(jsonb_build_object('personal_id',per1,'nodo_ref','N','tipo','principal','desde','2027-02-01','cerrar_principal',true))));
  insert into r values (18, 'con decisión: cierra la principal anterior (historial) y crea la nueva',
    (select count(*) = 1 from public.personal_asignaciones where personal_id = per1 and nodo_id = n1 and hasta = '2027-01-31')
    and (select count(*) = 1 from public.personal_asignaciones where personal_id = per1 and nodo_id = n2 and tipo = 'principal' and hasta is null), null);
  begin delete from public.estructura_alias where nodo_id = n2; get diagnostics c0 = row_count; insert into r values (19,'sin DELETE en nombres alternos', c0 = 0, null);
  exception when others then insert into r values (19,'sin DELETE en nombres alternos',true,sqlerrm); end;

  -- Nómina: lee, no importa
  perform set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000002","role":"authenticated"}', true);
  insert into r values (20, 'Nómina lee nombres alternos', (select count(*) >= 3 from public.estructura_alias), null);
  begin perform public.estructura_importar('{"formato":"canonico","filas":[]}'::jsonb); insert into r values (21,'Nómina no puede importar',false,null);
  exception when others then insert into r values (21,'Nómina no puede importar',true,sqlerrm); end;
  -- Coordinador: no ve la estructura ni el registro
  perform set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000004","role":"authenticated"}', true);
  insert into r values (22, 'Coordinador no ve alias ni importaciones', (select count(*) = 0 from public.estructura_alias) and (select count(*) = 0 from public.estructura_importaciones), null);
  -- Otro cliente no ve nada de lo anterior
  perform set_config('request.jwt.claims', '{"sub":"5d5ea54f-5d2e-4cae-ad0c-6fa64e7cf138","role":"authenticated"}', true);
  insert into r values (23, 'aislamiento: el cliente del ejercicio no ve lo del cliente sintético', (select count(*) = 0 from public.estructura_alias where texto in ('TEX','TEXCOCO','HUATULCO OBRA')) and (select count(*) = 0 from public.proyectos where nombre like 'ZZ %'), null);
end $$;
select n, prueba, ok, left(det, 100) det from r order by n;
rollback;
