-- =====================================================================
-- BeeHuman · Etapa 2 · P6/P7: roles, aislamiento y recorrido completo en DOS tenants
-- Todo ocurre dentro de UN bloque DO que termina SIEMPRE en «raise exception»:
-- PostgreSQL deshace todo (usuarios sintéticos, empresas, personas, periodos,
-- hojas, créditos, firmas, exportaciones). Los resultados viajan en el mensaje
-- del error, que empieza con «BEEHUMAN_P67».
-- Cada línea: <TIPO>|<clave>|<PASA/FALLA/NO CONCLUYENTE/INFO>|<detalle>
--   NO CONCLUYENTE = la prueba no podía fallar con los datos disponibles; no cuenta como aprobada.
-- Requiere Etapa 2 instalada y al menos 2 tenants. Correr como postgres.
-- No contiene ni muestra datos personales: todo lo que crea es sintético.
-- =====================================================================
-- Sin configuración de sesión: todo lo que se fija aquí es local a la transacción (SET LOCAL / set_config(..., true)).
do $p67$
declare
  res text[] := '{}';
  ts uuid[];
  i int;
  -- por tenant (índice 1 y 2)
  E uuid[] := '{}'; S uuid[] := '{}'; CL uuid[] := '{}'; AR uuid[] := '{}'; PR uuid[] := '{}';
  PC uuid[] := '{}'; PX uuid[] := '{}'; PY uuid[] := '{}'; PZ uuid[] := '{}';
  RX uuid[] := '{}'; RY uuid[] := '{}'; RC uuid[] := '{}'; RZ uuid[] := '{}';
  UA uuid[] := '{}'; UN uuid[] := '{}'; UQ uuid[] := '{}'; UC uuid[] := '{}';
  HE uuid[] := '{}'; BO uuid[] := '{}'; DE uuid[] := '{}';
  PER uuid[] := '{}'; H uuid[] := '{}'; V uuid[] := '{}'; CR uuid[] := '{}'; H2 uuid[] := '{}';
  L date; x uuid; y uuid; H3 uuid; n bigint; j jsonb; huella text; det text; paso text;
  tb record; u record; ajenas bigint; posibles bigint; c bigint; fugas text; visto bigint; esperado bigint; mal int;
  roles text[] := array['administrador','nomina','consulta','coordinador'];
begin
  select array_agg(id order by id) into ts from (select id from public.tenants order by id limit 2) z;
  if coalesce(array_length(ts,1),0) < 2 then raise exception 'BEEHUMAN_P67|INICIO|-|FALLA|se necesitan 2 tenants'; end if;
  L := (date_trunc('week', public.hoy_mx() + 7))::date + 7 * 60;      -- lunes lejano: no choca con periodos reales
  res := res || format('INICIO|tenants|INFO|2 tenants (…%s, …%s); semana sintética desde %s', right(ts[1]::text,12), right(ts[2]::text,12), L);

  -- ===================== 1. Semilla sintética por tenant (como postgres) =====================
  for i in 1..2 loop
    E[i]:=gen_random_uuid(); S[i]:=gen_random_uuid(); CL[i]:=gen_random_uuid(); AR[i]:=gen_random_uuid(); PR[i]:=gen_random_uuid();
    PC[i]:=gen_random_uuid(); PX[i]:=gen_random_uuid(); PY[i]:=gen_random_uuid(); PZ[i]:=gen_random_uuid();
    RC[i]:=gen_random_uuid(); RX[i]:=gen_random_uuid(); RY[i]:=gen_random_uuid(); RZ[i]:=gen_random_uuid();
    UA[i]:=gen_random_uuid(); UN[i]:=gen_random_uuid(); UQ[i]:=gen_random_uuid(); UC[i]:=gen_random_uuid();
    HE[i]:=gen_random_uuid(); BO[i]:=gen_random_uuid(); DE[i]:=gen_random_uuid();
    begin
      execute 'set local session_replication_role = replica';   -- en Supabase set_config() no tiene permiso; SET sí
      insert into public.empresas (id, tenant_id, nombre) values (E[i], ts[i], 'P67 EMPRESA SINTETICA ' || i);
      insert into public.periodicidades (id, tenant_id, nombre, dias_default) values (S[i], ts[i], 'P67 SEMANAL ' || i, 7);
      insert into public.clasificaciones_personal (id, tenant_id, nombre) values (CL[i], ts[i], 'P67 IMSS ' || i);
      insert into public.areas (id, tenant_id, nombre) values (AR[i], ts[i], 'P67 AREA ' || i);
      insert into public.proyectos (id, tenant_id, nombre) values (PR[i], ts[i], 'P67 OBRA ' || i);
      insert into public.personal (id, tenant_id, empresa_id, nombre_completo, empleado_id, proyecto_id, area_id) values
        (PC[i], ts[i], E[i], 'P67 COORDINADOR ' || i, 'P67-C' || i, PR[i], AR[i]),
        (PX[i], ts[i], E[i], 'P67 PERSONA X ' || i, 'P67-X' || i, PR[i], AR[i]),
        (PY[i], ts[i], E[i], 'P67 PERSONA Y ' || i, 'P67-Y' || i, PR[i], AR[i]),
        (PZ[i], ts[i], E[i], 'P67 PERSONA Z ' || i, 'P67-Z' || i, PR[i], AR[i]);
      insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, estado, numero_interno) values
        (RC[i], ts[i], PC[i], E[i], '2025-01-01', 'vigente', 'P67-C' || i), (RX[i], ts[i], PX[i], E[i], '2025-01-01', 'vigente', 'P67-X' || i),
        (RY[i], ts[i], PY[i], E[i], '2025-01-01', 'vigente', 'P67-Y' || i), (RZ[i], ts[i], PZ[i], E[i], '2025-01-01', 'vigente', 'P67-Z' || i);
      insert into public.personal_registros_pago (tenant_id, personal_id, relacion_laboral_id, empresa_id, clasificacion_id, periodicidad_id,
          sueldo, modalidad_sueldo, dias_periodo, fecha_inicio, activo) values
        (ts[i], PC[i], RC[i], E[i], CL[i], S[i], 7000, 'bruto', 7, '2025-01-01', true),
        (ts[i], PX[i], RX[i], E[i], CL[i], S[i], 3500, 'bruto', 7, '2025-01-01', true),
        (ts[i], PY[i], RY[i], E[i], CL[i], S[i], 2800, 'bruto', 7, '2025-01-01', true),
        (ts[i], PZ[i], RZ[i], E[i], CL[i], S[i], 2100, 'bruto', 7, '2025-01-01', true);
      insert into auth.users (id, email) values (UA[i], 'p67-admin-' || i || '@beehuman.invalid'), (UN[i], 'p67-nomina-' || i || '@beehuman.invalid'),
        (UQ[i], 'p67-consulta-' || i || '@beehuman.invalid'), (UC[i], 'p67-coord-' || i || '@beehuman.invalid');
      insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id) values
        (UA[i], ts[i], 'administrador', null), (UN[i], ts[i], 'nomina', null), (UQ[i], ts[i], 'consulta', null), (UC[i], ts[i], 'coordinador', PC[i]);
      execute 'set local session_replication_role = origin';
      res := res || format('SEMILLA|T%s|PASA|empresa, periodicidad, clasificación, área, proyecto, 4 personas con relación y esquema, 4 usuarios (admin, nómina, consulta, coordinador)', i);
    exception when others then
      res := res || format('SEMILLA|T%s|FALLA|%s', i, sqlerrm);
    end;
  end loop;

  -- ===================== 2. Recorrido completo en cada tenant (como cada rol) =====================
  for i in 1..2 loop
    -- parámetros, concepto y tarifa (administrador)
    paso := 'parámetros, conceptos y tarifa (administrador)';
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', UA[i])::text, true); execute 'set local role authenticated';
      insert into public.inc_parametros (empresa_id, tenant_id, inicio_historial, responsable_nomina_user, responsable_rh_user)
        values (E[i], ts[i], '2025-01-01', UN[i], UA[i]);
      insert into public.inc_conceptos (id, tenant_id, empresa_id, nombre, abreviatura, unidad, tipo, modo, tarifa, factor, orden) values
        (HE[i], ts[i], E[i], 'P67 Horas extra', 'HE', 'horas', 'horas_extra', 'beehuman', null, 2, 1),
        (BO[i], ts[i], E[i], 'P67 Bono', 'BON', 'importe', 'otro', 'tarifa', 1, null, 2),
        (DE[i], ts[i], E[i], 'P67 Descuento', 'DES', 'importe', 'descuento', 'tarifa', 1, null, 3);
      insert into public.inc_tarifas_area (tenant_id, concepto_id, area_id, tarifa) values (ts[i], BO[i], AR[i], 1);
      execute 'reset role';
      res := res || format('RECORRIDO|T%s 01 %s|PASA|-', i, paso);
    exception when others then res := res || format('RECORRIDO|T%s 01 %s|FALLA|%s', i, paso, sqlerrm); end;

    paso := 'asignaciones del coordinador (nómina)';
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', UN[i])::text, true); execute 'set local role authenticated';
      perform public.inc_registrar_asignacion(PX[i], PC[i], '2025-01-01', 'P67');
      perform public.inc_registrar_asignacion(PY[i], PC[i], '2025-01-01', 'P67');
      perform public.inc_registrar_asignacion(PZ[i], PC[i], '2025-01-01', 'P67');
      execute 'reset role';
      res := res || format('RECORRIDO|T%s 02 %s|PASA|3 asignaciones', i, paso);
    exception when others then res := res || format('RECORRIDO|T%s 02 %s|FALLA|%s', i, paso, sqlerrm); end;

    paso := 'crédito activo (nómina)';
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', UN[i])::text, true); execute 'set local role authenticated';
      CR[i] := public.cred_guardar(null, jsonb_build_object('personal_id', PX[i], 'tipo', 'prestamo', 'referencia', 'P67-PR-' || i,
                 'relacion_laboral_id', RX[i], 'fecha_inicio', L, 'periodicidad_id', S[i], 'importe_periodo', 300, 'monto_total', 100000), null);
      if (select estado from public.cred_creditos where id = CR[i]) <> 'activo' then
        perform public.cred_cambiar_estado(CR[i], 'activo', L, 'Alta P67');
      end if;
      execute 'reset role';
      res := res || format('RECORRIDO|T%s 03 %s|PASA|-', i, paso);
    exception when others then res := res || format('RECORRIDO|T%s 03 %s|FALLA|%s', i, paso, sqlerrm); end;

    paso := 'periodo (nómina)';
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', UN[i])::text, true); execute 'set local role authenticated';
      PER[i] := public.inc_crear_periodo(E[i], S[i], L, L + 6);
      execute 'reset role';
      res := res || format('RECORRIDO|T%s 04 %s|PASA|%s a %s', i, paso, L, L + 6);
    exception when others then res := res || format('RECORRIDO|T%s 04 %s|FALLA|%s', i, paso, sqlerrm); end;

    paso := 'hoja, captura y envío (coordinador)';
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', UC[i])::text, true); execute 'set local role authenticated';
      H[i] := public.inc_abrir_hoja(PER[i], null);
      insert into public.inc_celdas (hoja_id, personal_id, fecha, codigo) values (H[i], PX[i], L, 'F');
      insert into public.inc_cantidades (hoja_id, personal_id, fecha, concepto_id, cantidad) values
        (H[i], PX[i], L + 1, HE[i], 2), (H[i], PY[i], L + 1, BO[i], 150);
      insert into public.inc_cantidades (hoja_id, personal_id, fecha, concepto_id, cantidad, motivo) values (H[i], PX[i], L + 4, DE[i], 50, 'P67 herramienta');
      insert into public.inc_observaciones (hoja_id, personal_id, texto) values (H[i], PX[i], 'P67 observación');
      V[i] := public.inc_enviar_hoja(H[i], null);
      execute 'reset role';
      res := res || format('RECORRIDO|T%s 05 %s|PASA|-', i, paso);
    exception when others then res := res || format('RECORRIDO|T%s 05 %s|FALLA|%s', i, paso, sqlerrm); end;

    paso := 'bandeja de envíos: abrir y atender (nómina)';
    begin
      select id into x from public.inc_eventos where version_id = V[i] and tipo in ('envio','complemento') limit 1;
      perform set_config('request.jwt.claims', json_build_object('sub', UN[i])::text, true); execute 'set local role authenticated';
      perform public.inc_envio_abrir(x);
      perform public.inc_envio_atender(x, 'P67 atendido');
      execute 'reset role';
      res := res || format('RECORRIDO|T%s 06 %s|PASA|-', i, paso);
    exception when others then res := res || format('RECORRIDO|T%s 06 %s|FALLA|%s', i, paso, sqlerrm); end;

    paso := 'sueldo manual, importes y descuentos decididos (nómina)';
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', UN[i])::text, true); execute 'set local role authenticated';
      perform public.inc_capturar_sueldo_manual(PER[i], PY[i], 410);
      perform public.cred_descuentos_periodo(PER[i]);
      perform public.inc_aceptar_sugeridos(V[i]);
      select im.id into x from public.inc_importes im where im.version_id = V[i] and im.final is not null order by im.id limit 1;
      perform public.inc_decidir_importe(x, (select final from public.inc_importes where id = x) + 1, 'P67 ajuste');
      select d.id into y from public.cred_descuentos d where d.periodo_id = PER[i] order by d.id limit 1;
      perform public.cred_decidir_descuento(y, 250, 'P67 ajuste');
      execute 'reset role';
      res := res || format('RECORRIDO|T%s 07 %s|PASA|-', i, paso);
    exception when others then res := res || format('RECORRIDO|T%s 07 %s|FALLA|%s', i, paso, sqlerrm); end;

    paso := 'firma de Nómina y firma de RH';
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', UN[i])::text, true); execute 'set local role authenticated';
      j := public.inc_firma_periodo_estado(PER[i], null);
      perform public.inc_firmar_periodo(PER[i], j -> 'huella_actual' ->> 'total');
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub', UA[i])::text, true); execute 'set local role authenticated';
      perform public.inc_firmar_hoja(H[i], 'rh');
      execute 'reset role';
      res := res || format('RECORRIDO|T%s 08 %s|PASA|-', i, paso);
    exception when others then res := res || format('RECORRIDO|T%s 08 %s|FALLA|%s', i, paso, sqlerrm); end;

    paso := 'Excel oficial y procesamiento (nómina)';
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', UN[i])::text, true); execute 'set local role authenticated';
      j := public.inc_exportacion_canonica(PER[i]);
      perform public.inc_marcar_procesado(PER[i]);
      execute 'reset role';
      res := res || format('RECORRIDO|T%s 09 %s|PASA|formato %s', i, paso, j ->> 'formato');
    exception when others then res := res || format('RECORRIDO|T%s 09 %s|FALLA|%s', i, paso, sqlerrm); end;

    paso := 'complemento posterior al procesamiento (coordinador) y aviso en bandeja';
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', UC[i])::text, true); execute 'set local role authenticated';
      H2[i] := public.inc_abrir_hoja(PER[i], H[i]);
      insert into public.inc_cantidades (hoja_id, personal_id, fecha, concepto_id, cantidad) values (H2[i], PX[i], L + 2, HE[i], 1);
      perform public.inc_enviar_hoja(H2[i], null);
      execute 'reset role';
      select count(*) into n from public.inc_hojas where id = H2[i] and posterior_procesamiento;
      if n <> 1 then raise exception 'el complemento no quedó marcado como posterior al procesamiento'; end if;
      res := res || format('RECORRIDO|T%s 10 %s|PASA|-', i, paso);
    exception when others then res := res || format('RECORRIDO|T%s 10 %s|FALLA|%s', i, paso, sqlerrm); end;
  end loop;

  -- ===================== 3. Roles y aislamiento =====================
  -- D1: anon no lee ninguna tabla inc/cred
  for tb in select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and (relname like 'inc\_%' or relname like 'cred\_%') order by 1 loop
    begin
      execute 'set local role anon';
      execute format('select 1 from public.%I limit 1', tb.relname);
      execute 'reset role';
      res := res || format('D1|anon %s|FALLA|anon pudo leer', tb.relname);
    exception when insufficient_privilege then
      res := res || format('D1|anon %s|PASA|rechazado', tb.relname);
    end;
  end loop;

  -- D3: por tabla, ningún usuario sintético ve filas de otro tenant
  for tb in select c2.relname from pg_class c2 where c2.relnamespace='public'::regnamespace and c2.relkind='r' and (c2.relname like 'inc\_%' or c2.relname like 'cred\_%')
              and exists (select 1 from information_schema.columns where table_schema='public' and table_name=c2.relname and column_name='tenant_id') order by 1 loop
    posibles := 0; fugas := '';
    for i in 1..2 loop
      execute format('select count(*) from public.%I where tenant_id <> %L', tb.relname, ts[i]) into c;
      posibles := posibles + c;
      for u in select * from (values ('administrador', UA[i]), ('nomina', UN[i]), ('consulta', UQ[i]), ('coordinador', UC[i])) v(rol, uid) loop
        perform set_config('request.jwt.claims', json_build_object('sub', u.uid)::text, true); execute 'set local role authenticated';
        begin
          execute format('select count(*) from public.%I where tenant_id <> %L', tb.relname, ts[i]) into ajenas;
        exception when insufficient_privilege then ajenas := 0; end;
        execute 'reset role';
        if ajenas > 0 then fugas := fugas || 'T' || i || ' ' || u.rol || '=' || ajenas || ' '; end if;
      end loop;
    end loop;
    res := res || format('D3|aislamiento %s|%s|%s', tb.relname,
      case when fugas <> '' then 'FALLA' when posibles > 0 then 'PASA' else 'NO CONCLUYENTE' end,
      case when fugas <> '' then 'filas de otro tenant visibles: ' || fugas
           when posibles > 0 then '0 filas ajenas visibles para 8 usuarios; ' || posibles || ' filas ajenas existían'
           else 'sin filas de otro tenant; la prueba no podía fallar' end);
  end loop;

  -- D4: visibilidad por rol dentro de cada tenant
  for i in 1..2 loop
    mal := 0; det := '';
    for u in select * from (values ('administrador', UA[i]), ('nomina', UN[i]), ('consulta', UQ[i]), ('coordinador', UC[i])) v(rol, uid) loop
      perform set_config('request.jwt.claims', json_build_object('sub', u.uid)::text, true); execute 'set local role authenticated';
      select count(*) into visto from public.inc_asignaciones;
      execute 'reset role';
      esperado := case u.rol when 'consulta' then 0
                             when 'coordinador' then (select count(*) from public.inc_asignaciones where coordinador_id = PC[i])
                             else (select count(*) from public.inc_asignaciones where tenant_id = ts[i]) end;
      det := det || u.rol || '=' || visto || '/' || esperado || ' ';
      if visto <> esperado then mal := mal + 1; end if;
    end loop;
    res := res || format('D4|asignaciones por rol T%s|%s|visto/esperado: %s', i,
      case when mal > 0 then 'FALLA' when (select count(*) from public.inc_asignaciones where tenant_id = ts[i]) = 0 then 'NO CONCLUYENTE' else 'PASA' end, det);

    mal := 0; det := '';
    for tb in select * from (values ('cred_creditos'), ('cred_descuentos'), ('cred_movimientos'), ('inc_importes'), ('inc_sueldos_manuales')) v(relname) loop
      for u in select * from (values ('consulta', UQ[i]), ('coordinador', UC[i])) v(rol, uid) loop
        perform set_config('request.jwt.claims', json_build_object('sub', u.uid)::text, true); execute 'set local role authenticated';
        begin execute format('select count(*) from public.%I', tb.relname) into visto;
        exception when insufficient_privilege then visto := 0; end;
        execute 'reset role';
        execute format('select count(*) from public.%I where tenant_id = %L', tb.relname, ts[i]) into esperado;
        if esperado = 0 then det := det || tb.relname || ' sin filas; '; mal := mal + 100; end if;
        if visto > 0 then det := det || tb.relname || ' ' || u.rol || '=' || visto || '; '; mal := mal + 1; end if;
      end loop;
    end loop;
    res := res || format('D4|consulta y coordinador no ven créditos ni importes T%s|%s|%s', i,
      case when mal % 100 > 0 then 'FALLA' when mal >= 100 then 'NO CONCLUYENTE' else 'PASA' end, coalesce(nullif(det,''), '0 filas visibles en 5 tablas con datos'));
  end loop;

  -- D5: escrituras fuera de rol o de tenant
  det := ''; mal := 0;
  perform set_config('request.jwt.claims', json_build_object('sub', UN[1])::text, true); execute 'set local role authenticated';
  begin perform public.inc_crear_periodo(E[2], S[2], L + 14, L + 20); det := det || 'nómina T1 creó periodo en T2; '; mal := mal + 1;
  exception when others then if sqlerrm not like '%fuera de tu organizaci%' then det := det || 'periodo en T2 rechazado por otra causa: ' || sqlerrm || '; '; mal := mal + 1; end if; end;
  update public.inc_parametros set jornada_horas = jornada_horas where tenant_id = ts[2];
  get diagnostics n = row_count; if n > 0 then det := det || 'nómina T1 modificó parámetros de T2; '; mal := mal + 1; end if;
  execute 'reset role';
  if not exists (select 1 from public.inc_parametros where tenant_id = ts[2]) then det := det || 'T2 sin parámetros (no concluyente); '; mal := mal + 100; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', UQ[1])::text, true); execute 'set local role authenticated';
  begin insert into public.inc_conceptos (tenant_id, empresa_id, nombre, abreviatura, unidad, tipo, modo, tarifa, factor, orden)
          values (ts[1], E[1], 'P67 indebido', 'ZZ', 'importe', 'otro', 'tarifa', 1, null, 9);
        det := det || 'consulta insertó concepto; '; mal := mal + 1;
  exception when insufficient_privilege then null;
            when others then det := det || 'concepto rechazado por otra causa: ' || sqlerrm || '; '; mal := mal + 1; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', UC[1])::text, true); execute 'set local role authenticated';
  begin perform public.inc_crear_periodo(E[1], S[1], L + 14, L + 20); det := det || 'coordinador creó periodo; '; mal := mal + 1;
  exception when others then if sqlerrm not like '%sin permiso%' then det := det || 'coordinador rechazado por otra causa: ' || sqlerrm || '; '; mal := mal + 1; end if; end;
  execute 'reset role';
  -- Captura del coordinador de T1 en una hoja EDITABLE de T2: solo cuenta como rechazo correcto si lo detiene la
  -- protección de acceso (RLS, SQLSTATE 42501). Cualquier otra causa es FALLA (la prueba no demostraría el aislamiento).
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', UC[2])::text, true); execute 'set local role authenticated';
    H3 := public.inc_abrir_hoja(PER[2], H[2]);                 -- complemento en borrador del coordinador de T2
    execute 'reset role';
  exception when others then H3 := null; det := det || 'no se pudo abrir hoja editable en T2 (no concluyente): ' || sqlerrm || '; '; mal := mal + 100; end;
  if H3 is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', UC[1])::text, true); execute 'set local role authenticated';
    begin
      insert into public.inc_cantidades (hoja_id, personal_id, fecha, concepto_id, cantidad) values (H3, PX[2], L + 3, HE[2], 1);
      det := det || 'coordinador T1 capturó en hoja de T2; '; mal := mal + 1;
    exception
      when insufficient_privilege then
        if sqlerrm not like '%row-level security%' then det := det || 'captura ajena rechazada con 42501 pero sin RLS: ' || sqlerrm || '; '; mal := mal + 1; end if;
      when others then det := det || 'captura ajena rechazada por otra causa (' || sqlstate || '): ' || sqlerrm || '; '; mal := mal + 1;
    end;
    execute 'reset role';
  end if;
  res := res || format('D5|escrituras fuera de rol o de tenant|%s|%s', case when mal % 100 > 0 then 'FALLA' when mal >= 100 then 'NO CONCLUYENTE' else 'PASA' end,
    coalesce(nullif(det,''), '5 intentos rechazados por la protección esperada (periodo en otro tenant, parámetros de otro tenant, concepto por consulta, periodo por coordinador, captura en hoja editable ajena por RLS)'));

  -- ===================== 4. Cierre: todo se deshace =====================
  raise exception using message = 'BEEHUMAN_P67' || chr(10) || array_to_string(res, chr(10));
end $p67$;
