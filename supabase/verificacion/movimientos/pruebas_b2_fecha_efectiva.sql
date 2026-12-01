-- =====================================================================================================
-- BeeHuman · B2 Fecha efectiva y trazabilidad de movimientos · Reglas, permisos, aislamiento y controles negativos
--
-- QUÉ HACE (un solo bloque DO; termina SIEMPRE con raise exception → PostgreSQL deshace todo)
--  Siembra 2 clientes ficticios «ZZ_B2_T1/T2» y prueba personal_cambiar_organizacion con los roles reales
--  (claims + role authenticated), la protección de la ficha y de la bitácora, el evento de Historia laboral y
--  la asignación de coordinador de Incidencias. Al final inyecta 3 fugas (controles negativos) y comprueba que
--  las pruebas las detectan; las fugas se deshacen con todo lo demás.
--
-- RESULTADO: el mensaje del error final. Cada línea: B2|<id>|PASA/FALLA|detalle; al final RESUMEN|PASA n|FALLA n.
-- USO: local → psql -f pruebas_b2_fecha_efectiva.sql · beehuman-pruebas → execute_sql con el archivo completo.
--      NUNCA en producción sin autorización expresa.
-- =====================================================================================================
do $BHB2$
declare
  t1 uuid := '0bb20000-0000-4000-8000-0000000000a1'; t2 uuid := '0bb20000-0000-4000-8000-0000000000a2';
  e1 uuid := gen_random_uuid(); e2 uuid := gen_random_uuid();
  pr1 uuid := gen_random_uuid(); pr1b uuid := gen_random_uuid(); pr2 uuid := gen_random_uuid();
  pu1 uuid := gen_random_uuid(); pu1b uuid := gen_random_uuid();
  f1 uuid := gen_random_uuid(); fk uuid := gen_random_uuid(); fk2 uuid := gen_random_uuid(); f2 uuid := gen_random_uuid();
  rel1 uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid(); n1 uuid := gen_random_uuid(); c1 uuid := gen_random_uuid(); k1 uuid := gen_random_uuid();
  a2 uuid := gen_random_uuid();
  hoy date := public.hoy_mx(); ingreso date := public.hoy_mx() - 200;
  res text := ''; pasa int := 0; falla int := 0;
  m text; n bigint; v int; r record; ok boolean;
begin
  if exists (select 1 from public.tenants where id in (t1, t2)) then
    raise exception 'BEEHUMAN_B2_ABORTADO: ya existen los clientes de prueba ZZ_B2 (residuo).';
  end if;
  if to_regprocedure('public.personal_cambiar_organizacion(uuid,jsonb,date,text)') is null then
    raise exception 'BEEHUMAN_B2_ABORTADO: la migración B2 no está aplicada en esta base.';
  end if;

  -- ------------------------------------------------------------------ siembra
  execute 'set local session_replication_role = replica';
  insert into public.tenants (id, nombre) values (t1, 'ZZ_B2_T1'), (t2, 'ZZ_B2_T2');
  insert into public.empresas (id, tenant_id, nombre) values (e1, t1, 'ZZ_B2 EMPRESA T1'), (e2, t2, 'ZZ_B2 EMPRESA T2');
  insert into public.proyectos (id, tenant_id, nombre) values (pr1, t1, 'ZZ_B2 PROY A'), (pr1b, t1, 'ZZ_B2 PROY B'), (pr2, t2, 'ZZ_B2 PROY T2');
  insert into public.puestos (id, tenant_id, nombre) values (pu1, t1, 'ZZ_B2 PUESTO A'), (pu1b, t1, 'ZZ_B2 PUESTO B');
  insert into public.personal (id, tenant_id, nombre_completo, empresa_id, proyecto_id, puesto_id) values
    (f1, t1, 'ZZ_B2 PERSONA T1', e1, pr1, pu1), (fk, t1, 'ZZ_B2 COORD UNO', e1, pr1, null),
    (fk2, t1, 'ZZ_B2 COORD DOS', e1, pr1, null), (f2, t2, 'ZZ_B2 PERSONA T2', e2, pr2, null);
  insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, estado)
    values (rel1, t1, f1, e1, ingreso, 'vigente');
  insert into auth.users (id, email) values
    (a1, 'zz-b2-admin1@beehuman.invalid'), (n1, 'zz-b2-nomina1@beehuman.invalid'), (c1, 'zz-b2-consulta1@beehuman.invalid'),
    (k1, 'zz-b2-coord1@beehuman.invalid'), (a2, 'zz-b2-admin2@beehuman.invalid');
  insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id) values
    (a1, t1, 'administrador', null), (n1, t1, 'nomina', null), (c1, t1, 'consulta', null),
    (k1, t1, 'coordinador', fk), (a2, t2, 'administrador', null);
  execute 'set local session_replication_role = origin';

  -- ------------------------------------------------------------------ F: reglas de la fecha efectiva
  -- F1. Hoy: Nómina cambia el proyecto con motivo → ficha, movimiento y evento de Historia laboral
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v := public.personal_cambiar_organizacion(f1, jsonb_build_object('proyecto_id', pr1b), hoy, '  Reasignación a obra B  ');
  execute 'reset role';
  select * into r from public.movimientos where personal_id = f1 and campo = 'proyecto_id';
  if v = 1 and (select proyecto_id from public.personal where id = f1) = pr1b
     and r.fecha_efectiva = hoy and r.motivo = 'Reasignación a obra B' and r.valor_anterior = pr1::text and r.valor_nuevo = pr1b::text
     and r.usuario = 'zz-b2-nomina1@beehuman.invalid' and r.usuario_id = n1 and r.tenant_id = t1 then
    pasa := pasa + 1; res := res || E'B2|F1 hoy: ficha, movimiento (fecha, motivo, autor, antes y después)|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F1 hoy|FALLA|v=' || v || ' ' || coalesce(row_to_json(r)::text, 'sin movimiento') || E'\n'; end if;
  if exists (select 1 from public.eventos_laborales where personal_id = f1 and tipo = 'cambio_organizacion'
             and fecha_efectiva = hoy and motivo = 'Reasignación a obra B' and valores_nuevos ->> 'proyecto' = 'ZZ_B2 PROY B') then
    pasa := pasa + 1; res := res || E'B2|F1b Historia laboral registra el evento con la fecha efectiva y el motivo|PASA|\n';
  else falla := falla + 1; res := res || E'B2|F1b evento de Historia laboral|FALLA|\n'; end if;

  -- F2. Fecha pasada (Administrador, puesto) → evento cambio_puesto con esa fecha
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v := public.personal_cambiar_organizacion(f1, jsonb_build_object('puesto_id', pu1b), hoy - 30, null);
  execute 'reset role';
  if v = 1 and exists (select 1 from public.movimientos where personal_id = f1 and campo = 'puesto_id' and fecha_efectiva = hoy - 30 and motivo is null)
     and exists (select 1 from public.eventos_laborales where personal_id = f1 and tipo = 'cambio_puesto' and fecha_efectiva = hoy - 30) then
    pasa := pasa + 1; res := res || E'B2|F2 fecha pasada: movimiento y evento con esa fecha|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F2 fecha pasada|FALLA|v=' || v || E'\n'; end if;

  -- F3. Fecha futura → rechazada, sin cambios
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.personal_cambiar_organizacion(f1, jsonb_build_object('proyecto_id', pr1), hoy + 1, null); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m like 'BeeHuman: la fecha efectiva no puede ser futura%' and (select proyecto_id from public.personal where id = f1) = pr1b then
    pasa := pasa + 1; res := res || E'B2|F3 fecha futura rechazada y sin cambios|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F3 futura|FALLA|' || m || E'\n'; end if;

  -- F4. Anterior al ingreso de la relación principal → rechazada
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.personal_cambiar_organizacion(f1, jsonb_build_object('proyecto_id', pr1), ingreso - 1, null); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m like 'BeeHuman: la fecha efectiva no puede ser anterior al ingreso%' then
    pasa := pasa + 1; res := res || E'B2|F4 fecha anterior al ingreso rechazada|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F4 antes del ingreso|FALLA|' || m || E'\n'; end if;

  -- F5. Coordinador con fecha pasada → rechazado
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.personal_cambiar_organizacion(f1, jsonb_build_object('coordinador_id', fk), hoy - 1, null); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m like 'BeeHuman: el cambio de coordinador solo se registra con la fecha de hoy%'
     and (select coordinador_id from public.personal where id = f1) is null then
    pasa := pasa + 1; res := res || E'B2|F5 coordinador con fecha pasada rechazado|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F5 coordinador pasado|FALLA|' || m || E'\n'; end if;

  -- F6. Coordinador hoy → ficha, movimiento y tramo de Incidencias desde hoy
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v := public.personal_cambiar_organizacion(f1, jsonb_build_object('coordinador_id', fk), hoy, 'Cambio de cuadrilla');
  execute 'reset role';
  if v = 1 and (select coordinador_id from public.personal where id = f1) = fk
     and exists (select 1 from public.movimientos where personal_id = f1 and campo = 'coordinador_id' and fecha_efectiva = hoy and valor_nuevo = fk::text)
     and exists (select 1 from public.inc_asignaciones where personal_id = f1 and coordinador_id = fk and desde = hoy and hasta is null) then
    pasa := pasa + 1; res := res || E'B2|F6 coordinador hoy: ficha, movimiento y asignación de Incidencias desde hoy|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F6 coordinador hoy|FALLA|v=' || v || E'\n'; end if;

  -- F7. Sin fecha → rechazada
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.personal_cambiar_organizacion(f1, jsonb_build_object('proyecto_id', pr1), null, null); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m = 'BeeHuman: indica la fecha efectiva del cambio.' then pasa := pasa + 1; res := res || E'B2|F7 sin fecha efectiva rechazada|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F7 sin fecha|FALLA|' || m || E'\n'; end if;

  -- F8. Dato que no lleva fecha efectiva (nombre) → rechazado
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.personal_cambiar_organizacion(f1, jsonb_build_object('nombre_completo', 'X'), hoy, null); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m like 'BeeHuman: estos datos no se cambian con fecha efectiva: nombre_completo%' then
    pasa := pasa + 1; res := res || E'B2|F8 datos fuera de la lista rechazados|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F8 fuera de la lista|FALLA|' || m || E'\n'; end if;

  -- F9. Sin cambios reales → 0 y sin movimientos nuevos
  select count(*) into n from public.movimientos where personal_id = f1;
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v := public.personal_cambiar_organizacion(f1, jsonb_build_object('proyecto_id', pr1b), hoy, null);
  execute 'reset role';
  if v = 0 and (select count(*) from public.movimientos where personal_id = f1) = n then
    pasa := pasa + 1; res := res || E'B2|F9 sin cambios reales: 0 movimientos|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F9 sin cambios|FALLA|v=' || v || E'\n'; end if;

  -- F10. Motivo de más de 500 caracteres → rechazado
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.personal_cambiar_organizacion(f1, jsonb_build_object('proyecto_id', pr1), hoy, repeat('x', 501)); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m = 'BeeHuman: el motivo admite hasta 500 caracteres.' then pasa := pasa + 1; res := res || E'B2|F10 motivo demasiado largo rechazado|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F10 motivo largo|FALLA|' || m || E'\n'; end if;

  -- F11. Varios campos en un solo cambio (proyecto, coordinador y jefe, hoy) → un movimiento por campo
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v := public.personal_cambiar_organizacion(f1, jsonb_build_object('proyecto_id', pr1, 'coordinador_id', fk2, 'jefe_id', fk), hoy, null);
  execute 'reset role';
  if v = 3 and (select count(*) from public.movimientos where personal_id = f1 and fecha_efectiva = hoy and campo in ('proyecto_id','coordinador_id','jefe_id')
                 and fecha >= now() - interval '1 minute') >= 3 then
    pasa := pasa + 1; res := res || E'B2|F11 varios campos: un movimiento por campo, en una sola operación|PASA|\n';
  else falla := falla + 1; res := res || 'B2|F11 varios campos|FALLA|v=' || v || E'\n'; end if;

  -- ------------------------------------------------------------------ D: la ficha y la bitácora no se saltan la regla
  -- D1. UPDATE directo del proyecto (como hacía la app) → rechazado
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin update public.personal set proyecto_id = pr1b where id = f1; m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m like 'BeeHuman: el puesto, proyecto, área, departamento%' then pasa := pasa + 1; res := res || E'B2|D1 cambio directo de proyecto rechazado|PASA|\n';
  else falla := falla + 1; res := res || 'B2|D1 cambio directo|FALLA|' || m || E'\n'; end if;
  -- D2. UPDATE directo de un dato general (contacto de emergencia) → permitido
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin update public.personal set contacto_emergencia_nombre = 'ZZ CONTACTO' where id = f1; m := 'ok';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m = 'ok' and (select contacto_emergencia_nombre from public.personal where id = f1) = 'ZZ CONTACTO' then
    pasa := pasa + 1; res := res || E'B2|D2 los datos generales se siguen guardando como antes|PASA|\n';
  else falla := falla + 1; res := res || 'B2|D2 dato general|FALLA|' || m || E'\n'; end if;
  -- D3. Movimiento con fecha efectiva inventada desde la app → rechazado
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin insert into public.movimientos (personal_id, campo, valor_nuevo, fecha_efectiva) values (f1, 'contacto_emergencia_nombre', 'X', hoy - 5); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m = 'BeeHuman: los cambios con fecha efectiva se registran al guardarlos en la ficha.' then
    pasa := pasa + 1; res := res || E'B2|D3 la app no puede inventar fechas efectivas en la bitácora|PASA|\n';
  else falla := falla + 1; res := res || 'B2|D3 fecha inventada|FALLA|' || m || E'\n'; end if;
  -- D4. Movimiento de puesto sin cambiar la ficha → rechazado
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin insert into public.movimientos (personal_id, campo, valor_nuevo) values (f1, 'puesto_id', pu1::text); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m = 'BeeHuman: los cambios con fecha efectiva se registran al guardarlos en la ficha.' then
    pasa := pasa + 1; res := res || E'B2|D4 la app no puede registrar cambios de organización sueltos|PASA|\n';
  else falla := falla + 1; res := res || 'B2|D4 movimiento suelto|FALLA|' || m || E'\n'; end if;
  -- D5. Movimiento general (bitácora de «Guardar cambios») → permitido, sin fecha efectiva
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin insert into public.movimientos (personal_id, campo, valor_anterior, valor_nuevo) values (f1, 'contacto_emergencia_nombre', '', 'ZZ CONTACTO'); m := 'ok';
  exception when others then m := sqlerrm; end;
  execute 'reset role';
  if m = 'ok' then pasa := pasa + 1; res := res || E'B2|D5 la bitácora general sigue funcionando|PASA|\n';
  else falla := falla + 1; res := res || 'B2|D5 bitácora general|FALLA|' || m || E'\n'; end if;
  -- D6. Sin borrado ni edición de movimientos
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin update public.movimientos set fecha_efectiva = hoy - 90 where personal_id = f1; get diagnostics n = row_count;
  exception when insufficient_privilege then n := 0; end;
  begin delete from public.movimientos where personal_id = f1; get diagnostics v = row_count;
  exception when insufficient_privilege then v := 0; end;
  execute 'reset role';
  if n = 0 and v = 0 then pasa := pasa + 1; res := res || E'B2|D6 nadie edita ni borra movimientos (ni el Administrador)|PASA|\n';
  else falla := falla + 1; res := res || 'B2|D6 edición o borrado|FALLA|upd=' || n || ' del=' || v || E'\n'; end if;

  -- ------------------------------------------------------------------ P: permisos por rol y entre clientes
  -- P1. Consulta → rechazado
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.personal_cambiar_organizacion(f1, jsonb_build_object('proyecto_id', pr1b), hoy, null); m := 'no rechazó';
  exception when others then m := sqlstate; end;
  execute 'reset role';
  if m = '42501' then pasa := pasa + 1; res := res || E'B2|P1 Consulta no cambia la organización|PASA|42501\n';
  else falla := falla + 1; res := res || 'B2|P1 Consulta|FALLA|' || m || E'\n'; end if;
  -- P2. Coordinador → rechazado
  perform set_config('request.jwt.claims', json_build_object('sub', k1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.personal_cambiar_organizacion(f1, jsonb_build_object('proyecto_id', pr1b), hoy, null); m := 'no rechazó';
  exception when others then m := sqlstate; end;
  execute 'reset role';
  if m = '42501' then pasa := pasa + 1; res := res || E'B2|P2 Coordinador no cambia la organización|PASA|42501\n';
  else falla := falla + 1; res := res || 'B2|P2 Coordinador|FALLA|' || m || E'\n'; end if;
  -- P3. Administrador de otro cliente → rechazado y sin cambios
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.personal_cambiar_organizacion(f1, jsonb_build_object('proyecto_id', pr2), hoy, null); m := 'no rechazó';
  exception when others then m := sqlstate; end;
  execute 'reset role';
  if m = '42501' and (select proyecto_id from public.personal where id = f1) = pr1 then
    pasa := pasa + 1; res := res || E'B2|P3 el Administrador de otro cliente no puede|PASA|42501\n';
  else falla := falla + 1; res := res || 'B2|P3 otro cliente|FALLA|' || m || E'\n'; end if;
  -- P4. Sin sesión (anon) no puede ejecutar la función
  if not has_function_privilege('anon', 'public.personal_cambiar_organizacion(uuid,jsonb,date,text)', 'execute')
     and not has_function_privilege('authenticated', 'public.cambio_org_en_funcion()', 'execute') then
    pasa := pasa + 1; res := res || E'B2|P4 anon no ejecuta la función; las auxiliares no están expuestas|PASA|\n';
  else falla := falla + 1; res := res || E'B2|P4 privilegios|FALLA|\n'; end if;

  -- ------------------------------------------------------------------ A: aislamiento de la bitácora
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*) into n from public.movimientos where personal_id = f1; execute 'reset role';
  if n = 0 then pasa := pasa + 1; res := res || E'B2|A1 el Administrador de otro cliente no ve los movimientos|PASA|0\n';
  else falla := falla + 1; res := res || 'B2|A1 aislamiento|FALLA|' || n || E'\n'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*) into n from public.movimientos where personal_id = f1; execute 'reset role';
  if n = 0 then pasa := pasa + 1; res := res || E'B2|A2 Consulta no ve la bitácora|PASA|0\n';
  else falla := falla + 1; res := res || 'B2|A2 Consulta ve bitácora|FALLA|' || n || E'\n'; end if;

  -- ------------------------------------------------------------------ N: controles negativos (deben DETECTARSE)
  -- N1. Sin la protección de la ficha, D1 vería pasar el cambio directo
  execute 'alter table public.personal disable trigger trg_personal_proteger_organizacion';
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin update public.personal set proyecto_id = pr1b where id = f1; ok := true; exception when others then ok := false; end;
  execute 'reset role';
  execute 'alter table public.personal enable trigger trg_personal_proteger_organizacion';
  if ok then pasa := pasa + 1; res := res || E'B2|N1 control: sin la protección, el cambio directo pasaría → D1 lo detecta|PASA|\n';
  else falla := falla + 1; res := res || E'B2|N1 control negativo no detectado|FALLA|\n'; end if;
  -- N2. Sin la validación de la bitácora, D3 vería pasar la fecha inventada
  execute 'alter table public.movimientos disable trigger trg_movimientos_validar_origen';
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin insert into public.movimientos (personal_id, campo, valor_nuevo, fecha_efectiva) values (f1, 'contacto_emergencia_nombre', 'X', hoy - 5); ok := true;
  exception when others then ok := false; end;
  execute 'reset role';
  execute 'alter table public.movimientos enable trigger trg_movimientos_validar_origen';
  if ok then pasa := pasa + 1; res := res || E'B2|N2 control: sin la validación, se inventaría una fecha → D3 lo detecta|PASA|\n';
  else falla := falla + 1; res := res || E'B2|N2 control negativo no detectado|FALLA|\n'; end if;
  -- N3. Política de lectura con fuga: A1 debe detectarlo
  execute 'create policy zz_fuga on public.movimientos for select to authenticated using (true)';
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*) into n from public.movimientos where personal_id = f1; execute 'reset role';
  execute 'drop policy zz_fuga on public.movimientos';
  if n > 0 then pasa := pasa + 1; res := res || 'B2|N3 control: política con fuga → el Administrador T2 vería ' || n || E' movimientos; A1 lo detecta|PASA|\n';
  else falla := falla + 1; res := res || E'B2|N3 control negativo no detectado|FALLA|\n'; end if;

  raise exception E'BEEHUMAN_B2\n%RESUMEN|PASA %|FALLA %', res, pasa, falla;
end $BHB2$;
