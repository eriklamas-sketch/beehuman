#!/bin/bash
# BeeHuman · B3 · Corre las pruebas LOCALES de la Edge Function «archivos» y sus controles negativos.
# Solo base local (socket /tmp:55432, base b3api). Nunca apunta a Supabase.
set -u
R=/home/claude/wt_b3/supabase
H=/home/claude/herramientas_prueba_bh/env
E=$R/verificacion/expediente
P="psql -X -q -h /tmp -p 55432 -U postgres -d b3api"
MIG=$R/pendiente/20261203000000_b3_expediente_storage.sql

base(){ (cd $H && REPO_SB=$R DB=b3api ./montar.sh 20261202999999 >/dev/null 2>&1)
  $P -v ON_ERROR_STOP=1 -f $E/shim_storage_local.sql
  $P -v ON_ERROR_STOP=1 -f $MIG 2>&1 | grep -v NOTICE
  $P -v ON_ERROR_STOP=1 -f $E/semilla_archivos_local.sql >/dev/null; }

echo "== Archivos usados (md5)"
md5sum $R/functions/archivos/logica.ts $R/functions/archivos/index.ts $E/prueba_archivos_local.ts $E/semilla_archivos_local.sql $E/shim_storage_local.sql $MIG | sed "s#$R/##"

echo "== 1. Suite normal"
base; (cd $E && node prueba_archivos_local.ts)

echo "== 2. Control negativo: la base deja de filtrar por cliente al buscar documento y versión (debe FALLAR S2)"
base
$P -v ON_ERROR_STOP=1 >/dev/null <<SQL
$(sed -n '/^create function public.doc_archivo_operar/,/^end \$\$;/p' $MIG | sed 's/^create function/create or replace function/; s/ and tenant_id = a.tenant_id for update/ for update/g')
SQL
(cd $E && node prueba_archivos_local.ts | grep -E '^FALLA|RESUMEN')

echo "== 3. Control negativo: la base deja de validar el rol (doc__actor acepta cualquier rol activo o inactivo) (debe FALLAR S3)"
base
$P -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create or replace function public.doc__actor(p_actor uuid) returns table(tenant_id uuid, rol text, email text)
language plpgsql stable security definer set search_path to '' as $$
begin
  return query select u.tenant_id, u.rol, au.email::text
    from public.usuarios_tenant u join auth.users au on au.id = u.user_id
   where u.user_id = p_actor;
  if not found then raise exception 'BeeHuman: sin permiso para el expediente.' using errcode = '42501'; end if;
end $$;
SQL
(cd $E && node prueba_archivos_local.ts | grep -E '^FALLA|RESUMEN')
