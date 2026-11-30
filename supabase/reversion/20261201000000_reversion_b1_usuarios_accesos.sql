-- Reversión de 20261201000000_b1_usuarios_accesos.
-- Restaura current_tenant_id, current_rol, current_personal_id, inc_nombre_usuario y la política
-- ver_tenant_propio con su texto original; elimina las funciones, el disparador y las columnas nuevas.
-- El historial de accesos NO se pierde: usuarios_eventos se mueve al esquema respaldo.
-- Se DETIENE si hay usuarios desactivados: al quitar la columna recuperarían el acceso.
begin;

do $guarda$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'usuarios_tenant' and column_name = 'activo') then
    raise exception 'DETENIDO: B1 no está aplicada. No se revirtió nada.';
  end if;
  if exists (select 1 from public.usuarios_tenant where not activo) then
    raise exception 'DETENIDO: hay usuarios desactivados. Al revertir recuperarían el acceso; elimínalos o reactívalos conscientemente antes.';
  end if;
end $guarda$;

drop trigger trg_inc_validar_responsables on public.inc_parametros;
drop function public.inc_validar_responsables();
drop function public.admin_usuarios_operar(uuid, text, jsonb);
drop function public.usuarios__guardar_alcances(uuid, uuid, text, jsonb);
drop function public.usuarios__validar(uuid, text, uuid, jsonb, text, uuid);
drop function public.usuarios_responsables();
drop function public.admin_usuarios_listar();
drop function public.usuarios__ficha(uuid);

drop policy usuarios_eventos_select on public.usuarios_eventos;
alter table public.usuarios_eventos set schema respaldo;
alter table respaldo.usuarios_eventos rename to usuarios_eventos_b1;
revoke all on respaldo.usuarios_eventos_b1 from anon, authenticated;

drop policy ver_tenant_propio on public.tenants;
CREATE POLICY ver_tenant_propio ON public.tenants AS PERMISSIVE FOR SELECT TO public USING ((id IN ( SELECT usuarios_tenant.tenant_id
   FROM usuarios_tenant
  WHERE (usuarios_tenant.user_id = auth.uid()))));

CREATE OR REPLACE FUNCTION public.current_tenant_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select tenant_id from public.usuarios_tenant where user_id = auth.uid();
$function$;
CREATE OR REPLACE FUNCTION public.current_rol()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select rol from public.usuarios_tenant where user_id = auth.uid(); $function$;
CREATE OR REPLACE FUNCTION public.current_personal_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select personal_id from public.usuarios_tenant where user_id = auth.uid(); $function$;
CREATE OR REPLACE FUNCTION public.inc_nombre_usuario()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select p.nombre_completo from public.usuarios_tenant u join public.personal p on p.id = u.personal_id
                   where u.user_id = auth.uid()),
                  (select email from auth.users where id = auth.uid()))
$function$;

drop index public.usuarios_tenant_personal_uq;
alter table public.usuarios_tenant
  drop constraint usuarios_tenant_coordinador_ficha,
  drop constraint usuarios_tenant_nombre_check,
  drop column actualizado_en,
  drop column nombre,
  drop column activo;
-- Privilegios previos de la app sobre usuarios_tenant (espejo de pruebas y producción); las
-- políticas siguen permitiendo solo leer el propio vínculo.
grant insert, update on public.usuarios_tenant to authenticated;

commit;
