-- =====================================================================
-- Reversión de B3 · Expediente con BeeHuman Storage (20261203000000)
--   1. Respalda las 9 tablas de B3 en respaldo.b3_* (copia exacta, mismas columnas) y registra en
--      respaldo.b3_reversion la fecha, filas y huella de cada tabla.
--   2. ANTES de quitar nada, verifica tabla por tabla que la copia es idéntica al original:
--      mismo número de filas, misma huella md5 del contenido y 0 filas de diferencia en ambos sentidos.
--   3. Permisos: solo las tablas respaldo.b3_* quedan sin acceso para public, anon, authenticated y
--      service_role (no se tocan las demás tablas de «respaldo»). Verifica que el esquema «respaldo» no da
--      USAGE ni CREATE a public, anon ni authenticated.
--   4. Quita funciones, disparadores y tablas de B3.
--   5. NO toca Storage: el bucket «expedientes» y sus archivos se CONSERVAN siempre. La verificación final
--      exige que el bucket exista, sea privado, conserve 10 MB y PDF/JPG/PNG, y que ninguna política lo
--      mencione. No se usa storage.allow_delete_query ni se borra nada de storage desde SQL.
--   6. Todo ocurre en UNA transacción: si cualquier paso o verificación falla, se revierte completo.
-- Se detiene sin cambiar nada si B3 no está aplicada o si ya existe un respaldo de una reversión anterior.
-- =====================================================================
begin;

do $guarda$
begin
  if to_regclass('public.documentos') is null then
    raise exception 'DETENIDO: B3 no está aplicada. No se revirtió nada.';
  end if;
  if to_regclass('respaldo.b3_documentos') is not null or to_regclass('respaldo.b3_reversion') is not null then
    raise exception 'DETENIDO: ya existe un respaldo respaldo.b3_* de una reversión anterior. Revísalo antes de continuar.';
  end if;
end $guarda$;

create schema if not exists respaldo;

-- 1. Copias exactas (mismas columnas, sin disparadores ni llaves) y registro de la reversión
create table respaldo.b3_almacenes              as select * from public.almacenes;
create table respaldo.b3_almacenamiento_limites as select * from public.almacenamiento_limites;
create table respaldo.b3_doc_tipos              as select * from public.doc_tipos;
create table respaldo.b3_doc_tipos_empresa      as select * from public.doc_tipos_empresa;
create table respaldo.b3_documentos             as select * from public.documentos;
create table respaldo.b3_documento_versiones    as select * from public.documento_versiones;
create table respaldo.b3_documento_ubicaciones  as select * from public.documento_ubicaciones;
create table respaldo.b3_documento_eventos      as select * from public.documento_eventos;
create table respaldo.b3_config_eventos         as select * from public.config_eventos;
create table respaldo.b3_reversion (
  tabla text primary key, filas bigint not null, huella_md5 text not null, respaldado_en timestamptz not null default now());

-- 2. Verificación por tabla: cantidad, huella del contenido y diferencias en ambos sentidos
do $verifica_respaldo$
declare t text; n_o bigint; n_c bigint; h_o text; h_c text; d1 bigint; d2 bigint;
begin
  foreach t in array array['almacenes', 'almacenamiento_limites', 'doc_tipos', 'doc_tipos_empresa', 'documentos',
                           'documento_versiones', 'documento_ubicaciones', 'documento_eventos', 'config_eventos'] loop
    execute format('select count(*), md5(coalesce(string_agg(x::text, chr(10) order by x::text collate "C"), %L)) from public.%I x', '', t)
      into n_o, h_o;
    execute format('select count(*), md5(coalesce(string_agg(x::text, chr(10) order by x::text collate "C"), %L)) from respaldo.%I x', '', 'b3_' || t)
      into n_c, h_c;
    execute format('select count(*) from (select * from public.%I except all select * from respaldo.%I) z', t, 'b3_' || t) into d1;
    execute format('select count(*) from (select * from respaldo.%I except all select * from public.%I) z', 'b3_' || t, t) into d2;
    if n_o <> n_c or h_o <> h_c or d1 <> 0 or d2 <> 0 then
      raise exception 'DETENIDO: el respaldo de % no es idéntico (filas % / %, huella % / %, diferencias % / %). Se revirtió todo.',
        t, n_o, n_c, h_o, h_c, d1, d2;
    end if;
    insert into respaldo.b3_reversion (tabla, filas, huella_md5) values (t, n_o, h_o);
  end loop;
  raise notice 'B3 reversión: respaldo verificado tabla por tabla (% filas en total).', (select sum(filas) from respaldo.b3_reversion);
end $verifica_respaldo$;

-- 3. Permisos: solo las tablas de este respaldo; el esquema no debe estar abierto
revoke all on respaldo.b3_almacenes, respaldo.b3_almacenamiento_limites, respaldo.b3_doc_tipos, respaldo.b3_doc_tipos_empresa,
              respaldo.b3_documentos, respaldo.b3_documento_versiones, respaldo.b3_documento_ubicaciones,
              respaldo.b3_documento_eventos, respaldo.b3_config_eventos, respaldo.b3_reversion
  from public, anon, authenticated, service_role;

do $verifica_permisos$
declare v text;
begin
  select string_agg(distinct case when a.grantee = 0 then 'public' else a.grantee::regrole::text end || ':' || a.privilege_type, ', ')
    into v
    from pg_namespace n, aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
   where n.nspname = 'respaldo'
     and (a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated')));
  if v is not null then
    raise exception 'DETENIDO: el esquema respaldo da permisos a % . Revísalo; se revirtió todo.', v;
  end if;
  select string_agg(table_name || ':' || grantee || ':' || privilege_type, ', ') into v
    from information_schema.role_table_grants
   where table_schema = 'respaldo' and table_name like 'b3\_%'
     and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role');
  if v is not null then
    raise exception 'DETENIDO: las tablas respaldo.b3_* conservan permisos (%). Se revirtió todo.', v;
  end if;
end $verifica_permisos$;

-- 4. Funciones y tablas (DROP TABLE no dispara las protecciones de borrado por fila)
drop function public.doc_archivo_operar(uuid, text, jsonb);
drop function public.doc_archivo_destino(uuid, uuid);
drop function public.doc_conciliacion(uuid);
drop function public.doc_uso_almacenamiento();
drop function public.doc__uso_bytes(uuid);
drop function public.doc_plantilla_cargar();
drop function public.doc_tipo_empresa_guardar(uuid, uuid, text);
drop function public.doc_tipo_guardar(uuid, jsonb);
drop function public.doc_anular(uuid, text);
drop function public.doc_actualizar(uuid, jsonb);
drop function public.doc_crear(uuid, uuid, uuid, date, date, text);
drop function public.doc_expediente(uuid);

alter table public.documentos drop constraint documentos_version_vigente_fkey;
drop table public.documento_eventos;
drop table public.documento_ubicaciones;
drop table public.documento_versiones;
drop table public.documentos;
drop table public.doc_tipos_empresa;
drop table public.doc_tipos;
drop table public.config_eventos;
drop table public.almacenamiento_limites;
drop table public.almacenes;

drop function public.doc__plantilla_inicial(uuid);
drop function public.doc__almacen(uuid);
drop function public.doc__validar_relacion(uuid, uuid);
drop function public.doc__actor(uuid);
drop function public.doc__estado(uuid);
drop function public.doc__regla(uuid, uuid);
drop function public.doc__config_evento(uuid, text, text, text, jsonb, jsonb, uuid);
drop function public.doc__evento(uuid, uuid, uuid, text, uuid, jsonb);
drop function public.doc__ext(text);
drop function public.doc__mimes();
drop function public.doc__validar_ubicacion();
drop function public.doc__validar_version();
drop function public.doc__validar_documento();
drop function public.doc__solo_insercion();
drop function public.doc__proteger();

-- 5. Verificación final dentro de la misma transacción: si algo no cuadra, se revierte todo.
do $verifica$
declare v_t text; v_f text; b record; v_n bigint; v_pol text;
begin
  select string_agg(table_name, ', ') into v_t from information_schema.tables
   where table_schema = 'public' and table_name in ('almacenes', 'almacenamiento_limites', 'doc_tipos', 'doc_tipos_empresa',
         'documentos', 'documento_versiones', 'documento_ubicaciones', 'documento_eventos', 'config_eventos');
  select string_agg(p.oid::regprocedure::text, ', ') into v_f from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname like 'doc\_%';
  if v_t is not null or v_f is not null then
    raise exception 'DETENIDO: la reversión dejaría objetos de B3 (tablas: %; funciones: %). Se revirtió todo.', v_t, v_f;
  end if;

  select public, file_size_limit, allowed_mime_types into b from storage.buckets where id = 'expedientes';
  if not found then
    raise exception 'DETENIDO: el bucket «expedientes» no existe; se esperaba conservarlo. Revísalo; se revirtió todo.';
  end if;
  if b.public is distinct from false
     or b.file_size_limit is distinct from 10485760
     or b.allowed_mime_types is null
     or not (b.allowed_mime_types @> array['application/pdf', 'image/jpeg', 'image/png']
             and b.allowed_mime_types <@ array['application/pdf', 'image/jpeg', 'image/png']) then
    raise exception 'DETENIDO: el bucket «expedientes» no conserva su configuración (público=%, límite=%, tipos=%). Se revirtió todo.',
      b.public, b.file_size_limit, b.allowed_mime_types;
  end if;
  select string_agg(policyname, ', ') into v_pol from pg_policies
   where schemaname = 'storage' and (coalesce(qual, '') like '%expedientes%' or coalesce(with_check, '') like '%expedientes%');
  if v_pol is not null then
    raise exception 'DETENIDO: hay políticas de storage que mencionan «expedientes» (%). Revísalas; se revirtió todo.', v_pol;
  end if;
  select count(*) into v_n from storage.objects where bucket_id = 'expedientes';
  raise notice 'B3 revertida. Bucket «expedientes» conservado (privado, 10 MB, PDF/JPG/PNG, sin políticas) con % archivo(s).', v_n;
end $verifica$;

commit;
