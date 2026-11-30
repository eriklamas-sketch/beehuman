-- Huellas de BeeHuman: esquema (8 categorías) y datos (todas las tablas de public y respaldo). SOLO LECTURA.
-- Uso: psql -At -f huellas.sql   ·   en Supabase: pegar tal cual (los SET son de sesión y no escriben nada).
--
-- Fórmulas (documentadas el 30-nov-2026):
--  ESQUEMA|<categoría>|md5  md5 de las líneas de la categoría, ordenadas con intercalación "C" y unidas con \n.
--     total = md5 de la concatenación de las 8 categorías. En PostgreSQL 17 (Supabase) «tablas_permisos» incluye el
--     privilegio MAINTAIN (m) que PostgreSQL 16 no tiene: para comparar entre versiones usar «tablas_permisos_sin_maintain»
--     y las otras 7 categorías (el «total» difiere solo por eso).
--  DATOS|esquema.tabla|filas|md5  md5 de las filas (t::text) ordenadas con intercalación "C" y unidas con chr(10);
--     tabla vacía = md5('') = d41d8cd98f00b204e9800998ecf8427e.
--  DATOS|~total|md5  md5 de las líneas «DATOS|tabla|…» (sin esta), ordenadas con "C" y unidas con chr(10), SIN salto
--     final. Referencia de producción al 30-nov-2026: 6aeb0044bd2245955b45354d124e79cb (65 tablas).
--     (La referencia anterior d448fe49… de los informes de 29/30-nov usaba otra agregación no conservada; la
--      comparación tabla por tabla con el estado del 29-nov dio identidad completa.)
--  OBJETOS|inc_cred|n  número de objetos inc_/cred_ en public.
-- La sesión fija UTC, ISO y extra_float_digits=0: sin eso, fechas con hora y flotantes cambian la huella.
set timezone='UTC'; set datestyle='ISO, YMD'; set intervalstyle='postgres'; set extra_float_digits=0;
select string_agg(l, chr(10) order by o, l collate "C") from (
select 0 o, l from (with
fn as (select string_agg(x, E'\n' order by x collate "C") s from (
  select p.proname||'('||pg_get_function_identity_arguments(p.oid)||')|'||md5(pg_get_functiondef(p.oid))||'|'||p.prosecdef||'|'||coalesce(array_to_string(p.proacl,','),'') x
  from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f') t),
pol as (select string_agg(x, E'\n' order by x collate "C") s from (
  select tablename||'.'||policyname||'|'||cmd||'|'||permissive||'|'||array_to_string(roles,',')||'|'||coalesce(qual,'')||'|'||coalesce(with_check,'') x
  from pg_policies where schemaname='public') t),
trg as (select string_agg(x, E'\n' order by x collate "C") s from (
  select c.relname||'.'||t.tgname||'|'||pg_get_triggerdef(t.oid)||'|'||t.tgenabled::text x
  from pg_trigger t join pg_class c on c.oid=t.tgrelid
  where c.relnamespace='public'::regnamespace and not t.tgisinternal) t),
col as (select string_agg(x, E'\n' order by x collate "C") s from (
  select table_name||'.'||column_name||'|'||data_type||'|'||coalesce(column_default,'')||'|'||is_nullable x
  from information_schema.columns where table_schema='public') t),
con as (select string_agg(x, E'\n' order by x collate "C") s from (
  select conrelid::regclass::text||'.'||conname||'|'||pg_get_constraintdef(oid) x
  from pg_constraint where connamespace='public'::regnamespace) t),
idx as (select string_agg(x, E'\n' order by x collate "C") s from (
  select indexname||'|'||indexdef x from pg_indexes where schemaname='public') t),
tbl as (select string_agg(x, E'\n' order by x collate "C") s from (
  select c.relname||'|'||c.relkind::text||'|'||c.relrowsecurity||'|'||coalesce(array_to_string(c.relacl,','),'')||'|'||coalesce(array_to_string(c.reloptions,','),'') x
  from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','S')) t),
vw as (select string_agg(x, E'\n' order by x collate "C") s from (
  select c.relname||'|'||pg_get_viewdef(c.oid) x
  from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='v') t)
select 'ESQUEMA|'||k||'|'||coalesce(v,'(vacío)') from fn, pol, trg, col, con, idx, tbl, vw,
  lateral (values (1,'funciones',md5(fn.s)),(2,'politicas',md5(pol.s)),(3,'disparadores',md5(trg.s)),(4,'columnas',md5(col.s)),
                  (5,'restricciones',md5(con.s)),(6,'indices',md5(idx.s)),(7,'tablas_permisos',md5(tbl.s)),(8,'vistas',md5(vw.s)),
                  (9,'total',md5(fn.s||pol.s||trg.s||col.s||con.s||idx.s||tbl.s||vw.s))) z(o,k,v)
order by o) z0(l)
union all
select 1 o, l from (select x from (select 'DATOS|'||n.nspname||'.'||c.relname||'|'
  || (xpath('/row/f/text()', query_to_xml(format('select count(*) as f from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text || '|'
  || (xpath('/row/m/text()', query_to_xml(format(
       'select md5(coalesce(string_agg(t::text, chr(10) order by t::text collate "C"), %L)) as m from %I.%I t', '', n.nspname, c.relname), false, true, '')))[1]::text
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public','respaldo') and c.relkind = 'r') d(x)
order by x collate "C") z1(l)
union all
select 1 o, 'DATOS|~total|'||md5(string_agg(x, chr(10) order by x collate "C")) from (select 'DATOS|'||n.nspname||'.'||c.relname||'|'
  || (xpath('/row/f/text()', query_to_xml(format('select count(*) as f from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text || '|'
  || (xpath('/row/m/text()', query_to_xml(format(
       'select md5(coalesce(string_agg(t::text, chr(10) order by t::text collate "C"), %L)) as m from %I.%I t', '', n.nspname, c.relname), false, true, '')))[1]::text x
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public','respaldo') and c.relkind = 'r') dt
union all
select 2 o, l from (select 'OBJETOS|inc_cred|'||count(*) from pg_class
where relnamespace='public'::regnamespace and (relname like 'inc\_%' or relname like 'cred\_%')) z2(l)
union all
select 3 o, l from (select 'ESQUEMA|tablas_permisos_sin_maintain|'||md5(string_agg(x, E'\n' order by x collate "C")) from (
  select c.relname||'|'||c.relkind::text||'|'||c.relrowsecurity||'|'||regexp_replace(coalesce(array_to_string(c.relacl,','),''), '(=[^/]*?)m', '\1', 'g')||'|'||coalesce(array_to_string(c.reloptions,','),'') x
  from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','S')) t) z3(l)
) t;