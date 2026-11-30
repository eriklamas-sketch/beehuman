# Aislamiento con B1 aplicada · beehuman-pruebas (sflvpgkmtaxzogpgetxn) · 30-nov-2026

| Script | Resultado |
|---|---|
| `aislamiento_nucleo_dos_tenants.sql` (SHA-256 `1231b4116140ce94…`, 26 tablas con tenant_id: agrega `usuarios_eventos`) | **137 PASA, 0 FALLA, 0 NC** (antes de B1: 132; +5 de `usuarios_eventos`) |
| `../usuarios/pruebas_b1_usuarios.sql` (SHA-256 `10f76f70a0a4af41…`) | **43 PASA, 0 FALLA** (incluye 3 controles negativos detectados) |
| `p67_dos_tenants.sql` (sin cambios) | ver abajo |

Visibilidad de `usuarios_eventos` por rol (VIS): Administrador = 1 (el de su cliente), Nómina = 0, Consulta = 0, Coordinador = 0, en ambos clientes.
`usuario_alcances`: ningún rol de la app tiene privilegio (sin cambios). `usuarios_tenant`: cada usuario ve solo su propio vínculo.

Los tres bloques terminan con `raise exception`: todo se deshizo. Conteos antes/después en `limpieza` (abajo).

## p67_dos_tenants.sql (Incidencias y Créditos, 20 tablas inc_/cred_)
**67 PASA, 0 FALLA, 0 NC** (+1 INFO): semilla en 2 clientes, recorrido completo (01–10) en ambos, anon rechazado en 20 tablas,
0 filas ajenas visibles en 20 tablas, visibilidad por rol correcta y 5 escrituras indebidas rechazadas. Con B1, la designación de
responsables pasa por el nuevo disparador (Nómina y Administrador activos): el recorrido 01 lo confirma.

## Limpieza (conteos en beehuman-pruebas antes → después de las 3 suites)
tenants 3→3 · auth.users 7→7 · usuarios_tenant 7→7 · usuarios_eventos 0→0 · personal 525→525 · empresas 11→11 ·
usuario_alcances 1→1 · inc_parametros 5→5 · política «zz_fuga» 0 · admin_usuarios_operar no expuesta · current_tenant_id y
current_rol conservan el filtro «activo» (los controles negativos se deshicieron).
Única huella permanente: la secuencia de folios de personal avanzó 593→601 (las secuencias no se revierten; límite ya conocido
y aceptado el 30-nov). No hay filas nuevas.
