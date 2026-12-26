-- BeeHuman · Ejercicio · Catálogos: «Eliminar» solo para valores que nunca se usaron (decisión de Erik, 26-dic-2026).
-- Lo que tiene uso solo se desactiva (conserva historial). El uso se cuenta en todas las tablas que apuntan al catálogo.
-- Solo Administrador, solo su cliente. Tablas permitidas: areas, departamentos, puestos, localidades, centros_costo.
create or replace function public.catalogo_usos(p_tabla text)
returns table (id uuid, usos bigint)
language plpgsql stable security definer set search_path = public as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.tiene_rol('administrador', 'nomina') then return; end if;
  if p_tabla = 'areas' then return query select c.id, (select count(*) from personal x where x.area_id = c.id) + (select count(*) from inc_tarifas_area x where x.area_id = c.id) from areas c where c.tenant_id = v_t;
  elsif p_tabla = 'departamentos' then return query select c.id, (select count(*) from personal x where x.departamento_id = c.id) from departamentos c where c.tenant_id = v_t;
  elsif p_tabla = 'puestos' then return query select c.id, (select count(*) from personal x where x.puesto_id = c.id) from puestos c where c.tenant_id = v_t;
  elsif p_tabla = 'localidades' then return query select c.id, (select count(*) from personal x where x.localidad_id = c.id) + (select count(*) from estructura_nodos x where x.localidad_id = c.id) + (select count(*) from personal_asignaciones x where x.localidad_id = c.id) + (select count(*) from estructura_pendientes x where x.localidad_id = c.id) from localidades c where c.tenant_id = v_t;
  elsif p_tabla = 'centros_costo' then return query select c.id, (select count(*) from personal x where x.centro_costo_id = c.id) + (select count(*) from estructura_nodos x where x.centro_costo_id = c.id) + (select count(*) from inc_celdas x where x.centro_costo_id = c.id) from centros_costo c where c.tenant_id = v_t;
  else raise exception 'Catálogo no permitido: %', p_tabla using errcode = '22023';
  end if;
end $$;

create or replace function public.catalogo_eliminar(p_tabla text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_t uuid := public.current_tenant_id(); v_usos bigint; v_n int;
begin
  if v_t is null or not public.tiene_rol('administrador') then raise exception 'Solo el Administrador puede eliminar valores de catálogo.' using errcode = '42501'; end if;
  select u.usos into v_usos from public.catalogo_usos(p_tabla) u where u.id = p_id;
  if not found then raise exception 'El valor no existe en tu catálogo.' using errcode = 'P0002'; end if;
  if v_usos > 0 then raise exception 'Este valor está en uso (% registro(s)). Solo se puede desactivar.', v_usos using errcode = '23503'; end if;
  execute format('delete from public.%I where id = $1 and tenant_id = $2', p_tabla) using p_id, v_t;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'No se pudo eliminar.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.catalogo_usos(text) from public; grant execute on function public.catalogo_usos(text) to authenticated;
revoke all on function public.catalogo_eliminar(text, uuid) from public; grant execute on function public.catalogo_eliminar(text, uuid) to authenticated;
