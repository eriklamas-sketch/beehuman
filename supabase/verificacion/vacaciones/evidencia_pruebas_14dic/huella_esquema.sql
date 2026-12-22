-- Huella del esquema por categoría. Excluye SOLO los objetos que crea o cambia Cierre B6, para que antes y después deban coincidir.
with l as (
  select 'T' c, table_schema||'.'||table_name x from information_schema.tables where table_schema in ('public','respaldo','storage','auth')
     and table_name not like 'vac\_%' and table_name <> 'b6_vacaciones_20261215'
  union all select 'C', table_schema||'.'||table_name||'.'||column_name||' '||data_type||' '||is_nullable||' '||coalesce(column_default,'') from information_schema.columns
   where table_schema='public' and table_name not like 'vac\_%' and not (table_name='inc_celdas' and column_name in ('origen','vac_solicitud_id'))
  union all select 'K', conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
     and conrelid::regclass::text not like 'vac\_%' and conname not in ('inc_celdas_origen_vac','inc_celdas_origen_vac_codigo','inc_celdas_vac_solicitud_id_fkey','inc_celdas_origen_check')
  union all select 'F', p.oid::regprocedure::text||' '||md5(pg_get_functiondef(p.oid))||' '||coalesce(p.proacl::text,'') from pg_proc p
   where p.pronamespace='public'::regnamespace and p.prokind='f' and p.proname not like 'vac%' and p.proname not in ('inc_abrir_hoja','inc_validar_captura')
  union all select 'FA', p.oid::regprocedure::text||' '||coalesce(p.proacl::text,'') from pg_proc p where p.oid in ('public.inc_abrir_hoja(uuid,uuid)'::regprocedure,'public.inc_validar_captura()'::regprocedure)
  union all select 'P', schemaname||'.'||tablename||'.'||policyname||' '||md5(coalesce(qual,'')||'|'||coalesce(with_check,'')||'|'||array_to_string(roles,',')||'|'||cmd) from pg_policies where tablename not like 'vac\_%'
  union all select 'G', table_schema||'.'||table_name||' '||grantee||' '||privilege_type from information_schema.role_table_grants where table_schema in ('public','respaldo') and table_name not like 'vac\_%' and table_name <> 'b6_vacaciones_20261215'
  union all select 'R', tgrelid::regclass||' '||tgname||' '||md5(pg_get_triggerdef(oid)) from pg_trigger where not tgisinternal and tgrelid::regclass::text not like 'vac\_%'
  union all select 'I', schemaname||'.'||indexname||' '||md5(indexdef) from pg_indexes where schemaname='public' and tablename not like 'vac\_%'
  union all select 'S', sequence_schema||'.'||sequence_name from information_schema.sequences where sequence_schema='public' and sequence_name not like 'vac\_%'
  union all select 'M', version||' '||name from supabase_migrations.schema_migrations where name <> 'cierre_b6_vacaciones'
)
select string_agg(c||'='||n||':'||h, ' ' order by c) from (select c, count(*) n, left(md5(string_agg(x, E'\n' order by x)),12) h from l group by c) z;
