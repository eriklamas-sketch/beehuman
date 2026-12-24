-- Reversión del logo del cliente (ejercicio). Borra los logos guardados.
drop table if exists public.tenant_marca;
drop function if exists public.tenant_marca__sellar();
