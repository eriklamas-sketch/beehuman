#!/usr/bin/env bash
# Reconstruye en un PostgreSQL LOCAL y desechable el esquema de producción, solo con archivos del repositorio,
# en el orden en que se aplicaron en producción (orden_produccion.txt), y emite sus huellas (huellas.sql).
# Nunca se conecta a Supabase. No necesita datos.
#
# Uso:  DB=rec PGHOST=/tmp PGPORT=55432 PGUSER=postgres ./reconstruir.sh
# Criterio de PASA contra producción: las categorías funciones, politicas, disparadores, columnas, restricciones,
# indices, vistas y tablas_permisos_sin_maintain, y OBJETOS|inc_cred, iguales a las de huellas.sql en producción
# (ver README.md). «tablas_permisos» y «total» difieren solo por MAINTAIN de PostgreSQL 17.
set -euo pipefail
AQUI=$(cd "$(dirname "$0")" && pwd); SB=$(cd "$AQUI/../.." && pwd)
DB=${DB:-rec}; export PGHOST=${PGHOST:-/tmp} PGPORT=${PGPORT:-55432} PGUSER=${PGUSER:-postgres}
P="psql -X -q -v ON_ERROR_STOP=1"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
python3 "$AQUI/generar_sin_candado.py" "$SB" "$TMP" >/dev/null
ap() { out=$($P -d "$DB" -f "$1" 2>&1 | grep -v -E "NOTICE|^$" || true); [ -z "$out" ] || { echo "ERROR en $(basename "$1"):"; echo "$out" | head -8; exit 1; }; }
$P -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB" >/dev/null 2>&1
$P -d "$DB" -f "$SB/verificacion/shim_supabase_local.sql" >/dev/null 2>&1 || true   # roles y esquema auth mínimos de Supabase
ap "$TMP/base_v1_local.sql"
ap "$TMP/v2_0_local.sql"
$P -d "$DB" -c "create extension if not exists btree_gist with schema extensions" >/dev/null
# Privilegios por omisión AMPLIOS, como los de Supabase: las migraciones los revocan explícitamente.
$P -d "$DB" >/dev/null <<'SQL'
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
SQL
n=2
while IFS='|' read -r ver archivo rev; do
  ver=$(echo "$ver" | xargs); archivo=$(echo "$archivo" | xargs)
  [[ -z "$ver" || "$ver" == \#* || "$archivo" == migrations/* ]] && continue
  ap "$SB/$archivo"; n=$((n+1))
done < "$AQUI/orden_produccion.txt"
echo "RECONSTRUCCION|migraciones|$n"
$P -At -d "$DB" -f "$AQUI/huellas.sql" | grep -E '^(ESQUEMA|OBJETOS)'
