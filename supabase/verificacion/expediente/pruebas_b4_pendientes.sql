-- =====================================================================
-- B4 · Pruebas de doc_pendientes (reglas R1–R11, cifras, permisos y aislamiento). Criterios A1–A8 y A10.
-- Un solo bloque DO que termina con RAISE EXCEPTION: TODO se revierte (también en beehuman-pruebas).
-- Datos FICTICIOS en dos clientes ZZ_B4. Los documentos y versiones se siembran directo (sin disparadores) para
-- fijar cada estado de archivo; el estado de cada documento lo calcula doc__estado de B3, igual que en la ficha.
-- Las cifras esperadas se escriben a mano a partir de la semilla (no se derivan de la función que se prueba).
-- =====================================================================
do $BHB4$
declare
  t1 uuid := '0bb40000-0000-4000-8000-0000000000a1'; t2 uuid := '0bb40000-0000-4000-8000-0000000000a2';
  ea uuid := gen_random_uuid(); eb uuid := gen_random_uuid(); e2 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); ps uuid := gen_random_uuid(); pv uuid := gen_random_uuid(); pn uuid := gen_random_uuid();
  pb uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
  ra uuid := gen_random_uuid(); rs uuid := gen_random_uuid(); rv uuid := gen_random_uuid(); rbb uuid := gen_random_uuid(); r2 uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid(); n1 uuid := gen_random_uuid(); c1 uuid := gen_random_uuid(); k1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  hoy date := public.hoy_mx();
  tp record;   -- ids de tipos del cliente 1 por clave
  tt jsonb;
  j jsonb; ja jsonb; jb jsonb; jp jsonb; m text; ok boolean; n int;
  d_const uuid; d_acta uuid; d_x uuid; v uuid;
  res text := ''; pasa int := 0; falla int := 0;
begin
  if exists (select 1 from public.tenants where id in (t1, t2)) then
    raise exception 'BEEHUMAN_B4_ABORTADO: ya existen los clientes de prueba ZZ_B4 (residuo).';
  end if;
  if to_regprocedure('public.doc_pendientes(uuid)') is null then
    raise exception 'BEEHUMAN_B4_ABORTADO: la migración B4 no está aplicada en esta base.';
  end if;

  -- ---------------- Semilla ficticia ----------------
  execute 'set local session_replication_role = replica';
  insert into public.tenants (id, nombre) values (t1, 'ZZ_B4_T1'), (t2, 'ZZ_B4_T2');
  insert into public.empresas (id, tenant_id, nombre) values (ea, t1, 'ZZ_B4 EMPRESA A'), (eb, t1, 'ZZ_B4 EMPRESA B'), (e2, t2, 'ZZ_B4 EMPRESA T2');
  insert into public.personal (id, tenant_id, nombre_completo, empresa_id, estatus) values
    (pa, t1, 'ZZ_B4 A ACTIVA', ea, 'Activo'), (ps, t1, 'ZZ_B4 S SUSPENDIDA', eb, 'Suspendido'),
    (pv, t1, 'ZZ_B4 V VENCIMIENTOS', ea, 'Activo'), (pn, t1, 'ZZ_B4 N SIN RELACION', ea, 'Activo'),
    (pb, t1, 'ZZ_B4 B BAJA', ea, 'Baja'), (p2, t2, 'ZZ_B4 T2 PERSONA', e2, 'Activo');
  insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, estado, fecha_baja) values
    (ra, t1, pa, ea, hoy - 400, 'vigente', null), (rs, t1, ps, eb, hoy - 300, 'vigente', null),
    (rv, t1, pv, ea, hoy - 200, 'vigente', null), (rbb, t1, pb, ea, hoy - 900, 'baja', hoy - 20),
    (r2, t2, p2, e2, hoy - 100, 'vigente', null);
  insert into auth.users (id, email) values (a1, 'zz-b4-admin1@beehuman.invalid'), (n1, 'zz-b4-nomina1@beehuman.invalid'),
    (c1, 'zz-b4-consulta1@beehuman.invalid'), (k1, 'zz-b4-coord1@beehuman.invalid'), (a2, 'zz-b4-admin2@beehuman.invalid');
  insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id, activo) values
    (a1, t1, 'administrador', null, true), (n1, t1, 'nomina', null, true), (c1, t1, 'consulta', null, true),
    (k1, t1, 'coordinador', pa, true), (a2, t2, 'administrador', null, true);
  execute 'set local session_replication_role = origin';
  perform public.doc__plantilla_inicial(t1); perform public.doc__plantilla_inicial(t2);
  select jsonb_object_agg(clave, id) into tt from public.doc_tipos where tenant_id = t1;

  execute 'set local session_replication_role = replica';
  -- Regla por empresa B: INE opcional (obligatorio en el cliente) y constancia fiscal «no aplica».
  insert into public.doc_tipos_empresa (tenant_id, tipo_id, empresa_id, regla) values
    (t1, (tt->>'ine')::uuid, eb, 'opcional'), (t1, (tt->>'constancia_fiscal')::uuid, eb, 'no_aplica');

  -- Documentos (estado del archivo vigente fijado en la versión). Columnas mínimas obligatorias.
  -- pa: INE vencida + INE vigente (R7) · CURP sin archivo (falta) · comprobante por vencer · constancia alterada (alerta)
  --     NSS entregado + uno anulado · contrato entregado (relación) · acta (opcional) vencida (R6)
  create temporary table zz_b4_docs (id uuid, persona uuid, empresa uuid, rel uuid, clave text, venc date, archivo text, estado text) on commit drop;
  insert into zz_b4_docs values
    (gen_random_uuid(), pa, ea, null, 'ine', hoy - 5, 'disponible', 'activo'),
    (gen_random_uuid(), pa, ea, null, 'ine', hoy + 400, 'disponible', 'activo'),
    (gen_random_uuid(), pa, ea, null, 'curp', null, null, 'activo'),
    (gen_random_uuid(), pa, ea, null, 'comprobante_domicilio', hoy + 10, 'disponible', 'activo'),
    (gen_random_uuid(), pa, ea, null, 'constancia_fiscal', null, 'modificado', 'activo'),
    (gen_random_uuid(), pa, ea, null, 'nss', null, 'disponible', 'activo'),
    (gen_random_uuid(), pa, ea, null, 'nss', null, 'disponible', 'anulado'),
    (gen_random_uuid(), pa, ea, ra, 'contrato', null, 'disponible', 'activo'),
    (gen_random_uuid(), pa, ea, null, 'acta_nacimiento', hoy - 1, 'disponible', 'activo'),
  -- ps (Suspendida, empresa B): contrato con archivo no disponible (alerta); constancia cargada pero «no aplica» en B
    (gen_random_uuid(), ps, eb, rs, 'contrato', null, 'no_disponible', 'activo'),
    (gen_random_uuid(), ps, eb, null, 'constancia_fiscal', hoy - 30, 'disponible', 'activo'),
  -- pv: cortes de fecha. INE vence HOY (por vencer) · comprobante vence en hoy+90 = dias_aviso (por vencer)
  --     acta (opcional, aviso 30) vence en hoy+31 (no aparece) · CURP con subida incompleta (falta)
    (gen_random_uuid(), pv, ea, null, 'ine', hoy, 'disponible', 'activo'),
    (gen_random_uuid(), pv, ea, null, 'comprobante_domicilio', hoy + 90, 'disponible', 'activo'),
    (gen_random_uuid(), pv, ea, null, 'acta_nacimiento', hoy + 31, 'disponible', 'activo'),
    (gen_random_uuid(), pv, ea, null, 'curp', null, 'pendiente_confirmar', 'activo'),
  -- pb (Baja): un vencido que NO debe contar
    (gen_random_uuid(), pb, ea, null, 'ine', hoy - 50, 'disponible', 'activo'),
  -- p2 (otro cliente): un vencido
    (gen_random_uuid(), p2, e2, null, 'ine', hoy - 3, 'disponible', 'activo');
  for tp in select * from zz_b4_docs loop
    insert into public.documentos (id, tenant_id, personal_id, empresa_id, relacion_laboral_id, tipo_id, fecha_vencimiento, estado, anulado_motivo, anulado_en)
    values (tp.id, case when tp.persona = p2 then t2 else t1 end, tp.persona, tp.empresa, tp.rel,
            (select id from public.doc_tipos where tenant_id = case when tp.persona = p2 then t2 else t1 end and clave = tp.clave),
            tp.venc, tp.estado, case when tp.estado = 'anulado' then 'ZZ prueba' end, case when tp.estado = 'anulado' then now() end);
    if tp.archivo is not null then
      v := gen_random_uuid();
      insert into public.documento_versiones (id, tenant_id, documento_id, numero, nombre_original, mime_declarado, tamano_declarado,
                                              estado_archivo, subida_expira_en, sha256, tamano_bytes, confirmado_en)
      values (v, case when tp.persona = p2 then t2 else t1 end, tp.id, 1, 'zz.pdf', 'application/pdf', 100, tp.archivo, now() + interval '1 hour',
              case when tp.archivo <> 'pendiente_confirmar' then repeat('a', 64) end,
              case when tp.archivo <> 'pendiente_confirmar' then 100 end, case when tp.archivo <> 'pendiente_confirmar' then now() end);
      if tp.archivo <> 'pendiente_confirmar' then update public.documentos set version_vigente_id = v where id = tp.id; end if;
    end if;
  end loop;
  select id into d_const from zz_b4_docs where persona = pa and clave = 'constancia_fiscal';
  select id into d_acta from zz_b4_docs where persona = pa and clave = 'acta_nacimiento';
  execute 'set local session_replication_role = origin';

  -- ---------------- Llamada como Nómina del cliente 1 ----------------
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; j := public.doc_pendientes(null); execute 'reset role';
  ja := (select e from jsonb_array_elements(j->'empresas') e where e->>'id' = ea::text);
  jb := (select e from jsonb_array_elements(j->'empresas') e where e->>'id' = eb::text);

  -- Pendientes por persona como texto ordenado «clave:estado»
  create temporary table zz_b4_pend on commit drop as
    select (p->>'id')::uuid persona, t.clave, x->>'estado' estado, (x->>'dias')::int dias, x->>'regla' regla
      from jsonb_array_elements(j->'personas') p, jsonb_array_elements(p->'pendientes') x
      join public.doc_tipos t on t.id = (x->>'tipo_id')::uuid;

  -- A4 · R1: la persona en Baja no aparece y Suspendida sí cuenta
  if not exists (select 1 from jsonb_array_elements(j->'personas') p where p->>'id' = pb::text)
     and exists (select 1 from jsonb_array_elements(j->'personas') p where p->>'id' = ps::text)
     and (ja->>'personas')::int = 3 then
    pasa := pasa + 1; res := res || E'B4|A4 Baja no aparece ni cuenta; Suspendida sí; empresa A = 3 personas vigentes|PASA|\n';
  else falla := falla + 1; res := res || 'B4|A4 población|FALLA|personas A=' || coalesce(ja->>'personas', '?') || E'\n'; end if;

  -- A7 · R7: dos INE (vencida + vigente) → cumplido, la vencida no aparece; anulado no cuenta
  select string_agg(clave || ':' || estado, ' ' order by clave) into m from zz_b4_pend where persona = pa;
  if m = 'acta_nacimiento:vencido comprobante_domicilio:por_vencer constancia_fiscal:alerta curp:falta' then
    pasa := pasa + 1; res := res || 'B4|A7+R4-R6 persona A: ' || m || E' (INE con una vigente = cumplida; NSS con uno anulado = cumplido)|PASA|\n';
  else falla := falla + 1; res := res || 'B4|A7 persona A|FALLA|' || coalesce(m, '(nada)') || E'\n'; end if;

  -- A1 · A2: empresa B: INE opcional (no falta), constancia «no aplica» (ni falta ni vencida aunque haya un archivo vencido)
  select string_agg(clave || ':' || estado, ' ' order by clave) into m from zz_b4_pend where persona = ps;
  if m = 'comprobante_domicilio:falta contrato:alerta curp:falta nss:falta' then
    pasa := pasa + 1; res := res || 'B4|A1+A2+A5 persona S (empresa B): ' || m || E' — INE opcional y constancia «no aplica» no cuentan; contrato no disponible = alerta|PASA|\n';
  else falla := falla + 1; res := res || 'B4|A1/A2 persona S|FALLA|' || coalesce(m, '(nada)') || E'\n'; end if;

  -- A3 · R6: cortes (vence hoy → por vencer; vence en dias_aviso → por vencer; opcional en dias_aviso+1 → no aparece; subida incompleta → falta)
  select string_agg(clave || ':' || estado || coalesce('(' || dias || ')', ''), ' ' order by clave) into m from zz_b4_pend where persona = pv;
  if m = 'comprobante_domicilio:por_vencer(90) constancia_fiscal:falta contrato:falta curp:falta ine:por_vencer(0) nss:falta' then
    pasa := pasa + 1; res := res || 'B4|A3 cortes de fecha persona V: ' || m || E' (acta a 31 días con aviso de 30 no aparece)|PASA|\n';
  else falla := falla + 1; res := res || 'B4|A3 cortes|FALLA|' || coalesce(m, '(nada)') || E'\n'; end if;

  -- R10: persona sin relación vigente → marca informativa; solo tipos personales
  select string_agg(clave || ':' || estado, ' ' order by clave) into m from zz_b4_pend where persona = pn;
  if m = 'comprobante_domicilio:falta constancia_fiscal:falta curp:falta ine:falta nss:falta'
     and (select (p->>'sin_relacion')::boolean from jsonb_array_elements(j->'personas') p where p->>'id' = pn::text)
     and (ja->>'sin_relacion')::int = 1 then
    pasa := pasa + 1; res := res || E'B4|R10 persona sin relación laboral: 5 personales faltan, contrato no se exige, marca «sin relación»|PASA|\n';
  else falla := falla + 1; res := res || 'B4|R10 sin relación|FALLA|' || coalesce(m, '(nada)') || E'\n'; end if;

  -- A8 · R8: cifras por empresa contra la semilla (escritas a mano)
  m := format('A personas=%s exig=%s cumpl=%s pct=%s pend=%s faltan=%s venc=%s pv=%s alerta=%s | B personas=%s exig=%s cumpl=%s pct=%s faltan=%s alerta=%s',
              ja->>'personas', ja->>'exigibles', ja->>'cumplidos', ja->>'porcentaje', ja->>'personas_pendientes', ja->>'faltan', ja->>'vencidos',
              ja->>'por_vencer', ja->>'alertas', jb->>'personas', jb->>'exigibles', jb->>'cumplidos', jb->>'porcentaje', jb->>'faltan', jb->>'alertas');
  -- A: pa 6 exigibles (4 cumplidos: INE, comprobante por vencer, NSS, contrato) · pv 6 (2: INE y comprobante por vencer) · pn 5 (0) → 6/17 = 35.3 %
  -- B: ps 4 exigibles (curp, comprobante, nss, contrato), 0 cumplidos
  if m = 'A personas=3 exig=17 cumpl=6 pct=35.3 pend=3 faltan=10 venc=1 pv=3 alerta=1 | B personas=1 exig=4 cumpl=0 pct=0.0 faltan=3 alerta=1' then
    pasa := pasa + 1; res := res || 'B4|A8 cifras por empresa = semilla: ' || m || E'|PASA|\n';
  else falla := falla + 1; res := res || 'B4|A8 cifras|FALLA|' || m || E'\n'; end if;

  -- A8 (consulta independiente): los «falta» de la función = obligatorios exigibles sin documento entregado, contados
  -- uno por uno con doc__regla y doc__estado (sin usar la función)
  select count(*) into n
    from public.personal p
    join public.doc_tipos t on t.tenant_id = p.tenant_id and t.activo and not t.de_baja
    left join public.relaciones_laborales r on r.personal_id = p.id and r.estado = 'vigente'
   where p.tenant_id = t1 and p.estatus in ('Activo', 'Suspendido')
     and (t.ambito = 'persona' or r.id is not null)
     and public.doc__regla(t.id, case when t.ambito = 'relacion' then r.empresa_id else p.empresa_id end) = 'obligatorio'
     and not exists (select 1 from public.documentos d where d.personal_id = p.id and d.tipo_id = t.id and d.estado = 'activo'
                       and (t.ambito = 'persona' and d.relacion_laboral_id is null or d.relacion_laboral_id = r.id)
                       and public.doc__estado(d.id) in ('entregado', 'por_vencer', 'vencido', 'modificado', 'no_disponible'));
  if n = (ja->>'faltan')::int + (jb->>'faltan')::int then
    pasa := pasa + 1; res := res || 'B4|A8 consulta independiente de faltantes = función (' || n || E')|PASA|\n';
  else falla := falla + 1; res := res || 'B4|A8 independiente|FALLA|independiente=' || n || ' función=' || ((ja->>'faltan')::int + (jb->>'faltan')::int) || E'\n'; end if;

  -- Filtro por empresa
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; jp := public.doc_pendientes(eb); execute 'reset role';
  if jsonb_array_length(jp->'personas') = 1 and jp->'personas'->0->>'id' = ps::text and jsonb_array_length(jp->'empresas') = 1 then
    pasa := pasa + 1; res := res || E'B4|F1 filtro por empresa (Administrador): solo la empresa B y su persona|PASA|\n';
  else falla := falla + 1; res := res || 'B4|F1 filtro empresa|FALLA|' || jsonb_array_length(jp->'personas') || E'\n'; end if;

  -- A6: nueva versión vigente y fecha nueva → sale de la lista; alerta resuelta con versión disponible
  execute 'set local session_replication_role = replica';
  v := gen_random_uuid();
  insert into public.documento_versiones (id, tenant_id, documento_id, numero, nombre_original, mime_declarado, tamano_declarado, estado_archivo, subida_expira_en, sha256, tamano_bytes, confirmado_en)
  values (v, t1, d_const, 2, 'zz2.pdf', 'application/pdf', 100, 'disponible', now(), repeat('b', 64), 100, now());
  update public.documentos set version_vigente_id = v where id = d_const;
  v := gen_random_uuid();
  insert into public.documento_versiones (id, tenant_id, documento_id, numero, nombre_original, mime_declarado, tamano_declarado, estado_archivo, subida_expira_en, sha256, tamano_bytes, confirmado_en)
  values (v, t1, d_acta, 2, 'zz2.pdf', 'application/pdf', 100, 'disponible', now(), repeat('c', 64), 100, now());
  update public.documentos set version_vigente_id = v, fecha_vencimiento = hoy + 365 where id = d_acta;
  execute 'set local session_replication_role = origin';
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; jp := public.doc_pendientes(ea); execute 'reset role';
  select string_agg(t.clave || ':' || (x->>'estado'), ' ' order by t.clave) into m
    from jsonb_array_elements(jp->'personas') p, jsonb_array_elements(p->'pendientes') x join public.doc_tipos t on t.id = (x->>'tipo_id')::uuid
   where p->>'id' = pa::text;
  if m = 'comprobante_domicilio:por_vencer curp:falta'
     and (select (e->>'cumplidos')::int from jsonb_array_elements(jp->'empresas') e) = 7 then
    pasa := pasa + 1; res := res || E'B4|A6 nueva versión vigente: la constancia (alerta) pasa a cumplida y el acta vencida sale; cumplidos 6→7|PASA|\n';
  else falla := falla + 1; res := res || 'B4|A6 nueva versión|FALLA|' || coalesce(m, '(nada)') || E'\n'; end if;

  -- A10: permisos por rol y aislamiento
  m := '';
  foreach v in array array[c1, k1] loop
    perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
    begin execute 'set local role authenticated'; perform public.doc_pendientes(null); execute 'reset role'; m := m || 'rol aceptado;';
    exception when others then execute 'reset role'; if sqlstate <> '42501' then m := m || sqlerrm || ';'; end if; end;
  end loop;
  if has_function_privilege('anon', 'public.doc_pendientes(uuid)', 'execute') then m := m || 'anon con EXECUTE;'; end if;
  if has_function_privilege('public', 'public.doc_pendientes(uuid)', 'execute') then m := m || 'public con EXECUTE;'; end if;
  if m = '' then pasa := pasa + 1; res := res || E'B4|A10 Consulta y Coordinador rechazados con 42501; anon y public sin EXECUTE|PASA|\n';
  else falla := falla + 1; res := res || 'B4|A10 roles|FALLA|' || m || E'\n'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; jp := public.doc_pendientes(null);
  begin perform public.doc_pendientes(ea); m := 'empresa ajena aceptada'; exception when others then m := sqlstate; end;
  execute 'reset role';
  if jsonb_array_length(jp->'personas') = 1 and jp->'personas'->0->>'id' = p2::text and jsonb_array_length(jp->'empresas') = 1
     and jp->'empresas'->0->>'id' = e2::text and m = '42501'
     and not (jp::text like '%' || pa::text || '%') and not (jp::text like '%' || ea::text || '%') then
    pasa := pasa + 1; res := res || E'B4|A10 aislamiento: el Administrador del cliente 2 solo ve lo suyo; pedir la empresa del cliente 1 → 42501|PASA|\n';
  else falla := falla + 1; res := res || 'B4|A10 aislamiento|FALLA|' || m || E'\n'; end if;

  -- Solo lectura: la función no escribe nada
  select count(*) into n from public.documento_eventos where tenant_id in (t1, t2);
  if n = 0 then pasa := pasa + 1; res := res || E'B4|L1 solo lectura: sin eventos ni cambios por consultar|PASA|\n';
  else falla := falla + 1; res := res || 'B4|L1 solo lectura|FALLA|eventos=' || n || E'\n'; end if;

  -- Control negativo: si la función se expusiera a anon, A10 lo detecta
  execute 'grant execute on function public.doc_pendientes(uuid) to anon';
  ok := has_function_privilege('anon', 'public.doc_pendientes(uuid)', 'execute');
  execute 'revoke execute on function public.doc_pendientes(uuid) from anon';
  if ok then pasa := pasa + 1; res := res || E'B4|N1 control: EXECUTE para anon → A10 lo detecta|PASA|\n';
  else falla := falla + 1; res := res || E'B4|N1 control negativo no detectado|FALLA|\n'; end if;

  perform set_config('request.jwt.claims', '', true);
  raise exception E'BEEHUMAN_B4\n%RESUMEN|PASA %|FALLA %', res, pasa, falla;
end $BHB4$;
