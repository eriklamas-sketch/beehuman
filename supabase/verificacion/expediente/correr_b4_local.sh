#!/bin/bash
# B4 · Corre el paquete de base de datos de B4 en una base local NUEVA (b4e) y deja evidencia con los md5 de los archivos.
# Aplica B4, intenta aplicarla otra vez, corre todas las suites SQL (B1, B2, B3, aislamiento, B4), revierte, comprueba que
# el esquema vuelve a quedar idéntico a antes de B4, reaplica y vuelve a correr la suite. Nada sale a Supabase.
set -u
R=${REPO_SB:-/home/claude/wt_b4/supabase}
H=/home/claude/herramientas_prueba_bh/env
P="psql -X -q -h /tmp -p 55432 -U postgres"
MIG=$R/pendiente/20261212000000_b4_doc_pendientes.sql
REV=$R/reversion/20261212000000_reversion_b4_doc_pendientes.sql
PRU=$R/verificacion/expediente/pruebas_b4_pendientes.sql
B3M=$R/pendiente/20261203000000_b3_expediente_storage.sql
B3=$R/verificacion/expediente/pruebas_b3_expediente.sql
SHIM=$R/verificacion/expediente/shim_storage_local.sql
AIS=$R/verificacion/aislamiento/aislamiento_nucleo_dos_tenants.sql
B1=$R/verificacion/usuarios/pruebas_b1_usuarios.sql
B2=$R/verificacion/movimientos/pruebas_b2_fecha_efectiva.sql

echo "== Archivos usados (md5)"
md5sum $MIG $REV $PRU $B3M $B3 $SHIM $AIS $B1 $B2 | sed "s#$R/##"

esquema(){ $P -d b4e -At -c "select md5(string_agg(x, E'\n' order by x)) from (
  select 'T '||table_schema||'.'||table_name x from information_schema.tables where table_schema in ('public','storage','respaldo')
  union all select 'F '||p.oid::regprocedure::text||' '||md5(pg_get_functiondef(p.oid))||' '||coalesce(array_to_string(p.proacl,','),'') from pg_proc p where pronamespace='public'::regnamespace and prokind='f'
  union all select 'P '||schemaname||'.'||tablename||'.'||policyname from pg_policies
  union all select 'G '||table_name||' '||grantee||' '||privilege_type from information_schema.role_table_grants where table_schema='public'
  union all select 'R '||tgrelid::regclass||' '||tgname from pg_trigger where not tgisinternal and tgrelid::regclass::text not like 'storage.%') z"; }
suite(){ echo "   $(basename $1): $($P -d b4e -f $1 2>&1 | grep -oE 'RESUMEN\|.*|BEEHUMAN_[A-Z0-9_]*ABORTADO.*' | head -1)"; }

echo "== Base nueva con B1, B2 y B3 (sin B4)"
(cd $H && REPO_SB=$R DB=b4e ./montar.sh 20261202999999 >/dev/null 2>&1)
$P -d b4e -v ON_ERROR_STOP=1 -f $SHIM
$P -d b4e -v ON_ERROR_STOP=1 -f $B3M 2>&1 | grep -v NOTICE
ANTES=$(esquema); echo "   huella del esquema antes de B4: $ANTES"

echo "== 1. Aplicar B4"
$P -d b4e -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -v NOTICE; echo "   código: ${PIPESTATUS[0]}"
CON=$(esquema); echo "   huella con B4: $CON"
echo "   objetos nuevos (diferencia contra antes de B4):"
$P -d b4e -Atc "select '     función '||p.oid::regprocedure||' · security definer='||p.prosecdef||' · stable='||(p.provolatile='s')||' · search_path='||array_to_string(p.proconfig,',')||' · permisos='||array_to_string(p.proacl,',') from pg_proc p where p.proname='doc_pendientes'"
echo "   tablas nuevas: $($P -d b4e -Atc "select count(*) from information_schema.tables where table_schema='public' and table_name ilike '%pendiente%'") (B4 no crea tablas)"

echo "== 2. Aplicar B4 otra vez (debe detenerse sin cambios)"
$P -d b4e -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -E 'DETENIDO' | sed 's/^.*ERROR: */   /'
echo "   huella sin cambios: $([ "$(esquema)" = "$CON" ] && echo SÍ || echo NO)"

echo "== 3. Suites con B4 aplicada"
for f in $PRU $B3 $B1 $B2 $AIS; do suite $f; done
echo "   B4 detalle:"; $P -d b4e -f $PRU 2>&1 | grep -E '^B4\|' | sed 's/^/     /'

echo "== 4. Permisos de ejecución (los roles de usuario se prueban en A10 de la suite y en la prueba de pantalla)"
for r in anon service_role authenticated; do echo "   $r puede ejecutar: $($P -d b4e -Atc "select has_function_privilege('$r','public.doc_pendientes(uuid)','execute')")"; done
echo "   un usuario sin perfil en BeeHuman: $($P -d b4e -At 2>&1 <<'SQL' | grep -oE 'sin permiso[^.]*' | head -1
begin; select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000ff","role":"authenticated"}',true) \g /dev/null
set local role authenticated; select public.doc_pendientes(null); rollback;
SQL
)"

echo "== 5. Revertir B4"
$P -d b4e -v ON_ERROR_STOP=1 -f $REV 2>&1 | grep -v NOTICE; echo "   código: ${PIPESTATUS[0]}"
DESP=$(esquema); echo "   huella después de revertir: $DESP · igual a la de antes de B4: $([ "$DESP" = "$ANTES" ] && echo SÍ || echo NO)"
suite $B3
echo "   revertir otra vez (debe detenerse): $($P -d b4e -v ON_ERROR_STOP=1 -f $REV 2>&1 | grep -oE 'DETENIDO.*' | head -1)"

echo "== 6. Reaplicar B4 y volver a correr la suite"
$P -d b4e -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -v NOTICE; echo "   código: ${PIPESTATUS[0]} · huella igual a «con B4»: $([ "$(esquema)" = "$CON" ] && echo SÍ || echo NO)"
suite $PRU
