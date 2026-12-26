-- BeeHuman · Ejercicio · Requisitos de timbrado como en NOI (decisión de Erik, 26-dic-2026).
-- Antes: no se podía guardar un esquema IMSS (ni vaciar RFC/CURP/NSS/CP) si faltaba un dato que exige la clasificación.
-- Ahora: se puede guardar por partes. Solo se rechaza un dato CAPTURADO con formato inválido. Lo que falte se ve como
-- pendiente (punto amarillo en la ficha y filtro «Falta un dato que exige su clasificación») y se exigirá al timbrar.
CREATE OR REPLACE FUNCTION public.validar_requisitos_clasificacion()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  c record;
  v_todo boolean;
  faltan text[] := '{}';
begin
  if new.clasificacion_id is null then return new; end if;
  select nombre, requiere_rfc, requiere_curp, requiere_nss, requiere_cp_fiscal into c
    from public.clasificaciones_personal
   where id = new.clasificacion_id and tenant_id = new.tenant_id;
  if not found then return new; end if; -- la FK compuesta se encarga de la integridad

  v_todo := (tg_op = 'INSERT') or (new.clasificacion_id is distinct from old.clasificacion_id);

  if c.requiere_rfc and (v_todo or new.rfc is distinct from old.rfc)
     and (nullif(new.rfc, '') is not null and not public.es_rfc_persona_valido(new.rfc)) then faltan := faltan || 'RFC'::text; end if;
  if c.requiere_curp and (v_todo or new.curp is distinct from old.curp)
     and (nullif(new.curp, '') is not null and not public.es_curp_valida(new.curp)) then faltan := faltan || 'CURP'::text; end if;
  if c.requiere_nss and (v_todo or new.nss is distinct from old.nss)
     and (nullif(new.nss, '') is not null and not public.es_nss_valido(new.nss)) then faltan := faltan || 'NSS'::text; end if;
  if c.requiere_cp_fiscal and (v_todo or new.cp_fiscal is distinct from old.cp_fiscal)
     and (nullif(new.cp_fiscal, '') is not null and not public.es_cp_valido(new.cp_fiscal)) then faltan := faltan || 'Código postal fiscal'::text; end if;

  if array_length(faltan, 1) > 0 then
    raise exception 'La clasificación "%" tiene datos con formato inválido: %. Corrígelos o déjalos vacíos.', c.nombre, array_to_string(faltan, ', ')
      using errcode = 'P0001', hint = 'requisitos_clasificacion';
  end if;
  return new;
end; $function$;

CREATE OR REPLACE FUNCTION public.validar_requisitos_expediente()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
  declare
    r record;
    faltan text[] := '{}';
  begin
    if tg_op <> 'UPDATE' then
      return new;
    end if;
    if  new.rfc       is not distinct from old.rfc
    and new.curp      is not distinct from old.curp
    and new.nss       is not distinct from old.nss
    and new.cp_fiscal is not distinct from old.cp_fiscal then
      return new;
    end if;

    select coalesce(bool_or(c.requiere_rfc), false)       as req_rfc,
           coalesce(bool_or(c.requiere_curp), false)      as req_curp,
           coalesce(bool_or(c.requiere_nss), false)       as req_nss,
           coalesce(bool_or(c.requiere_cp_fiscal), false) as req_cp,
           string_agg(distinct c.nombre, ', ')            as clasificaciones
      into r
      from public.personal_registros_pago rp
      join public.clasificaciones_personal c
        on c.id = rp.clasificacion_id and c.tenant_id = rp.tenant_id
     where rp.personal_id = new.id
       and rp.tenant_id  = new.tenant_id
       and rp.activo;

    if r.req_rfc  and new.rfc       is distinct from old.rfc       and (nullif(new.rfc, '') is not null and not public.es_rfc_persona_valido(new.rfc))  then faltan := faltan || 'RFC'::text; end if;
    if r.req_curp and new.curp      is distinct from old.curp      and (nullif(new.curp, '') is not null and not public.es_curp_valida(new.curp))        then faltan := faltan || 'CURP'::text; end if;
    if r.req_nss  and new.nss       is distinct from old.nss       and (nullif(new.nss, '') is not null and not public.es_nss_valido(new.nss))          then faltan := faltan || 'NSS'::text; end if;
    if r.req_cp   and new.cp_fiscal is distinct from old.cp_fiscal and (nullif(new.cp_fiscal, '') is not null and not public.es_cp_valido(new.cp_fiscal))     then faltan := faltan || 'Código postal fiscal'::text; end if;

    if array_length(faltan, 1) > 0 then
      raise exception 'Formato inválido: %. Lo usa(n) el/los registro(s) de pago activo(s): %. Corrígelo o déjalo vacío.',
        array_to_string(faltan, ', '), r.clasificaciones
        using errcode = 'P0001', hint = 'requisitos_expediente';
    end if;
    return new;
  end; $function$;

CREATE OR REPLACE FUNCTION public.validar_requisitos_registro_pago()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
  declare
    v_revisar boolean;
    c record;
    p record;
    faltan text[] := '{}';
  begin
    if not new.activo then
      return new;
    end if;

    if tg_op = 'INSERT' then
      v_revisar := true;
    else
      v_revisar := (new.clasificacion_id is distinct from old.clasificacion_id)
                or (not old.activo);
    end if;
    if not v_revisar then
      return new;
    end if;

    select nombre, requiere_rfc, requiere_curp, requiere_nss, requiere_cp_fiscal
      into c
      from public.clasificaciones_personal
     where id = new.clasificacion_id and tenant_id = new.tenant_id;
    if not found then
      return new; -- la FK compuesta rechaza la clasificación inexistente o de otro tenant
    end if;
    if not (c.requiere_rfc or c.requiere_curp or c.requiere_nss or c.requiere_cp_fiscal) then
      return new;
    end if;

    -- Coordinación con cambios concurrentes al expediente: se actualiza la
    -- fila de la persona SIN cambiar ningún valor. Un simple bloqueo
    -- (FOR UPDATE / FOR NO KEY UPDATE) no basta: en REPEATABLE READ o
    -- SERIALIZABLE, una transacción concurrente que vacíe RFC/CURP/NSS/CP
    -- con su foto de datos anterior no detecta un bloqueo, pero sí una fila
    -- modificada (recibe 40001). En READ COMMITTED, la transacción que
    -- espera vuelve a evaluar la fila y su trigger ve este registro.
    -- Efectos: nueva versión física de la fila; posible evento UPDATE de
    -- Realtime (si está habilitado en personal). Ningún valor cambia.
    update public.personal
       set nombre_completo = nombre_completo
     where id = new.personal_id and tenant_id = new.tenant_id;

    select rfc, curp, nss, cp_fiscal
      into p
      from public.personal
     where id = new.personal_id and tenant_id = new.tenant_id;
    if not found then
      return new; -- la FK compuesta rechaza la persona inexistente o de otro tenant
    end if;

    if c.requiere_rfc       and (nullif(p.rfc, '') is not null and not public.es_rfc_persona_valido(p.rfc))  then faltan := faltan || 'RFC'::text; end if;
    if c.requiere_curp      and (nullif(p.curp, '') is not null and not public.es_curp_valida(p.curp))        then faltan := faltan || 'CURP'::text; end if;
    if c.requiere_nss       and (nullif(p.nss, '') is not null and not public.es_nss_valido(p.nss))          then faltan := faltan || 'NSS'::text; end if;
    if c.requiere_cp_fiscal and (nullif(p.cp_fiscal, '') is not null and not public.es_cp_valido(p.cp_fiscal))     then faltan := faltan || 'Código postal fiscal'::text; end if;

    if array_length(faltan, 1) > 0 then
      raise exception 'Para un registro de pago "%", estos datos tienen formato inválido: %. Corrígelos o déjalos vacíos.',
        c.nombre, array_to_string(faltan, ', ')
        using errcode = 'P0001', hint = 'requisitos_registro_pago';
    end if;
    return new;
  end; $function$;

