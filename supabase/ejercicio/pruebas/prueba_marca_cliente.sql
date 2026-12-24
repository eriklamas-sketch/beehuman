-- BeeHuman · Ejercicio · M1–M7 logo del cliente. Todo dentro de begin…rollback (no deja datos).
begin;
create temp table r (n text, ok boolean, d text) on commit drop; grant all on r to authenticated;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"22222222-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$ begin
  insert into public.tenant_marca (logo, ancho, alto, nombre_archivo) values ('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 320, 100, 'logo.png');
  insert into r values ('M1 el Administrador guarda el logo de su cliente', (select count(*) = 1 from public.tenant_marca), '');
  insert into r values ('M2 se sella quién y cuándo', (select actualizado_por = '22222222-0000-4000-8000-000000000001' from public.tenant_marca), '');
  begin update public.tenant_marca set logo = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='; insert into r values ('M3 SVG rechazado', false, 'se aceptó');
  exception when check_violation then insert into r values ('M3 SVG rechazado', true, ''); end;
  begin update public.tenant_marca set logo = 'data:image/png;base64,' || repeat('A', 400000); insert into r values ('M4 más de ~300 KB rechazado', false, 'se aceptó');
  exception when check_violation then insert into r values ('M4 más de ~300 KB rechazado', true, ''); end;
  begin update public.tenant_marca set ancho = 2000; insert into r values ('M5 medidas fuera de rango rechazadas', false, 'se aceptó');
  exception when check_violation then insert into r values ('M5 medidas fuera de rango rechazadas', true, ''); end;
end $$;
-- Nómina del mismo cliente: lo ve, no lo cambia
select set_config('request.jwt.claims','{"sub":"22222222-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$ declare v int; begin
  update public.tenant_marca set nombre_archivo = 'x.png'; get diagnostics v = row_count;
  insert into r values ('M6 Nómina ve el logo pero no lo cambia', (select count(*) = 1 from public.tenant_marca) and v = 0, 'filas cambiadas: ' || v);
end $$;
-- Otro cliente (ejercicio): no lo ve
select set_config('request.jwt.claims','{"sub":"5d5ea54f-5d2e-4cae-ad0c-6fa64e7cf138","role":"authenticated"}',true);
do $$ begin insert into r values ('M7 otro cliente no ve el logo', (select count(*) = 0 from public.tenant_marca where tenant_id = '19ef5c93-692e-54d8-b2a5-4268f3b7780f'), ''); end $$;
select n, case when ok then 'OK' else 'FALLA' end as resultado, d from r order by n;
rollback;
