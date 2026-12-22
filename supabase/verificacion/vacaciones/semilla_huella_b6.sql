-- Cierre B6 · Semilla FICTICIA para la prueba de huella (paso 4 de correr_b6_local.sh). Solo bases locales.
-- Sobre la semilla de pantallas (DEMO OLA 1): dos periodos; el coordinador captura (F, I, V, proyecto) y envía sus hojas
-- con las funciones reales. Así hay versiones, concentrado y estado de firma que comparar.
begin;
insert into public.inc_periodos (id, tenant_id, empresa_id, inicio, fin) values
  ('0e600000-0000-4000-8000-000000000001', '0a000000-0000-4000-8000-000000000001', '0c000000-0000-4000-8000-000000000001', '2026-11-02', '2026-11-15'),
  ('0e600000-0000-4000-8000-000000000002', '0a000000-0000-4000-8000-000000000001', '0c000000-0000-4000-8000-000000000001', '2026-11-16', '2026-11-29');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"0b000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
do $$ declare h uuid; pe uuid; begin
  foreach pe in array array['0e600000-0000-4000-8000-000000000001', '0e600000-0000-4000-8000-000000000002']::uuid[] loop
    h := public.inc_abrir_hoja(pe);
    insert into public.inc_celdas (hoja_id, personal_id, fecha, codigo, proyecto_id)
    select h, p.id, (select inicio from public.inc_periodos where id = pe) + x.d, x.c, case when x.c is null then '0e100000-0000-4000-8000-000000000002'::uuid end
      from (values ('0a100000-0000-4000-8000-000000000011'::uuid), ('0a100000-0000-4000-8000-000000000012'::uuid),
                   ('0a100000-0000-4000-8000-000000000013'::uuid)) p(id)   -- equipo de la coordinadora de la semilla
     cross join (values (1, 'F'), (2, 'V'), (3, null), (4, 'I')) x(d, c);
    perform public.inc_enviar_hoja(h, 'Semilla huella B6');
  end loop;
end $$;
reset role;
commit;
