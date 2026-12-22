with l as (
  select 'F '||p.oid::regprocedure::text||' '||md5(pg_get_functiondef(p.oid))||' '||coalesce(p.proacl::text,'') x from pg_proc p
   where p.pronamespace='public'::regnamespace and (p.proname like 'vac%' or p.proname in ('inc_abrir_hoja','inc_validar_captura'))
  union all select 'C '||table_name||'.'||column_name||' '||data_type||' '||is_nullable||' '||coalesce(column_default,'') from information_schema.columns
   where table_schema='public' and (table_name like 'vac\_%' or (table_name='inc_celdas' and column_name in ('origen','vac_solicitud_id')))
  union all select 'K '||conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
     and (conrelid::regclass::text like 'vac\_%' or conname in ('inc_celdas_origen_vac','inc_celdas_origen_vac_codigo','inc_celdas_vac_solicitud_id_fkey','inc_celdas_origen_check'))
  union all select 'P '||tablename||'.'||policyname||' '||md5(coalesce(qual,'')||'|'||coalesce(with_check,'')||'|'||array_to_string(roles,',')||'|'||cmd) from pg_policies where tablename like 'vac\_%'
  union all select 'G '||table_schema||'.'||table_name||' '||grantee||' '||privilege_type from information_schema.role_table_grants where table_name like 'vac\_%' or table_name='b6_vacaciones_20261215'
  union all select 'R '||tgrelid::regclass||' '||tgname||' '||md5(pg_get_triggerdef(oid)) from pg_trigger where not tgisinternal and tgrelid::regclass::text like 'vac\_%'
  union all select 'I '||indexname||' '||md5(indexdef) from pg_indexes where schemaname='public' and tablename like 'vac\_%'
  union all select 'S '||coalesce((select relacl::text from pg_class where oid='public.vac_eventos_id_seq'::regclass),'')
  union all select 'B '||objeto||' '||md5(original) from respaldo.b6_vacaciones_20261215
)
select count(*)||' elementos · '||md5(string_agg(x, E'\n' order by x)) from l;
