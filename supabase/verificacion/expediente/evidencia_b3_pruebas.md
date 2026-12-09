# B3 · Aplicación en beehuman-pruebas — resultado (2-dic-2026)

**Alcance autorizado (Erik, 17:25):** verificación previa, aplicación de `20261203000000` solo en beehuman-pruebas (`sflvpgkmtaxzogpgetxn`), cinco suites, comparación posterior y evidencia. **Fuera de alcance y no realizado:** Edge Function, usuarios ficticios, pruebas con Storage real, limpieza, `main`, producción, commit y push.

**Estado de B3:** migración aplicada y verificada en pruebas. **B3 no está cerrada:** falta la etapa de la Edge Function y las pruebas con Storage real (`claude/B3-plan-pruebas-storage-real-2dic.md`).

## 1. Verificación previa
| Elemento | Valor |
|---|---|
| Tablas `public` / filas | 49 / 4,488 |
| Huella del esquema (tablas, funciones, políticas public y storage, privilegios, disparadores) | `e0d70bd7cbbab9408ddd4876d1f1605e` |
| Funciones en `public` | 156 |
| Usuarios de Auth | 12 |
| Buckets / objetos / políticas de storage | 0 / 0 / 0 |
| Restos de pruebas (clientes ZZ/P67, usuarios zz-/p67, respaldo b3) | 0 |
| Última migración | `20261201234222 b2_fecha_efectiva_movimientos` |

Nota: las filas pasaron de 4,483 (mañana) a 4,488 por la validación manual de B2 que hizo Erik (movimientos +3 y eventos laborales +2). No es una anomalía.

## 2. Migración aplicada
- Archivo: `supabase/pendiente/20261203000000_b3_expediente_storage.sql`, md5 **`ea9b8e27d74dca3f131615d7f1c8cd46`** (1,004 líneas), confirmado antes de aplicar.
- Enviado por `apply_migration`, que ya abre su propia transacción. Por eso el texto enviado es el archivo **sin** las líneas `begin;` y `commit;` (md5 del texto enviado `7a1a603e796dc029eea63a1c323d334a`); ninguna otra línea cambia.
- Registrada como **`20261202232936 b3_expediente_storage`**, después de B1 (`20261130231218`) y B2 (`20261201234222`).
- **Equivalencia comprobada:** la huella de lo creado (282 elementos: funciones con su definición y privilegios, restricciones, índices, políticas, disparadores, privilegios de tablas, columnas y bucket) es **`4885e62965cf0d9c10cc968d303d13ee`** tanto en beehuman-pruebas como en la base local donde se probó el mismo archivo.

## 3. Suites en beehuman-pruebas (transacción revertida)
| Suite | Resultado |
|---|---|
| B3 expediente | **31/31** |
| B1 usuarios y accesos | **43/43** |
| B2 fecha efectiva | **27/27** |
| Aislamiento del núcleo con sonda U/D (35 tablas + tenants + 2 catálogos) | **182/182**, 0 NC |
| p67 Incidencias y créditos (recorrido completo, anon, aislamiento, roles, escrituras) | **67/67** |

**Notas de ejecución**
- Se confirmó que `postgres` puede asumir `authenticated` y `service_role`. Si no pudiera, P3b daría un falso «pasa».
- Las suites se enviaron sin líneas de comentario. A la de aislamiento además se le quitó la línea informativa `VIS`, que solo describe cuántas filas propias ve cada rol y no participa en el resultado.

## 4. Comparación posterior
| Elemento | Antes | Después |
|---|---|---|
| Huella del esquema **excluyendo** los objetos de B3 | `e0d70bd7…` | **`e0d70bd7…` (idéntica)** |
| Conteos de las 49 tablas existentes | — | **idénticos** (diferencia: solo las 9 tablas nuevas) |
| Tablas nuevas | — | `doc_tipos` 45 (15 sugeridos × 3 clientes); las otras 8 en 0 |
| Funciones en `public` | 156 | 183 (+27 de B3) |
| Usuarios de Auth | 12 | 12 |
| Bucket | — | `expedientes`, privado, 10 MB, PDF/JPG/PNG |
| Objetos / políticas de storage | 0 / 0 | 0 / 0 |
| Restos de pruebas, sonda o disparadores `zz` | 0 | 0 |
| Protecciones de B2 y B3 | activas | activas |
| `current_tenant_id` / `current_rol` (md5) | `e21bbfce…` / `e0e59263…` | idénticas |
| `admin_usuarios_operar` y `doc_archivo_operar` para `authenticated` | no | no |

**Sin alteraciones fuera de B3.**

## 5. Correcciones al inventario
- **Funciones de B3: son 27, no 28** (11 públicas + 16 internas). La conciliación ya estaba contada entre las 9 de la app; la v4 del paquete la contaba dos veces.
- **Almacenes:** quedan en 0 al aplicar. Se crean solos en la primera subida (A3), no con la migración.

## 6. Siguiente etapa (preparada, no ejecutada; requiere autorización independiente)
1. **Decisiones previas:**
   - crear 9 usuarios ficticios en beehuman-pruebas, con contraseñas aleatorias que solo viven en memoria;
   - método de limpieza de los datos y objetos de prueba (ver plan §3).
2. Escribir la Edge Function `archivos` en la rama local y revisarla.
3. Desplegarla solo en beehuman-pruebas.
4. Ejecutar S1–S8, rechazo y eliminación, conciliación, capacidad y aislamiento según `claude/B3-plan-pruebas-storage-real-2dic.md`.
