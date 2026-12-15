CREATE OR REPLACE FUNCTION public.inc_validar_captura()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h record; pe record; c record; v_rel uuid;
begin
  if tg_op = 'DELETE' then
    if not public.inc_hoja_editable(old.hoja_id) then
      raise exception 'BeeHuman: la hoja ya fue enviada; corrige con devolución o complemento.';
    end if;
    return old;
  end if;
  select * into h from public.inc_hojas where id = new.hoja_id;
  if h.estado not in ('borrador','devuelta') then
    raise exception 'BeeHuman: la hoja ya fue enviada; corrige con devolución o complemento.';
  end if;
  select * into pe from public.inc_periodos where id = h.periodo_id;
  new.tenant_id := h.tenant_id; new.hoja_raiz_id := h.hoja_raiz_id;
  new.periodo_id := h.periodo_id; new.es_normal := (h.tipo = 'normal');
  if new.fecha < pe.inicio or new.fecha > pe.fin then
    raise exception 'BeeHuman: la fecha % está fuera del periodo.', new.fecha;
  end if;
  v_rel := public.inc_relacion_en(new.personal_id, pe.empresa_id, new.fecha);
  if v_rel is null then
    raise exception 'BeeHuman: la persona no tiene relación laboral vigente con la empresa del periodo el %.', new.fecha;
  end if;
  new.relacion_laboral_id := v_rel;
  if public.inc_coordinador_en(new.personal_id, new.fecha) is distinct from h.coordinador_id then
    raise exception 'BeeHuman: la persona no estaba asignada a este coordinador el %.', new.fecha;
  end if;
  if tg_table_name = 'inc_cantidades' then
    select * into c from public.inc_conceptos where id = new.concepto_id;
    if c.empresa_id is distinct from pe.empresa_id or not c.activo then
      raise exception 'BeeHuman: el concepto no está activo para esta empresa.';
    end if;
    if c.tipo = 'descuento' and length(trim(coalesce(new.motivo,''))) = 0 then
      raise exception 'BeeHuman: el descuento operativo requiere motivo.';
    end if;
    if new.tipo_linea = 'ajuste' and h.tipo <> 'complemento' then
      raise exception 'BeeHuman: los ajustes solo van en un complemento.';
    end if;
    if coalesce(new.conformidad_declarada, false) and (tg_op = 'INSERT' or not coalesce(old.conformidad_declarada, false)) then
      new.conformidad_por := auth.uid(); new.conformidad_en := now();
    end if;
  end if;
  return new;
end $function$

