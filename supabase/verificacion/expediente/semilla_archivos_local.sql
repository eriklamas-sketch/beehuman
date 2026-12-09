-- SOLO base LOCAL (nunca en Supabase). Semilla ficticia para probar la Edge Function «archivos» contra
-- doc_archivo_operar / doc_archivo_destino reales. Identificadores fijos para que el script de Node los conozca.
--   Clientes  T1 …a1  T2 …a2      Empresas …e1 …e2      Personas T1 …b1 (vigente) …b3 (coordinador)  T2 …b2
--   Usuarios  T1: admin …d1, nómina …d2, consulta …d3, coordinador …d4, nómina desactivada …d5
--             T2: admin …d6, nómina …d7
do $$ begin
  if current_database() <> 'b3api' then raise exception 'semilla_archivos_local: solo en la base local b3api.'; end if;
  if exists (select 1 from public.tenants where id = '0bb3a000-0000-4000-8000-0000000000a1') then
    raise exception 'semilla_archivos_local: ya sembrada.'; end if;
end $$;
begin;
set local session_replication_role = replica;
insert into public.tenants (id, nombre) values
  ('0bb3a000-0000-4000-8000-0000000000a1', 'ZZ_B3_API_T1'), ('0bb3a000-0000-4000-8000-0000000000a2', 'ZZ_B3_API_T2');
insert into public.empresas (id, tenant_id, nombre) values
  ('0bb3a000-0000-4000-8000-0000000000e1', '0bb3a000-0000-4000-8000-0000000000a1', 'ZZ_B3_API EMPRESA T1'),
  ('0bb3a000-0000-4000-8000-0000000000e2', '0bb3a000-0000-4000-8000-0000000000a2', 'ZZ_B3_API EMPRESA T2');
insert into public.personal (id, tenant_id, nombre_completo, empresa_id) values
  ('0bb3a000-0000-4000-8000-0000000000b1', '0bb3a000-0000-4000-8000-0000000000a1', 'ZZ_B3_API PERSONA T1', '0bb3a000-0000-4000-8000-0000000000e1'),
  ('0bb3a000-0000-4000-8000-0000000000b3', '0bb3a000-0000-4000-8000-0000000000a1', 'ZZ_B3_API COORD T1', '0bb3a000-0000-4000-8000-0000000000e1'),
  ('0bb3a000-0000-4000-8000-0000000000b2', '0bb3a000-0000-4000-8000-0000000000a2', 'ZZ_B3_API PERSONA T2', '0bb3a000-0000-4000-8000-0000000000e2');
insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, estado) values
  ('0bb3a000-0000-4000-8000-0000000000c1', '0bb3a000-0000-4000-8000-0000000000a1', '0bb3a000-0000-4000-8000-0000000000b1', '0bb3a000-0000-4000-8000-0000000000e1', public.hoy_mx() - 100, 'vigente'),
  ('0bb3a000-0000-4000-8000-0000000000c2', '0bb3a000-0000-4000-8000-0000000000a2', '0bb3a000-0000-4000-8000-0000000000b2', '0bb3a000-0000-4000-8000-0000000000e2', public.hoy_mx() - 100, 'vigente');
insert into auth.users (id, email) values
  ('0bb3a000-0000-4000-8000-0000000000d1', 'zz-b3api-admin1@beehuman.invalid'),
  ('0bb3a000-0000-4000-8000-0000000000d2', 'zz-b3api-nomina1@beehuman.invalid'),
  ('0bb3a000-0000-4000-8000-0000000000d3', 'zz-b3api-consulta1@beehuman.invalid'),
  ('0bb3a000-0000-4000-8000-0000000000d4', 'zz-b3api-coord1@beehuman.invalid'),
  ('0bb3a000-0000-4000-8000-0000000000d5', 'zz-b3api-nomina-inactiva@beehuman.invalid'),
  ('0bb3a000-0000-4000-8000-0000000000d6', 'zz-b3api-admin2@beehuman.invalid'),
  ('0bb3a000-0000-4000-8000-0000000000d7', 'zz-b3api-nomina2@beehuman.invalid');
insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id, activo) values
  ('0bb3a000-0000-4000-8000-0000000000d1', '0bb3a000-0000-4000-8000-0000000000a1', 'administrador', null, true),
  ('0bb3a000-0000-4000-8000-0000000000d2', '0bb3a000-0000-4000-8000-0000000000a1', 'nomina', null, true),
  ('0bb3a000-0000-4000-8000-0000000000d3', '0bb3a000-0000-4000-8000-0000000000a1', 'consulta', null, true),
  ('0bb3a000-0000-4000-8000-0000000000d4', '0bb3a000-0000-4000-8000-0000000000a1', 'coordinador', '0bb3a000-0000-4000-8000-0000000000b3', true),
  ('0bb3a000-0000-4000-8000-0000000000d5', '0bb3a000-0000-4000-8000-0000000000a1', 'nomina', null, false),
  ('0bb3a000-0000-4000-8000-0000000000d6', '0bb3a000-0000-4000-8000-0000000000a2', 'administrador', null, true),
  ('0bb3a000-0000-4000-8000-0000000000d7', '0bb3a000-0000-4000-8000-0000000000a2', 'nomina', null, true);
set local session_replication_role = origin;
select public.doc__plantilla_inicial('0bb3a000-0000-4000-8000-0000000000a1');
select public.doc__plantilla_inicial('0bb3a000-0000-4000-8000-0000000000a2');
-- Documentos creados por Nómina con la función de la app (como lo hará la pantalla).
select set_config('request.jwt.claims', '{"sub":"0bb3a000-0000-4000-8000-0000000000d2","role":"authenticated"}', true);
set local role authenticated;
select public.doc_crear('0bb3a000-0000-4000-8000-0000000000b1', (select id from public.doc_tipos where tenant_id = '0bb3a000-0000-4000-8000-0000000000a1' and clave = 'contrato'), '0bb3a000-0000-4000-8000-0000000000c1', public.hoy_mx() - 100, null, null);
select public.doc_crear('0bb3a000-0000-4000-8000-0000000000b1', (select id from public.doc_tipos where tenant_id = '0bb3a000-0000-4000-8000-0000000000a1' and clave = 'curp'), null, null, null, null);
reset role;
select set_config('request.jwt.claims', '{"sub":"0bb3a000-0000-4000-8000-0000000000d7","role":"authenticated"}', true);
set local role authenticated;
select public.doc_crear('0bb3a000-0000-4000-8000-0000000000b2', (select id from public.doc_tipos where tenant_id = '0bb3a000-0000-4000-8000-0000000000a2' and clave = 'curp'), null, null, null, null);
reset role;
commit;
