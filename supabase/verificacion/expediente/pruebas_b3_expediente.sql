-- =====================================================================
-- B3 · Pruebas del expediente (modelo, reglas, permisos, archivos, aislamiento, capacidad, conciliación)
-- Un solo bloque DO que termina con RAISE EXCEPTION: TODO se revierte (también en beehuman-pruebas).
-- IMPORTANTE: los objetos de Storage se SIMULAN con filas en storage.objects. F1–F10, C1, C3 y S1 prueban la
-- LÓGICA SQL (reglas, estados, claves, eventos, permisos y RLS sobre storage.objects), NO la API real de Storage
-- (subida con destino firmado, enlaces de 60 s, eliminación, huella del archivo real). Eso se prueba en la etapa
-- de la Edge Function «archivos» con archivos ficticios reales: ver claude/B3-plan-pruebas-storage-real-2dic.md.
-- Límite de almacenamiento V1: solo avisos (80 % / 95 %); no bloquea cargas (bloquear_al_limite = false forzado).
-- =====================================================================
do $BHB3$
declare
  t1 uuid := '0bb30000-0000-4000-8000-0000000000a1'; t2 uuid := '0bb30000-0000-4000-8000-0000000000a2';
  e1 uuid := gen_random_uuid(); e1b uuid := gen_random_uuid(); e2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); fk uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); rb uuid := gen_random_uuid(); rb2 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid(); n1 uuid := gen_random_uuid(); c1 uuid := gen_random_uuid(); k1 uuid := gen_random_uuid();
  a2 uuid := gen_random_uuid(); n1x uuid := gen_random_uuid();
  hoy date := public.hoy_mx();
  t_ine uuid; t_contrato uuid; t_baja uuid; t_curp uuid; t_ine2 uuid;
  d_ine uuid; d_con uuid; d_x uuid; d_baja uuid; d_curp uuid;
  j jsonb; v1 uuid; v2 uuid; v3 uuid; k_v1 text; k_v2 text; k_v3 text;
  res text := ''; pasa int := 0; falla int := 0;
  m text; n bigint; n2 bigint; n3 bigint; ok boolean; x record; huella_bucket text; esperados text;
  previos text[];   -- objetos que ya estaban en el bucket (p. ej. pruebas reales en beehuman-pruebas)
  sha_a text := encode(sha256('archivo A'::bytea), 'hex'); sha_b text := encode(sha256('archivo B'::bytea), 'hex');
begin
  if exists (select 1 from public.tenants where id in (t1, t2)) then
    raise exception 'BEEHUMAN_B3_ABORTADO: ya existen los clientes de prueba ZZ_B3 (residuo).';
  end if;
  if to_regclass('public.documentos') is null then
    raise exception 'BEEHUMAN_B3_ABORTADO: la migración B3 no está aplicada en esta base.';
  end if;

  -- ---------------- Semilla (datos ficticios) ----------------
  select coalesce(array_agg(name), '{}') into previos from storage.objects where bucket_id = 'expedientes';
  execute 'set local session_replication_role = replica';
  insert into public.tenants (id, nombre) values (t1, 'ZZ_B3_T1'), (t2, 'ZZ_B3_T2');
  insert into public.empresas (id, tenant_id, nombre) values (e1, t1, 'ZZ_B3 EMPRESA A'), (e1b, t1, 'ZZ_B3 EMPRESA B'), (e2, t2, 'ZZ_B3 EMPRESA T2');
  insert into public.personal (id, tenant_id, nombre_completo, empresa_id) values
    (p1, t1, 'ZZ_B3 PERSONA VIGENTE', e1), (pb, t1, 'ZZ_B3 PERSONA BAJA', e1), (fk, t1, 'ZZ_B3 COORD', e1), (p2, t2, 'ZZ_B3 PERSONA T2', e2);
  insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, estado, fecha_baja) values
    (r1, t1, p1, e1, hoy - 400, 'vigente', null), (rb, t1, pb, e1, hoy - 900, 'baja', hoy - 30),
    (rb2, t1, pb, e1, hoy - 10, 'vigente', null), (r2, t2, p2, e2, hoy - 100, 'vigente', null);
  insert into auth.users (id, email) values
    (a1, 'zz-b3-admin1@beehuman.invalid'), (n1, 'zz-b3-nomina1@beehuman.invalid'), (c1, 'zz-b3-consulta1@beehuman.invalid'),
    (k1, 'zz-b3-coord1@beehuman.invalid'), (a2, 'zz-b3-admin2@beehuman.invalid'), (n1x, 'zz-b3-nomina-inactiva@beehuman.invalid');
  insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id, activo) values
    (a1, t1, 'administrador', null, true), (n1, t1, 'nomina', null, true), (c1, t1, 'consulta', null, true),
    (k1, t1, 'coordinador', fk, true), (a2, t2, 'administrador', null, true), (n1x, t1, 'nomina', null, false);
  execute 'set local session_replication_role = origin';
  perform public.doc__plantilla_inicial(t1); perform public.doc__plantilla_inicial(t2);
  select id into t_ine from public.doc_tipos where tenant_id = t1 and clave = 'ine';
  select id into t_curp from public.doc_tipos where tenant_id = t1 and clave = 'curp';
  select id into t_contrato from public.doc_tipos where tenant_id = t1 and clave = 'contrato';
  select id into t_baja from public.doc_tipos where tenant_id = t1 and clave = 'baja';
  select id into t_ine2 from public.doc_tipos where tenant_id = t2 and clave = 'ine';

  -- ---------------- M · Modelo y reglas ----------------
  select count(*) into n from public.doc_tipos where tenant_id = t1 and sugerido;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; n2 := public.doc_plantilla_cargar(); execute 'reset role';
  if n = 15 and n2 = 0 then pasa := pasa + 1; res := res || E'B3|M1 plantilla inicial: 15 tipos sugeridos; volver a cargar no duplica|PASA|\n';
  else falla := falla + 1; res := res || 'B3|M1 plantilla|FALLA|tipos=' || n || ' recarga=' || n2 || E'\n'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.doc_crear(p1, t_ine, null, null, null, null); m := 'no rechazó'; exception when others then m := sqlerrm; end;
  d_ine := public.doc_crear(p1, t_ine, null, hoy - 100, hoy + 20, 'ZZ nota');
  d_curp := public.doc_crear(p1, t_curp, null, null, null, null);
  d_con := public.doc_crear(p1, t_contrato, r1, hoy - 400, null, null);
  execute 'reset role';
  if m like '%requiere fecha de vencimiento%'
     and (select empresa_id from public.documentos where id = d_ine) = e1
     and (select relacion_laboral_id from public.documentos where id = d_con) = r1
     and (select firma_estado from public.documentos where id = d_con) = 'pendiente'
     and public.doc__estado(d_ine) = 'falta' then
    pasa := pasa + 1; res := res || E'B3|M2 Nómina crea documentos personales y laborales; vigencia obligatoria; firma pendiente; sin archivo = falta|PASA|\n';
  else falla := falla + 1; res := res || 'B3|M2 crear|FALLA|' || m || ' estado=' || coalesce(public.doc__estado(d_ine), '?') || E'\n'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  m := '';
  begin execute 'set local role authenticated'; perform public.doc_crear(p1, t_contrato, null); execute 'reset role'; m := m || 'contrato sin relación aceptado;';
  exception when others then execute 'reset role'; if sqlerrm not like '%relación laboral de esta persona%' then m := m || sqlerrm || ';'; end if; end;
  begin execute 'set local role authenticated'; perform public.doc_crear(p1, t_curp, r1); execute 'reset role'; m := m || 'personal con relación aceptado;';
  exception when others then execute 'reset role'; if sqlerrm not like '%es personal%' then m := m || sqlerrm || ';'; end if; end;
  begin execute 'set local role authenticated'; perform public.doc_crear(p1, t_contrato, rb); execute 'reset role'; m := m || 'relación de otra persona aceptada;';
  exception when others then execute 'reset role'; if sqlerrm not like '%relación laboral de esta persona%' then m := m || sqlerrm || ';'; end if; end;
  begin insert into public.documentos (tenant_id, personal_id, empresa_id, relacion_laboral_id, tipo_id)
        values (t1, p1, e1, rb, t_contrato); m := m || 'disparador no detectó relación ajena;';
  exception when others then if sqlerrm not like '%no corresponde a esta persona%' then m := m || sqlerrm || ';'; end if; end;
  if m = '' then pasa := pasa + 1; res := res || E'B3|M3 ámbito: laboral exige relación propia; personal no lleva relación (también en el disparador)|PASA|\n';
  else falla := falla + 1; res := res || 'B3|M3 ámbito|FALLA|' || m || E'\n'; end if;

  -- Bajas: relación terminada solo admite tipos de baja; documentos personales siguen; reingreso separado.
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.doc_crear(pb, t_contrato, rb); m := 'no rechazó'; exception when others then m := sqlerrm; end;
  d_baja := public.doc_crear(pb, t_baja, rb);
  d_x := public.doc_crear(pb, t_contrato, rb2);
  execute 'reset role';
  if m like '%solo admite documentos de baja%' and d_baja is not null
     and (select relacion_laboral_id from public.documentos where id = d_x) = rb2 then
    pasa := pasa + 1; res := res || E'B3|M4 baja: relación terminada solo admite tipos de baja; el reingreso tiene sus propios documentos|PASA|\n';
  else falla := falla + 1; res := res || 'B3|M4 baja|FALLA|' || m || E'\n'; end if;

  -- Precisión 2: la persona cambia de empresa → el documento conserva su empresa.
  execute 'set local session_replication_role = replica';
  update public.personal set empresa_id = e1b where id = p1;
  execute 'set local session_replication_role = origin';
  m := '';
  begin update public.documentos set empresa_id = e1b where id = d_ine; m := 'empresa del documento cambió';
  exception when others then if sqlerrm not like '%no cambian%' then m := sqlerrm; end if; end;
  if m = '' and (select empresa_id from public.documentos where id = d_ine) = e1 then
    pasa := pasa + 1; res := res || E'B3|M5 cambio de empresa: el documento conserva la suya y no se puede reasignar|PASA|\n';
  else falla := falla + 1; res := res || 'B3|M5 empresa|FALLA|' || m || E'\n'; end if;
  execute 'set local session_replication_role = replica'; update public.personal set empresa_id = e1 where id = p1;
  execute 'set local session_replication_role = origin';

  -- ---------------- P · Permisos ----------------
  m := '';
  for x in select * from (values ('consulta', c1), ('coordinador', k1), ('admin T2', a2), ('nómina inactiva', n1x)) v(rol, uid) loop
    perform set_config('request.jwt.claims', json_build_object('sub', x.uid, 'role', 'authenticated')::text, true);
    begin execute 'set local role authenticated'; perform public.doc_expediente(p1); execute 'reset role'; m := m || x.rol || ' vio expediente;';
    exception when others then execute 'reset role'; if sqlstate <> '42501' then m := m || x.rol || ':' || sqlerrm || ';'; end if; end;
    begin execute 'set local role authenticated'; perform public.doc_crear(p1, t_curp); execute 'reset role'; m := m || x.rol || ' creó;';
    exception when others then execute 'reset role'; if sqlstate <> '42501' then m := m || x.rol || ':' || sqlerrm || ';'; end if; end;
    execute 'set local role authenticated';
    select count(*) into n from public.documentos where personal_id = p1;
    select n + count(*) into n from public.documento_versiones v join public.documentos d on d.id = v.documento_id where d.personal_id = p1;
    select n + count(*) into n from public.documento_eventos where personal_id = p1;
    execute 'reset role';
    if n > 0 then m := m || x.rol || ' lee ' || n || ' filas;'; end if;
  end loop;
  if m = '' then pasa := pasa + 1; res := res || E'B3|P1 Consulta, Coordinador, Administrador de otro cliente y usuario inactivo: sin expediente, sin crear, 0 filas|PASA|42501\n';
  else falla := falla + 1; res := res || 'B3|P1 permisos|FALLA|' || m || E'\n'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  m := '';
  begin execute 'set local role authenticated'; perform public.doc_crear(p1, t_ine2, null, null, hoy + 10); execute 'reset role'; m := 'creó con tipo propio en persona ajena';
  exception when others then execute 'reset role'; if sqlstate <> '42501' then m := sqlerrm; end if; end;
  begin execute 'set local role authenticated'; perform public.doc_tipo_empresa_guardar(t_ine, e2, 'no_aplica'); execute 'reset role'; m := m || ' configuró tipo ajeno';
  exception when others then execute 'reset role'; if sqlstate <> '42501' then m := m || sqlerrm; end if; end;
  if m = '' then pasa := pasa + 1; res := res || E'B3|P2 el Administrador de otro cliente no crea ni configura en este cliente|PASA|42501\n';
  else falla := falla + 1; res := res || 'B3|P2 otro cliente|FALLA|' || m || E'\n'; end if;

  -- P3a · Privilegios efectivos (catálogo, sin depender de disparadores ni de RLS):
  --   anon y service_role: ningún privilegio en las 9 tablas.
  --   authenticated: solo SELECT, y únicamente en las 7 tablas legibles (no en almacenes ni documento_ubicaciones).
  --   Ninguno: INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES ni TRIGGER.
  m := ''; n := 0;
  for x in select r.rol, t.tabla, p.priv
             from unnest(array['anon', 'authenticated', 'service_role']) r(rol)
             cross join unnest(array['almacenes', 'almacenamiento_limites', 'doc_tipos', 'doc_tipos_empresa', 'documentos',
                                     'documento_versiones', 'documento_ubicaciones', 'documento_eventos', 'config_eventos']) t(tabla)
             cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p(priv) loop
    n := n + 1;
    ok := has_table_privilege(x.rol, 'public.' || x.tabla, x.priv);
    if ok is distinct from (x.rol = 'authenticated' and x.priv = 'SELECT' and x.tabla not in ('almacenes', 'documento_ubicaciones')) then
      m := m || x.rol || ':' || x.tabla || ':' || x.priv || '=' || ok || ';';
    end if;
  end loop;
  if m = '' and n = 189 then pasa := pasa + 1; res := res || E'B3|P3a privilegios efectivos (189 combinaciones: 3 roles × 9 tablas × 7 privilegios): solo SELECT de authenticated en 7 tablas; sin INSERT, UPDATE, DELETE ni TRUNCATE para nadie|PASA|\n';
  else falla := falla + 1; res := res || 'B3|P3a privilegios efectivos|FALLA|' || m || E'\n'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  m := '';
  for x in select * from (values ('documentos'), ('documento_versiones'), ('documento_eventos'), ('doc_tipos'),
                                     ('doc_tipos_empresa'), ('almacenes'), ('documento_ubicaciones'), ('config_eventos'),
                                     ('almacenamiento_limites')) v(t) loop
    begin execute 'set local role authenticated';
      execute format('update public.%I set tenant_id = tenant_id where true', x.t); execute 'reset role'; m := m || x.t || ' U;';
    exception when insufficient_privilege then execute 'reset role'; end;
    begin execute 'set local role authenticated';
      execute format('delete from public.%I where true', x.t); execute 'reset role'; m := m || x.t || ' D;';
    exception when insufficient_privilege then execute 'reset role'; end;
    begin execute 'set local role authenticated';
      execute format('insert into public.%I (tenant_id) values (%L)', x.t, t1); execute 'reset role'; m := m || x.t || ' I;';
    exception when insufficient_privilege then execute 'reset role'; end;
  end loop;
  for x in select * from (values ('documentos'), ('documento_versiones'), ('documento_eventos'), ('doc_tipos'),
                                     ('doc_tipos_empresa'), ('almacenes'), ('documento_ubicaciones'), ('config_eventos'),
                                     ('almacenamiento_limites')) v(t) loop
    begin execute 'set local role authenticated'; execute format('truncate public.%I', x.t); execute 'reset role'; m := m || x.t || ' TRUNCATE app;';
    exception when insufficient_privilege then execute 'reset role';
      when others then execute 'reset role'; m := m || x.t || ' rechazado por otra causa (' || sqlstate || ');'; end;
    begin execute 'set local role service_role'; execute format('truncate public.%I', x.t); execute 'reset role'; m := m || x.t || ' TRUNCATE service_role;';
    exception when insufficient_privilege then execute 'reset role';
      when others then execute 'reset role'; m := m || x.t || ' rechazado por otra causa (' || sqlstate || ');'; end;
    begin execute 'set local role service_role'; execute format('delete from public.%I where true', x.t); execute 'reset role'; m := m || x.t || ' DELETE service_role;';
    exception when insufficient_privilege then execute 'reset role';
      when others then execute 'reset role'; m := m || x.t || ' rechazado por otra causa (' || sqlstate || ');'; end;
    begin execute 'set local role service_role'; execute format('update public.%I set tenant_id = tenant_id where true', x.t); execute 'reset role'; m := m || x.t || ' UPDATE service_role;';
    exception when insufficient_privilege then execute 'reset role';
      when others then execute 'reset role'; m := m || x.t || ' rechazado por otra causa (' || sqlstate || ');'; end;
  end loop;
  begin execute 'set local role service_role'; insert into public.documentos (tenant_id, personal_id, empresa_id, tipo_id) values (t1, p1, e1, t_curp);
    execute 'reset role'; m := m || 'service_role insertó;';
  exception when insufficient_privilege then execute 'reset role'; end;
  begin execute 'set local role authenticated'; select count(*) into n from public.documento_ubicaciones; execute 'reset role'; m := m || 'app ve claves;';
  exception when insufficient_privilege then execute 'reset role'; end;
  if m = '' then pasa := pasa + 1; res := res || E'B3|P3b intentos reales de INSERT, UPDATE, DELETE y TRUNCATE de la app y de service_role en las 9 tablas: todos «sin privilegio» (42501), antes de llegar a disparadores; la app no ve claves de objeto|PASA|\n';
  else falla := falla + 1; res := res || 'B3|P3b escritura directa|FALLA|' || m || E'\n'; end if;

  m := '';
  -- Debe rechazarlo la protección (no una llave foránea): se exige su mensaje.
  begin delete from public.documentos where id = d_ine; m := m || 'borró documento;';
  exception when others then if sqlerrm not like '%no se borra%' then m := m || 'documento: ' || sqlerrm || ';'; end if; end;
  begin truncate public.documento_eventos; m := m || 'truncó eventos;';
  exception when others then if sqlerrm not like '%no se borra%' then m := m || 'eventos: ' || sqlerrm || ';'; end if; end;
  begin delete from public.doc_tipos where tenant_id = t1 and clave = 'resguardo_vehiculo'; m := m || 'borró tipo;';
  exception when others then if sqlerrm not like '%no se borra%' then m := m || 'tipo: ' || sqlerrm || ';'; end if; end;
  begin update public.documento_eventos set detalle = null where documento_id = d_ine; m := m || 'editó historial;';
  exception when others then if sqlerrm not like '%no se modifica%' then m := m || 'historial: ' || sqlerrm || ';'; end if; end;
  if m = '' then pasa := pasa + 1; res := res || E'B3|P4 sin borrado físico ni edición del historial mientras la protección está activa (rechazado incluso al dueño de las tablas): documentos, tipos y eventos|PASA|\n';
  else falla := falla + 1; res := res || 'B3|P4 borrado|FALLA|' || m || E'\n'; end if;

  ok := not has_function_privilege('authenticated', 'public.doc_archivo_operar(uuid,text,jsonb)', 'execute')
        and not has_function_privilege('anon', 'public.doc_archivo_operar(uuid,text,jsonb)', 'execute')
        and not has_function_privilege('authenticated', 'public.doc__plantilla_inicial(uuid)', 'execute')
        and not has_function_privilege('authenticated', 'public.doc_archivo_destino(uuid,uuid)', 'execute')
        and has_function_privilege('service_role', 'public.doc_archivo_operar(uuid,text,jsonb)', 'execute')
        and not has_function_privilege('anon', 'public.doc_expediente(uuid)', 'execute')
        and not has_function_privilege('service_role', 'public.doc_crear(uuid,uuid,uuid,date,date,text)', 'execute')
        and has_function_privilege('service_role', 'public.doc_conciliacion(uuid)', 'execute');
  if ok then pasa := pasa + 1; res := res || E'B3|P5 operaciones de archivo solo para la Edge Function; funciones de la app solo para authenticated; internas no expuestas; anon sin acceso|PASA|\n';
  else falla := falla + 1; res := res || E'B3|P5 privilegios de funciones|FALLA|\n'; end if;

  -- ---------------- F · Archivos (flujo de la Edge Function: sin sesión de usuario, como service_role) ----------------
  perform set_config('request.jwt.claims', '', true);
  j := public.doc_archivo_operar(n1, 'preparar', jsonb_build_object('documento_id', d_ine, 'nombre', 'INE Juan.pdf',
                                 'mime', 'application/pdf', 'tamano', 2048, 'origen', 'archivo'));
  v1 := (j->>'version_id')::uuid; k_v1 := j->>'clave';
  if k_v1 = t1 || '/' || p1 || '/' || d_ine || '/v1-' || v1 || '.pdf' and k_v1 not like '%Juan%'
     and public.doc__estado(d_ine) = 'subida_incompleta' and (select version_vigente_id from public.documentos where id = d_ine) is null then
    pasa := pasa + 1; res := res || E'B3|F1 preparar: clave exacta tenant/persona/documento/versión sin datos personales; pendiente no cuenta como entregado|PASA|\n';
  else falla := falla + 1; res := res || 'B3|F1 preparar|FALLA|' || coalesce(k_v1, 'null') || ' ' || public.doc__estado(d_ine) || E'\n'; end if;

  m := '';
  begin perform public.doc_archivo_operar(n1, 'preparar', jsonb_build_object('documento_id', d_ine, 'mime', 'image/heic', 'tamano', 100));
    m := m || 'HEIC aceptado;'; exception when others then if sqlerrm not like '%Solo PDF, JPG o PNG%' then m := m || sqlerrm || ';'; end if; end;
  begin perform public.doc_archivo_operar(n1, 'preparar', jsonb_build_object('documento_id', d_ine, 'mime', 'application/pdf', 'tamano', 10485761));
    m := m || '10 MB+1 aceptado;'; exception when others then if sqlerrm not like '%10 MB%' then m := m || sqlerrm || ';'; end if; end;
  begin perform public.doc_archivo_operar(c1, 'preparar', jsonb_build_object('documento_id', d_ine, 'mime', 'application/pdf', 'tamano', 10));
    m := m || 'consulta preparó;'; exception when others then if sqlstate <> '42501' then m := m || sqlerrm || ';'; end if; end;
  begin perform public.doc_archivo_operar(a2, 'preparar', jsonb_build_object('documento_id', d_ine, 'mime', 'application/pdf', 'tamano', 10));
    m := m || 'admin T2 preparó;'; exception when others then if sqlstate <> '42501' then m := m || sqlerrm || ';'; end if; end;
  begin perform public.doc_archivo_operar(n1x, 'preparar', jsonb_build_object('documento_id', d_ine, 'mime', 'application/pdf', 'tamano', 10));
    m := m || 'nómina inactiva preparó;'; exception when others then if sqlstate <> '42501' then m := m || sqlerrm || ';'; end if; end;
  begin perform public.doc_archivo_operar(n1, 'preparar', jsonb_build_object('documento_id', d_con, 'mime', 'application/pdf', 'tamano', 10, 'optimizada', true));
    m := m || 'PDF optimizado aceptado;'; exception when others then null; end;
  if m = '' then pasa := pasa + 1; res := res || E'B3|F2 preparar rechaza HEIC, >10 MB, Consulta, otro cliente, usuario inactivo y «optimizar» un PDF|PASA|\n';
  else falla := falla + 1; res := res || 'B3|F2 preparar rechazos|FALLA|' || m || E'\n'; end if;

  -- El navegador sube; el servidor lee el objeto y confirma.
  insert into storage.objects (bucket_id, name, metadata) values ('expedientes', k_v1, jsonb_build_object('size', 2048, 'mimetype', 'application/pdf'));
  j := public.doc_archivo_operar(n1, 'confirmar', jsonb_build_object('version_id', v1, 'tamano', 2048, 'sha256', sha_a, 'mime_detectado', 'application/pdf'));
  if (j->>'ok')::boolean and (select version_vigente_id from public.documentos where id = d_ine) = v1
     and public.doc__estado(d_ine) = 'por_vencer'
     and (select sha256 from public.documento_versiones where id = v1) = sha_a
     and exists (select 1 from public.documento_eventos where version_id = v1 and accion = 'confirmar' and actor_id = n1) then
    pasa := pasa + 1; res := res || E'B3|F3 confirmar: tamaño y SHA-256 del servidor; vigente; entregado (por vencer en 20 días); evento con autor|PASA|\n';
  else falla := falla + 1; res := res || 'B3|F3 confirmar|FALLA|' || j::text || ' ' || public.doc__estado(d_ine) || E'\n'; end if;

  m := '';
  begin perform public.doc_archivo_operar(n1, 'confirmar', jsonb_build_object('version_id', v1, 'tamano', 1, 'sha256', sha_b, 'mime_detectado', 'application/pdf'));
    m := m || 'confirmó dos veces;'; exception when others then if sqlerrm not like '%ya fue confirmada%' then m := m || sqlerrm || ';'; end if; end;
  begin update public.documento_versiones set sha256 = sha_b where id = v1; m := m || 'huella cambiada;';
    exception when others then if sqlerrm not like '%no cambia%' then m := m || sqlerrm || ';'; end if; end;
  begin update public.documento_ubicaciones set clave = t1 || '/otra' where version_id = v1; m := m || 'clave cambiada;';
    exception when others then if sqlerrm not like '%no cambia%' then m := m || sqlerrm || ';'; end if; end;
  begin insert into public.documento_ubicaciones (tenant_id, version_id, almacen_id, proveedor, clave)
        values (t1, v1, (select id from public.almacenes where tenant_id = t1), 'beehuman', t2 || '/x/y/v9.pdf');
    m := m || 'clave bajo otro cliente aceptada;'; exception when others then null; end;
  if m = '' then pasa := pasa + 1; res := res || E'B3|F4 sin sustitución: no se confirma dos veces; huella y clave inmutables; ninguna clave fuera de la carpeta del cliente|PASA|\n';
  else falla := falla + 1; res := res || 'B3|F4 inmutabilidad|FALLA|' || m || E'\n'; end if;

  -- Precisión 3: la nueva versión sustituye a la vigente solo tras confirmación exitosa.
  j := public.doc_archivo_operar(a1, 'preparar', jsonb_build_object('documento_id', d_ine, 'nombre', 'foto.jpg', 'mime', 'image/jpeg',
                                 'tamano', 5000, 'origen', 'camara', 'optimizada', true));
  v2 := (j->>'version_id')::uuid; k_v2 := j->>'clave';
  ok := (select version_vigente_id from public.documentos where id = d_ine) = v1 and public.doc__estado(d_ine) = 'por_vencer';
  insert into storage.objects (bucket_id, name, metadata) values ('expedientes', k_v2, jsonb_build_object('size', 5000));
  j := public.doc_archivo_operar(a1, 'confirmar', jsonb_build_object('version_id', v2, 'tamano', 5000, 'sha256', sha_b, 'mime_detectado', 'text/html'));
  if ok and not (j->>'ok')::boolean and j->>'eliminar_clave' = k_v2 and j->>'motivo' like '%no es PDF, JPG ni PNG%'
     and (select version_vigente_id from public.documentos where id = d_ine) = v1
     and (select estado_archivo from public.documento_versiones where id = v2) = 'rechazado'
     and exists (select 1 from public.documento_eventos where version_id = v2 and accion = 'rechazar_subida')
     and public.doc__estado(d_ine) = 'por_vencer' then
    pasa := pasa + 1; res := res || E'B3|F5 versión rechazada: la anterior sigue vigente y entregada; se indica eliminar SOLO esa clave; evento con motivo|PASA|\n';
  else falla := falla + 1; res := res || 'B3|F5 rechazo|FALLA|' || j::text || E'\n'; end if;

  perform public.doc_archivo_operar(a1, 'rechazo_resultado', jsonb_build_object('version_id', v2, 'eliminado', false));
  select count(*) into n from public.doc_conciliacion(t1) c where c.tipo = 'huerfano' and c.clave = k_v2 and c.detalle like '%no se pudo eliminar%';
  if n = 1 and (select estado from public.documento_ubicaciones where version_id = v2) = 'huerfano_conocido' then
    pasa := pasa + 1; res := res || E'B3|F6 eliminación fallida → «huérfano conocido» en la conciliación|PASA|\n';
  else falla := falla + 1; res := res || 'B3|F6 huérfano conocido|FALLA|n=' || n || E'\n'; end if;

  j := public.doc_archivo_operar(a1, 'preparar', jsonb_build_object('documento_id', d_ine, 'nombre', 'INE nueva.pdf', 'mime', 'application/pdf', 'tamano', 3000));
  v3 := (j->>'version_id')::uuid; k_v3 := j->>'clave';
  insert into storage.objects (bucket_id, name, metadata) values ('expedientes', k_v3, jsonb_build_object('size', 3000));
  j := public.doc_archivo_operar(a1, 'confirmar', jsonb_build_object('version_id', v3, 'tamano', 3000, 'sha256', sha_b, 'mime_detectado', 'application/pdf'));
  if (j->>'ok')::boolean and (select version_vigente_id from public.documentos where id = d_ine) = v3
     and (select numero from public.documento_versiones where id = v3) = 3
     and (select estado_archivo from public.documento_versiones where id = v1) = 'disponible'
     and exists (select 1 from public.documento_eventos where version_id = v3 and accion = 'nueva_version' and detalle->>'sustituye' = v1::text) then
    pasa := pasa + 1; res := res || E'B3|F7 nueva versión confirmada sustituye a la vigente; la v1 se conserva disponible|PASA|\n';
  else falla := falla + 1; res := res || 'B3|F7 nueva versión|FALLA|' || j::text || E'\n'; end if;

  -- Plazo vencido y archivo ausente.
  j := public.doc_archivo_operar(n1, 'preparar', jsonb_build_object('documento_id', d_curp, 'mime', 'application/pdf', 'tamano', 10));
  update public.documento_versiones set subida_expira_en = now() - interval '1 minute' where id = (j->>'version_id')::uuid;
  j := public.doc_archivo_operar(n1, 'confirmar', jsonb_build_object('version_id', j->>'version_id', 'tamano', 10, 'sha256', sha_a, 'mime_detectado', 'application/pdf'));
  m := j->>'motivo';
  j := public.doc_archivo_operar(n1, 'preparar', jsonb_build_object('documento_id', d_curp, 'mime', 'application/pdf', 'tamano', 10));
  j := public.doc_archivo_operar(n1, 'confirmar', jsonb_build_object('version_id', j->>'version_id', 'existe', false));
  if m = 'plazo de subida vencido' and j->>'motivo' = 'el archivo no llegó al almacenamiento' and public.doc__estado(d_curp) = 'falta' then
    pasa := pasa + 1; res := res || E'B3|F8 sin confirmación válida no hay entrega: plazo vencido y archivo ausente se rechazan|PASA|\n';
  else falla := falla + 1; res := res || 'B3|F8 vencido/ausente|FALLA|' || coalesce(m, 'null') || ' / ' || j::text || E'\n'; end if;

  -- Descarga y apertura: registradas; solo versiones disponibles; solo roles válidos.
  j := public.doc_archivo_operar(n1, 'descargar', jsonb_build_object('version_id', v1));
  m := '';
  begin perform public.doc_archivo_operar(n1, 'descargar', jsonb_build_object('version_id', v2)); m := m || 'descargó rechazada;';
    exception when others then null; end;
  begin perform public.doc_archivo_operar(c1, 'abrir', jsonb_build_object('version_id', v1)); m := m || 'consulta abrió;';
    exception when others then if sqlstate <> '42501' then m := m || sqlerrm || ';'; end if; end;
  begin perform public.doc_archivo_operar(a2, 'descargar', jsonb_build_object('version_id', v1)); m := m || 'admin T2 descargó;';
    exception when others then if sqlstate <> '42501' then m := m || sqlerrm || ';'; end if; end;
  if m = '' and j->>'clave' = k_v1 and (j->>'segundos')::int = 60
     and exists (select 1 from public.documento_eventos where version_id = v1 and accion = 'descargar' and actor_id = n1) then
    pasa := pasa + 1; res := res || E'B3|F9 descarga: clave exacta, enlace de 60 s, evento con autor; rechazadas y otros roles o clientes no descargan|PASA|\n';
  else falla := falla + 1; res := res || 'B3|F9 descarga|FALLA|' || m || E'\n'; end if;

  -- Verificación: modificado y no disponible dejan de contar como entregado.
  j := public.doc_archivo_operar(a1, 'verificar_resultado', jsonb_build_object('version_id', v3, 'existe', true, 'sha256', sha_a));
  m := public.doc__estado(d_ine);
  j := public.doc_archivo_operar(a1, 'verificar_resultado', jsonb_build_object('version_id', v3, 'existe', false));
  if m = 'modificado' and public.doc__estado(d_ine) = 'no_disponible'
     and exists (select 1 from public.documento_eventos where version_id = v3 and accion = 'estado_archivo') then
    pasa := pasa + 1; res := res || E'B3|F10 verificación: huella distinta → modificado; sin objeto → no disponible; ninguno cuenta como entregado|PASA|\n';
  else falla := falla + 1; res := res || 'B3|F10 verificar|FALLA|' || m || ' / ' || public.doc__estado(d_ine) || E'\n'; end if;
  perform public.doc_archivo_operar(a1, 'verificar_resultado', jsonb_build_object('version_id', v3, 'existe', true, 'sha256', sha_b));

  -- ---------------- C · Capacidad y conciliación ----------------
  insert into storage.objects (bucket_id, name, metadata) values ('expedientes', t1 || '/suelto/sin-registro.pdf', jsonb_build_object('size', 700));
  insert into storage.objects (bucket_id, name, metadata) values ('expedientes', t2 || '/otro/cliente.pdf', jsonb_build_object('size', 99999));
  insert into public.almacenamiento_limites (tenant_id, limite_bytes, plan) values (t1, 11000, 'prueba');
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; j := public.doc_uso_almacenamiento(); execute 'reset role';
  -- v1 2048 + v2 rechazada no eliminada 5000 + v3 3000 + suelto 700 = 10748 (históricas incluidas; el otro cliente no cuenta)
  if (j->>'uso_bytes')::bigint = 10748 and (j->>'archivos')::int = 4 and j->>'aviso' = 'critico'
     and (j->>'versiones_confirmadas_bytes')::bigint = 5048 then
    pasa := pasa + 1; res := res || E'B3|C1 uso físico por cliente incluye versiones históricas y huérfanos (10,748 B de 11,000 → aviso crítico)|PASA|\n';
  else falla := falla + 1; res := res || 'B3|C1 uso|FALLA|' || j::text || E'\n'; end if;
  update public.almacenamiento_limites set limite_bytes = 13000 where tenant_id = t1;
  execute 'set local role authenticated'; j := public.doc_uso_almacenamiento(); execute 'reset role';
  m := j->>'aviso';
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  begin execute 'set local role authenticated'; perform public.doc_uso_almacenamiento(); execute 'reset role'; m := m || ' nómina vio uso';
  exception when others then execute 'reset role'; end;
  if m = 'aviso' then pasa := pasa + 1; res := res || E'B3|C2 aviso al 80 %; Nómina no ve la capacidad|PASA|\n';
  else falla := falla + 1; res := res || 'B3|C2 aviso|FALLA|' || m || E'\n'; end if;

  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where name = k_v1;   -- simula un archivo perdido
  perform set_config('storage.allow_delete_query', 'false', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) filter (where tipo = 'faltante' and clave = k_v1) + 10 * count(*) filter (where tipo = 'huerfano' and clave like '%sin-registro%')
    into n from public.doc_conciliacion(t1);
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*) into n2 from public.doc_conciliacion(t1) c where c.tenant_id = t1; execute 'reset role';
  if n = 11 and n2 = 0 then pasa := pasa + 1; res := res || E'B3|C3 conciliación: faltante y huérfano detectados; el Administrador de otro cliente no ve los de este|PASA|\n';
  else falla := falla + 1; res := res || 'B3|C3 conciliación|FALLA|n=' || n || ' ajeno=' || n2 || E'\n'; end if;

  -- ---------------- A · Anulación y datos ----------------
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  m := '';
  begin execute 'set local role authenticated'; perform public.doc_anular(d_con, 'Error de carga'); execute 'reset role'; m := m || 'nómina anuló;';
  exception when others then execute 'reset role'; if sqlstate <> '42501' then m := m || sqlerrm || ';'; end if; end;
  execute 'set local role authenticated';
  perform public.doc_actualizar(d_con, jsonb_build_object('firma_estado', 'firmado', 'firma_fecha', hoy));
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  begin execute 'set local role authenticated'; perform public.doc_anular(d_ine, '  '); execute 'reset role'; m := m || 'sin motivo aceptado;';
  exception when others then execute 'reset role'; end;
  select count(*) into n from public.documento_versiones where documento_id = d_ine;
  execute 'set local role authenticated'; perform public.doc_anular(d_ine, 'Documento de otra persona'); execute 'reset role';
  begin perform public.doc_archivo_operar(a1, 'preparar', jsonb_build_object('documento_id', d_ine, 'mime', 'application/pdf', 'tamano', 1));
    m := m || 'versión en anulado;'; exception when others then null; end;
  if m = '' and public.doc__estado(d_ine) = 'anulado'
     and (select count(*) from public.documento_versiones where documento_id = d_ine) = n and n = 3
     and exists (select 1 from storage.objects where name = k_v3)
     and exists (select 1 from public.documento_eventos where documento_id = d_ine and accion = 'anular' and actor_id = a1)
     and exists (select 1 from public.documento_eventos where documento_id = d_con and accion = 'firma' and actor_id = n1)
     and (select firma_estado from public.documentos where id = d_con) = 'firmado' then
    pasa := pasa + 1; res := res || E'B3|A1 anulación: solo Administrador con motivo; lógica (versiones, archivos e historial intactos); Nómina registra la firma|PASA|\n';
  else falla := falla + 1; res := res || 'B3|A1 anulación|FALLA|' || m || ' versiones=' || n || E'\n'; end if;

  -- ---------------- K · Configuración por empresa ----------------
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.doc_tipo_empresa_guardar(t_curp, e1, 'no_aplica');
  perform public.doc_tipo_empresa_guardar(t_contrato, e1b, 'opcional');
  j := public.doc_expediente(p1);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  m := '';
  begin execute 'set local role authenticated'; perform public.doc_tipo_guardar(t_curp, jsonb_build_object('obligatorio', false)); execute 'reset role'; m := 'nómina configuró';
  exception when others then execute 'reset role'; if sqlstate <> '42501' then m := sqlerrm; end if; end;
  if m = '' and (select t->>'regla' from jsonb_array_elements(j->'tipos') t where t->>'clave' = 'curp') = 'no_aplica'
     and (select t->>'regla' from jsonb_array_elements(j->'tipos') t where t->>'clave' = 'ine') = 'obligatorio'
     and public.doc__regla(t_contrato, e1) = 'obligatorio' and public.doc__regla(t_contrato, e1b) = 'opcional'
     and (select count(*) from public.config_eventos where tenant_id = t1 and entidad = 'doc_tipo_empresa') = 2 then
    pasa := pasa + 1; res := res || E'B3|K1 regla por empresa (obligatorio en una, opcional o no aplica en otra) con historial; Nómina no configura|PASA|\n';
  else falla := falla + 1; res := res || 'B3|K1 configuración|FALLA|' || m || E'\n'; end if;

  -- ---------------- S · Bucket cerrado ----------------
  -- En este punto el bucket debe tener EXACTAMENTE 4 objetos (v1 se borró en C3 para simular un archivo perdido):
  --   T1: v2 (rechazada, no se pudo eliminar), v3 (vigente), «suelto/sin-registro.pdf» · T2: «otro/cliente.pdf».
  esperados := array_to_string(array(select x2 from unnest(array[k_v2, k_v3, t1 || '/suelto/sin-registro.pdf',
                                                                  t2 || '/otro/cliente.pdf'] || previos) x2 order by x2 collate "C"), ',');
  select string_agg(name, ',' order by name) into huella_bucket from storage.objects where bucket_id = 'expedientes';
  if huella_bucket is distinct from esperados then
    raise exception 'BEEHUMAN_B3_ABORTADO: el bucket no tiene los 4 objetos esperados antes de S1: %', huella_bucket;
  end if;
  m := '';
  for x in select * from (values ('admin', a1), ('nomina', n1), ('consulta', c1), ('coordinador', k1)) v(rol, uid) loop
    perform set_config('request.jwt.claims', json_build_object('sub', x.uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from storage.objects where bucket_id = 'expedientes';
    begin insert into storage.objects (bucket_id, name) values ('expedientes', t1 || '/intruso.pdf'); m := m || x.rol || ' escribió;';
    exception when others then null; end;
    update storage.objects set name = name where bucket_id = 'expedientes'; get diagnostics n2 = row_count;
    begin delete from storage.objects where bucket_id = 'expedientes'; get diagnostics n3 = row_count;
    exception when insufficient_privilege then n3 := 0; end;
    execute 'reset role';
    if n > 0 or n2 > 0 or n3 > 0 then m := m || x.rol || ' ve/cambia ' || greatest(n, n2) || ';'; end if;
  end loop;
  select count(*), string_agg(name, ',' order by name) into n, huella_bucket from storage.objects where bucket_id = 'expedientes';
  if huella_bucket is distinct from esperados then m := m || 'el contenido del bucket cambió;'; end if;
  select count(*) into n2 from storage.objects where bucket_id = 'expedientes' and split_part(name, '/', 1) = t1::text;
  if m = '' and n = 4 + cardinality(previos) and n2 = 3 and not (select public from storage.buckets where id = 'expedientes') then
    pasa := pasa + 1; res := res || E'B3|S1 bucket privado y cerrado: 4 roles no listan, escriben, cambian ni borran; quedan los mismos 4 objetos (3 de T1, 1 de T2)|PASA|\n';
  else falla := falla + 1; res := res || 'B3|S1 bucket|FALLA|' || m || ' objetos=' || n || ' de T1=' || n2 || E'\n'; end if;

  -- ---------------- N · Controles negativos (la prueba debe poder fallar) ----------------
  execute 'create policy zz_fuga on public.documentos for select to authenticated using (true)';
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*) into n from public.documentos where tenant_id = t1; execute 'reset role';
  execute 'drop policy zz_fuga on public.documentos';
  if n > 0 then pasa := pasa + 1; res := res || 'B3|N1 control: política con fuga → el Administrador T2 vería ' || n || E' documentos; P1 lo detecta|PASA|\n';
  else falla := falla + 1; res := res || E'B3|N1 control negativo no detectado|FALLA|\n'; end if;

  execute 'grant execute on function public.doc_archivo_operar(uuid,text,jsonb) to authenticated';
  ok := has_function_privilege('authenticated', 'public.doc_archivo_operar(uuid,text,jsonb)', 'execute');
  execute 'revoke execute on function public.doc_archivo_operar(uuid,text,jsonb) from authenticated';
  if ok then pasa := pasa + 1; res := res || E'B3|N2 control: función de archivos expuesta → P5 lo detecta|PASA|\n';
  else falla := falla + 1; res := res || E'B3|N2 control negativo no detectado|FALLA|\n'; end if;

  execute 'create policy zz_fuga_storage on storage.objects for select to authenticated using (true)';
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*) into n from storage.objects where bucket_id = 'expedientes'; execute 'reset role';
  execute 'drop policy zz_fuga_storage on storage.objects';
  if n > 0 then pasa := pasa + 1; res := res || 'B3|N3 control: política abierta en storage → Consulta vería ' || n || E' archivos; S1 lo detecta|PASA|\n';
  else falla := falla + 1; res := res || E'B3|N3 control negativo no detectado|FALLA|\n'; end if;

  execute 'alter table public.doc_tipos disable trigger trg_doc_proteger';
  begin delete from public.doc_tipos where tenant_id = t1 and clave = 'resguardo_vehiculo'; get diagnostics n = row_count; ok := n = 1;
  exception when others then ok := false; end;
  execute 'alter table public.doc_tipos enable trigger trg_doc_proteger';
  if ok then pasa := pasa + 1; res := res || E'B3|N4 control: un rol dueño puede desactivar la protección y borrar (alcance real documentado) → P4 detecta su ausencia|PASA|\n';
  else falla := falla + 1; res := res || E'B3|N4 control negativo no detectado|FALLA|\n'; end if;

  perform set_config('request.jwt.claims', '', true);
  raise exception E'BEEHUMAN_B3\n%RESUMEN|PASA %|FALLA %', res, pasa, falla;
end $BHB3$;
