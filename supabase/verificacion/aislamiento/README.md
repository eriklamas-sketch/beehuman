# Pruebas de aislamiento entre empresas cliente (tenants) y por rol

| Script | Cubre | Resultado vigente |
|---|---|---|
| `p67_dos_tenants.sql` (SHA-256 `0d56457163b44dba…`, sin cambios desde la versión ejecutada) | Las 20 tablas `inc_`/`cred_`: recorrido completo de Incidencias y Créditos en 2 tenants con 4 roles cada uno, `anon`, aislamiento por tabla, visibilidad por rol y escrituras indebidas | Producción 29-nov: 68 PASA, 0 FALLA, 0 NC. beehuman-pruebas 26-nov: 68 PASA |
| `aislamiento_nucleo_dos_tenants.sql` (SHA-256 `c5ba9031a6b26452…`) | Las 28 tablas del núcleo: 25 con `tenant_id`, más `tenants`, `causas_baja` y `parametros_generales` | Local y beehuman-pruebas 30-nov: 132 PASA, 0 FALLA, 0 NC. Ver `resultados_20261130.md` |

Los dos scripts siguen el mismo patrón:
- un solo bloque `DO` que siembra datos ficticios, prueba como cada usuario y **termina siempre con `raise exception`**;
- PostgreSQL deshace todo: datos, usuarios y escrituras;
- no se modifican esquema, políticas ni datos existentes.

**Límite conocido:** las secuencias no se revierten en PostgreSQL. Si una prueba de inserción dispara `generar_empleado_id`, se consumen folios BEH sin crear filas. En beehuman-pruebas, el 30-nov se consumieron 8 (585 → 593). Antes de ejecutar en producción hay que decidir si se acepta o si se excluye esa inserción.

**Producción:** no se ejecuta sin autorización expresa.
