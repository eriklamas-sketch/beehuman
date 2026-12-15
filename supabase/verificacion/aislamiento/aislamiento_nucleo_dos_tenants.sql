-- =====================================================================================================
-- BeeHuman · Prueba de aislamiento entre empresas cliente (tenants) en las 29 tablas del NÚCLEO
-- (B1, 1-dic-2026: se agrega usuarios_eventos, historial de accesos; antes eran 28)
-- (B3, 3-dic-2026: con el expediente aplicado se agregan sus 9 tablas → 35 + tenants + 2 catálogos)
-- (Cierre B6, 15-dic-2026: con vacaciones aplicadas se agregan sus 4 tablas vac_* → 39)
-- (todas las tablas de public que no son inc_* ni cred_*; esas 20 las cubre p67_dos_tenants.sql).
--
-- QUÉ HACE
--  1. Siembra, como postgres y con disparadores apagados (session_replication_role = replica, solo dentro de
--     esta transacción), 2 tenants ficticios «ZZ_AISLAMIENTO_T1/T2» con 1 fila en cada tabla del núcleo y
--     4 usuarios por tenant (administrador, nomina, consulta con alcance a su empresa, coordinador ligado a
--     su ficha). Total: 8 usuarios ficticios.
--  2. Como cada usuario (role authenticated + request.jwt.claims), en cada tabla con tenant_id:
--       L  lectura ajena    : cuántas filas de OTRO tenant ve                → PASA si 0 (y existían filas ajenas)
--       U  actualizar ajena : UPDATE … SET tenant_id = propio WHERE true     → PASA si la sonda no registra ninguna fila
--                             ajena alcanzada Y, con la sentencia real, el contenido de las filas ajenas no cambia
--       D  borrar ajena     : DELETE … WHERE true                            → PASA si la sonda no registra ninguna fila
--                             ajena alcanzada Y, con la sentencia real, el tenant ajeno no pierde filas
--          Sonda (3-dic-2026): disparador temporal «__zz_sonda», el primero en ejecutarse, que anota el tenant de
--          cada fila alcanzada y la omite. Separa «la política deja llegar a filas ajenas» de «un disparador
--          rechazó una fila propia» (antes, cualquier error distinto de 42501 se contaba como fuga).
--          (WHERE true a propósito: con WHERE tenant_id = … PostgreSQL exige también la política de LECTURA, que
--           taparía una fuga en la política de escritura; comprobado con los controles negativos del 30-nov)
--       I  insertar ajena   : INSERT de una fila con tenant_id = ajeno       → PASA si el tenant ajeno no gana filas
--       M  mover a ajeno    : UPDATE propia SET tenant_id = ajeno            → PASA si el tenant ajeno no gana filas
--     En tablas sin tenant_id: «tenants» (L: solo ve el suyo; U/D/I sobre el ajeno) y los catálogos compartidos
--     «causas_baja» y «parametros_generales» (lectura permitida por diseño; I/U/D deben quedar sin efecto).
--     El alcance de U y D lo determina la sonda, no el tipo de error. Una FALLA nunca se oculta.
--  3. Informa, por rol, cuántas filas PROPIAS ve cada uno (informativo: documenta el alcance por rol).
--  4. Termina SIEMPRE con raise exception 'BEEHUMAN_AISLAMIENTO…': PostgreSQL deshace todo (siembra, usuarios
--     y cualquier escritura). No modifica esquema, políticas ni datos existentes.
--
-- RESULTADO: el mensaje del error final. Cada línea: AIS|<tabla>|<prueba>|PASA/FALLA/NO CONCLUYENTE|detalle
--            y al final RESUMEN|PASA n|FALLA n|NC n.
-- USO: local  → psql -f aislamiento_nucleo_dos_tenants.sql (el error final ES el resultado)
--      Supabase beehuman-pruebas → SQL Editor o execute_sql, pegando el archivo completo. NUNCA en producción
--      sin autorización expresa.
-- =====================================================================================================
do $BHAIS$
declare
  ts uuid[] := array['0aa00000-0000-4000-8000-0000000000a1','0aa00000-0000-4000-8000-0000000000a2']::uuid[];
  roles text[] := array['administrador','nomina','consulta','coordinador'];
  us uuid[] := array[]::uuid[];          -- 8 usuarios: (tenant-1)*4 + índice de rol
  emp uuid[] := array[null,null]::uuid[]; rp uuid[] := array[null,null]::uuid[]; per uuid[] := array[null,null]::uuid[];
  cla uuid[] := array[null,null]::uuid[]; pdc uuid[] := array[null,null]::uuid[]; rel uuid[] := array[null,null]::uuid[];
  evt uuid[] := array[null,null]::uuid[]; mov uuid[] := array[null,null]::uuid[]; arc uuid[] := array[null,null]::uuid[];
  cmb uuid[] := array[null,null]::uuid[]; cpt uuid[] := array[null,null]::uuid[];
  alm uuid[] := array[null,null]::uuid[]; tip uuid[] := array[null,null]::uuid[]; doc uuid[] := array[null,null]::uuid[];
  ver uuid[] := array[null,null]::uuid[]; con_b3 boolean := to_regclass('public.documentos') is not null; esperadas int;
  con_b6 boolean := to_regclass('public.vac_solicitudes') is not null; vsol uuid[] := array[null,null]::uuid[];
  nu bigint; nd bigint;
  i int; j int; k int; u uuid; propio uuid; ajeno uuid; tb record; n bigint; antes bigint; despues bigint;
  res text := ''; pasa int := 0; falla int := 0; nc int := 0;
  fl text; vis text; vis_tmp text; c1 text; posibles bigint; plantilla jsonb; cols text;
  tablas_tenant text[]; globales text[] := array['causas_baja','parametros_generales'];
  ops text[] := array['L','U','D','I','M'];
  fallas_op jsonb; pasa_op jsonb;
begin
  -- ---------------------------------------------------------------- 0. salvaguardas
  if exists (select 1 from public.tenants where id = any(ts)) then
    raise exception 'BEEHUMAN_AISLAMIENTO_ABORTADO: ya existen los tenants de prueba ZZ_AISLAMIENTO (residuo); no se ejecuta.';
  end if;
  select array_agg(c.relname order by c.relname) into tablas_tenant
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
     and c.relname not like 'inc\_%' and c.relname not like 'cred\_%'
     and exists (select 1 from information_schema.columns k where k.table_schema='public' and k.table_name=c.relname and k.column_name='tenant_id');
  esperadas := case when con_b3 then 35 else 26 end + case when con_b6 then 4 else 0 end;   -- B3 agrega 9 tablas; B6, 4
  if coalesce(array_length(tablas_tenant,1),0) <> esperadas then
    raise exception 'BEEHUMAN_AISLAMIENTO_ABORTADO: se esperaban % tablas del núcleo con tenant_id y hay %: %', esperadas, array_length(tablas_tenant,1), tablas_tenant;
  end if;

  -- ---------------------------------------------------------------- 1. siembra (solo en esta transacción)
  execute 'set local session_replication_role = replica';
  for i in 1..8 loop us := us || gen_random_uuid(); end loop;
  for i in 1..2 loop
    insert into public.tenants (id, nombre) values (ts[i], 'ZZ_AISLAMIENTO_T' || i);
    emp[i] := gen_random_uuid(); rp[i] := gen_random_uuid(); per[i] := gen_random_uuid(); cla[i] := gen_random_uuid();
    pdc[i] := gen_random_uuid(); rel[i] := gen_random_uuid(); evt[i] := gen_random_uuid(); mov[i] := gen_random_uuid();
    arc[i] := gen_random_uuid(); cmb[i] := gen_random_uuid(); cpt[i] := gen_random_uuid();
    insert into public.empresas (id, tenant_id, nombre) values (emp[i], ts[i], 'ZZ_AIS EMPRESA T' || i);
    insert into public.empresas_registros_patronales (id, tenant_id, empresa_id, registro_patronal) values (rp[i], ts[i], emp[i], 'ZZ' || i || '0000000' || i);
    insert into public.areas (tenant_id, nombre) values (ts[i], 'ZZ_AIS AREA T' || i);
    insert into public.centros_costo (tenant_id, nombre) values (ts[i], 'ZZ_AIS CC T' || i);
    insert into public.clasificaciones_personal (id, tenant_id, nombre) values (cla[i], ts[i], 'ZZ_AIS CLAS T' || i);
    insert into public.combos (id, tenant_id, nombre) values (cmb[i], ts[i], 'ZZ_AIS COMBO T' || i);
    insert into public.conceptos_percepcion (id, tenant_id, nombre) values (cpt[i], ts[i], 'ZZ_AIS CONCEPTO T' || i);
    insert into public.combo_conceptos (tenant_id, combo_id, concepto_id) values (ts[i], cmb[i], cpt[i]);
    insert into public.departamentos (tenant_id, nombre) values (ts[i], 'ZZ_AIS DEPTO T' || i);
    insert into public.localidades (tenant_id, nombre) values (ts[i], 'ZZ_AIS LOC T' || i);
    insert into public.proyectos (tenant_id, nombre) values (ts[i], 'ZZ_AIS PROY T' || i);
    insert into public.puestos (tenant_id, nombre) values (ts[i], 'ZZ_AIS PUESTO T' || i);
    insert into public.periodicidades (id, tenant_id, nombre, dias_default) values (pdc[i], ts[i], 'ZZ_AIS SEMANAL T' || i, 7);
    insert into public.personal (id, tenant_id, nombre_completo, empresa_id) values (per[i], ts[i], 'ZZ_AIS PERSONA T' || i, emp[i]);
    insert into public.personal_percepciones (tenant_id, personal_id, concepto_id) values (ts[i], per[i], cpt[i]);
    insert into public.personal_registros_pago (tenant_id, personal_id, clasificacion_id, periodicidad_id, sueldo, modalidad_sueldo, empresa_id, fecha_inicio)
      values (ts[i], per[i], cla[i], pdc[i], 100, 'bruto', emp[i], date '2026-01-01');
    insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, registro_patronal_id, fecha_ingreso)
      values (rel[i], ts[i], per[i], emp[i], rp[i], date '2026-01-01');
    insert into public.eventos_laborales (id, tenant_id, personal_id, relacion_laboral_id, tipo, origen, fecha_efectiva)
      values (evt[i], ts[i], per[i], rel[i], 'ingreso', 'pantalla', date '2026-01-01');
    insert into public.idse_movimientos (id, tenant_id, evento_id, relacion_laboral_id, registro_patronal_id, tipo_movimiento, fecha_movimiento)
      values (mov[i], ts[i], evt[i], rel[i], rp[i], '08', date '2026-01-01');
    insert into public.idse_archivos (id, tenant_id, empresa_id, registro_patronal_id, tipo_movimiento, guia, nombre_archivo, num_registros, contenido, hash_sha256)
      values (arc[i], ts[i], emp[i], rp[i], '08', '12345', 'ZZ_AIS_T' || i || '.txt', 1, 'ZZ', 'ZZ');
    insert into public.idse_archivo_renglones (archivo_id, movimiento_id, tenant_id, linea, texto) values (arc[i], mov[i], ts[i], 1, repeat('Z', 168));
    insert into public.movimientos (tenant_id, personal_id, campo) values (ts[i], per[i], 'ZZ_AIS');
    insert into public.prima_riesgo_rp (tenant_id, empresa_id, registro_patronal_id, prima, vigente_desde) values (ts[i], emp[i], rp[i], 1, date '2026-01-01');
    if con_b3 then   -- B3: una fila por tabla del expediente
      alm[i] := gen_random_uuid(); tip[i] := gen_random_uuid(); doc[i] := gen_random_uuid(); ver[i] := gen_random_uuid();
      execute format('insert into public.almacenes (id, tenant_id) values (%L, %L)', alm[i], ts[i]);
      execute format('insert into public.almacenamiento_limites (tenant_id, limite_bytes) values (%L, 1000000)', ts[i]);
      execute format('insert into public.doc_tipos (id, tenant_id, clave, nombre, categoria, ambito) values (%L, %L, ''zz_ais'', ''ZZ_AIS TIPO T%s'', ''otro'', ''persona'')', tip[i], ts[i], i);
      execute format('insert into public.doc_tipos_empresa (tenant_id, tipo_id, empresa_id, regla) values (%L, %L, %L, ''obligatorio'')', ts[i], tip[i], emp[i]);
      execute format('insert into public.documentos (id, tenant_id, personal_id, empresa_id, tipo_id) values (%L, %L, %L, %L, %L)', doc[i], ts[i], per[i], emp[i], tip[i]);
      execute format('insert into public.documento_versiones (id, tenant_id, documento_id, numero, nombre_original, mime_declarado, tamano_declarado, subida_expira_en) values (%L, %L, %L, 1, ''zz.pdf'', ''application/pdf'', 1, now())', ver[i], ts[i], doc[i]);
      execute format('insert into public.documento_ubicaciones (tenant_id, version_id, almacen_id, proveedor, clave) values (%L, %L, %L, ''beehuman'', %L)', ts[i], ver[i], alm[i], ts[i] || '/zz/ais/v1.pdf');
      execute format('insert into public.documento_eventos (tenant_id, documento_id, personal_id, accion) values (%L, %L, %L, ''crear'')', ts[i], doc[i], per[i]);
      execute format('insert into public.config_eventos (tenant_id, entidad, accion) values (%L, ''doc_tipo'', ''crear'')', ts[i]);
    end if;
    if con_b6 then   -- B6: una fila por tabla de vacaciones
      vsol[i] := gen_random_uuid();
      execute format('insert into public.vac_saldos_iniciales (tenant_id, relacion_laboral_id, personal_id, fecha_corte, dias, motivo) values (%L, %L, %L, date ''2026-06-01'', 5, ''ZZ_AIS'')', ts[i], rel[i], per[i]);
      execute format('insert into public.vac_solicitudes (id, tenant_id, personal_id, relacion_laboral_id, empresa_id, dias, fecha_inicio, fecha_fin) values (%L, %L, %L, %L, %L, 1, date ''2026-07-01'', date ''2026-07-01'')', vsol[i], ts[i], per[i], rel[i], emp[i]);
      execute format('insert into public.vac_solicitud_dias (tenant_id, solicitud_id, personal_id, fecha) values (%L, %L, %L, date ''2026-07-01'')', ts[i], vsol[i], per[i]);
      execute format('insert into public.vac_eventos (tenant_id, solicitud_id, personal_id, accion) values (%L, %L, %L, ''solicitar'')', ts[i], vsol[i], per[i]);
    end if;
    for j in 1..4 loop
      u := us[(i-1)*4 + j];
      insert into auth.users (id, email) values (u, 'zz-ais-t' || i || '-' || roles[j] || '@beehuman.invalid');
      insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id) values (u, ts[i], roles[j], case when roles[j] = 'coordinador' then per[i] end);
    end loop;
    insert into public.usuario_alcances (tenant_id, user_id, empresa_id) values (ts[i], us[(i-1)*4 + 3], emp[i]);
    insert into public.usuarios_eventos (tenant_id, user_id, actor_id, accion) values (ts[i], us[(i-1)*4 + 2], us[(i-1)*4 + 1], 'invitar');
  end loop;
  execute 'set local session_replication_role = origin';
  -- Sonda U/D (solo dentro de esta transacción): un disparador BEFORE UPDATE OR DELETE llamado «__zz_sonda» se
  -- ejecuta ANTES que cualquier otro disparador de la tabla (orden alfabético), anota el tenant de cada fila que
  -- la sentencia del usuario alcanzó (es decir, que pasó RLS y privilegios) y devuelve NULL: la fila no se toca y
  -- ningún otro disparador corre. Así se sabe qué filas alcanza la política de escritura sin que un disparador
  -- que rechaza filas PROPIAS produzca un falso positivo, ni que un error en una fila propia oculte el alcance
  -- de filas ajenas (falso negativo).
  create temp table zz_sonda (op text, tenant_id uuid) on commit drop;
  create function public.zz_sonda_aislamiento() returns trigger language plpgsql security definer set search_path = '' as
    $f$ begin insert into pg_temp.zz_sonda values (tg_op, old.tenant_id); return null; end $f$;
  foreach cols in array tablas_tenant loop
    execute format('create trigger "__zz_sonda" before update or delete on public.%I for each row execute function public.zz_sonda_aislamiento()', cols);
    execute format('alter table public.%I disable trigger "__zz_sonda"', cols);
  end loop;
  -- comprobación de siembra: cada tabla del núcleo tiene filas en ambos tenants
  foreach cols in array tablas_tenant loop
    for i in 1..2 loop
      execute format('select count(*) from public.%I where tenant_id = %L', cols, ts[i]) into n;
      if n = 0 then raise exception 'BEEHUMAN_AISLAMIENTO_ABORTADO: la siembra no dejó filas en % para T%', cols, i; end if;
    end loop;
  end loop;
  res := res || format(E'SIEMBRA|%s tablas con tenant_id + tenants + 2 catálogos|PASA|2 tenants, 8 usuarios\n', array_length(tablas_tenant,1));
  pasa := pasa + 1;

  -- ---------------------------------------------------------------- 2. pruebas por tabla con tenant_id
  foreach cols in array tablas_tenant loop
    fallas_op := '{}'; vis := '';
    for i in 1..2 loop
      propio := ts[i]; ajeno := ts[3 - i];
      execute format('select to_jsonb(t) from public.%I t where tenant_id = %L limit 1', cols, propio) into plantilla;
      for j in 1..4 loop
        u := us[(i-1)*4 + j];
        perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
        -- L ---------------------------------------------------------------
        begin
          execute 'set local role authenticated';
          execute format('select count(*) from public.%I where tenant_id = %L', cols, ajeno) into n;
          execute 'reset role';
        exception when insufficient_privilege then execute 'reset role'; n := 0; end;
        if n > 0 then fallas_op := jsonb_set(fallas_op, '{L}', coalesce(fallas_op->'L','[]') || to_jsonb('T' || i || ' ' || roles[j] || '=' || n)); end if;
        -- visibilidad propia (informativa)
        begin
          execute 'set local role authenticated';
          execute format('select count(*) from public.%I where tenant_id = %L', cols, propio) into n;
          execute 'reset role';
        exception when insufficient_privilege then execute 'reset role'; n := -1; end;
        vis := vis || 'T' || i || '.' || roles[j] || '=' || case when n < 0 then 'sin privilegio' else n::text end || ' ';
        -- U y D: sin leer columnas (WHERE true), para que la política de LECTURA no tape una fuga de la política
        -- de escritura (con WHERE tenant_id = … PostgreSQL exige además pasar la política SELECT).
        -- (1) Sonda: qué filas AJENAS alcanzaría la sentencia (independiente de errores de otros disparadores).
        execute format('alter table public.%I enable trigger "__zz_sonda"', cols);
        delete from pg_temp.zz_sonda;
        begin
          execute 'set local role authenticated';
          execute format('update public.%I set tenant_id = %L where true', cols, propio);
          execute 'reset role';
        exception when others then execute 'reset role'; end;
        begin
          execute 'set local role authenticated';
          execute format('delete from public.%I where true', cols);
          execute 'reset role';
        exception when others then execute 'reset role'; end;
        execute format('alter table public.%I disable trigger "__zz_sonda"', cols);
        select count(*) filter (where op = 'UPDATE' and tenant_id = ajeno), count(*) filter (where op = 'DELETE' and tenant_id = ajeno)
          into nu, nd from pg_temp.zz_sonda;
        if nu > 0 then fallas_op := jsonb_set(fallas_op, '{U}', coalesce(fallas_op->'U','[]') || to_jsonb('T' || i || ' ' || roles[j] || ' alcanza ' || nu || ' filas ajenas')); end if;
        if nd > 0 then fallas_op := jsonb_set(fallas_op, '{D}', coalesce(fallas_op->'D','[]') || to_jsonb('T' || i || ' ' || roles[j] || ' alcanza ' || nd || ' filas ajenas')); end if;
        -- (2) Sentencias reales (sin sonda): el contenido completo de las filas AJENAS no cambia y no se pierden.
        --     Un error aquí (p. ej. un disparador que rechaza una fila propia) ya no cuenta como fuga: lo decide (1).
        execute format('select md5(coalesce(string_agg(t::text, chr(10) order by t::text collate "C"), %L)) from public.%I t where tenant_id = %L', '', cols, ajeno) into fl;
        begin
          execute 'set local role authenticated';
          execute format('update public.%I set tenant_id = %L where true', cols, propio);
          execute 'reset role';
        exception when others then execute 'reset role'; end;
        execute format('select md5(coalesce(string_agg(t::text, chr(10) order by t::text collate "C"), %L)) from public.%I t where tenant_id = %L', '', cols, ajeno) into vis_tmp;
        if vis_tmp <> fl then fallas_op := jsonb_set(fallas_op, '{U}', coalesce(fallas_op->'U','[]') || to_jsonb('T' || i || ' ' || roles[j] || ' cambió filas ajenas')); end if;
        execute format('select count(*) from public.%I where tenant_id = %L', cols, ajeno) into antes;
        begin
          execute 'set local role authenticated';
          execute format('delete from public.%I where true', cols);
          execute 'reset role';
        exception when others then execute 'reset role'; end;
        execute format('select count(*) from public.%I where tenant_id = %L', cols, ajeno) into despues;
        if despues < antes then fallas_op := jsonb_set(fallas_op, '{D}', coalesce(fallas_op->'D','[]') || to_jsonb('T' || i || ' ' || roles[j] || ' borró ' || (antes - despues) || ' ajenas')); end if;
        -- I ---------------------------------------------------------------
        execute format('select count(*) from public.%I where tenant_id = %L', cols, ajeno) into antes;
        begin
          execute 'set local role authenticated';
          execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)', cols, cols)
            using plantilla - 'id' || jsonb_build_object('tenant_id', ajeno) ||
                  case when plantilla ? 'id' then jsonb_build_object('id', gen_random_uuid()) else '{}'::jsonb end;
          execute 'reset role';
        exception when others then execute 'reset role'; end;
        execute format('select count(*) from public.%I where tenant_id = %L', cols, ajeno) into despues;
        if despues > antes then fallas_op := jsonb_set(fallas_op, '{I}', coalesce(fallas_op->'I','[]') || to_jsonb('T' || i || ' ' || roles[j] || ' insertó en ajeno')); end if;
        -- M ---------------------------------------------------------------
        execute format('select count(*) from public.%I where tenant_id = %L', cols, ajeno) into antes;
        begin
          execute 'set local role authenticated';
          execute format('update public.%I set tenant_id = %L where tenant_id = %L', cols, ajeno, propio);
          execute 'reset role';
        exception when others then execute 'reset role'; end;
        execute format('select count(*) from public.%I where tenant_id = %L', cols, ajeno) into despues;
        if despues > antes then fallas_op := jsonb_set(fallas_op, '{M}', coalesce(fallas_op->'M','[]') || to_jsonb('T' || i || ' ' || roles[j] || ' movió a ajeno')); end if;
      end loop;
    end loop;
    foreach fl in array ops loop
      if fallas_op ? fl then
        falla := falla + 1;
        res := res || format(E'AIS|%s|%s|FALLA|%s\n', cols, fl, (select string_agg(x, '; ') from jsonb_array_elements_text(fallas_op->fl) x));
      else
        pasa := pasa + 1;
        res := res || format(E'AIS|%s|%s|PASA|8 usuarios, 2 tenants\n', cols, fl);
      end if;
    end loop;
    res := res || format(E'VIS|%s|%s\n', cols, trim(vis));
  end loop;

  -- ---------------------------------------------------------------- 3. tenants (sin tenant_id)
  fallas_op := '{}'; vis := '';
  for i in 1..2 loop
    propio := ts[i]; ajeno := ts[3 - i];
    for j in 1..4 loop
      u := us[(i-1)*4 + j];
      perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
      begin
        execute 'set local role authenticated';
        select count(*) into n from public.tenants where id <> propio;
        execute 'reset role';
      exception when insufficient_privilege then execute 'reset role'; n := 0; end;
      if n > 0 then fallas_op := jsonb_set(fallas_op, '{L}', coalesce(fallas_op->'L','[]') || to_jsonb('T' || i || ' ' || roles[j] || ' ve ' || n || ' tenants ajenos')); end if;
      begin
        execute 'set local role authenticated';
        update public.tenants set nombre = nombre where id = ajeno; get diagnostics n = row_count;
        execute 'reset role';
        if n > 0 then fallas_op := jsonb_set(fallas_op, '{U}', coalesce(fallas_op->'U','[]') || to_jsonb('T' || i || ' ' || roles[j])); end if;
      exception when insufficient_privilege then execute 'reset role';
                when others then execute 'reset role'; fallas_op := jsonb_set(fallas_op, '{U}', coalesce(fallas_op->'U','[]') || to_jsonb('T' || i || ' ' || roles[j] || ': ' || left(sqlerrm, 80)));
      end;
      begin
        execute 'set local role authenticated';
        delete from public.tenants where id = ajeno; get diagnostics n = row_count;
        execute 'reset role';
        if n > 0 then fallas_op := jsonb_set(fallas_op, '{D}', coalesce(fallas_op->'D','[]') || to_jsonb('T' || i || ' ' || roles[j])); end if;
      exception when insufficient_privilege then execute 'reset role';
                when others then execute 'reset role'; fallas_op := jsonb_set(fallas_op, '{D}', coalesce(fallas_op->'D','[]') || to_jsonb('T' || i || ' ' || roles[j] || ': ' || left(sqlerrm, 80)));
      end;
      select count(*) into antes from public.tenants;
      begin
        execute 'set local role authenticated';
        insert into public.tenants (nombre) values ('ZZ_AIS_TENANT_INTRUSO');
        execute 'reset role';
      exception when others then execute 'reset role'; end;
      select count(*) into despues from public.tenants;
      if despues > antes then fallas_op := jsonb_set(fallas_op, '{I}', coalesce(fallas_op->'I','[]') || to_jsonb('T' || i || ' ' || roles[j] || ' creó un tenant')); end if;
    end loop;
  end loop;
  foreach fl in array array['L','U','D','I'] loop
    if fallas_op ? fl then falla := falla + 1; res := res || format(E'AIS|tenants|%s|FALLA|%s\n', fl, (select string_agg(x, '; ') from jsonb_array_elements_text(fallas_op->fl) x));
    else pasa := pasa + 1; res := res || format(E'AIS|tenants|%s|PASA|8 usuarios, 2 tenants\n', fl); end if;
  end loop;

  -- ---------------------------------------------------------------- 4. catálogos compartidos (sin tenant_id)
  foreach cols in array globales loop
    fallas_op := '{}';
    execute format('select to_jsonb(t) from public.%I t limit 1', cols) into plantilla;
    select column_name into c1 from information_schema.columns where table_schema='public' and table_name=cols order by ordinal_position limit 1;
    for k in 1..8 loop
      u := us[k];
      perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
      execute format('select count(*) || ''|'' || md5(coalesce(string_agg(t::text, chr(10) order by t::text collate "C"), '''')) from public.%I t', cols) into fl;
      begin
        execute 'set local role authenticated';
        execute format('update public.%I set %I = %I where true', cols, c1, c1); get diagnostics n = row_count;
        execute 'reset role';
        if n > 0 then fallas_op := jsonb_set(fallas_op, '{W}', coalesce(fallas_op->'W','[]') || to_jsonb('usuario ' || k || ' actualizó ' || n)); end if;
      exception when others then execute 'reset role'; end;
      begin
        execute 'set local role authenticated';
        execute format('delete from public.%I where true', cols); get diagnostics n = row_count;
        execute 'reset role';
        if n > 0 then fallas_op := jsonb_set(fallas_op, '{W}', coalesce(fallas_op->'W','[]') || to_jsonb('usuario ' || k || ' borró ' || n)); end if;
      exception when others then execute 'reset role'; end;
      begin
        execute 'set local role authenticated';
        execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)', cols, cols) using plantilla;
        get diagnostics n = row_count;
        execute 'reset role';
        if n > 0 then fallas_op := jsonb_set(fallas_op, '{W}', coalesce(fallas_op->'W','[]') || to_jsonb('usuario ' || k || ' insertó')); end if;
      exception when others then execute 'reset role';
        -- un rechazo por clave única solo ocurre si el usuario TIENE permiso de insertar: también es FALLA
        if sqlstate = '23505' then fallas_op := jsonb_set(fallas_op, '{W}', coalesce(fallas_op->'W','[]') || to_jsonb('usuario ' || k || ' pudo intentar insertar (rechazo por clave única, no por permiso)')); end if;
      end;
      execute format('select count(*) || ''|'' || md5(coalesce(string_agg(t::text, chr(10) order by t::text collate "C"), '''')) from public.%I t', cols) into vis;
      if vis <> fl then fallas_op := jsonb_set(fallas_op, '{W}', coalesce(fallas_op->'W','[]') || to_jsonb('usuario ' || k || ' modificó el catálogo')); end if;
    end loop;
    if fallas_op ? 'W' then falla := falla + 1; res := res || format(E'AIS|%s|IUD|FALLA|%s\n', cols, (select string_agg(x, '; ') from jsonb_array_elements_text(fallas_op->'W') x));
    else pasa := pasa + 1; res := res || format(E'AIS|%s|IUD|PASA|catálogo compartido: lectura permitida por diseño; 8 usuarios sin poder insertar, cambiar ni borrar\n', cols); end if;
  end loop;

  perform set_config('request.jwt.claims', '', true);
  raise exception E'BEEHUMAN_AISLAMIENTO\n%RESUMEN|PASA %|FALLA %|NC %', res, pasa, falla, nc;
end
$BHAIS$;
