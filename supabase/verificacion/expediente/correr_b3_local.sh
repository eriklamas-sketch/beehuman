#!/bin/bash
# Corre el paquete B3 completo en una base local nueva y deja evidencia con los md5 de los archivos usados.
set -u
R=/home/claude/wt_b3/supabase
H=/home/claude/herramientas_prueba_bh/env
P="psql -X -q -h /tmp -p 55432 -U postgres"
MIG=$R/pendiente/20261203000000_b3_expediente_storage.sql
REV=$R/reversion/20261203000000_reversion_b3_expediente_storage.sql
PRU=$R/verificacion/expediente/pruebas_b3_expediente.sql
SHIM=$R/verificacion/expediente/shim_storage_local.sql
AIS=$R/verificacion/aislamiento/aislamiento_nucleo_dos_tenants.sql
B1=$R/verificacion/usuarios/pruebas_b1_usuarios.sql
B2=$R/verificacion/movimientos/pruebas_b2_fecha_efectiva.sql

echo "== Archivos usados (md5)"
md5sum $MIG $REV $PRU $SHIM $AIS $B1 $B2 | sed "s#$R/##"
echo "== Orden de migraciones en la rama"
ls $R/pendiente | grep -E '2026120[123]'

esquema(){ $P -d $1 -At -c "select md5(string_agg(x, E'\n' order by x)) from (
  select 'T '||table_schema||'.'||table_name x from information_schema.tables where table_schema in ('public','storage')
  union all select 'F '||p.oid::regprocedure::text||' '||md5(pg_get_functiondef(p.oid)) from pg_proc p where pronamespace='public'::regnamespace and prokind='f'
  union all select 'P '||schemaname||'.'||tablename||'.'||policyname from pg_policies
  union all select 'G '||table_name||' '||grantee||' '||privilege_type from information_schema.role_table_grants where table_schema='public'
  union all select 'R '||tgrelid::regclass||' '||tgname from pg_trigger where not tgisinternal and tgrelid::regclass::text not like 'storage.%') z"; }
resumen(){ $P -d $1 -f $2 2>&1 | grep -E 'RESUMEN|ABORT|^psql.*ERROR' | grep -v BEEHUMAN_ | sed 's/^/   /'; $P -d $1 -f $2 2>&1 | grep -E 'RESUMEN' | head -0; }

echo "== Base nueva con B1 y B2 (sin B3)"
(cd $H && REPO_SB=$R DB=b3e ./montar.sh 20261202999999 >/dev/null 2>&1)
$P -d b3e -v ON_ERROR_STOP=1 -f $SHIM
ANTES=$(esquema b3e); echo "   huella del esquema antes de B3: $ANTES"
echo "   aislamiento del núcleo con la sonda nueva, SIN B3 (26 tablas): $($P -d b3e -f $AIS 2>&1 | grep -oE 'RESUMEN\|.*')"

echo "== 1. Aplicar B3"
$P -d b3e -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -v NOTICE; echo "   código: ${PIPESTATUS[0]}"
CON=$(esquema b3e); echo "   huella con B3: $CON"

echo "== 2. Aplicar B3 otra vez (debe detenerse sin cambios)"
$P -d b3e -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -E 'DETENIDO' | sed 's/^.*ERROR: */   /'
echo "   huella sin cambios: $([ "$(esquema b3e)" = "$CON" ] && echo SÍ || echo NO)"

echo "== 3. Suites con B3 aplicada"
for f in $PRU $B1 $B2 $AIS; do echo "   $(basename $f): $($P -d b3e -f $f 2>&1 | grep -oE 'RESUMEN\|.*|BEEHUMAN_[A-Z0-9_]*ABORTADO.*')"; done
echo "   B3 detalle:"; $P -d b3e -f $PRU 2>&1 | grep -E '^B3\|' | sed 's/^/     /'

echo "== 4. Reversión con falla inyectada (una vista que depende de documentos impide el DROP)"
$P -d b3e -c "create view public.zz_vista_bloqueo as select id from public.documentos" >/dev/null
$P -d b3e -f $REV 2>&1 | grep -E 'ERROR' | head -1 | sed 's/^.*ERROR: */   error: /'
$P -d b3e -c "drop view public.zz_vista_bloqueo" >/dev/null
echo "   tablas B3 siguen: $($P -d b3e -Atc "select count(*) from information_schema.tables where table_schema='public' and table_name in ('documentos','doc_tipos','documento_versiones')")/3 · respaldo creado: $($P -d b3e -Atc "select count(*) from information_schema.tables where table_schema='respaldo' and table_name like 'b3_%'") · huella (sin la vista) igual a «con B3»: $([ "$(esquema b3e)" = "$CON" ] && echo SÍ || echo NO)"

falla(){ # $1 descripción, $2 SQL que provoca la condición, $3 SQL que la deshace
  $P -d b3e -c "$2" >/dev/null 2>&1
  local e=$($P -d b3e -f $REV 2>&1 | grep -E 'ERROR' | head -1 | sed 's/^.*ERROR: *//')
  $P -d b3e -c "$3" >/dev/null 2>&1
  echo "   $1 → ${e:-NO SE DETUVO} · sin cambios: $([ "$(esquema b3e)" = "$CON" ] && [ "$($P -d b3e -Atc "select count(*) from information_schema.tables where table_schema='respaldo' and table_name like 'b3_%'")" = 0 ] && echo SÍ || echo NO)"; }
echo "== 4b. Reversión: condiciones que deben detenerla sin dejar cambios"
falla "bucket inexistente" "set storage.allow_delete_query='true'; delete from storage.buckets where id='expedientes'" "insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('expedientes','expedientes',false,10485760,array['application/pdf','image/jpeg','image/png'])"
falla "bucket público" "update storage.buckets set public=true where id='expedientes'" "update storage.buckets set public=false where id='expedientes'"
falla "límite de tamaño cambiado" "update storage.buckets set file_size_limit=52428800 where id='expedientes'" "update storage.buckets set file_size_limit=10485760 where id='expedientes'"
falla "tipos permitidos cambiados" "update storage.buckets set allowed_mime_types=array['application/pdf','image/jpeg','image/png','image/heic'] where id='expedientes'" "update storage.buckets set allowed_mime_types=array['application/pdf','image/jpeg','image/png'] where id='expedientes'"
falla "política de storage que menciona el bucket" "create policy zz_pol on storage.objects for select to authenticated using (bucket_id = 'expedientes')" "drop policy zz_pol on storage.objects"
falla "esquema respaldo con USAGE para anon" "grant usage on schema respaldo to anon" "revoke usage on schema respaldo from anon"
falla "esquema respaldo con CREATE para public" "grant create on schema respaldo to public" "revoke create on schema respaldo from public"

echo "== 5. Reversión normal, con datos en las 9 tablas (cliente local ficticio: plantilla, regla, contrato confirmado y descargado) y archivos en el bucket"
$P -d b3e -c "insert into public.tenants (id, nombre) values ('0bb3ffff-0000-4000-8000-000000000001', 'ZZ_LOCAL_REVERSION')" >/dev/null
$P -d b3e -Atc "select 'tipos cargados: '||public.doc__plantilla_inicial('0bb3ffff-0000-4000-8000-000000000001')||' · almacén: '||(public.doc__almacen('0bb3ffff-0000-4000-8000-000000000001') is not null)" | sed 's/^/   /'
$P -d b3e -v ON_ERROR_STOP=1 -f /home/claude/herramientas_prueba_bh/semilla_b3_reversion.sql 2>&1 | grep -E ERROR
echo "   filas sembradas por tabla: $($P -d b3e -Atc "select string_agg(t||'='||n, ' ' order by t) from (values ('almacenes',(select count(*) from almacenes)),('almacenamiento_limites',(select count(*) from almacenamiento_limites)),('doc_tipos',(select count(*) from doc_tipos)),('doc_tipos_empresa',(select count(*) from doc_tipos_empresa)),('documentos',(select count(*) from documentos)),('documento_versiones',(select count(*) from documento_versiones)),('documento_ubicaciones',(select count(*) from documento_ubicaciones)),('documento_eventos',(select count(*) from documento_eventos)),('config_eventos',(select count(*) from config_eventos))) z(t,n)")"
CON_DATOS=$(esquema b3e)
$P -d b3e -c "insert into storage.objects (bucket_id, name, metadata) values ('expedientes', gen_random_uuid() || '/zz/archivo.pdf', '{\"size\": 10}')" >/dev/null
$P -d b3e -c "create table respaldo.zz_otra_tabla (x int); grant select on respaldo.zz_otra_tabla to authenticated" >/dev/null
$P -d b3e -v ON_ERROR_STOP=1 -f $REV 2>&1 | grep -E 'NOTICE|ERROR' | grep -v 'already exists' | sed 's/^.*\(NOTICE\|ERROR\): */   /'
echo "   otra tabla de respaldo conserva su permiso (no se tocó): $($P -d b3e -Atc "select has_table_privilege('authenticated','respaldo.zz_otra_tabla','select')")"
echo "   permisos en respaldo.b3_* para public/anon/authenticated/service_role: $($P -d b3e -Atc "select count(*) from information_schema.role_table_grants where table_schema='respaldo' and table_name like 'b3%' and grantee in ('PUBLIC','anon','authenticated','service_role')")"
echo "   registro por tabla (respaldo.b3_reversion):"; $P -d b3e -Atc "select '     '||tabla||' filas='||filas||' md5='||huella_md5 from respaldo.b3_reversion order by tabla"
echo "   la copia conserva el contenido (contrato con su versión confirmada y SHA-256): $($P -d b3e -Atc "select count(*) from respaldo.b3_documentos d join respaldo.b3_documento_versiones v on v.id = d.version_vigente_id where v.sha256 = encode(sha256('zz'::bytea), 'hex')")"
$P -d b3e -c "drop table respaldo.zz_otra_tabla" >/dev/null
DESP=$(esquema b3e); echo "   huella después de revertir: $DESP · igual a la de antes de B3: $([ "$DESP" = "$ANTES" ] && echo SÍ || echo NO)"
echo "   bucket conservado: $($P -d b3e -Atc "select id||' público='||public||' archivos='||(select count(*) from storage.objects where bucket_id='expedientes') from storage.buckets where id='expedientes'")"

echo "== 6. Reaplicar B3 sobre el bucket conservado (debe reutilizarlo) y volver a correr la suite"
$P -d b3e -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -v NOTICE; echo "   código: ${PIPESTATUS[0]} · huella igual a «con B3»: $([ "$(esquema b3e)" = "$CON" ] && echo SÍ || echo NO)"
echo "   conciliación ve el archivo previo como huérfano: $($P -d b3e -Atc "select count(*) from public.doc_conciliacion(null) where tipo='huerfano'")"
$P -d b3e -c "set storage.allow_delete_query = 'true'; delete from storage.objects where bucket_id='expedientes'" >/dev/null
echo "   $(basename $PRU): $($P -d b3e -f $PRU 2>&1 | grep -oE 'RESUMEN\|.*')"

echo '== 7. Control negativo de la verificación del respaldo (mismo bloque «verifica_respaldo» extraído del archivo de reversión)'
BLOQUE=$(sed -n '/^do \$verifica_respaldo\$/,/^end \$verifica_respaldo\$;/p' $REV)
for caso in "fila alterada|update respaldo.b3_doc_tipos set nombre = nombre || ' X' where clave = 'curp'" \
            "fila faltante|delete from respaldo.b3_doc_tipos where clave = 'curp'" \
            "fila de más|insert into respaldo.b3_doc_tipos select * from respaldo.b3_doc_tipos where clave = 'ine'"; do
  nombre=${caso%%|*}; sql=${caso#*|}
  out=$($P -d b3e 2>&1 <<SQL
begin;
drop table respaldo.b3_almacenes, respaldo.b3_almacenamiento_limites, respaldo.b3_doc_tipos, respaldo.b3_doc_tipos_empresa, respaldo.b3_documentos, respaldo.b3_documento_versiones, respaldo.b3_documento_ubicaciones, respaldo.b3_documento_eventos, respaldo.b3_config_eventos, respaldo.b3_reversion;
create table respaldo.b3_almacenes as select * from public.almacenes;
create table respaldo.b3_almacenamiento_limites as select * from public.almacenamiento_limites;
create table respaldo.b3_doc_tipos as select * from public.doc_tipos;
create table respaldo.b3_doc_tipos_empresa as select * from public.doc_tipos_empresa;
create table respaldo.b3_documentos as select * from public.documentos;
create table respaldo.b3_documento_versiones as select * from public.documento_versiones;
create table respaldo.b3_documento_ubicaciones as select * from public.documento_ubicaciones;
create table respaldo.b3_documento_eventos as select * from public.documento_eventos;
create table respaldo.b3_config_eventos as select * from public.config_eventos;
create table respaldo.b3_reversion (tabla text primary key, filas bigint not null, huella_md5 text not null, respaldado_en timestamptz not null default now());
$sql;
$BLOQUE
rollback;
SQL
)
  echo "   $nombre → $(echo "$out" | grep -oE 'DETENIDO: el respaldo de [a-z_]+ no es idéntico \(filas [0-9]+ / [0-9]+' || echo 'NO DETECTADO')"
done

echo "== 8. Controles de la sonda U/D del aislamiento (sobre la tabla «areas», dentro de una transacción que se deshace)"
control(){ # $1 nombre, $2 SQL inyectado
  local out=$($P -d b3e 2>&1 <<SQL
begin;
$2;
\i $AIS
rollback;
SQL
)
  echo "   $1 → $(echo "$out" | grep -oE 'RESUMEN\|.*') · areas: $(echo "$out" | grep -E '^AIS\|areas\|[UD]\|' | sed -E 's/^AIS\|areas\|([UD])\|([A-Z]+)\|(.*)$/\1=\2 \3/' | tr '\n' ' ')"; }
control "sin inyección" "select 1"
control "disparador que rechaza TODA actualización y borrado (también de filas propias): no debe dar falso positivo" "create function public.zz_rechazo() returns trigger language plpgsql as \$f\$ begin raise exception 'zz rechazo de fila propia'; end \$f\$; create trigger zz_rechazo before update or delete on public.areas for each row execute function public.zz_rechazo()"
control "política con fuga en UPDATE y DELETE de areas (más el privilegio DELETE, que la app hoy no tiene): debe dar FALLA en U y D" "create policy zz_fuga_u on public.areas for update to authenticated using (true) with check (true); grant delete on public.areas to authenticated; create policy zz_fuga_d on public.areas for delete to authenticated using (true)"
control "fuga + disparador que rechaza filas propias: la sonda debe seguir detectando la fuga" "create policy zz_fuga_u on public.areas for update to authenticated using (true) with check (true); grant delete on public.areas to authenticated; create policy zz_fuga_d on public.areas for delete to authenticated using (true); create function public.zz_rechazo() returns trigger language plpgsql as \$f\$ begin raise exception 'zz rechazo de fila propia'; end \$f\$; create trigger zz_rechazo before update or delete on public.areas for each row execute function public.zz_rechazo()"
