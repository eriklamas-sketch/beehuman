#!/bin/bash
# Cierre B6 · Corre el paquete de base de datos de vacaciones en bases locales NUEVAS y deja evidencia (md5 de archivos).
#  1-2. Aplica B6 sobre B1–B4; intenta aplicarla otra vez (debe detenerse sin cambios).
#  3.   Suites SQL: B6, B4, B3, B2, B1 y aislamiento (con las 4 tablas vac_*).
#  4.   Huella del concentrado y firmas de TODOS los periodos de la semilla de pantallas (bhui): igual antes y después de B6.
#  5-6. Revierte; el esquema vuelve a ser idéntico al de antes de B6; reaplica y repite la suite.
# Nada sale a Supabase.
set -u
R=${REPO_SB:-/home/claude/wt_b6/supabase}
H=/home/claude/herramientas_prueba_bh/env
P="psql -X -q -h /tmp -p 55432 -U postgres"
MIG=$R/pendiente/20261215000000_b6_vacaciones.sql
REV=$R/reversion/20261215000000_reversion_b6_vacaciones.sql
PRU=$R/verificacion/vacaciones/pruebas_vacaciones.sql
B4M=$R/pendiente/20261212000000_b4_doc_pendientes.sql
B3M=$R/pendiente/20261203000000_b3_expediente_storage.sql
SHIM=$R/verificacion/expediente/shim_storage_local.sql
AIS=$R/verificacion/aislamiento/aislamiento_nucleo_dos_tenants.sql
B1=$R/verificacion/usuarios/pruebas_b1_usuarios.sql
B2=$R/verificacion/movimientos/pruebas_b2_fecha_efectiva.sql
B3=$R/verificacion/expediente/pruebas_b3_expediente.sql
B4=$R/verificacion/expediente/pruebas_b4_pendientes.sql
SEM=$R/verificacion/ola1/semilla_ui.sql
SHU=$R/verificacion/vacaciones/semilla_huella_b6.sql

echo "== Archivos usados (md5)"
md5sum $MIG $REV $PRU $AIS $B1 $B2 $B3 $B4 $B4M $B3M $SHIM $SEM $SHU | sed "s#$R/##"

esquema(){ $P -d $1 -At -c "select md5(string_agg(x, E'\n' order by x)) from (
  select 'T '||table_schema||'.'||table_name x from information_schema.tables where table_schema in ('public','storage','respaldo')
  union all select 'C '||table_name||'.'||column_name||' '||data_type||' '||coalesce(column_default,'') from information_schema.columns where table_schema='public'
  union all select 'K '||conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
  union all select 'F '||p.oid::regprocedure::text||' '||md5(pg_get_functiondef(p.oid))||' '||coalesce(array_to_string(p.proacl,','),'') from pg_proc p where pronamespace='public'::regnamespace and prokind='f'
  union all select 'P '||schemaname||'.'||tablename||'.'||policyname from pg_policies
  union all select 'G '||table_name||' '||grantee||' '||privilege_type from information_schema.role_table_grants where table_schema='public'
  union all select 'R '||tgrelid::regclass||' '||tgname from pg_trigger where not tgisinternal and tgrelid::regclass::text not like 'storage.%') z"; }
suite(){ echo "   $(basename $2): $($P -d $1 -f $2 2>&1 | grep -oE 'RESUMEN\|.*|BEEHUMAN_[A-Z0-9_]*ABORTADO.*' | head -1)"; }
base(){ (cd $H && REPO_SB=$R DB=$1 ./montar.sh 20261202999999 >/dev/null 2>&1)
        $P -d $1 -v ON_ERROR_STOP=1 -f $SHIM; $P -d $1 -v ON_ERROR_STOP=1 -f $B3M 2>&1 | grep -v NOTICE
        $P -d $1 -v ON_ERROR_STOP=1 -f $B4M 2>&1 | grep -v NOTICE; }

echo "== Base nueva b6e con B1, B2, B3 y B4 (sin B6)"
base b6e
ANTES=$(esquema b6e); echo "   huella del esquema antes de B6: $ANTES"

echo "== 1. Aplicar B6"
$P -d b6e -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -v NOTICE; echo "   código: ${PIPESTATUS[0]}"
CON=$(esquema b6e); echo "   huella con B6: $CON"
echo "   tablas nuevas: $($P -d b6e -Atc "select string_agg(relname, ', ' order by relname) from pg_class where relnamespace='public'::regnamespace and relkind='r' and relname like 'vac\_%'")"
echo "   funciones nuevas: $($P -d b6e -Atc "select count(*) from pg_proc where pronamespace='public'::regnamespace and proname like 'vac%'") (API de la app: $($P -d b6e -Atc "select count(*) from pg_proc p where pronamespace='public'::regnamespace and proname like 'vac%' and has_function_privilege('authenticated', p.oid, 'execute')"); internas: $($P -d b6e -Atc "select count(*) from pg_proc p where pronamespace='public'::regnamespace and proname like 'vac%' and not has_function_privilege('authenticated', p.oid, 'execute')"))"
echo "   inc_celdas: $($P -d b6e -Atc "select string_agg(column_name||' '||data_type||coalesce(' default '||column_default,''), ', ') from information_schema.columns where table_name='inc_celdas' and column_name in ('origen','vac_solicitud_id')")"
echo "   funciones de Incidencias que cambian (respaldo): $($P -d b6e -Atc "select string_agg(objeto, ', ') from respaldo.b6_vacaciones_20261215")"

echo "== 2. Aplicar B6 otra vez (debe detenerse sin cambios)"
$P -d b6e -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -E 'DETENIDO' | sed 's/^.*ERROR: */   /'
echo "   huella sin cambios: $([ "$(esquema b6e)" = "$CON" ] && echo SÍ || echo NO)"

echo "== 3. Suites con B6 aplicada"
for f in $PRU $B4 $B3 $B2 $B1 $AIS; do suite b6e $f; done
echo "   B6 detalle:"; $P -d b6e -f $PRU 2>&1 | grep -E '^B6\|' | sed 's/^/     /'

echo "== 4. Huella del concentrado y estado de firma de los periodos existentes (semilla de pantallas), antes y después de B6"
huellas(){ $P -d $1 -At <<'SQL'
begin;
do $$ declare r record; v text := ''; begin
  for r in select pe.id, pe.tenant_id, (select u.user_id from public.usuarios_tenant u where u.tenant_id = pe.tenant_id and u.rol in ('administrador','nomina') and u.activo limit 1) uid
             from public.inc_periodos pe order by pe.inicio, pe.id loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.uid, 'role', 'authenticated')::text, true);
    v := v || r.id || ' ' || md5(coalesce(public.inc_concentrado_huella(r.id)::text, 'null')) || ' ' || md5(coalesce(public.inc_firma_periodo_estado(r.id)::text, 'null')) || E'\n';
  end loop;
  raise notice 'HUELLAS%', md5(v) || ' (' || (select count(*) from public.inc_periodos) || ' periodos)';
end $$;
rollback;
SQL
}
# Igual que la base de pantallas (bhui): esquema hasta Ola 1, semilla ficticia y luego todo pendiente/ hasta B4.
(cd $H && REPO_SB=$R DB=b6h ./montar.sh 20261028000000 >/dev/null 2>&1)
$P -d b6h -v ON_ERROR_STOP=1 -f $SEM >/dev/null
for f in $R/pendiente/*.sql; do b=$(basename $f); [[ "${b:0:14}" > "20261028000000" && "${b:0:14}" < "20261215000000" ]] || continue
  [ "${b:0:14}" = "20261203000000" ] && $P -d b6h -v ON_ERROR_STOP=1 -f $SHIM >/dev/null
  $P -d b6h -v ON_ERROR_STOP=1 -f $f 2>&1 | grep -v -E "NOTICE|^$" | head -3; done
$P -d b6h -v ON_ERROR_STOP=1 -f $R/verificacion/vacaciones/semilla_huella_b6.sql 2>&1 | grep -v -E "NOTICE|^$" | head -3
echo "   semilla: $($P -d b6h -Atc "select count(*) from inc_periodos") periodos, $($P -d b6h -Atc "select count(*) from inc_hojas where estado in ('enviada','procesada')") hojas enviadas o procesadas, $($P -d b6h -Atc "select count(*) from inc_celdas") celdas"
H1=$(huellas b6h 2>&1 | grep -oE 'HUELLAS.*'); echo "   antes de B6:   $H1"
$P -d b6h -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -v NOTICE
H2=$(huellas b6h 2>&1 | grep -oE 'HUELLAS.*'); echo "   después de B6: $H2 · iguales: $([ "$H1" = "$H2" ] && echo SÍ || echo NO)"

echo "== 5. Revertir B6"
$P -d b6e -v ON_ERROR_STOP=1 -f $REV 2>&1 | grep -v NOTICE; echo "   código: ${PIPESTATUS[0]}"
DESP=$(esquema b6e); echo "   huella después de revertir: $DESP · igual a la de antes de B6: $([ "$DESP" = "$ANTES" ] && echo SÍ || echo NO)"
suite b6e $B4
echo "   revertir otra vez (debe detenerse): $($P -d b6e -v ON_ERROR_STOP=1 -f $REV 2>&1 | grep -oE 'DETENIDO.*' | head -1)"

echo "== 6. Reaplicar B6 y volver a correr la suite"
$P -d b6e -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -v NOTICE; echo "   código: ${PIPESTATUS[0]} · huella igual a «con B6»: $([ "$(esquema b6e)" = "$CON" ] && echo SÍ || echo NO)"
suite b6e $PRU
suite b6e $AIS

echo "== 7. Regla D14: base con privilegios por omisión AMPLIOS (como producción, diagnóstico del 14-dic)"
base b6p
$P -d b6p -c "alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role, public;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;" >/dev/null
$P -d b6p -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -v NOTICE; echo "   aplicar B6: código ${PIPESTATUS[0]} (la verificación interna no encontró permisos de más)"
suite b6p $PRU
suite b6p $AIS
echo "   control negativo: la misma migración sin los «revoke» de funciones →"
sed "s/execute format('revoke all on function %s from public, anon, authenticated, service_role', f);/null;/" $MIG > /tmp/b6_sin_revoke.sql
base b6q
$P -d b6q -c "alter default privileges in schema public grant all on functions to anon, authenticated, public;" >/dev/null
echo "     $($P -d b6q -v ON_ERROR_STOP=1 -f /tmp/b6_sin_revoke.sql 2>&1 | grep -oE 'DETENIDO: permisos distintos.{0,90}' | head -1)…"
echo "     tablas vac_* después del intento: $($P -d b6q -Atc "select count(*) from pg_class where relname like 'vac\_%'") (no se aplicó nada)"
