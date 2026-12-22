#!/bin/bash
# Cierre B6 · Requisito de integridad con relaciones de baja (aprobación del desarrollo, Erik 14-dic 19:08, §4 y §4.3).
# Todo en Postgres LOCAL; nada sale a Supabase.
#  A. B1–B4 + migración B6 CORREGIDA: suite de vacaciones (incluye C11) y verificación interna de permisos.
#  B. B1–B4 + migración B6 APROBADA ANTERIOR (commit 5dfc17d): CONTROL NEGATIVO, la suite debe fallar en las reglas 1, 2 y 3.
#  C. Sobre B: ajuste solo-pruebas (4 funciones). Debe pasar todo, dejar el esquema IDÉNTICO al de A (mismas funciones y
#     permisos) y no cambiar ningún dato.
#  D. El ajuste se detiene en una base sin B6.
set -u
R=${REPO_SB:-/home/claude/wt_b6/supabase}
H=/home/claude/herramientas_prueba_bh/env
P="psql -X -q -h /tmp -p 55432 -U postgres"
MIG=$R/pendiente/20261215000000_b6_vacaciones.sql
AJU=$R/ajustes_pruebas/20261215000000_b6_integridad_baja_solo_pruebas.sql
PRU=$R/verificacion/vacaciones/pruebas_vacaciones.sql
B4M=$R/pendiente/20261212000000_b4_doc_pendientes.sql
B3M=$R/pendiente/20261203000000_b3_expediente_storage.sql
SHIM=$R/verificacion/expediente/shim_storage_local.sql
ANT=/tmp/b6_migracion_aprobada_5dfc17d.sql
git -C $R/.. show 5dfc17d:supabase/pendiente/20261215000000_b6_vacaciones.sql > $ANT

echo "== Archivos (md5)"
md5sum $MIG $ANT $AJU $PRU | sed "s#$R/##"

esquema(){ $P -d $1 -At -c "select md5(string_agg(x, E'\n' order by x)) from (
  select 'T '||table_schema||'.'||table_name x from information_schema.tables where table_schema in ('public','storage','respaldo')
  union all select 'C '||table_name||'.'||column_name||' '||data_type||' '||coalesce(column_default,'') from information_schema.columns where table_schema='public'
  union all select 'K '||conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
  union all select 'F '||p.oid::regprocedure::text||' '||md5(pg_get_functiondef(p.oid))||' '||coalesce(array_to_string(p.proacl,','),'') from pg_proc p where pronamespace='public'::regnamespace and prokind='f'
  union all select 'P '||schemaname||'.'||tablename||'.'||policyname from pg_policies
  union all select 'G '||table_name||' '||grantee||' '||privilege_type from information_schema.role_table_grants where table_schema='public'
  union all select 'R '||tgrelid::regclass||' '||tgname from pg_trigger where not tgisinternal and tgrelid::regclass::text not like 'storage.%') z"; }
funciones(){ $P -d $1 -At -c "select string_agg(p.proname||' '||left(md5(pg_get_functiondef(p.oid)),12)||' '||coalesce(array_to_string(p.proacl,','),''), E'\n' order by p.proname)
  from pg_proc p where pronamespace='public'::regnamespace and proname in ('vac__saldo','vac_solicitar','vac_autorizar','vac_capturar_saldo_inicial','vac_cancelar')"; }
datos(){ $P -d $1 -At -c "select md5(string_agg(t||':'||h, ',' order by t)) from (select c.relname t,
  (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(x::text, %L order by x::text), %L)) h from %I.%I x', E'\n', '', n.nspname, c.relname), false, true, '')))[1]::text h
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r') z"; }
suite(){ $P -d $1 -f $PRU 2>&1 | grep -oE 'RESUMEN\|.*|BEEHUMAN_[A-Z0-9_]*ABORTADO.*' | head -1; }
detalle_c11(){ $P -d $1 -f $PRU 2>&1 | grep -E '^B6\|C11' | sed 's/^/     /'; }
fallas(){ $P -d $1 -f $PRU 2>&1 | grep -E '^B6\|.*\|FALLA\|' | cut -d'|' -f2 | sed 's/^/     FALLA: /'; }
base(){ (cd $H && REPO_SB=$R DB=$1 ./montar.sh 20261202999999 >/dev/null 2>&1)
        $P -d $1 -v ON_ERROR_STOP=1 -f $SHIM; $P -d $1 -v ON_ERROR_STOP=1 -f $B3M 2>&1 | grep -v NOTICE
        $P -d $1 -v ON_ERROR_STOP=1 -f $B4M 2>&1 | grep -v NOTICE; }

echo "== A. Base ib_a: B1–B4 + migración B6 corregida"
base ib_a
$P -d ib_a -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -v NOTICE; echo "   aplicación (incluye verificación interna de permisos): código ${PIPESTATUS[0]}"
echo "   funciones vac*: $($P -d ib_a -Atc "select count(*) from pg_proc where pronamespace='public'::regnamespace and proname like 'vac%'")"
echo "   suite: $(suite ib_a)"
echo "   detalle C11:"; detalle_c11 ib_a
fallas ib_a
EA=$(esquema ib_a); echo "   huella del esquema A: $EA"

echo "== B. Base ib_b: B1–B4 + migración B6 aprobada anterior (5dfc17d) → CONTROL NEGATIVO"
base ib_b
$P -d ib_b -v ON_ERROR_STOP=1 -f $ANT 2>&1 | grep -v NOTICE; echo "   aplicación: código ${PIPESTATUS[0]}"
echo "   suite (debe fallar en las reglas 1, 2 y 3): $(suite ib_b)"
fallas ib_b
echo "   funciones antes del ajuste:"; funciones ib_b | sed 's/^/     /'

echo "== C. Ajuste solo-pruebas sobre ib_b"
# datos ficticios para comprobar que el ajuste no los toca (incluye un saldo inicial en relación de baja, como AADG)
$P -d ib_b -v ON_ERROR_STOP=1 -q <<'SQL'
set session_replication_role = replica;
insert into public.tenants (id, nombre) values ('0cc60000-0000-4000-8000-0000000000a1', 'ZZ_AJUSTE');
insert into public.empresas (id, tenant_id, nombre) values ('0cc60000-0000-4000-8000-0000000000e1', '0cc60000-0000-4000-8000-0000000000a1', 'ZZ_AJUSTE EMPRESA');
insert into public.personal (id, tenant_id, nombre_completo, empresa_id, estatus) values ('0cc60000-0000-4000-8000-0000000000b1', '0cc60000-0000-4000-8000-0000000000a1', 'ZZ AJUSTE PERSONA', '0cc60000-0000-4000-8000-0000000000e1', 'Activo');
insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, estado, fecha_baja) values
 ('0cc60000-0000-4000-8000-0000000000c1', '0cc60000-0000-4000-8000-0000000000a1', '0cc60000-0000-4000-8000-0000000000b1', '0cc60000-0000-4000-8000-0000000000e1', '2015-01-05', 'baja', '2018-11-27');
insert into public.vac_saldos_iniciales (tenant_id, relacion_laboral_id, personal_id, fecha_corte, dias, motivo) values
 ('0cc60000-0000-4000-8000-0000000000a1', '0cc60000-0000-4000-8000-0000000000c1', '0cc60000-0000-4000-8000-0000000000b1', '2026-12-14', 3, 'ZZ dato inválido de prueba');
SQL
D0=$(datos ib_b)
$P -d ib_b -v ON_ERROR_STOP=1 -f $AJU 2>&1 | grep -v NOTICE; echo "   aplicación del ajuste (incluye verificación interna): código ${PIPESTATUS[0]}"
D1=$(datos ib_b)
echo "   datos sin cambios: $([ "$D0" = "$D1" ] && echo SÍ || echo NO) ($D0)"
echo "   funciones después del ajuste:"; funciones ib_b | sed 's/^/     /'
echo "   suite después del ajuste: $(suite ib_b)"
fallas ib_b
EB=$(esquema ib_b); echo "   esquema idéntico al de la migración corregida (A): $([ "$EB" = "$EA" ] && echo SÍ || echo NO)"
echo "   aplicar el ajuste otra vez (idempotente): $($P -d ib_b -v ON_ERROR_STOP=1 -f $AJU >/dev/null 2>&1; echo código $?) · esquema igual: $([ "$(esquema ib_b)" = "$EA" ] && echo SÍ || echo NO)"

echo "== D. El ajuste en una base sin B6 se detiene"
base ib_c
echo "   $($P -d ib_c -v ON_ERROR_STOP=1 -f $AJU 2>&1 | grep -oE 'DETENIDO[^.]*\.' | head -1)"
echo "   sin funciones vac*: $($P -d ib_c -Atc "select count(*) = 0 from pg_proc where proname like 'vac%'")"
