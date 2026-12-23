-- BeeHuman · Ejercicio · EJ-012 · Pruebas de la estructura (sesión simulada del administrador del ejercicio; todo se revierte).
-- Resultado del 23-dic-2026 en beehuman-pruebas: 13/13. NOTA (EJ-012b): la prueba 11 pasaba por una causa equivocada (el disparador rechazaba TODA asignación); se corrigió en 20261223010000 y ahora rechaza por «la persona no pertenece a este cliente».
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5d5ea54f-5d2e-4cae-ad0c-6fa64e7cf138","role":"authenticated"}', true);
create temp table r(n int, prueba text, ok boolean, det text) on commit drop;
do $$
declare p1 uuid; p2 uuid; n72 uuid; n721 uuid;
begin
  select id into p1 from public.proyectos order by nombre limit 1;
  select id into p2 from public.proyectos order by nombre offset 1 limit 1;
  insert into public.estructura_niveles(orden,nombre) values (1,'Estructura'),(2,'Unidad operativa');
  insert into r values (1,'niveles configurables por cliente', (select count(*)=2 from public.estructura_niveles), null);
  insert into public.estructura_nodos(proyecto_id,nivel,clave,nombre) values (p1,1,'7.2','  coordinador   ab12 ') returning id into n72;
  insert into public.estructura_nodos(proyecto_id,padre_id,nivel,clave,nombre) values (p1,n72,2,'7.2.1','texcoco') returning id into n721;
  insert into r values (2,'jerarquía 7.2 → 7.2.1 y nombre en mayúsculas', (select nombre='COORDINADOR AB12' from public.estructura_nodos where id=n72), null);
  begin insert into public.estructura_nodos(proyecto_id,padre_id,nivel,clave,nombre) values (p1,n72,3,'X','MAL'); insert into r values (3,'rechaza nivel que no sigue al padre',false,null);
  exception when others then insert into r values (3,'rechaza nivel que no sigue al padre',true,sqlerrm); end;
  begin insert into public.estructura_nodos(proyecto_id,padre_id,nivel,clave,nombre) values (p2,n72,2,'Y','MAL'); insert into r values (4,'rechaza padre de otro proyecto',false,null);
  exception when others then insert into r values (4,'rechaza padre de otro proyecto',true,sqlerrm); end;
  begin insert into public.estructura_nodos(proyecto_id,nivel,clave,nombre) values (p1,1,'7.2','DUP'); insert into r values (5,'rechaza clave duplicada',false,null);
  exception when others then insert into r values (5,'rechaza clave duplicada',true,sqlerrm); end;
  begin update public.estructura_nodos set padre_id=n721, nivel=3 where id=n72; insert into r values (6,'rechaza ciclo',false,null);
  exception when others then insert into r values (6,'rechaza ciclo',true,sqlerrm); end;
  update public.estructura_nodos set nombre='texcoco norte', vigente_desde='2027-01-04' where id=n721;
  insert into r values (7,'historial con fecha efectiva', (select count(*)=1 and min(fecha_efectiva)='2027-01-04' and min(valor_anterior)='TEXCOCO' from public.estructura_nodos_historial where nodo_id=n721), null);
  insert into public.estructura_responsables(nodo_id, externo) values (n72, 'coordinador ab12');
  insert into r values (8,'responsable externo independiente', (select externo='COORDINADOR AB12' from public.estructura_responsables where nodo_id=n72), null);
  begin insert into public.estructura_responsables(nodo_id, externo) values (n72, 'OTRO'); insert into r values (9,'un responsable vigente por nivel',false,null);
  exception when others then insert into r values (9,'un responsable vigente por nivel',true,sqlerrm); end;
  insert into r values (10,'nivel sin responsable es válido', (select not exists(select 1 from public.estructura_responsables where nodo_id=n721)), null);
  begin insert into public.personal_asignaciones(personal_id,nodo_id) values ('54736af2-12f3-56ff-9d31-b27c148622f5', n721); insert into r values (11,'rechaza personal de otro cliente',false,null);
  exception when others then insert into r values (11,'rechaza personal de otro cliente',true,sqlerrm); end;
  begin insert into public.estructura_responsables(nodo_id, personal_id, externo) values (n721, null, null); insert into r values (12,'responsable exige persona o externo',false,null);
  exception when others then insert into r values (12,'responsable exige persona o externo',true,sqlerrm); end;
  begin delete from public.estructura_nodos where id=n721; insert into r values (13,'sin DELETE', not found, null);
  exception when others then insert into r values (13,'sin DELETE',true,sqlerrm); end;
end $$;
select n, prueba, ok, left(det,90) det from r order by n;
rollback;
