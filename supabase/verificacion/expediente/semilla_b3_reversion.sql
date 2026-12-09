-- Datos ficticios en las 9 tablas de B3 (cliente local ZZ_LOCAL_REVERSION) usando las propias funciones.
do $$
declare t uuid := '0bb3ffff-0000-4000-8000-000000000001'; e uuid := gen_random_uuid(); p uuid := gen_random_uuid();
        r uuid := gen_random_uuid(); a uuid := gen_random_uuid(); d uuid; j jsonb; v uuid; tipo uuid;
begin
  set local session_replication_role = replica;
  insert into public.empresas (id, tenant_id, nombre) values (e, t, 'ZZ_LOCAL EMPRESA');
  insert into public.personal (id, tenant_id, nombre_completo, empresa_id) values (p, t, 'ZZ_LOCAL PERSONA', e);
  insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, estado) values (r, t, p, e, current_date - 30, 'vigente');
  insert into auth.users (id, email) values (a, 'zz-local-admin@beehuman.invalid');
  insert into public.usuarios_tenant (user_id, tenant_id, rol, activo) values (a, t, 'administrador', true);
  set local session_replication_role = origin;
  insert into public.almacenamiento_limites (tenant_id, limite_bytes, plan) values (t, 1073741824, 'gratuito');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select id into tipo from public.doc_tipos where tenant_id = t and clave = 'contrato';
  perform public.doc_tipo_empresa_guardar(tipo, e, 'obligatorio');
  d := public.doc_crear(p, tipo, r, current_date - 30, null, 'ZZ contrato');
  perform set_config('request.jwt.claims', '', true);
  j := public.doc_archivo_operar(a, 'preparar', jsonb_build_object('documento_id', d, 'nombre', 'contrato.pdf', 'mime', 'application/pdf', 'tamano', 1234));
  insert into storage.objects (bucket_id, name, metadata) values ('expedientes', j->>'clave', '{"size": 1234}');
  perform public.doc_archivo_operar(a, 'confirmar', jsonb_build_object('version_id', j->>'version_id', 'tamano', 1234,
          'sha256', encode(sha256('zz'::bytea), 'hex'), 'mime_detectado', 'application/pdf'));
  perform public.doc_archivo_operar(a, 'descargar', jsonb_build_object('version_id', j->>'version_id'));
end $$;
