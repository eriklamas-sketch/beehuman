-- B4 · Semilla de pantalla sobre la base LOCAL bhui (semilla_ui + B3 + B4). Datos FICTICIOS. Nunca en Supabase.
-- Casos: vencido, por vencer, alerta, varios del mismo tipo, «no aplica» por empresa, persona en Baja,
-- persona sin relación laboral vigente, dos empresas.
begin;
set local session_replication_role = replica;
-- Empresa 2: GERARDO y HILDA (y sus relaciones)
update public.personal set empresa_id = '0c000000-0000-4000-8000-000000000002' where id in ('0a100000-0000-4000-8000-000000000021', '0a100000-0000-4000-8000-000000000022');
update public.relaciones_laborales set empresa_id = '0c000000-0000-4000-8000-000000000002' where personal_id in ('0a100000-0000-4000-8000-000000000021', '0a100000-0000-4000-8000-000000000022');
-- BENITO en Baja
update public.personal set estatus = 'Baja' where id = '0a100000-0000-4000-8000-000000000012';
update public.relaciones_laborales set estado = 'baja', fecha_baja = public.hoy_mx() - 10 where personal_id = '0a100000-0000-4000-8000-000000000012';
-- DIANA sin relación laboral vigente
update public.relaciones_laborales set estado = 'anulada' where personal_id = '0a100000-0000-4000-8000-000000000014';
-- Empresa 2: constancia fiscal «no aplica»
insert into public.doc_tipos_empresa (tenant_id, tipo_id, empresa_id, regla)
select t.tenant_id, t.id, '0c000000-0000-4000-8000-000000000002', 'no_aplica' from public.doc_tipos t
 where t.tenant_id = '0a000000-0000-4000-8000-000000000001' and t.clave = 'constancia_fiscal';

create temporary table zz_docs (persona uuid, clave text, venc date, archivo text) on commit drop;
insert into zz_docs values
  -- ADELA: INE vencida, comprobante por vencer, constancia alterada; CURP, NSS y contrato entregados
  ('0a100000-0000-4000-8000-000000000011', 'ine', public.hoy_mx() - 3, 'disponible'),
  ('0a100000-0000-4000-8000-000000000011', 'comprobante_domicilio', public.hoy_mx() + 20, 'disponible'),
  ('0a100000-0000-4000-8000-000000000011', 'constancia_fiscal', null, 'modificado'),
  ('0a100000-0000-4000-8000-000000000011', 'curp', null, 'disponible'),
  ('0a100000-0000-4000-8000-000000000011', 'nss', null, 'disponible'),
  ('0a100000-0000-4000-8000-000000000011', 'contrato', null, 'disponible'),
  -- CESAR: dos INE (una vencida, una vigente) → cumplida
  ('0a100000-0000-4000-8000-000000000013', 'ine', public.hoy_mx() - 30, 'disponible'),
  ('0a100000-0000-4000-8000-000000000013', 'ine', public.hoy_mx() + 900, 'disponible'),
  -- BENITO (Baja): vencido que no cuenta
  ('0a100000-0000-4000-8000-000000000012', 'ine', public.hoy_mx() - 3, 'disponible'),
  -- HILDA (empresa 2): constancia vencida pero «no aplica» en su empresa → no cuenta
  ('0a100000-0000-4000-8000-000000000022', 'constancia_fiscal', public.hoy_mx() - 3, 'disponible');

do $s$
declare x record; d uuid; v uuid; rel uuid;
begin
  for x in select * from zz_docs loop
    select r.id into rel from public.relaciones_laborales r where r.personal_id = x.persona and r.estado = 'vigente' limit 1;
    d := gen_random_uuid(); v := gen_random_uuid();
    insert into public.documentos (id, tenant_id, personal_id, empresa_id, relacion_laboral_id, tipo_id, fecha_vencimiento)
    select d, p.tenant_id, p.id, p.empresa_id, case when t.ambito = 'relacion' then rel end, t.id, x.venc
      from public.personal p join public.doc_tipos t on t.tenant_id = p.tenant_id and t.clave = x.clave where p.id = x.persona;
    insert into public.documento_versiones (id, tenant_id, documento_id, numero, nombre_original, mime_declarado, tamano_declarado,
                                            estado_archivo, subida_expira_en, sha256, tamano_bytes, confirmado_en)
    select v, tenant_id, d, 1, 'zz_' || x.clave || '.pdf', 'application/pdf', 1000, x.archivo, now(), repeat('a', 64), 1000, now()
      from public.documentos where id = d;
    update public.documentos set version_vigente_id = v where id = d;
  end loop;
end $s$;
commit;
