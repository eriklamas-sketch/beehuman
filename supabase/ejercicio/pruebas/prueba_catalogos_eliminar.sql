-- BeeHuman · Ejercicio · C1–C8 «Eliminar» en catálogos solo sin uso. Termina con una excepción que lista los resultados
-- y revierte todo (no deja datos). Resultado 26-dic-2026: 8/8 OK.
begin;
create temp table r (n text, ok boolean, d text) on commit drop; grant all on r to authenticated;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"22222222-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$ declare v_libre uuid; v_usada uuid; v_err text; begin
  insert into localidades(nombre) values ('ZZ PRUEBA LIBRE') returning id into v_libre;
  select l.id into v_usada from localidades l join personal p on p.localidad_id=l.id limit 1;
  insert into r values ('C1 usos: el valor nuevo tiene 0 usos', (select usos=0 from catalogo_usos('localidades') where id=v_libre), '');
  insert into r values ('C2 usos: un valor con personas tiene usos > 0', coalesce((select usos>0 from catalogo_usos('localidades') where id=v_usada), false), coalesce(v_usada::text,'sin valor usado'));
  perform catalogo_eliminar('localidades', v_libre);
  insert into r values ('C3 el Administrador elimina un valor sin uso', not exists(select 1 from localidades where id=v_libre), '');
  begin perform catalogo_eliminar('localidades', v_usada); insert into r values ('C4 un valor en uso no se elimina', false, 'se eliminó');
  exception when others then get stacked diagnostics v_err = message_text; insert into r values ('C4 un valor en uso no se elimina', v_err like '%en uso%', v_err); end;
  begin perform catalogo_usos('personal'); insert into r values ('C5 tabla no permitida rechazada', false, '');
  exception when others then insert into r values ('C5 tabla no permitida rechazada', true, ''); end;
end $$;
select set_config('request.jwt.claims','{"sub":"22222222-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$ declare v uuid; begin
  select id into v from catalogo_usos('puestos') where usos=0 limit 1;
  begin perform catalogo_eliminar('puestos', coalesce(v, gen_random_uuid())); insert into r values ('C6 Nómina no puede eliminar', false, '');
  exception when others then insert into r values ('C6 Nómina no puede eliminar', sqlerrm like 'Solo el Administrador%', sqlerrm); end;
end $$;
select set_config('request.jwt.claims','{"sub":"5d5ea54f-5d2e-4cae-ad0c-6fa64e7cf138","role":"authenticated"}',true);
do $$ declare v uuid; begin
  select id into v from localidades where tenant_id='19ef5c93-692e-54d8-b2a5-4268f3b7780f' limit 1;
  insert into r values ('C7 otro cliente no ve los usos ajenos', not exists(select 1 from catalogo_usos('localidades') where id=v), '');
  begin perform catalogo_eliminar('localidades', v); insert into r values ('C8 otro cliente no puede eliminar lo ajeno', false, '');
  exception when others then insert into r values ('C8 otro cliente no puede eliminar lo ajeno', true, sqlerrm); end;
end $$;
do $$ begin raise exception 'RESULTADOS|%', (select string_agg(n || ' => ' || case when ok then 'OK' else 'FALLA ' || d end, ' | ' order by n) from r); end $$;
