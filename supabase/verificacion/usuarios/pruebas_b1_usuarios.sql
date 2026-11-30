-- =====================================================================================================
-- BeeHuman · B1 Usuarios y accesos · Pruebas de reglas, aislamiento y controles negativos (base de datos)
--
-- QUÉ HACE (un solo bloque DO; termina SIEMPRE con raise exception → PostgreSQL deshace todo)
--  Siembra 2 clientes ficticios «ZZ_B1_T1/T2» y prueba admin_usuarios_operar (como service_role, igual que la
--  Edge Function), admin_usuarios_listar, usuarios_responsables, usuarios_eventos, la desactivación y la
--  validación de responsables de Incidencias. Al final inyecta 3 fugas a propósito (controles negativos) y
--  comprueba que las pruebas las detectan; las fugas se deshacen con todo lo demás.
--
-- RESULTADO: el mensaje del error final. Cada línea: B1|<id>|PASA/FALLA|detalle; al final RESUMEN|PASA n|FALLA n.
-- USO: local → psql -f pruebas_b1_usuarios.sql · beehuman-pruebas → SQL Editor o execute_sql con el archivo completo.
--      NUNCA en producción sin autorización expresa.
-- =====================================================================================================
do $BHB1$
declare
  t1 uuid := '0bb10000-0000-4000-8000-0000000000a1'; t2 uuid := '0bb10000-0000-4000-8000-0000000000a2';
  e1 uuid := gen_random_uuid(); e1b uuid := gen_random_uuid(); fb uuid := gen_random_uuid(); pend uuid := gen_random_uuid(); fic1 jsonb; fic2 jsonb;
  e2 uuid := gen_random_uuid(); pr1 uuid := gen_random_uuid(); pr2 uuid := gen_random_uuid();
  f1 uuid := gen_random_uuid(); f1b uuid := gen_random_uuid(); f1c uuid := gen_random_uuid(); f2 uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid(); a1b uuid := gen_random_uuid(); n1 uuid := gen_random_uuid(); c1 uuid := gen_random_uuid();
  k1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); x2 uuid := gen_random_uuid(); nuevo uuid := gen_random_uuid();
  res text := ''; pasa int := 0; falla int := 0;
  r jsonb; m text; n bigint; n2 bigint; n3 bigint; ok boolean; def_ctid text; def_rol text;
begin
  if exists (select 1 from public.tenants where id in (t1, t2)) then
    raise exception 'BEEHUMAN_B1_ABORTADO: ya existen los clientes de prueba ZZ_B1 (residuo).';
  end if;
  if to_regprocedure('public.admin_usuarios_operar(uuid,text,jsonb)') is null then
    raise exception 'BEEHUMAN_B1_ABORTADO: la migración B1 no está aplicada en esta base.';
  end if;

  -- ------------------------------------------------------------------ siembra
  execute 'set local session_replication_role = replica';
  insert into public.tenants (id, nombre) values (t1, 'ZZ_B1_T1'), (t2, 'ZZ_B1_T2');
  insert into public.empresas (id, tenant_id, nombre) values (e1, t1, 'ZZ_B1 EMPRESA T1'), (e1b, t1, 'ZZ_B1 EMPRESA T1 B'), (e2, t2, 'ZZ_B1 EMPRESA T2');
  insert into public.proyectos (id, tenant_id, nombre) values (pr1, t1, 'ZZ_B1 PROY T1'), (pr2, t2, 'ZZ_B1 PROY T2');
  insert into public.personal (id, tenant_id, nombre_completo, empresa_id) values
    (fb, t1, 'ZZ_B1 PERSONA EMPRESA B T1', e1b),
    (f1, t1, 'ZZ_B1 COORDINADOR T1', e1), (f1b, t1, 'ZZ_B1 PERSONA LIBRE T1', e1), (f1c, t1, 'ZZ_B1 OTRA T1', e1), (f2, t2, 'ZZ_B1 PERSONA T2', e2);
  insert into auth.users (id, email) values
    (a1, 'zz-b1-admin1@beehuman.invalid'), (a1b, 'zz-b1-admin1b@beehuman.invalid'), (n1, 'zz-b1-nomina1@beehuman.invalid'),
    (c1, 'zz-b1-consulta1@beehuman.invalid'), (k1, 'zz-b1-coord1@beehuman.invalid'),
    (a2, 'zz-b1-admin2@beehuman.invalid'), (x2, 'zz-b1-nomina2@beehuman.invalid');
  insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id, nombre) values
    (a1, t1, 'administrador', null, 'ZZ Admin Uno'), (n1, t1, 'nomina', null, null), (c1, t1, 'consulta', null, null),
    (k1, t1, 'coordinador', f1, null), (a2, t2, 'administrador', null, null), (x2, t2, 'nomina', null, null);
  insert into public.usuario_alcances (tenant_id, user_id, empresa_id) values (t1, c1, e1);
  insert into public.inc_parametros (empresa_id, tenant_id) values (e1, t1);
  execute 'set local session_replication_role = origin';

  -- ------------------------------------------------------------------ R1–R6: los 6 rechazos del plan
  -- R1. Quien llama no es Administrador (Nómina, inactivo o inexistente)
  begin perform public.admin_usuarios_operar(n1, 'validar_invitacion', jsonb_build_object('email','zz-b1-x@beehuman.invalid','rol','nomina'));
        m := 'no rechazó'; exception when others then m := sqlstate; end;
  if m = '42501' then pasa := pasa + 1; res := res || E'B1|R1a Nómina no administra|PASA|42501\n';
  else falla := falla + 1; res := res || 'B1|R1a Nómina no administra|FALLA|' || m || E'\n'; end if;
  begin perform public.admin_usuarios_operar(gen_random_uuid(), 'validar_invitacion', jsonb_build_object('email','zz-b1-x@beehuman.invalid','rol','nomina'));
        m := 'no rechazó'; exception when others then m := sqlstate; end;
  if m = '42501' then pasa := pasa + 1; res := res || E'B1|R1b actor desconocido|PASA|42501\n';
  else falla := falla + 1; res := res || 'B1|R1b actor desconocido|FALLA|' || m || E'\n'; end if;

  -- R2. Usuario de otro cliente: no se puede tocar ni ver
  foreach m in array array['reenviar','actualizar','desactivar'] loop
    begin perform public.admin_usuarios_operar(a1, m, jsonb_build_object('user_id', x2, 'rol', 'nomina'));
          r := jsonb_build_object('e', 'no rechazó'); exception when others then r := jsonb_build_object('e', sqlerrm); end;
    if r->>'e' like '%usuario no encontrado%' then pasa := pasa + 1; res := res || 'B1|R2 ' || m || E' de otro cliente|PASA|usuario no encontrado\n';
    else falla := falla + 1; res := res || 'B1|R2 ' || m || ' de otro cliente|FALLA|' || (r->>'e') || E'\n'; end if;
  end loop;
  select (select activo from public.usuarios_tenant where user_id = x2) into ok;
  if ok then pasa := pasa + 1; res := res || E'B1|R2 el usuario ajeno sigue intacto|PASA|\n';
  else falla := falla + 1; res := res || E'B1|R2 el usuario ajeno sigue intacto|FALLA|lo desactivó\n'; end if;

  -- R3. El Administrador no puede desactivarse ni cambiarse el rol a sí mismo
  begin perform public.admin_usuarios_operar(a1, 'desactivar', jsonb_build_object('user_id', a1)); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%propio acceso%' then pasa := pasa + 1; res := res || E'B1|R3a auto-desactivación|PASA|\n';
  else falla := falla + 1; res := res || 'B1|R3a auto-desactivación|FALLA|' || m || E'\n'; end if;
  begin perform public.admin_usuarios_operar(a1, 'actualizar', jsonb_build_object('user_id', a1, 'rol', 'nomina')); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%propio rol%' then pasa := pasa + 1; res := res || E'B1|R3b auto-cambio de rol|PASA|\n';
  else falla := falla + 1; res := res || 'B1|R3b auto-cambio de rol|FALLA|' || m || E'\n'; end if;

  -- R4. Siempre queda al menos un Administrador activo (regla de la base, probada directamente con un 2.º admin)
  insert into auth.users (id, email) values (a1b, 'zz-b1-admin1b@beehuman.invalid') on conflict do nothing;
  r := public.admin_usuarios_operar(a1, 'registrar_invitacion', jsonb_build_object('email','zz-b1-admin1b@beehuman.invalid','user_id',a1b,'rol','administrador'));
  perform public.admin_usuarios_operar(a1b, 'desactivar', jsonb_build_object('user_id', a1));   -- el 2.º desactiva al 1.º: permitido
  begin perform public.admin_usuarios_operar(a1b, 'actualizar', jsonb_build_object('user_id', a1b, 'rol', 'nomina')); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  select count(*) into n from public.usuarios_tenant where tenant_id = t1 and rol = 'administrador' and activo;
  if m <> 'no rechazó' and n = 1 then pasa := pasa + 1; res := res || E'B1|R4 el último Administrador activo no puede dejar de serlo|PASA|1 activo\n';
  else falla := falla + 1; res := res || 'B1|R4 último Administrador|FALLA|' || m || ' activos=' || n || E'\n'; end if;
  -- se restablece: el 1.º vuelve y el 2.º queda desactivado
  perform public.admin_usuarios_operar(a1b, 'reactivar', jsonb_build_object('user_id', a1));
  perform public.admin_usuarios_operar(a1, 'desactivar', jsonb_build_object('user_id', a1b));

  -- R5. El correo ya pertenece a otro cliente / ya es usuario de este
  begin perform public.admin_usuarios_operar(a1, 'validar_invitacion', jsonb_build_object('email','ZZ-B1-NOMINA2@beehuman.invalid','rol','nomina')); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%otra cuenta%' then pasa := pasa + 1; res := res || E'B1|R5a correo de otro cliente (mayúsculas)|PASA|\n';
  else falla := falla + 1; res := res || 'B1|R5a correo de otro cliente|FALLA|' || m || E'\n'; end if;
  begin perform public.admin_usuarios_operar(a1, 'validar_invitacion', jsonb_build_object('email',' zz-b1-nomina1@beehuman.invalid ','rol','nomina')); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%ya es usuario de esta cuenta%' then pasa := pasa + 1; res := res || E'B1|R5b correo ya es usuario de esta cuenta|PASA|\n';
  else falla := falla + 1; res := res || 'B1|R5b correo ya usuario|FALLA|' || m || E'\n'; end if;

  -- R6. Coordinador sin ficha, ficha ajena o ficha ya vinculada
  begin perform public.admin_usuarios_operar(a1, 'validar_invitacion', jsonb_build_object('email','zz-b1-k@beehuman.invalid','rol','coordinador')); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%vinculado a su ficha%' then pasa := pasa + 1; res := res || E'B1|R6a coordinador sin ficha|PASA|\n';
  else falla := falla + 1; res := res || 'B1|R6a coordinador sin ficha|FALLA|' || m || E'\n'; end if;
  begin perform public.admin_usuarios_operar(a1, 'validar_invitacion', jsonb_build_object('email','zz-b1-k@beehuman.invalid','rol','coordinador','personal_id',f2)); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%no existe en esta cuenta%' then pasa := pasa + 1; res := res || E'B1|R6b ficha de otro cliente|PASA|\n';
  else falla := falla + 1; res := res || 'B1|R6b ficha de otro cliente|FALLA|' || m || E'\n'; end if;
  begin perform public.admin_usuarios_operar(a1, 'validar_invitacion', jsonb_build_object('email','zz-b1-k@beehuman.invalid','rol','coordinador','personal_id',f1)); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%vinculada a otro usuario%' then pasa := pasa + 1; res := res || E'B1|R6c ficha ya vinculada|PASA|\n';
  else falla := falla + 1; res := res || 'B1|R6c ficha ya vinculada|FALLA|' || m || E'\n'; end if;

  -- ------------------------------------------------------------------ V: otras validaciones
  begin perform public.admin_usuarios_operar(a1, 'validar_invitacion', jsonb_build_object('email','zz-b1-c@beehuman.invalid','rol','consulta')); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%al menos un alcance%' then pasa := pasa + 1; res := res || E'B1|V1 Consulta sin alcance|PASA|\n';
  else falla := falla + 1; res := res || 'B1|V1 Consulta sin alcance|FALLA|' || m || E'\n'; end if;
  begin perform public.admin_usuarios_operar(a1, 'validar_invitacion', jsonb_build_object('email','zz-b1-c@beehuman.invalid','rol','consulta',
          'alcances', jsonb_build_array(jsonb_build_object('empresa_id', e2)))); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%empresa del alcance no existe%' then pasa := pasa + 1; res := res || E'B1|V2 alcance con empresa de otro cliente|PASA|\n';
  else falla := falla + 1; res := res || 'B1|V2 alcance ajeno|FALLA|' || m || E'\n'; end if;
  begin perform public.admin_usuarios_operar(a1, 'validar_invitacion', jsonb_build_object('email','no-es-correo','rol','nomina')); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%correo válido%' then pasa := pasa + 1; res := res || E'B1|V3 correo inválido|PASA|\n';
  else falla := falla + 1; res := res || 'B1|V3 correo inválido|FALLA|' || m || E'\n'; end if;

  -- ------------------------------------------------------------------ F: flujo completo
  r := public.admin_usuarios_operar(a1, 'validar_invitacion', jsonb_build_object('email','zz-b1-nuevo@beehuman.invalid','rol','consulta',
         'alcances', jsonb_build_array(jsonb_build_object('empresa_id', e1), jsonb_build_object('proyecto_id', pr1))));
  if (r->>'ok')::boolean and not (r->>'existe_en_auth')::boolean then pasa := pasa + 1; res := res || E'B1|F1 validar invitación nueva|PASA|\n';
  else falla := falla + 1; res := res || 'B1|F1 validar invitación|FALLA|' || r::text || E'\n'; end if;
  insert into auth.users (id, email) values (nuevo, 'zz-b1-nuevo@beehuman.invalid');   -- lo hace Auth (generateLink) en la Edge Function
  begin perform public.admin_usuarios_operar(a1, 'registrar_invitacion', jsonb_build_object('email','zz-b1-otro@beehuman.invalid','user_id',nuevo,'rol','nomina')); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%no coincide con el correo%' then pasa := pasa + 1; res := res || E'B1|F2 usuario de Auth distinto del correo|PASA|\n';
  else falla := falla + 1; res := res || 'B1|F2 usuario/correo|FALLA|' || m || E'\n'; end if;
  r := public.admin_usuarios_operar(a1, 'registrar_invitacion', jsonb_build_object('email','zz-b1-nuevo@beehuman.invalid','user_id',nuevo,'rol','consulta',
         'nombre','  Nuevo Usuario  ', 'alcances', jsonb_build_array(jsonb_build_object('empresa_id', e1), jsonb_build_object('proyecto_id', pr1))));
  select count(*) into n from public.usuario_alcances where user_id = nuevo;
  select count(*) into n2 from public.usuarios_eventos where user_id = nuevo and accion = 'invitar' and actor_id = a1 and despues->>'rol' = 'consulta';
  if r->>'nombre' = 'Nuevo Usuario' and n = 2 and n2 = 1 then pasa := pasa + 1; res := res || E'B1|F3 registrar invitación (vínculo, 2 alcances, evento)|PASA|\n';
  else falla := falla + 1; res := res || 'B1|F3 registrar|FALLA|' || r::text || ' alc=' || n || ' ev=' || n2 || E'\n'; end if;
  -- F4: cambio de Consulta a Nómina borra alcances y deja antes/después
  r := public.admin_usuarios_operar(a1, 'actualizar', jsonb_build_object('user_id', nuevo, 'rol', 'nomina', 'nombre', 'Nuevo Usuario'));
  select count(*) into n from public.usuario_alcances where user_id = nuevo;
  select count(*) into n2 from public.usuarios_eventos where user_id = nuevo and accion = 'actualizar' and antes->>'rol' = 'consulta' and despues->>'rol' = 'nomina';
  if n = 0 and n2 = 1 then pasa := pasa + 1; res := res || E'B1|F4 cambio de rol limpia alcances y registra antes/después|PASA|\n';
  else falla := falla + 1; res := res || 'B1|F4 cambio de rol|FALLA|alc=' || n || ' ev=' || n2 || E'\n'; end if;
  -- F5: guardar sin cambios no agrega evento
  perform public.admin_usuarios_operar(a1, 'actualizar', jsonb_build_object('user_id', nuevo, 'rol', 'nomina', 'nombre', 'Nuevo Usuario'));
  select count(*) into n from public.usuarios_eventos where user_id = nuevo and accion = 'actualizar';
  if n = 1 then pasa := pasa + 1; res := res || E'B1|F5 guardar sin cambios no ensucia el historial|PASA|\n';
  else falla := falla + 1; res := res || 'B1|F5 sin cambios|FALLA|eventos=' || n || E'\n'; end if;

  -- ------------------------------------------------------------------ D: desactivar corta el acceso (usuario de Nómina: ve todo su cliente)
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.personal; select count(*) into n2 from public.tenants;
  execute 'reset role';
  perform public.admin_usuarios_operar(a1, 'desactivar', jsonb_build_object('user_id', n1, 'motivo', 'Prueba B1'));
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select (select count(*) from public.personal) + (select count(*) from public.tenants) + (select count(*) from public.empresas) into n3;
  execute 'reset role';
  -- funciones de sesión evaluadas con los mismos claims (como postgres: current_rol no es ejecutable por la app)
  ok := public.current_tenant_id() is null and public.current_rol() is null and public.current_personal_id() is null;
  if n > 0 and n2 = 1 and ok and n3 = 0 then pasa := pasa + 1; res := res || 'B1|D1 desactivado: sin cliente, sin rol, 0 filas (antes ' || n || E' personas)|PASA|\n';
  else falla := falla + 1; res := res || 'B1|D1 desactivación|FALLA|antes=' || n || ' sesión_nula=' || ok || ' filas=' || n3 || E'\n'; end if;
  begin perform public.admin_usuarios_operar(a1, 'reenviar', jsonb_build_object('user_id', n1)); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  if m like '%desactivado%' then pasa := pasa + 1; res := res || E'B1|D2 no se reenvía a un desactivado|PASA|\n';
  else falla := falla + 1; res := res || 'B1|D2 reenviar desactivado|FALLA|' || m || E'\n'; end if;
  perform public.admin_usuarios_operar(a1, 'reactivar', jsonb_build_object('user_id', n1));
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n2 from public.personal;
  execute 'reset role';
  select count(*) into n from public.usuarios_eventos where user_id = n1 and accion in ('desactivar','reactivar') and actor_id = a1;
  if n2 > 0 and n = 2 then pasa := pasa + 1; res := res || E'B1|D3 reactivar devuelve el acceso; historial con autor|PASA|\n';
  else falla := falla + 1; res := res || 'B1|D3 reactivar|FALLA|filas=' || n2 || ' eventos=' || n || E'\n'; end if;

  -- ------------------------------------------------------------------ RA: reactivar conserva exactamente rol y alcance
  -- c1 es Consulta con alcance solo en la empresa e1 (la cuenta tiene también e1b).
  fic1 := public.usuarios__ficha(c1);
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*) into n from public.personal_organizacional() x; execute 'reset role';
  perform public.admin_usuarios_operar(a1, 'desactivar', jsonb_build_object('user_id', c1));
  perform public.admin_usuarios_operar(a1, 'reactivar', jsonb_build_object('user_id', c1));
  fic2 := public.usuarios__ficha(c1);
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*), count(*) filter (where empresa_id = e1b) into n2, n3 from public.personal_organizacional() x; execute 'reset role';
  if fic1 = fic2 and n = n2 and n3 = 0 and n > 0 then pasa := pasa + 1; res := res || 'B1|RA1 reactivar: mismo rol y alcance (antes y después idénticos); ve ' || n2 || E' personas, 0 fuera de su empresa|PASA|\n';
  else falla := falla + 1; res := res || 'B1|RA1 reactivar conserva alcance|FALLA|igual=' || (fic1 = fic2) || ' antes=' || n || ' después=' || n2 || ' fuera=' || n3 || E'\n'; end if;
  -- RA2: lo que el Administrador cambie después de reactivar es lo que vale (alcance a e1b)
  perform public.admin_usuarios_operar(a1, 'actualizar', jsonb_build_object('user_id', c1, 'rol', 'consulta', 'alcances', jsonb_build_array(jsonb_build_object('empresa_id', e1b))));
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*), count(*) filter (where empresa_id = e1b) into n2, n3 from public.personal_organizacional() x; execute 'reset role';
  if n2 = 1 and n3 = 1 then pasa := pasa + 1; res := res || E'B1|RA2 después de reactivar, el nuevo alcance asignado es el único que vale|PASA|\n';
  else falla := falla + 1; res := res || 'B1|RA2 nuevo alcance|FALLA|ve=' || n2 || ' de e1b=' || n3 || E'\n'; end if;
  perform public.admin_usuarios_operar(a1, 'actualizar', jsonb_build_object('user_id', c1, 'rol', 'consulta', 'alcances', jsonb_build_array(jsonb_build_object('empresa_id', e1))));

  -- ------------------------------------------------------------------ RV: revocar invitaciones pendientes
  insert into auth.users (id, email) values (pend, 'zz-b1-pendiente@beehuman.invalid');
  perform public.admin_usuarios_operar(a1, 'registrar_invitacion', jsonb_build_object('email','zz-b1-pendiente@beehuman.invalid','user_id',pend,'rol','nomina'));
  update public.inc_parametros set responsable_rh_user = pend where empresa_id = e1;
  r := public.admin_usuarios_operar(a1, 'revocar_invitacion', jsonb_build_object('user_id', pend, 'motivo', 'Correo equivocado'));
  select count(*) into n from public.usuarios_eventos where user_id = pend and accion = 'revocar' and actor_id = a1 and antes->>'email' = 'zz-b1-pendiente@beehuman.invalid';
  if (select not activo from public.usuarios_tenant where user_id = pend) and n = 1
     and (select responsable_rh_user from public.inc_parametros where empresa_id = e1) is null then
    pasa := pasa + 1; res := res || E'B1|RV1 revocar invitación: inactiva, evento con autor y motivo, deja de ser responsable|PASA|\n';
  else falla := falla + 1; res := res || E'B1|RV1 revocar|FALLA|\n'; end if;
  delete from auth.users where id = pend;   -- lo hace la Edge Function; el historial sobrevive
  select count(*) into n from public.usuarios_eventos where user_id = pend;
  select count(*) into n2 from public.usuarios_tenant where user_id = pend;
  if n = 2 and n2 = 0 then pasa := pasa + 1; res := res || E'B1|RV2 al eliminar el usuario de Auth se va el vínculo y se conserva el historial (2 eventos)|PASA|\n';
  else falla := falla + 1; res := res || 'B1|RV2 historial tras revocar|FALLA|eventos=' || n || ' vínculos=' || n2 || E'\n'; end if;
  update auth.users set last_sign_in_at = now() where id = n1;
  begin perform public.admin_usuarios_operar(a1, 'revocar_invitacion', jsonb_build_object('user_id', n1)); m := 'no rechazó';
  exception when others then m := sqlerrm; end;
  update auth.users set last_sign_in_at = null where id = n1;
  if m like '%usa «Desactivar»%' then pasa := pasa + 1; res := res || E'B1|RV3 quien ya entró no se revoca: se desactiva|PASA|\n';
  else falla := falla + 1; res := res || 'B1|RV3 revocar a quien ya entró|FALLA|' || m || E'\n'; end if;

  -- ------------------------------------------------------------------ A: acceso desde la app (authenticated / anon)
  -- A1. La app no puede ejecutar admin_usuarios_operar (ni authenticated ni anon)
  ok := not has_function_privilege('authenticated', 'public.admin_usuarios_operar(uuid,text,jsonb)', 'execute')
        and not has_function_privilege('anon', 'public.admin_usuarios_operar(uuid,text,jsonb)', 'execute');
  if ok then pasa := pasa + 1; res := res || E'B1|A1 la app no ejecuta admin_usuarios_operar|PASA|\n';
  else falla := falla + 1; res := res || E'B1|A1 admin_usuarios_operar expuesta|FALLA|\n'; end if;
  -- A2. Escritura directa sobre usuarios_tenant (WHERE true) como Administrador: sin efecto
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  m := '';
  begin execute 'set local role authenticated'; update public.usuarios_tenant set rol = 'administrador' where true; execute 'reset role'; m := m || 'U ejecutó;';
  exception when insufficient_privilege then execute 'reset role'; end;
  begin execute 'set local role authenticated'; delete from public.usuarios_tenant where true; execute 'reset role'; m := m || 'D ejecutó;';
  exception when insufficient_privilege then execute 'reset role'; end;
  begin execute 'set local role authenticated';
        insert into public.usuarios_tenant (user_id, tenant_id, rol) values (a2, t1, 'administrador'); execute 'reset role'; m := m || 'I ejecutó;';
  exception when insufficient_privilege then execute 'reset role'; end;
  select count(*) into n from public.usuarios_tenant where tenant_id in (t1, t2) and rol = 'administrador';
  if m = '' and n = 3 then pasa := pasa + 1; res := res || E'B1|A2 la app no escribe usuarios_tenant (I/U/D → sin privilegio)|PASA|\n';
  else falla := falla + 1; res := res || 'B1|A2 escritura directa|FALLA|' || m || ' admins=' || n || E'\n'; end if;
  -- A3. Listar: Administrador ve solo su cliente; Nómina y Coordinador reciben rechazo
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*), count(*) filter (where email like 'zz-b1-%admin2%' or email like 'zz-b1-%nomina2%') into n, n2 from public.admin_usuarios_listar();
  execute 'reset role';
  if n = 2 and n2 = 2 then pasa := pasa + 1; res := res || E'B1|A3a listar: el Administrador T2 ve solo sus 2 usuarios|PASA|\n';
  else falla := falla + 1; res := res || 'B1|A3a listar T2|FALLA|ve=' || n || ' propios=' || n2 || E'\n'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  begin execute 'set local role authenticated'; perform * from public.admin_usuarios_listar(); execute 'reset role'; m := 'no rechazó';
  exception when others then execute 'reset role'; m := sqlstate; end;
  if m = '42501' then pasa := pasa + 1; res := res || E'B1|A3b listar: Nómina rechazada|PASA|42501\n';
  else falla := falla + 1; res := res || 'B1|A3b listar Nómina|FALLA|' || m || E'\n'; end if;
  -- A4. Responsables: Nómina T1 ve Admin+Nómina de T1 (nunca de T2); Coordinador no ve nada
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*), count(*) filter (where user_id in (a2, x2)) into n, n2 from public.usuarios_responsables();
  execute 'reset role';
  ok := n = (select count(*) from public.usuarios_tenant where tenant_id = t1 and rol in ('administrador','nomina'));
  if ok and n2 = 0 then pasa := pasa + 1; res := res || 'B1|A4a responsables: Nómina T1 ve ' || n || E' de su cliente, 0 ajenos|PASA|\n';
  else falla := falla + 1; res := res || 'B1|A4a responsables|FALLA|ve=' || n || ' ajenos=' || n2 || E'\n'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', k1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.usuarios_responsables();
  execute 'reset role';
  if n = 0 then pasa := pasa + 1; res := res || E'B1|A4b responsables: el Coordinador no ve usuarios|PASA|\n';
  else falla := falla + 1; res := res || 'B1|A4b responsables coordinador|FALLA|ve=' || n || E'\n'; end if;
  -- A5. Historial: Administrador T1 ve el suyo; Nómina T1 y Administrador T2 no ven el de T1; nadie escribe
  select count(*) into n from public.usuarios_eventos where tenant_id = t1;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*) into n2 from public.usuarios_eventos; execute 'reset role';
  m := '';
  if n2 <> n then m := m || 'admin T1 ve ' || n2 || ' de ' || n || ';'; end if;
  foreach r in array array[to_jsonb(n1), to_jsonb(a2)] loop
    perform set_config('request.jwt.claims', json_build_object('sub', r #>> '{}', 'role', 'authenticated')::text, true);
    execute 'set local role authenticated'; select count(*) into n2 from public.usuarios_eventos where tenant_id = t1; execute 'reset role';
    if n2 <> 0 then m := m || (r #>> '{}') || ' ve ' || n2 || ';'; end if;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  begin execute 'set local role authenticated'; insert into public.usuarios_eventos (tenant_id, user_id, accion) values (t1, a1, 'invitar'); execute 'reset role'; m := m || 'I ejecutó;';
  exception when insufficient_privilege then execute 'reset role'; end;
  begin execute 'set local role authenticated'; delete from public.usuarios_eventos where true; execute 'reset role'; m := m || 'D ejecutó;';
  exception when insufficient_privilege then execute 'reset role'; end;
  begin execute 'set local role authenticated'; update public.usuarios_eventos set motivo = 'x' where true; execute 'reset role'; m := m || 'U ejecutó;';
  exception when insufficient_privilege then execute 'reset role'; end;
  if m = '' then pasa := pasa + 1; res := res || 'B1|A5 historial: solo el Administrador de su cliente lo lee (' || n || E' eventos); nadie lo escribe|PASA|\n';
  else falla := falla + 1; res := res || 'B1|A5 historial|FALLA|' || m || E'\n'; end if;

  -- ------------------------------------------------------------------ I: responsables de Incidencias
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  m := '';
  begin execute 'set local role authenticated'; update public.inc_parametros set responsable_nomina_user = c1 where empresa_id = e1; execute 'reset role'; m := m || 'aceptó Consulta;';
  exception when others then execute 'reset role'; end;
  begin execute 'set local role authenticated'; update public.inc_parametros set responsable_rh_user = x2 where empresa_id = e1; execute 'reset role'; m := m || 'aceptó usuario de otro cliente;';
  exception when others then execute 'reset role'; end;
  begin execute 'set local role authenticated'; update public.inc_parametros set responsable_nomina_user = n1, responsable_rh_user = a1 where empresa_id = e1; execute 'reset role';
  exception when others then execute 'reset role'; m := m || 'rechazó Nómina/Admin válidos: ' || sqlerrm || ';'; end;
  -- desactivado: ya no puede designarse, pero su designación previa no bloquea otros ajustes
  perform public.admin_usuarios_operar(a1, 'desactivar', jsonb_build_object('user_id', n1));
  begin execute 'set local role authenticated'; update public.inc_parametros set responsable_rh_user = null where empresa_id = e1; execute 'reset role';
  exception when others then execute 'reset role'; m := m || 'bloqueó ajuste con responsable desactivado: ' || sqlerrm || ';'; end;
  begin execute 'set local role authenticated'; update public.inc_parametros set responsable_rh_user = n1 where empresa_id = e1; execute 'reset role'; m := m || 'aceptó desactivado;';
  exception when others then execute 'reset role'; end;
  if m = '' then pasa := pasa + 1; res := res || E'B1|I1 responsables: solo Administrador o Nómina activo del mismo cliente|PASA|\n';
  else falla := falla + 1; res := res || 'B1|I1 responsables|FALLA|' || m || E'\n'; end if;
  -- I2: lista de un responsable designado aparece en admin_usuarios_listar
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select responsable_de into r from public.admin_usuarios_listar() where user_id = n1;
  execute 'reset role';
  if jsonb_array_length(r) = 1 and r->0->>'area' = 'nomina' then pasa := pasa + 1; res := res || E'B1|I2 el listado avisa de qué es responsable cada usuario|PASA|\n';
  else falla := falla + 1; res := res || 'B1|I2 responsable_de|FALLA|' || coalesce(r::text, 'null') || E'\n'; end if;
  -- I3: nombre en firmas: ficha → nombre visible → correo
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  select public.inc_nombre_usuario() into m;   -- interna (la usan las RPC de Incidencias); se evalúa con los claims del usuario
  if m = 'ZZ Admin Uno' then pasa := pasa + 1; res := res || E'B1|I3 firmas con el nombre visible del usuario sin ficha|PASA|\n';
  else falla := falla + 1; res := res || 'B1|I3 nombre en firmas|FALLA|' || coalesce(m, 'null') || E'\n'; end if;

  -- ------------------------------------------------------------------ N: controles negativos (deben DETECTARSE)
  -- N1. Funciones de sesión sin el filtro «activo» (como antes de B1): D1 debe detectar que el desactivado ve datos
  def_ctid := pg_get_functiondef('public.current_tenant_id()'::regprocedure);
  def_rol := pg_get_functiondef('public.current_rol()'::regprocedure);
  execute 'create or replace function public.current_tenant_id() returns uuid language sql stable security definer set search_path to '''' as $f$ select tenant_id from public.usuarios_tenant where user_id = auth.uid() $f$';
  execute 'create or replace function public.current_rol() returns text language sql stable security definer set search_path to '''' as $f$ select rol from public.usuarios_tenant where user_id = auth.uid() $f$';
  -- n1 quedó desactivado en I1
  perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*) into n from public.personal; execute 'reset role';
  execute def_ctid; execute def_rol;
  if n > 0 then pasa := pasa + 1; res := res || 'B1|N1 control: sin filtro «activo» el desactivado vería ' || n || E' personas → D1 lo detecta|PASA|\n';
  else falla := falla + 1; res := res || E'B1|N1 control negativo no detectado|FALLA|\n'; end if;
  -- N2. admin_usuarios_operar expuesta a authenticated: A1 debe detectarlo
  execute 'grant execute on function public.admin_usuarios_operar(uuid,text,jsonb) to authenticated';
  ok := has_function_privilege('authenticated', 'public.admin_usuarios_operar(uuid,text,jsonb)', 'execute');
  execute 'revoke execute on function public.admin_usuarios_operar(uuid,text,jsonb) from authenticated';
  if ok then pasa := pasa + 1; res := res || E'B1|N2 control: función expuesta → A1 lo detecta|PASA|\n';
  else falla := falla + 1; res := res || E'B1|N2 control negativo no detectado|FALLA|\n'; end if;
  -- N3. política del historial con fuga (using true): A5 debe detectarlo
  execute 'create policy zz_fuga on public.usuarios_eventos for select to authenticated using (true)';
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated'; select count(*) into n from public.usuarios_eventos where tenant_id = t1; execute 'reset role';
  execute 'drop policy zz_fuga on public.usuarios_eventos';
  if n > 0 then pasa := pasa + 1; res := res || 'B1|N3 control: política con fuga → el Administrador T2 vería ' || n || E' eventos de T1; A5 lo detecta|PASA|\n';
  else falla := falla + 1; res := res || E'B1|N3 control negativo no detectado|FALLA|\n'; end if;

  raise exception E'BEEHUMAN_B1\n%RESUMEN|PASA %|FALLA %', res, pasa, falla;
end $BHB1$;
