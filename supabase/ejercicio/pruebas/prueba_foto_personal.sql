-- BeeHuman · Ejercicio · F1–F8 foto del trabajador (personal_foto). Termina con una excepción que lista
-- los resultados y revierte todo (no deja datos).
begin;
create temp table r (n text, ok boolean, d text) on commit drop; grant all on r to authenticated;
create temp table v (k text, id uuid) on commit drop; grant all on v to authenticated;
insert into v select 'propia', id from personal where tenant_id='19ef5c93-692e-54d8-b2a5-4268f3b7780f' limit 1;
insert into v select 'ajena', id from personal where tenant_id='6d2eb5a2-9f77-4df4-89ea-6ac6e4dbe9ef' limit 1;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"22222222-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$ declare p uuid := (select id from v where k='propia'); a uuid := (select id from v where k='ajena'); begin
  insert into personal_foto(personal_id, foto, lado) values (p, 'data:image/jpeg;base64,QUJD', 320);
  insert into r values ('F1 Administrador guarda la foto', exists(select 1 from personal_foto where personal_id=p), '');
  update personal_foto set foto='data:image/png;base64,REVG' where personal_id=p;
  insert into r values ('F2 Administrador la cambia', (select foto like 'data:image/png%' from personal_foto where personal_id=p), '');
  begin insert into personal_foto(personal_id, foto, lado) values (a, 'data:image/jpeg;base64,QUJD', 320); insert into r values ('F3 no se pone foto a persona de otro cliente', false, '');
  exception when others then insert into r values ('F3 no se pone foto a persona de otro cliente', true, sqlerrm); end;
  begin update personal_foto set foto='data:text/html;base64,QUJD' where personal_id=p; insert into r values ('F4 formato no permitido rechazado', false, '');
  exception when others then insert into r values ('F4 formato no permitido rechazado', true, ''); end;
  begin update personal_foto set foto='data:image/jpeg;base64,' || repeat('A', 160000) where personal_id=p; insert into r values ('F5 foto demasiado pesada rechazada', false, '');
  exception when others then insert into r values ('F5 foto demasiado pesada rechazada', true, ''); end;
end $$;
select set_config('request.jwt.claims','{"sub":"22222222-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$ declare p uuid := (select id from v where k='propia'); begin
  insert into r values ('F6 Nómina la ve', exists(select 1 from personal_foto where personal_id=p), '');
end $$;
select set_config('request.jwt.claims','{"sub":"22222222-0000-4000-8000-000000000003","role":"authenticated"}',true);
do $$ declare p uuid := (select id from v where k='propia'); n int; begin
  insert into r values ('F7 Consulta no la ve', not exists(select 1 from personal_foto where personal_id=p), '');
  delete from personal_foto where personal_id=p; get diagnostics n = row_count;
  insert into r values ('F7b Consulta no la borra', n=0, '');
end $$;
select set_config('request.jwt.claims','{"sub":"5d5ea54f-5d2e-4cae-ad0c-6fa64e7cf138","role":"authenticated"}',true);
do $$ declare p uuid := (select id from v where k='propia'); n int; begin
  insert into r values ('F8 otro cliente no la ve', not exists(select 1 from personal_foto where personal_id=p), '');
  delete from personal_foto where personal_id=p; get diagnostics n = row_count;
  insert into r values ('F8b otro cliente no la borra', n=0, '');
end $$;
do $$ begin raise exception 'RESULTADOS|%', (select string_agg(n || ' => ' || case when ok then 'OK' else 'FALLA ' || d end, ' | ' order by n) from r); end $$;
