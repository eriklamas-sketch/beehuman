-- BeeHuman · Ejercicio · EJ-012 · Pruebas de la estructura (sesión simulada del administrador del ejercicio; todo se revierte).
-- Resultado del 23-dic-2026 en beehuman-pruebas: 13/13.
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5d5ea54f-5d2e-4cae-ad0c-6fa64e7cf138","role":"authenticated"}', true);
-- (ver el cuerpo completo en el informe del bloque; casos 1–13: niveles, jerarquía, mayúsculas, nivel inválido,
--  padre de otro proyecto, clave duplicada, ciclo, historial con fecha efectiva, responsable externo, un responsable
--  vigente, nivel sin responsable, personal de otro cliente, responsable vacío, sin DELETE)
rollback;
