# Reconstrucción del esquema de producción desde el repositorio

Permite comprobar, sin depender de ningún entorno externo, que los archivos del repositorio reproducen el esquema
que hoy tiene producción (`vovyvvpwtjdlswerfjqb`).

## Archivos

| Archivo | Qué es |
|---|---|
| `orden_produccion.txt` | Las 27 versiones registradas en producción, en orden, con su archivo y su reversión |
| `generar_sin_candado.py` | Genera las variantes locales de la base V1 y de V2.0. Neutraliza solo los candados de producción y la verificación de huella exacta, y comprueba que cada sustitución ocurra exactamente una vez |
| `reconstruir.sh` | Crea una base PostgreSQL local desechable: shim de Supabase, base V1, V2.0, privilegios por omisión como los de Supabase y las 25 migraciones de `pendiente/` en el orden de producción. Al final imprime las huellas |
| `huellas.sql` | Consulta de **solo lectura** con las huellas de esquema (8 categorías), de datos (por tabla y `DATOS|~total`) y del número de objetos `inc_`/`cred_`. Las fórmulas están en el encabezado |

## Uso

```bash
# PostgreSQL 16 o 17 local, sin red
DB=rec PGHOST=/tmp PGPORT=55432 PGUSER=postgres ./reconstruir.sh
```

Para comparar con producción se pega `huellas.sql` en el SQL Editor de producción. Es solo lectura: los `SET` son de sesión.

## Criterio de aceptación

Son iguales entre la base reconstruida y producción:
- las categorías `funciones`, `politicas`, `disparadores`, `columnas`, `restricciones`, `indices` y `vistas`;
- `tablas_permisos_sin_maintain`;
- `OBJETOS|inc_cred`.

`tablas_permisos` y `total` difieren **solo** porque PostgreSQL 17 (Supabase) agrega el privilegio MAINTAIN, que la versión 16 no tiene.

## Referencia verificada el 30-nov-2026 (main `b8bb4a7` contra producción)

| Categoría | Valor (igual en ambos) |
|---|---|
| funciones | `aa2f3f78227b3665b1f6136c6caf315f` |
| politicas | `d99176c7ae7153640c5774e2d50e4412` |
| disparadores | `280d409cdfa05b22b3f80508def6595f` |
| columnas | `1ac3f49eb38105faeae895444a1f2b16` |
| restricciones | `dc45e5777368873ef1c06ff316c59234` |
| indices | `4ffe74cc2b59c86270826af2b3731e2c` |
| vistas | `db616d8a7664ce06bb1348e4dc6b31a6` |
| tablas_permisos_sin_maintain | `1460e8cc03606befc26fc886d30536fc` |
| objetos inc/cred | 67 |

**Producción:** `tablas_permisos` = `e139c9c5…` y `total` = `365a4a83…`.

**Datos de producción:** `DATOS|~total` = `6aeb0044bd2245955b45354d124e79cb`, en 65 tablas de `public` y `respaldo`.

Las variantes locales que genera `generar_sin_candado.py` son idénticas byte a byte a las que se usaron en los ensayos de Etapa 2 (R1, P3 e Importación v2).

## Límites

- **Solo esquema.** Los datos de producción no están en el repositorio. Para datos rige el respaldo, que es un requisito pendiente antes de cargar datos reales de clientes.
- **El historial de producción** registra la versión del momento en que se aplicó cada migración, no la del nombre del archivo, y los archivos viven en `pendiente/`. Por eso `supabase db push` no aplica. El método vigente es aplicar migración por migración con su envoltura y hash.
