CREATE OR REPLACE FUNCTION public.inc_abrir_hoja(p_periodo uuid, p_complemento_de uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_coord uuid := public.current_personal_id(); pe record; raiz record;
begin
  if not public.tiene_rol('coordinador') or v_coord is null then raise exception 'BeeHuman: solo un coordinador abre su hoja.'; end if;
  select * into pe from public.inc_periodos where id = p_periodo and tenant_id = public.current_tenant_id();
  if pe.id is null then raise exception 'BeeHuman: periodo no encontrado.'; end if;
  if p_complemento_de is null then
    if pe.procesado_en is not null then raise exception 'BeeHuman: el periodo ya fue procesado; usa un complemento.'; end if;
    select id into v_id from public.inc_hojas where periodo_id = p_periodo and coordinador_id = v_coord and tipo = 'normal';
    if v_id is not null then return v_id; end if;
    -- D2: sin personal asignado en el periodo no hay hoja que abrir.
    if not public.inc_coordinador_tiene_personal(v_coord, p_periodo) then
      raise exception 'BeeHuman: no tienes personas asignadas en % durante este periodo; no hay hoja que abrir.',
        coalesce((select e.nombre from public.empresas e where e.id = pe.empresa_id), 'esta empresa');
    end if;
    v_id := gen_random_uuid();
    insert into public.inc_hojas (id, tenant_id, periodo_id, coordinador_id, tipo, hoja_raiz_id, creado_por)
    values (v_id, pe.tenant_id, p_periodo, v_coord, 'normal', v_id, auth.uid());
  else
    select * into raiz from public.inc_hojas where id = p_complemento_de and tipo = 'normal' and coordinador_id = v_coord and periodo_id = p_periodo;
    if raiz.id is null then raise exception 'BeeHuman: la hoja original no es tuya.'; end if;
    if raiz.estado not in ('enviada','procesada') then raise exception 'BeeHuman: la hoja original sigue abierta; corrígela directamente.'; end if;
    insert into public.inc_hojas (tenant_id, periodo_id, coordinador_id, tipo, hoja_raiz_id, posterior_procesamiento, creado_por)
    values (pe.tenant_id, p_periodo, v_coord, 'complemento', raiz.id, pe.procesado_en is not null, auth.uid())
    returning id into v_id;
  end if;
  return v_id;
end $function$

