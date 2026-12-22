-- =====================================================================
-- Cierre B6 · Vacaciones · pruebas de base de datos (diseño v2 §6.1, criterios 1–10; 11 = integridad con relaciones de baja).
-- Un solo bloque DO que termina con RAISE EXCEPTION: TODO se revierte (también si un día se corre en beehuman-pruebas).
-- Datos FICTICIOS en dos clientes ZZ_B6. Las cifras esperadas se escriben a mano desde la LFT y la semilla
-- (no se derivan de las funciones que se prueban).
-- =====================================================================
do $BHB6$
declare
  t1 uuid := '0bb60000-0000-4000-8000-0000000000a1'; t2 uuid := '0bb60000-0000-4000-8000-0000000000a2';
  ea uuid := gen_random_uuid(); e2 uuid := gen_random_uuid(); pr1 uuid := gen_random_uuid();
  -- personas
  pk uuid := gen_random_uuid(); pk2 uuid := gen_random_uuid(); pw uuid := gen_random_uuid(); px uuid := gen_random_uuid();
  pn uuid := gen_random_uuid(); pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); pc uuid := gen_random_uuid();
  pd uuid := gen_random_uuid(); pe_ uuid := gen_random_uuid(); pf uuid := gen_random_uuid(); pg uuid := gen_random_uuid();
  ph uuid := gen_random_uuid(); ph2 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
  -- relaciones
  rk uuid := gen_random_uuid(); rk2 uuid := gen_random_uuid(); rw uuid := gen_random_uuid(); rx uuid := gen_random_uuid();
  rn uuid := gen_random_uuid(); ra uuid := gen_random_uuid(); rb uuid := gen_random_uuid(); rc uuid := gen_random_uuid();
  rd uuid := gen_random_uuid(); re uuid := gen_random_uuid(); rf uuid := gen_random_uuid(); rg uuid := gen_random_uuid();
  rh uuid := gen_random_uuid(); rh2 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid();
  -- usuarios
  a1 uuid := gen_random_uuid(); n1 uuid := gen_random_uuid(); c1 uuid := gen_random_uuid(); k1 uuid := gen_random_uuid();
  k2 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  hoy date := public.hoy_mx();
  p1 uuid := gen_random_uuid(); p2_ uuid := gen_random_uuid(); p3 uuid := gen_random_uuid(); p4 uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid(); h3 uuid := gen_random_uuid(); h4 uuid := gen_random_uuid(); hh uuid; hc uuid;
  s1 uuid; s2 uuid; s3 uuid; s4 uuid; s5 uuid; s6 uuid; s7 uuid; s8 uuid; s9 uuid; si_ uuid; sj uuid; sr uuid; sx uuid;
  j jsonb; m text; t text; n int; ok boolean; hu1 jsonb; hu2 jsonb; x record;
  -- sección 11 (relaciones de baja)
  pz uuid := gen_random_uuid(); py uuid := gen_random_uuid(); rzb uuid := gen_random_uuid(); rzb2 uuid := gen_random_uuid();
  rzv uuid := gen_random_uuid(); ry uuid := gen_random_uuid(); sz uuid; sya uuid; syb uuid; syc uuid; syd uuid; sye uuid; syf uuid; dbz date;
  res text := '';
begin
  if exists (select 1 from public.tenants where id in (t1, t2)) then
    raise exception 'BEEHUMAN_B6_ABORTADO: ya existen los clientes de prueba ZZ_B6 (residuo).';
  end if;
  if to_regprocedure('public.vac_solicitar(uuid,date[],text,boolean,text)') is null then
    raise exception 'BEEHUMAN_B6_ABORTADO: la migración B6 no está aplicada en esta base.';
  end if;

  -- Ayudantes (temporales, se revierten con todo lo demás)
  execute $f$create function pg_temp.zz_ok(p boolean, p_nombre text, p_det text default '') returns text language sql as
    $q$ select 'B6|' || p_nombre || '|' || case when coalesce(p, false) then 'PASA' else 'FALLA' end || '|' || coalesce(p_det, '') || E'\n' $q$$f$;
  -- Ejecuta p_sql como el usuario p_uid (rol authenticated). Devuelve el resultado como texto, u «ERR:<sqlstate>:<mensaje>».
  execute $f$create function pg_temp.zz_como(p_uid uuid, p_sql text) returns text language plpgsql as $q$
    declare r text;
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
      begin
        execute 'set local role authenticated';
        execute p_sql into r;
        execute 'reset role';
        return coalesce(nullif(r, ''), 'ok');
      exception when others then
        return 'ERR:' || sqlstate || ':' || sqlerrm;
      end;
    end $q$$f$;

  -- ---------------- Semilla ficticia ----------------
  execute 'set local session_replication_role = replica';
  insert into public.tenants (id, nombre) values (t1, 'ZZ_B6_T1'), (t2, 'ZZ_B6_T2');
  insert into public.empresas (id, tenant_id, nombre) values (ea, t1, 'ZZ_B6 EMPRESA A'), (e2, t2, 'ZZ_B6 EMPRESA T2');
  insert into public.proyectos (id, tenant_id, nombre) values (pr1, t1, 'ZZ_B6 PROYECTO 1');
  insert into public.personal (id, tenant_id, nombre_completo, empresa_id, estatus, coordinador_id, dias_descanso) values
    (pk, t1, 'ZZ_B6 K COORDINADORA', ea, 'Activo', null, 'Dom'), (pk2, t1, 'ZZ_B6 K2 COORDINADOR', ea, 'Activo', null, 'Dom'),
    (pw, t1, 'ZZ_B6 W EQUIPO', ea, 'Activo', pk, 'Sáb,Dom'), (px, t1, 'ZZ_B6 X OTRO EQUIPO', ea, 'Activo', pk2, 'Dom'),
    (pn, t1, 'ZZ_B6 N SIN ASIGNACION', ea, 'Activo', pk, 'Dom'),
    (pa, t1, 'ZZ_B6 A 1 AÑO', ea, 'Activo', null, 'Dom'), (pb, t1, 'ZZ_B6 B 2 AÑOS', ea, 'Activo', null, 'Dom'),
    (pc, t1, 'ZZ_B6 C 5 AÑOS', ea, 'Activo', null, 'Dom'), (pd, t1, 'ZZ_B6 D 6 AÑOS', ea, 'Activo', null, 'Dom'),
    (pe_, t1, 'ZZ_B6 E 11 AÑOS', ea, 'Activo', null, 'Dom'), (pf, t1, 'ZZ_B6 F SALDO INICIAL', ea, 'Activo', null, 'Dom'),
    (pg, t1, 'ZZ_B6 G 11 MESES', ea, 'Activo', null, 'Dom'), (ph, t1, 'ZZ_B6 H SIN ANTIGUEDAD', ea, 'Activo', null, 'Dom'),
    (ph2, t1, 'ZZ_B6 H2 SIN ANTIGUEDAD CON SALDO', ea, 'Activo', null, 'Dom'), (p2, t2, 'ZZ_B6 T2 PERSONA', e2, 'Activo', null, 'Dom');
  insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, estado) values
    (rk, t1, pk, ea, hoy - interval '4 years', 'vigente'), (rk2, t1, pk2, ea, hoy - interval '4 years', 'vigente'),
    (rw, t1, pw, ea, hoy - interval '3 years', 'vigente'), (rx, t1, px, ea, hoy - interval '3 years', 'vigente'),
    (rn, t1, pn, ea, hoy - interval '3 years', 'vigente'),
    (ra, t1, pa, ea, hoy - interval '1 year', 'vigente'), (rb, t1, pb, ea, hoy - interval '2 years', 'vigente'),
    (rc, t1, pc, ea, hoy - interval '5 years', 'vigente'), (rd, t1, pd, ea, hoy - interval '6 years', 'vigente'),
    (re, t1, pe_, ea, hoy - interval '11 years', 'vigente'), (rf, t1, pf, ea, hoy - interval '6 years', 'vigente'),
    (rg, t1, pg, ea, hoy - interval '11 months', 'vigente'), (r2, t2, p2, e2, hoy - interval '2 years', 'vigente');
  -- Sin fecha de antigüedad: relaciones migradas sin dato (como en la carga inicial)
  insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, fecha_ingreso_origen, migrado, pendientes_migracion, estado) values
    (rh, t1, ph, ea, null, 'sin_dato', true, '{sin_fecha_ingreso}', 'vigente'), (rh2, t1, ph2, ea, null, 'sin_dato', true, '{sin_fecha_ingreso}', 'vigente');
  insert into auth.users (id, email) values (a1, 'zz-b6-admin1@beehuman.invalid'), (n1, 'zz-b6-nomina1@beehuman.invalid'),
    (c1, 'zz-b6-consulta1@beehuman.invalid'), (k1, 'zz-b6-coord1@beehuman.invalid'), (k2, 'zz-b6-coord2@beehuman.invalid'),
    (a2, 'zz-b6-admin2@beehuman.invalid');
  insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id, activo) values
    (a1, t1, 'administrador', null, true), (n1, t1, 'nomina', null, true), (c1, t1, 'consulta', null, true),
    (k1, t1, 'coordinador', pk, true), (k2, t1, 'coordinador', pk2, true), (a2, t2, 'administrador', null, true);
  insert into public.inc_asignaciones (tenant_id, personal_id, coordinador_id, desde, origen) values
    (t1, pw, pk, hoy - 400, 'carga_inicial'), (t1, px, pk2, hoy - 400, 'carga_inicial');
  insert into public.inc_parametros (empresa_id, tenant_id, inicio_historial) values (ea, t1, hoy - 1000);
  insert into public.inc_periodos (id, tenant_id, empresa_id, inicio, fin) values
    (p1, t1, ea, hoy + 20, hoy + 33), (p2_, t1, ea, hoy + 40, hoy + 50), (p3, t1, ea, hoy + 60, hoy + 70), (p4, t1, ea, hoy + 80, hoy + 90);
  insert into public.inc_hojas (id, tenant_id, periodo_id, coordinador_id, tipo, hoja_raiz_id, estado) values
    (h1, t1, p1, pk, 'normal', h1, 'borrador'), (h3, t1, p3, pk, 'normal', h3, 'borrador'), (h4, t1, p4, pk, 'normal', h4, 'procesada');
  execute 'set local session_replication_role = origin';
  -- Capturas del coordinador (por la política y el disparador, como en la app)
  m := pg_temp.zz_como(k1, format($s$insert into public.inc_celdas (hoja_id, personal_id, fecha, codigo) values (%L, %L, %L, 'F'), (%L, %L, %L, 'I') returning 'ok'$s$,
         h1, pw, hoy + 21, h3, pw, hoy + 63));
  m := m || pg_temp.zz_como(k1, format($s$insert into public.inc_celdas (hoja_id, personal_id, fecha, proyecto_id) values (%L, %L, %L, %L), (%L, %L, %L, %L) returning 'ok'$s$,
         h1, pw, hoy + 22, pr1, h3, pw, hoy + 62, pr1));
  res := res || pg_temp.zz_ok(m = 'okok', 'S0 semilla: capturas del coordinador en sus hojas', m);
  m := pg_temp.zz_como(k1, format('select public.inc_enviar_hoja(%L)::text', h3));
  execute 'set local session_replication_role = replica';
  insert into public.inc_celdas (tenant_id, hoja_id, hoja_raiz_id, periodo_id, es_normal, personal_id, fecha, codigo, relacion_laboral_id)
  values (t1, h4, h4, p4, true, pw, hoy + 81, 'D', rw);
  execute 'set local session_replication_role = origin';
  res := res || pg_temp.zz_ok(m not like 'ERR%' and (select estado from public.inc_hojas where id = h3) = 'enviada', 'S0 semilla: hoja del periodo 3 enviada con su versión', m);

  -- ---------------- 1. Tabla LFT ----------------
  res := res || pg_temp.zz_ok(public.vac_dias_lft(1) = 12 and public.vac_dias_lft(2) = 14 and public.vac_dias_lft(5) = 20
                               and public.vac_dias_lft(6) = 22 and public.vac_dias_lft(10) = 22 and public.vac_dias_lft(11) = 24
                               and public.vac_dias_lft(16) = 26 and public.vac_dias_lft(21) = 28 and public.vac_dias_lft(0) = 0,
                               'C1 tabla LFT: 1→12, 2→14, 5→20, 6→22, 10→22, 11→24, 16→26, 21→28, 0→0');

  -- ---------------- 2. Saldos A–H2 (como Nómina) ----------------
  j := jsonb_build_object(
    'A', pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'disponible'$s$, ra)),
    'B', pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'disponible'$s$, rb)),
    'C', pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'disponible'$s$, rc)),
    'D', pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'disponible'$s$, rd)),
    'E', pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'disponible'$s$, re)),
    'G', pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'disponible'$s$, rg)));
  res := res || pg_temp.zz_ok(j = '{"A":"12","B":"26","C":"80","D":"102","E":"214","G":"0"}', 'C2 saldos A 12 · B 26 · C 80 · D 102 · E 214 · G 0', j::text);
  m := pg_temp.zz_como(n1, format($s$select string_agg(origen || ':' || coalesce(anio_servicio::text, '-') || ':' || dias, ',' order by orden) from public.vac_derechos(%L)$s$, rb));
  res := res || pg_temp.zz_ok(m = 'aniversario:1:12,aniversario:2:14', 'C2 periodos de B: año 1 (12) y año 2 (14)', m);

  -- H: sin antigüedad y sin saldo inicial → bloqueo
  m := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, array[%L]::date[])::text$s$, rh, hoy + 5));
  res := res || pg_temp.zz_ok(m like 'ERR%Falta la fecha de antigüedad o un saldo inicial%', 'C3 H: sin antigüedad ni saldo inicial → solicitud bloqueada', m);
  m := pg_temp.zz_como(n1, format($s$select (public.vac_saldo(%L)->>'puede_solicitar') || '/' || (public.vac_saldo(%L)->>'bloqueo')$s$, rh, rh));
  res := res || pg_temp.zz_ok(m = 'false/Falta la fecha de antigüedad o un saldo inicial.', 'C3 H: el saldo indica el bloqueo', m);

  -- Saldo inicial: permisos y validaciones
  m := pg_temp.zz_como(k1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 8, 'x')::text$s$, rh2, hoy - 30));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%', 'C3 saldo inicial: el Coordinador no lo captura (42501)', m);
  m := pg_temp.zz_como(n1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 8, '  ')::text$s$, rh2, hoy - 30));
  res := res || pg_temp.zz_ok(m like 'ERR%requiere motivo%', 'C3 saldo inicial: sin motivo se rechaza', m);
  m := pg_temp.zz_como(n1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 8, 'x')::text$s$, rh2, hoy + 1));
  res := res || pg_temp.zz_ok(m like 'ERR%no puede ser futura%', 'C3 saldo inicial: fecha de corte futura se rechaza', m);
  -- H2: sin antigüedad con saldo inicial 8 → 8
  m := pg_temp.zz_como(n1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 8, 'Saldo del sistema anterior al 30 días')::text$s$, rh2, hoy - 30));
  m := m || '|' || pg_temp.zz_como(n1, format($s$select (public.vac_saldo(%L)->>'disponible') || '/' || (public.vac_saldo(%L)->>'puede_solicitar')$s$, rh2, rh2));
  res := res || pg_temp.zz_ok(m = 'ok|8/true', 'C2 H2: sin antigüedad con saldo inicial 8 → 8 y puede solicitar', m);

  -- F: 6 años con saldo inicial 10 al 5º aniversario → 32; corrección con evento antes → después
  m := pg_temp.zz_como(a1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 11, 'Corte del sistema anterior')::text$s$, rf, (hoy - interval '1 year')::date));
  m := m || pg_temp.zz_como(a1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 10, 'Corrección: eran 10 días')::text$s$, rf, (hoy - interval '1 year')::date));
  m := m || '|' || pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'disponible'$s$, rf));
  m := m || '|' || pg_temp.zz_como(n1, format($s$select string_agg(origen || ':' || coalesce(anio_servicio::text, '-') || ':' || dias, ',' order by orden) from public.vac_derechos(%L)$s$, rf));
  res := res || pg_temp.zz_ok(m = 'okok|32|saldo_inicial:-:10,aniversario:6:22', 'C2 F: saldo inicial 10 al 5º aniversario + año 6 (22) = 32', m);
  select count(*), bool_and(e.actor_id = a1 and e.actor_email = 'zz-b6-admin1@beehuman.invalid' and e.rol = 'administrador') into n, ok
    from public.vac_eventos e where e.relacion_laboral_id = rf and e.accion = 'saldo_inicial';
  select e.detalle into j from public.vac_eventos e where e.relacion_laboral_id = rf and e.accion = 'saldo_inicial' order by e.id desc limit 1;
  res := res || pg_temp.zz_ok(n = 2 and ok and (j->'antes'->>'dias') = '11' and (j->'despues'->>'dias') = '10',
                               'C3 saldo inicial: corrección con evento antes (11) → después (10) y actor', j::text);

  -- ---------------- 4. Flujo D2 y permisos ----------------
  m := pg_temp.zz_como(k1, format($s$select public.vac_solicitar(%L, array[%L]::date[])::text$s$, rx, hoy + 5));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%', 'C4 el Coordinador no solicita para personas fuera de su equipo (42501)', m);
  m := pg_temp.zz_como(c1, format($s$select public.vac_solicitar(%L, array[%L]::date[])::text$s$, rw, hoy + 5));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%', 'C4 Consulta no solicita (42501)', m);
  m := pg_temp.zz_como(k1, format($s$select public.vac_solicitar(%L, array[%L]::date[], null, true, 'x')::text$s$, rw, hoy + 5));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%anticipo%', 'C4 el Coordinador no marca anticipo (42501)', m);

  -- S1: conflicto F en hoja editable → la autorización se bloquea, queda evento y la celda no cambia
  s1 := pg_temp.zz_como(k1, format($s$select public.vac_solicitar(%L, array[%L]::date[], 'Viaje familiar')::text$s$, rw, hoy + 21))::uuid;
  m := pg_temp.zz_como(k1, format($s$select public.vac_autorizar(%L)::text$s$, s1));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%', 'C4 el Coordinador nunca autoriza (42501)', m);
  j := pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L)::text$s$, s1))::jsonb;
  res := res || pg_temp.zz_ok((j->>'ok') = 'false' and j->'conflictos'->0->>'codigo' = 'F' and j->'conflictos'->0->>'estado' = 'borrador'
                               and (select estado from public.vac_solicitudes where id = s1) = 'solicitada'
                               and exists (select 1 from public.vac_eventos where solicitud_id = s1 and accion = 'conflicto' and actor_id = n1)
                               and (select codigo || origen from public.inc_celdas where hoja_id = h1 and personal_id = pw and fecha = hoy + 21) = 'Fcaptura',
                               'C6 conflicto F en hoja editable: bloquea, deja evento «conflicto» y no cambia la celda', j::text);
  -- El coordinador retira su propia solicitud pendiente
  m := pg_temp.zz_como(k1, format($s$select public.vac_cancelar(%L)::text$s$, s1));
  res := res || pg_temp.zz_ok(m like '%"ok": true%' and (select estado from public.vac_solicitudes where id = s1) = 'cancelada'
                               and not exists (select 1 from public.vac_solicitud_dias where solicitud_id = s1 and activo),
                               'C4 el Coordinador cancela su propia solicitud en «solicitada»', m);

  -- S2: solicita el coordinador, autoriza Nómina; «V» escrita en hoja editable (celda con solo proyecto conserva el proyecto)
  s2 := pg_temp.zz_como(k1, format($s$select public.vac_solicitar(%L, array[%L, %L]::date[], 'Descanso')::text$s$, rw, hoy + 22, hoy + 23))::uuid;
  m := pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'disponible_tras_solicitudes'$s$, rw));
  res := res || pg_temp.zz_ok(m = '40', 'C2 W (3 años = 42): «disponible tras solicitudes» descuenta la pendiente (40)', m);
  j := pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L)::text$s$, s2))::jsonb;
  res := res || pg_temp.zz_ok((j->>'ok') = 'true' and j->'v_escrita' = to_jsonb(array[hoy + 22, hoy + 23]),
                               'C7 hoja editable → «V» escrita en los 2 días', j::text);
  select string_agg(c.fecha - hoy || ':' || coalesce(c.codigo, '-') || ':' || c.origen || ':' || coalesce((c.proyecto_id = pr1)::text, 'sin proyecto'), ',' order by c.fecha) into m
    from public.inc_celdas c where c.hoja_id = h1 and c.personal_id = pw and c.fecha in (hoy + 22, hoy + 23);
  res := res || pg_temp.zz_ok(m = '22:V:vacaciones:true,23:V:vacaciones:sin proyecto', 'C6 celda con solo proyecto recibe la «V» y conserva el proyecto', m);
  m := pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'disponible'$s$, rw));
  select s.solicitada_por = k1 and s.autorizada_por = n1 and s.solicitada_rol = 'coordinador' into ok from public.vac_solicitudes s where s.id = s2;
  res := res || pg_temp.zz_ok(m = '40' and ok and (select count(*) from public.vac_eventos where solicitud_id = s2 and accion in ('solicitar', 'autorizar', 'v_escrita')) = 3,
                               'Aceptación: el Coordinador solicita, Nómina autoriza, el saldo baja (42→40), aparece la «V» y el historial muestra quién', m);
  -- «V» fija frente al coordinador
  m := pg_temp.zz_como(k1, format($s$update public.inc_celdas set codigo = 'F' where hoja_id = %L and personal_id = %L and fecha = %L returning 'x'$s$, h1, pw, hoy + 23));
  res := res || pg_temp.zz_ok(m like 'ERR%vacaciones autorizadas%', 'C7 «V» fija: el coordinador no la cambia', m);
  m := pg_temp.zz_como(k1, format($s$delete from public.inc_celdas where hoja_id = %L and personal_id = %L and fecha = %L returning 'x'$s$, h1, pw, hoy + 23));
  res := res || pg_temp.zz_ok(m like 'ERR%vacaciones autorizadas%', 'C7 «V» fija: el coordinador no la borra', m);
  m := pg_temp.zz_como(k1, format($s$update public.inc_celdas set proyecto_id = null where hoja_id = %L and personal_id = %L and fecha = %L returning codigo$s$, h1, pw, hoy + 22));
  res := res || pg_temp.zz_ok(m = 'V', 'C7 el coordinador sí puede cambiar el proyecto de un día con «V» (la «V» se queda)', m);
  m := pg_temp.zz_como(k1, format($s$update public.inc_celdas set proyecto_id = %L where hoja_id = %L and personal_id = %L and fecha = %L returning codigo$s$, pr1, h1, pw, hoy + 22));
  m := pg_temp.zz_como(k1, format($s$insert into public.inc_celdas (hoja_id, personal_id, fecha, codigo, origen, vac_solicitud_id) values (%L, %L, %L, 'V', 'vacaciones', %L) returning 'x'$s$, h1, pw, hoy + 24, s2));
  res := res || pg_temp.zz_ok(m like 'ERR%solo el módulo de vacaciones%', 'C7 el coordinador no puede fabricar una «V» de vacaciones', m);

  -- S3: periodo sin hoja → se precarga al abrir
  s3 := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, array[%L, %L]::date[])::text$s$, rw, hoy + 41, hoy + 42))::uuid;
  j := pg_temp.zz_como(a1, format($s$select public.vac_autorizar(%L)::text$s$, s3))::jsonb;
  hh := pg_temp.zz_como(k1, format('select public.inc_abrir_hoja(%L)::text', p2_))::uuid;
  select string_agg(c.fecha - hoy || ':' || c.codigo || ':' || c.origen, ',' order by c.fecha) into m from public.inc_celdas c where c.hoja_id = hh;
  res := res || pg_temp.zz_ok(j->'se_precarga_al_abrir' = to_jsonb(array[hoy + 41, hoy + 42]) and m = '41:V:vacaciones,42:V:vacaciones'
                               and exists (select 1 from public.vac_eventos where solicitud_id = s3 and accion = 'v_precargada' and actor_id = k1),
                               'C7 hoja abierta después → «V» precargada (evento v_precargada)', coalesce(m, '') || ' ' || j::text);

  -- S4: hoja enviada → sin cambios y aviso; complemento → precarga sin repetir días
  select md5(string_agg(to_jsonb(c)::text, ',' order by c.fecha)) into m from public.inc_celdas c where c.hoja_raiz_id = h3;
  select inc.datos into hu1 from public.inc_versiones inc where inc.hoja_id = h3 order by numero desc limit 1;
  s4 := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, array[%L, %L]::date[])::text$s$, rw, hoy + 61, hoy + 62))::uuid;
  j := pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L)::text$s$, s4))::jsonb;
  select md5(string_agg(to_jsonb(c)::text, ',' order by c.fecha)) = m into ok from public.inc_celdas c where c.hoja_raiz_id = h3;
  res := res || pg_temp.zz_ok((j->>'ok') = 'true' and j->'aviso_complemento' = to_jsonb(array[hoy + 61, hoy + 62]) and ok
                               and exists (select 1 from public.vac_eventos where solicitud_id = s4 and accion = 'aviso_complemento'),
                               'C7 hoja enviada → sin cambios en sus celdas y aviso de complemento', j::text);
  j := pg_temp.zz_como(n1, format('select public.vac_lista(null, null, %L)::text', pw))::jsonb;
  select z into j from jsonb_array_elements(j) z where z->>'id' = s4::text;
  res := res || pg_temp.zz_ok(j->'dias_hojas'->'cerrada' = to_jsonb(array[hoy + 61, hoy + 62]), 'C7 la lista muestra el aviso de complemento pendiente', j->>'dias_hojas');
  hc := pg_temp.zz_como(k1, format('select public.inc_abrir_hoja(%L, %L)::text', p3, h3))::uuid;
  select string_agg(c.fecha - hoy || ':' || c.codigo || ':' || c.origen, ',' order by c.fecha) into m from public.inc_celdas c where c.hoja_id = hc;
  res := res || pg_temp.zz_ok(m = '61:V:vacaciones', 'C7 complemento → precarga la «V» solo del día sin celda en la hoja original (61, no 62)', coalesce(m, 'sin celdas'));
  j := pg_temp.zz_como(n1, format('select public.vac_lista(null, null, %L)::text', pw))::jsonb;
  select z into j from jsonb_array_elements(j) z where z->>'id' = s4::text;
  res := res || pg_temp.zz_ok(j->'dias_hojas'->'cerrada' = to_jsonb(array[hoy + 62]), 'C7 el aviso del día precargado se cierra; queda el 62 (celda en hoja enviada)', j->>'dias_hojas');

  -- Conflictos en hoja enviada (I) y procesada (D): bloquean sin sobrescribir
  s5 := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, array[%L]::date[])::text$s$, rw, hoy + 63))::uuid;
  j := pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L)::text$s$, s5))::jsonb;
  res := res || pg_temp.zz_ok((j->>'ok') = 'false' and j->'conflictos'->0->>'codigo' = 'I' and j->'conflictos'->0->>'estado' = 'enviada',
                               'C6 conflicto I en hoja enviada bloquea la autorización', j::text);
  s6 := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, array[%L]::date[])::text$s$, rw, hoy + 81))::uuid;
  j := pg_temp.zz_como(a1, format($s$select public.vac_autorizar(%L)::text$s$, s6))::jsonb;
  res := res || pg_temp.zz_ok((j->>'ok') = 'false' and j->'conflictos'->0->>'codigo' = 'D' and j->'conflictos'->0->>'estado' = 'procesada'
                               and (select codigo from public.inc_celdas where hoja_id = h4 and personal_id = pw) = 'D',
                               'C6 conflicto D en hoja procesada bloquea y no cambia la celda', j::text);
  m := pg_temp.zz_como(n1, format($s$select public.vac_rechazar(%L, '')::text$s$, s6));
  res := res || pg_temp.zz_ok(m like 'ERR%requiere motivo%', 'C4 el rechazo sin motivo se rechaza', m);
  m := pg_temp.zz_como(k1, format($s$select public.vac_rechazar(%L, 'x')::text$s$, s6));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%', 'C4 el Coordinador no rechaza (42501)', m);
  m := pg_temp.zz_como(n1, format($s$select public.vac_rechazar(%L, 'Día con incapacidad registrada')::text$s$, s6));
  select s.estado = 'rechazada' and s.rechazada_por = n1 and s.motivo_rechazo = 'Día con incapacidad registrada'
         and not exists (select 1 from public.vac_solicitud_dias d where d.solicitud_id = s6 and d.activo) into ok
    from public.vac_solicitudes s where s.id = s6;
  res := res || pg_temp.zz_ok(m = 'ok' and ok, 'C4 rechazo con motivo libera las fechas', m);

  -- Persona sin coordinador ese día: no hay hoja; la solicitud lo indica
  s7 := pg_temp.zz_como(k1, format($s$select public.vac_solicitar(%L, array[%L]::date[])::text$s$, rn, hoy + 25))::uuid;
  j := pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L)::text$s$, s7))::jsonb;
  res := res || pg_temp.zz_ok((j->>'ok') = 'true' and j->'sin_coordinador' = to_jsonb(array[hoy + 25])
                               and not exists (select 1 from public.inc_celdas where personal_id = pn),
                               'C7 sin coordinador ese día: no se escribe la «V» y se indica', j::text);

  -- Mismo usuario solicita y autoriza; ambos actores registrados
  s8 := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, array[%L, %L, %L]::date[])::text$s$, ra, hoy + 100, hoy + 101, hoy + 102))::uuid;
  j := pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L)::text$s$, s8))::jsonb;
  select s.solicitada_por = n1 and s.autorizada_por = n1 into ok from public.vac_solicitudes s where s.id = s8;
  res := res || pg_temp.zz_ok((j->>'ok') = 'true' and ok and (select count(distinct accion) from public.vac_eventos where solicitud_id = s8 and actor_id = n1) = 2,
                               'C4 Nómina solicita y autoriza la misma solicitud; quedan ambos actores', j::text);
  -- Días ocupados
  m := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, array[%L]::date[])::text$s$, ra, hoy + 101));
  res := res || pg_temp.zz_ok(m like 'ERR%ya está en otra solicitud%', 'C4 un día ya solicitado no se vuelve a pedir', m);
  -- El coordinador no cancela solicitudes de otros ni autorizadas
  s9 := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, array[%L]::date[])::text$s$, rw, hoy + 26))::uuid;
  m := pg_temp.zz_como(k1, format($s$select public.vac_cancelar(%L)::text$s$, s9));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%', 'C4 el Coordinador no cancela una solicitud que no hizo (42501)', m);
  m := pg_temp.zz_como(k1, format($s$select public.vac_cancelar(%L, 'x')::text$s$, s2));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%', 'C4 el Coordinador no cancela una autorizada, aunque la haya pedido él (42501)', m);
  m := pg_temp.zz_como(n1, format($s$select public.vac_cancelar(%L)::text$s$, s2));
  res := res || pg_temp.zz_ok(m like 'ERR%requiere motivo%', 'C4 cancelar una autorizada exige motivo', m);

  -- Cancelar autorizada: restituye, libera periodos y retira la «V» editable (normal y complemento)
  m := pg_temp.zz_como(n1, format($s$select public.vac_cancelar(%L, 'Se reprogramó')::text$s$, s2));
  select string_agg(c.fecha - hoy || ':' || coalesce(c.codigo, '-') || ':' || c.origen || ':' || (c.proyecto_id = pr1)::text, ',' order by c.fecha) into t
    from public.inc_celdas c where c.hoja_id = h1 and c.personal_id = pw and c.fecha in (hoy + 22, hoy + 23);
  res := res || pg_temp.zz_ok(m like '%"v_retirada"%' and t = '22:-:captura:true'
                               and pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'disponible'$s$, rw)) = '38',
                               'C4/C7 cancelar autorizada: retira la «V» (el 22 conserva el proyecto, el 23 se borra) y restituye los días (42 − 4 autorizados = 38)',
                               m || ' celdas=' || coalesce(t, ''));
  m := pg_temp.zz_como(n1, format($s$select public.vac_cancelar(%L, 'Ya no viaja')::text$s$, s4));
  select count(*) into n from public.inc_celdas c where c.hoja_id = hc;
  j := pg_temp.zz_como(n1, format('select public.vac_lista(null, null, %L)::text', pw))::jsonb;
  select z into j from jsonb_array_elements(j) z where z->>'id' = s4::text;
  res := res || pg_temp.zz_ok(m like '%"v_retirada"%' and n = 0 and coalesce(j->'dias_hojas', 'null') = 'null',
                               'C7 cancelar retira la «V» del complemento editable', m);
  -- Después de cancelar, la celda de una «V» ya no vigente en hoja enviada puede corregirse al devolverla
  -- (aquí: S3 queda vigente; se prueba la regla con la hoja de P2 tras cancelar S3)
  m := pg_temp.zz_como(a1, format($s$select public.vac_cancelar(%L, 'Prueba de retiro')::text$s$, s3));
  select count(*) into n from public.inc_celdas c where c.hoja_id = hh;
  res := res || pg_temp.zz_ok(n = 0, 'C7 cancelar retira la «V» precargada en la hoja editable', m);

  -- ---------------- 2.I Asignación por periodo · 5 Anticipo ----------------
  si_ := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, (select array_agg(g::date) from generate_series(%L::date, %L::date, '1 day') g))::text$s$,
           rf, hoy + 100, hoy + 114))::uuid;
  j := pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L)::text$s$, si_))::jsonb;
  select string_agg(origen || ':' || coalesce(anio_servicio::text, '-') || ':' || cnt, ',' order by origen desc) into m
    from (select origen, anio_servicio, count(*) cnt from public.vac_solicitud_dias where solicitud_id = si_ group by 1, 2) z;
  res := res || pg_temp.zz_ok(m = 'saldo_inicial:-:10,aniversario:6:5'
                               and (select bool_and(fecha_aniversario = (hoy - interval '6 years' + interval '6 years')::date) from public.vac_solicitud_dias where solicitud_id = si_ and origen = 'aniversario')
                               and (select max(fecha) from public.vac_solicitud_dias where solicitud_id = si_ and origen = 'saldo_inicial')
                                 < (select min(fecha) from public.vac_solicitud_dias where solicitud_id = si_ and origen = 'aniversario'),
                               'C2 I: toma 15 con F → 10 del saldo inicial + 5 del año 6, del más antiguo al más reciente', m);
  m := pg_temp.zz_como(n1, format($s$select string_agg(origen || ':' || programados || ':' || pendientes, ',' order by orden) || '|' || (public.vac_saldo(%L)->>'disponible') from public.vac_derechos(%L)$s$, rf, rf));
  res := res || pg_temp.zz_ok(m = 'saldo_inicial:10:0,aniversario:5:17|17', 'C2 I: tabla por periodo (programados y pendientes) y total 17', m);
  m := pg_temp.zz_como(n1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 10, 'mover el corte')::text$s$, rf, hoy));
  res := res || pg_temp.zz_ok(m like 'ERR%aniversarios anteriores a esa fecha de corte%', 'C3 la fecha de corte no puede absorber días ya asignados a un aniversario', m);

  -- Rebase: el coordinador se bloquea; Nómina con anticipo y motivo
  m := pg_temp.zz_como(k1, format($s$select public.vac_solicitar(%L, (select array_agg(g::date) from generate_series(%L::date, %L::date, '1 day') g))::text$s$, rw, hoy + 200, hoy + 240));
  res := res || pg_temp.zz_ok(m like 'ERR%rebasa el disponible%pídelo a Nómina%', 'C5 el Coordinador no rebasa el saldo (41 > 40 tras solicitudes)', m);
  m := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, array[%L, %L, %L]::date[])::text$s$, rg, hoy + 10, hoy + 11, hoy + 12));
  res := res || pg_temp.zz_ok(m like 'ERR%rebasa el disponible%motivo%', 'C5 Nómina sin marcar anticipo con motivo: bloqueo', m);
  sj := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, array[%L, %L, %L]::date[], null, true, 'Viaje urgente autorizado por dirección')::text$s$, rg, hoy + 10, hoy + 11, hoy + 12))::uuid;
  m := pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L)::text$s$, sj));
  res := res || pg_temp.zz_ok(m like 'ERR%faltan 3 días%Confirma el anticipo%', 'C5 autorizar un anticipo exige confirmarlo', m);
  j := pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L, true)::text$s$, sj))::jsonb;
  m := pg_temp.zz_como(n1, format($s$select (public.vac_saldo(%L)->>'disponible') || '/' || (public.vac_saldo(%L)->>'anticipo_pendiente')$s$, rg, rg));
  select s.anticipo and s.dias_anticipo = 3 and s.motivo_anticipo = 'Viaje urgente autorizado por dirección' and s.anticipo_por = n1 into ok
    from public.vac_solicitudes s where s.id = sj;
  res := res || pg_temp.zz_ok((j->>'ok') = 'true' and m = '-3/3' and ok
                               and (select count(*) from public.vac_eventos where solicitud_id = sj and accion = 'anticipo') = 2
                               and (select bool_and(origen = 'anticipo' and anio_servicio = 1) from public.vac_solicitud_dias where solicitud_id = sj),
                               'C2/C5 J: anticipo de 3 con disponible 0 → −3 registrado (motivo, actor, eventos, días «anticipo»)', m || ' ' || j::text);
  -- Un año después (se simula moviendo la fecha de ingreso un año atrás): el aniversario 1 compensa el anticipo
  execute 'set local session_replication_role = replica';
  update public.relaciones_laborales set fecha_ingreso = fecha_ingreso - interval '1 year' where id = rg;
  execute 'set local session_replication_role = origin';
  m := pg_temp.zz_como(n1, format($s$select string_agg(origen || ':' || dias || ':' || compensa_anticipo || ':' || pendientes, ',' order by orden) || '|' || (public.vac_saldo(%L)->>'disponible') from public.vac_derechos(%L)$s$, rg, rg));
  res := res || pg_temp.zz_ok(m = 'aniversario:12:3:9|9', 'C2 J: al año siguiente el aniversario 1 (12) «compensa anticipo de 3» → 9', m);

  -- Proponer días: sin los de descanso (Sáb, Dom)
  m := pg_temp.zz_como(k1, format($s$select count(*) filter (where laborable) || '/' || count(*) || '/' || bool_and(laborable = (extract(isodow from fecha) < 6)) from public.vac_proponer_dias(%L, %L, %L)$s$, pw, hoy, hoy + 13));
  res := res || pg_temp.zz_ok(m = '10/14/true', 'C2.5 proponer días: 14 días del rango, 10 laborables (sin sábados ni domingos)', m);
  m := pg_temp.zz_como(k1, format($s$select count(*)::text from public.vac_proponer_dias(%L, %L, %L)$s$, px, hoy, hoy + 3));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%', 'C2.5 proponer días solo para su equipo (42501)', m);

  -- ---------------- 9. Aislamiento y permisos ----------------
  -- Visibilidad por rol (lectura directa de tablas, como la app)
  m := pg_temp.zz_como(c1, $s$select (select count(*) from public.vac_solicitudes)::text || '/' || (select count(*) from public.vac_solicitud_dias) || '/' || (select count(*) from public.vac_eventos) || '/' || (select count(*) from public.vac_saldos_iniciales)$s$);
  res := res || pg_temp.zz_ok(m = '0/0/0/0', 'C9 Consulta: no ve ninguna tabla vac_* (0 filas)', m);
  m := pg_temp.zz_como(c1, 'select public.vac_lista()::text');
  m := m || '|' || pg_temp.zz_como(c1, format('select public.vac_saldo(%L)::text', rw));
  m := m || '|' || pg_temp.zz_como(c1, format('select public.vac_saldo_persona(%L)::text', pw));
  res := res || pg_temp.zz_ok(m ~ '^ERR:42501.*\|ERR:42501.*\|ERR:42501', 'C9 Consulta: lista, saldo y saldo por persona → 42501', left(m, 200));
  m := pg_temp.zz_como(k1, format($s$select count(*) filter (where personal_id not in (%L, %L)) || '/' || count(*) from public.vac_solicitudes$s$, pw, pn));
  res := res || pg_temp.zz_ok(m = '0/' || (select count(*) from public.vac_solicitudes where personal_id in (pw, pn)), 'C9 Coordinador: solo ve solicitudes de su equipo', m);
  m := pg_temp.zz_como(k1, $s$select (select count(*) from public.vac_saldos_iniciales)::text$s$);
  res := res || pg_temp.zz_ok(m = '0', 'C9 Coordinador: no ve saldos iniciales', m);
  m := pg_temp.zz_como(k2, format('select public.vac_saldo(%L)::text', rw));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%', 'C9 otro Coordinador no ve el saldo de quien no es su equipo (42501)', m);
  m := pg_temp.zz_como(k1, 'select jsonb_array_length(public.vac_lista())::text');
  res := res || pg_temp.zz_ok(m = (select count(*)::text from public.vac_solicitudes where tenant_id = t1 and personal_id in (pw, pn)), 'C9 Coordinador: la lista trae solo su equipo', m);
  m := pg_temp.zz_como(n1, $s$select (select count(*) from public.vac_solicitudes)::text || '/' || (select count(*) from public.vac_saldos_iniciales)$s$);
  res := res || pg_temp.zz_ok(m = (select count(*) from public.vac_solicitudes where tenant_id = t1)::text || '/2', 'C9 Nómina: ve todo su cliente', m);
  -- Otro cliente
  sx := pg_temp.zz_como(a2, format($s$select public.vac_solicitar(%L, array[%L]::date[])::text$s$, r2, hoy + 5))::uuid;
  m := pg_temp.zz_como(a2, $s$select (select count(*) from public.vac_solicitudes)::text || '/' || (select count(*) from public.vac_eventos) || '/' || jsonb_array_length(public.vac_lista())$s$);
  res := res || pg_temp.zz_ok(m = '1/1/1', 'C9 Administrador del cliente 2: solo ve lo suyo (1 solicitud, 1 evento)', m);
  m := pg_temp.zz_como(a2, format('select public.vac_saldo(%L)::text', rw)) || '|' || pg_temp.zz_como(a2, format('select public.vac_autorizar(%L)::text', s9))
       || '|' || pg_temp.zz_como(a2, format($s$select public.vac_cancelar(%L, 'x')::text$s$, s9))
       || '|' || pg_temp.zz_como(a2, format($s$select public.vac_solicitar(%L, array[%L]::date[])::text$s$, rw, hoy + 300))
       || '|' || pg_temp.zz_como(a2, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 1, 'x')::text$s$, rw, hoy));
  res := res || pg_temp.zz_ok(m ~ '^ERR:42501.*\|ERR:42501.*\|ERR:42501.*\|ERR:42501.*\|ERR:42501', 'C9 cliente 2 contra datos del cliente 1: saldo, autorizar, cancelar, solicitar y saldo inicial → 42501', left(m, 250));
  -- Escritura directa rechazada para todos los roles
  m := pg_temp.zz_como(a1, format($s$insert into public.vac_solicitudes (tenant_id, personal_id, relacion_laboral_id, empresa_id, dias, fecha_inicio, fecha_fin) values (%L, %L, %L, %L, 1, %L, %L) returning 'x'$s$, t1, pw, rw, ea, hoy, hoy));
  m := m || '|' || pg_temp.zz_como(n1, format($s$update public.vac_solicitudes set estado = 'autorizada' where id = %L returning 'x'$s$, s9));
  m := m || '|' || pg_temp.zz_como(a1, format($s$delete from public.vac_eventos where solicitud_id = %L returning 'x'$s$, s9));
  m := m || '|' || pg_temp.zz_como(n1, format($s$update public.vac_solicitud_dias set origen = 'saldo_inicial' where solicitud_id = %L returning 'x'$s$, s9));
  m := m || '|' || pg_temp.zz_como(a1, format($s$insert into public.vac_saldos_iniciales (tenant_id, relacion_laboral_id, personal_id, fecha_corte, dias, motivo) values (%L, %L, %L, %L, 99, 'x') returning 'x'$s$, t1, rw, pw, hoy));
  res := res || pg_temp.zz_ok(m ~ '^ERR:42501.*\|ERR:42501.*\|ERR:42501.*\|ERR:42501.*\|ERR:42501', 'C9 escritura directa en vac_* rechazada (insert, update, delete) aun para Administrador y Nómina', left(m, 250));
  -- anon y PUBLIC
  select string_agg(c.relname, ',') into m from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname like 'vac\_%' and c.relkind = 'r'
     and (has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
          or has_table_privilege('authenticated', c.oid, 'insert,update,delete,truncate,references,trigger'));
  select m || coalesce(string_agg(p.proname, ','), '') into m from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'vac%'
     and (has_function_privilege('anon', p.oid, 'execute') or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0));
  select coalesce(m, '') || coalesce(string_agg(p.proname, ','), '') into m from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'vac\_\_%'
     and p.proname <> 'vac__ver_persona' and has_function_privilege('authenticated', p.oid, 'execute');
  res := res || pg_temp.zz_ok(coalesce(m, '') = '', 'C9 anon sin acceso; nadie escribe directo; las funciones internas (vac__*) no se exponen a la app', m);
  m := pg_temp.zz_como(k1, format($s$select public.vac__escribir_v(%L)::text$s$, s9));
  res := res || pg_temp.zz_ok(m like 'ERR:42501%', 'C9 una función interna llamada desde la app → 42501', m);
  -- Controles negativos: si alguien abriera la escritura o expusiera una función, las comprobaciones lo detectan
  execute 'grant insert on public.vac_solicitudes to authenticated';
  ok := has_table_privilege('authenticated', 'public.vac_solicitudes', 'insert');
  execute 'revoke insert on public.vac_solicitudes from authenticated';
  execute 'grant execute on function public.vac_lista(text,uuid,uuid) to anon';
  ok := ok and has_function_privilege('anon', 'public.vac_lista(text,uuid,uuid)', 'execute');
  execute 'revoke execute on function public.vac_lista(text,uuid,uuid) from anon';
  res := res || pg_temp.zz_ok(ok, 'C9 control negativo: INSERT a authenticated o EXECUTE a anon se detectan');

  -- ---------------- 10. Historial ----------------
  begin update public.vac_eventos set detalle = '{}' where solicitud_id = s2; m := 'se modificó';
  exception when others then m := sqlerrm; end;
  begin delete from public.vac_solicitudes where id = s9; m := m || '|se borró';
  exception when others then m := m || '|' || sqlerrm; end;
  begin truncate public.vac_eventos; m := m || '|truncate';
  exception when others then m := m || '|' || sqlerrm; end;
  res := res || pg_temp.zz_ok(m like '%es historial; no se modifica%|%no se borra%|%no se borra%', 'C10 historial: no se edita; solicitudes y eventos no se borran (ni con truncate)', m);
  select count(*) into n from public.vac_eventos e where e.tenant_id = t1 and (e.actor_id is null or e.actor_email is null or e.rol is null);
  res := res || pg_temp.zz_ok(n = 0, 'C10 cada evento tiene actor, correo y rol', n::text);

  -- ---------------- 8. Huella del concentrado ----------------
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  hu1 := public.inc_concentrado_huella(p3);
  -- Una «V» de vacaciones en la versión enviada no cambia lo que la huella lee: se compara la huella con la columna
  -- «origen» y sin ella (la quitamos de la copia de la versión).
  execute 'set local session_replication_role = replica';
  update public.inc_versiones v set datos = jsonb_set(v.datos, '{celdas}', (select coalesce(jsonb_agg(c - 'origen' - 'vac_solicitud_id'), '[]') from jsonb_array_elements(v.datos->'celdas') c))
   where v.hoja_id = h3;
  execute 'set local session_replication_role = origin';
  hu2 := public.inc_concentrado_huella(p3);
  perform set_config('request.jwt.claims', '', true);
  res := res || pg_temp.zz_ok(hu1 = hu2 and hu1 is not null, 'C8 huella del concentrado: igual con y sin las columnas nuevas en la versión', md5(hu1::text));

  -- ---------------- 11. Integridad con relaciones de baja (aprobación del desarrollo, 14-dic 19:08, §4) ----------------
  -- Reglas: 1 sin saldo inicial, 2 sin solicitud, 3 sin autorización con relación de baja; 4 cancelar sí se permite.
  -- Cada caso con rol se prueba con Administrador (a1) y con Nómina (n1).
  execute $f$create function pg_temp.zz_dias(p_desde date) returns date[] language sql as
    $q$ select array_agg(x order by x) from (select x::date x from generate_series(p_desde, p_desde + 6, interval '1 day') x
        where extract(dow from x) <> 0 order by x limit 2) z $q$$f$;
  execute 'set local session_replication_role = replica';
  insert into public.personal (id, tenant_id, nombre_completo, empresa_id, estatus, coordinador_id, dias_descanso) values
    (pz, t1, 'ZZ_B6 Z CON RELACIONES DE BAJA', ea, 'Activo', pk, 'Dom'), (py, t1, 'ZZ_B6 Y PASA A BAJA', ea, 'Activo', null, 'Dom');
  insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, estado, fecha_baja) values
    (rzb, t1, pz, ea, hoy - interval '10 years', 'baja', hoy - interval '2 years'),
    (rzb2, t1, pz, ea, hoy - interval '9 years', 'baja', hoy - interval '1 year'),
    (rzv, t1, pz, ea, hoy - interval '1 year', 'vigente', null),
    (ry, t1, py, ea, hoy - interval '3 years', 'vigente', null);
  insert into public.inc_asignaciones (tenant_id, personal_id, coordinador_id, desde, origen) values (t1, pz, pk, hoy - 400, 'carga_inicial');
  -- Un saldo inicial que ya existía en una relación de baja (como el dato inválido de AADG en beehuman-pruebas)
  insert into public.vac_saldos_iniciales (tenant_id, relacion_laboral_id, personal_id, fecha_corte, dias, motivo)
    values (t1, rzb, pz, hoy - interval '3 years', 3, 'ZZ dato previo en relación de baja');
  execute 'set local session_replication_role = origin';
  dbz := (hoy - interval '1 year')::date;   -- fecha de baja de rzb2

  -- Regla 1: saldo inicial
  m := pg_temp.zz_como(a1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 5, 'x')::text$s$, rzb2, hoy - 400));
  t := pg_temp.zz_como(n1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 5, 'x')::text$s$, rzb2, hoy - 400));
  res := res || pg_temp.zz_ok(m like 'ERR%dada de baja: no se puede capturar saldo inicial%' and t like 'ERR%dada de baja: no se puede capturar saldo inicial%'
                               and not exists (select 1 from public.vac_saldos_iniciales where relacion_laboral_id = rzb2),
                               'C11 regla 1: Administrador y Nómina no capturan saldo inicial en una relación de baja (sin registro)', m || ' / ' || t);
  m := pg_temp.zz_como(a1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 9, 'corrección')::text$s$, rzb, hoy - 900));
  t := pg_temp.zz_como(n1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 9, 'corrección')::text$s$, rzb, hoy - 900));
  res := res || pg_temp.zz_ok(m like 'ERR%dada de baja%' and t like 'ERR%dada de baja%'
                               and (select dias from public.vac_saldos_iniciales where relacion_laboral_id = rzb) = 3
                               and not exists (select 1 from public.vac_eventos where relacion_laboral_id in (rzb, rzb2) and accion = 'saldo_inicial'),
                               'C11 regla 1: tampoco corrigen un saldo inicial que ya existía en una relación de baja (sigue en 3, sin evento)', m || ' / ' || t);

  -- Regla 2: solicitar (días antes y después de la baja, y el Coordinador) y el saldo
  m := pg_temp.zz_como(a1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, rzb2, pg_temp.zz_dias(dbz - 40)));
  t := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, rzb2, pg_temp.zz_dias(dbz - 20)));
  res := res || pg_temp.zz_ok(m like 'ERR%dada de baja: no se pueden solicitar vacaciones%' and t like 'ERR%dada de baja: no se pueden solicitar vacaciones%',
                               'C11 regla 2: Administrador y Nómina no solicitan con días anteriores a la baja', m || ' / ' || t);
  m := pg_temp.zz_como(a1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, rzb2, pg_temp.zz_dias(hoy + 120)));
  t := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, rzb2, pg_temp.zz_dias(hoy + 120)));
  res := res || pg_temp.zz_ok(m like 'ERR%' and t like 'ERR%', 'C11 regla 2: ni con días posteriores a la baja', m || ' / ' || t);
  m := pg_temp.zz_como(k1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, rzb2, pg_temp.zz_dias(dbz - 30)));
  res := res || pg_temp.zz_ok(m like 'ERR%dada de baja: no se pueden solicitar vacaciones%'
                               and not exists (select 1 from public.vac_solicitudes where relacion_laboral_id in (rzb, rzb2)),
                               'C11 regla 2: el Coordinador tampoco, para una relación de baja de su equipo; no se creó ninguna solicitud', m);
  m := pg_temp.zz_como(a1, format($s$select (public.vac_saldo(%L)->>'puede_solicitar') || '/' || (public.vac_saldo(%L)->>'bloqueo')$s$, rzb2, rzb2));
  t := pg_temp.zz_como(n1, format($s$select (public.vac_saldo(%L)->>'puede_solicitar') || '/' || (public.vac_saldo(%L)->>'bloqueo')$s$, rzb, rzb));
  res := res || pg_temp.zz_ok(m like 'false/%dada de baja%' and t like 'false/%dada de baja%',
                               'C11 regla 2: el saldo de una relación de baja dice puede_solicitar = false con el motivo', m || ' / ' || t);

  -- La relación vigente de la misma persona sigue funcionando
  m := pg_temp.zz_como(a1, format($s$select public.vac_capturar_saldo_inicial(%L, %L, 5, 'Saldo anterior')::text$s$, rzv, hoy - 5));
  t := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, rzv, pg_temp.zz_dias(hoy + 120)));
  if t not like 'ERR%' then sz := t::uuid; end if;
  m := m || '|' || t || '|' || pg_temp.zz_como(a1, format($s$select public.vac_autorizar(%L)->>'ok'$s$, sz));
  res := res || pg_temp.zz_ok(m like 'ok|%|true' and (select estado from public.vac_solicitudes where id = sz) = 'autorizada'
                               and pg_temp.zz_como(n1, format($s$select public.vac_saldo(%L)->>'puede_solicitar'$s$, rzv)) = 'true',
                               'C11 relación vigente de la misma persona: captura, solicitud y autorización funcionan', m);

  -- Regla 3: solicitudes hechas con la relación vigente; después la relación pasa a baja
  sya := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, ry, pg_temp.zz_dias(hoy + 130)))::uuid;
  syb := pg_temp.zz_como(a1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, ry, pg_temp.zz_dias(hoy + 140)))::uuid;
  syc := pg_temp.zz_como(a1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, ry, pg_temp.zz_dias(hoy + 150)))::uuid;
  syd := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, ry, pg_temp.zz_dias(hoy + 160)))::uuid;
  sye := pg_temp.zz_como(a1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, ry, pg_temp.zz_dias(hoy + 170)))::uuid;
  syf := pg_temp.zz_como(n1, format($s$select public.vac_solicitar(%L, %L::date[])::text$s$, ry, pg_temp.zz_dias(hoy + 180)))::uuid;
  m := pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L)->>'ok'$s$, syc)) || pg_temp.zz_como(a1, format($s$select public.vac_autorizar(%L)->>'ok'$s$, syd));
  res := res || pg_temp.zz_ok(m = 'truetrue', 'C11 semilla reglas 3 y 4: 6 solicitudes con la relación vigente (4 pendientes, 2 autorizadas)', m);
  t := pg_temp.zz_como(n1, format($s$select (public.vac_saldo(%L) - 'periodos' - 'estado_relacion' - 'fecha_baja' - 'puede_solicitar' - 'bloqueo' - 'proximo_aniversario' - 'anios_cumplidos')::text$s$, ry));
  execute 'set local session_replication_role = replica';
  update public.relaciones_laborales set estado = 'baja', fecha_baja = hoy where id = ry;
  execute 'set local session_replication_role = origin';
  m := pg_temp.zz_como(a1, format($s$select public.vac_autorizar(%L)::text$s$, sya));
  m := m || ' / ' || pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L)::text$s$, syb));
  res := res || pg_temp.zz_ok(m like 'ERR%se dio de baja: esta solicitud ya no se puede autorizar%/ ERR%se dio de baja: esta solicitud ya no se puede autorizar%',
                               'C11 regla 3: Administrador y Nómina no autorizan una solicitud cuya relación pasó a baja', m);
  m := pg_temp.zz_como(a1, format($s$select public.vac_autorizar(%L, true, 'anticipo')::text$s$, syb));
  m := m || ' / ' || pg_temp.zz_como(n1, format($s$select public.vac_autorizar(%L, true, 'anticipo')::text$s$, sya));
  res := res || pg_temp.zz_ok(m like 'ERR%se dio de baja%/ ERR%se dio de baja%', 'C11 regla 3: ni confirmando un anticipo', m);
  res := res || pg_temp.zz_ok((select count(*) from public.vac_solicitudes where id in (sya, syb) and estado = 'solicitada') = 2
                               and not exists (select 1 from public.inc_celdas where vac_solicitud_id in (sya, syb))
                               and not exists (select 1 from public.vac_eventos where solicitud_id in (sya, syb) and accion in ('autorizar', 'anticipo', 'conflicto'))
                               and not exists (select 1 from public.vac_solicitud_dias where solicitud_id in (sya, syb) and origen is not null)
                               and pg_temp.zz_como(n1, format($s$select (public.vac_saldo(%L) - 'periodos' - 'estado_relacion' - 'fecha_baja' - 'puede_solicitar' - 'bloqueo' - 'proximo_aniversario' - 'anios_cumplidos')::text$s$, ry)) = t,
                               'C11 regla 3: siguen por autorizar; sin descuento de saldo, sin eventos de autorización y sin nada en Incidencias');

  -- Regla 4: cancelar sí se permite (pendientes y autorizadas)
  m := pg_temp.zz_como(a1, format($s$select public.vac_cancelar(%L)->>'ok'$s$, sye)) || pg_temp.zz_como(n1, format($s$select public.vac_cancelar(%L)->>'ok'$s$, syf));
  res := res || pg_temp.zz_ok(m = 'truetrue' and (select count(*) from public.vac_solicitudes where id in (sye, syf) and estado = 'cancelada') = 2
                               and (select count(*) from public.vac_eventos where solicitud_id in (sye, syf) and accion = 'cancelar') = 2,
                               'C11 regla 4: Administrador y Nómina cancelan las pendientes de una relación de baja (con su evento)', m);
  m := pg_temp.zz_como(n1, format($s$select public.vac_cancelar(%L)->>'ok'$s$, syc));
  t := pg_temp.zz_como(n1, format($s$select public.vac_cancelar(%L, 'La persona causó baja')->>'ok'$s$, syc))
       || pg_temp.zz_como(a1, format($s$select public.vac_cancelar(%L, 'La persona causó baja')->>'ok'$s$, syd));
  res := res || pg_temp.zz_ok(m like 'ERR%requiere motivo%' and t = 'truetrue'
                               and (select count(*) from public.vac_solicitudes where id in (syc, syd) and estado = 'cancelada') = 2
                               and not exists (select 1 from public.vac_solicitud_dias where solicitud_id in (syc, syd) and activo)
                               and (select count(*) from public.vac_eventos where solicitud_id in (syc, syd) and accion = 'cancelar' and (detalle->>'dias_restituidos')::int = 2) = 2,
                               'C11 regla 4: autorizadas de una relación de baja se cancelan con motivo (Nómina y Administrador) y devuelven los días', m || ' / ' || t);

  raise exception E'BEEHUMAN_B6\n%RESUMEN|PASA %|FALLA %', res,
    (select count(*) from regexp_matches(res, '\|PASA\|', 'g')), (select count(*) from regexp_matches(res, '\|FALLA\|', 'g'));
end $BHB6$;
