# Aislamiento del núcleo: resultados del 30-nov-2026

**Script:** `aislamiento_nucleo_dos_tenants.sql`, SHA-256 `c5ba9031a6b264523bac8d610fb9e1a64e1ad9e141f46c0a863661b4109afcbd`.

**Autorización:** Erik, 30-nov a las 12:16. Primero local y después beehuman-pruebas, con usuarios y datos ficticios. Sin cambios de esquema ni de políticas. Se retiran solo los datos de prueba (el `raise` final deshace todo).

**Usuarios:** 8 ficticios, 4 por tenant: administrador, nomina, consulta (con alcance a su empresa) y coordinador (ligado a su ficha).

## 1. Corrida limpia

| Entorno | PASA | FALLA | NC | Notas |
|---|---|---|---|---|
| Local: base reconstruida solo desde el repo (`reconstruir.sh`, main `b8bb4a7`) | 132 | 0 | 0 | — |
| beehuman-pruebas (`sflvpgkmtaxzogpgetxn`) | 132 | 0 | 0 | Huella antes = después (ver §3) |

**Composición de las 132 pruebas:**
- 1 de siembra;
- 25 tablas × 5 pruebas (L, U, D, I, M) = 125;
- `tenants` × 4 pruebas (L, U, D, I);
- 2 catálogos compartidos (I/U/D).

### Resultado por tabla (igual en local y en pruebas)

| Módulo | Tabla | L | U | D | I | M |
|---|---|---|---|---|---|---|
| Personal | `personal`, `personal_registros_pago`, `personal_percepciones`, `movimientos` | ✔ | ✔ | ✔ | ✔ | ✔ |
| Empresas | `empresas`, `empresas_registros_patronales`, `prima_riesgo_rp` | ✔ | ✔ | ✔ | ✔ | ✔ |
| Historia laboral | `relaciones_laborales`, `eventos_laborales` | ✔ | ✔ | ✔ | ✔ | ✔ |
| IDSE | `idse_movimientos`, `idse_archivos`, `idse_archivo_renglones` | ✔ | ✔ | ✔ | ✔ | ✔ |
| Catálogos del tenant | `areas`, `centros_costo`, `clasificaciones_personal`, `combos`, `combo_conceptos`, `conceptos_percepcion`, `departamentos`, `localidades`, `periodicidades`, `proyectos`, `puestos` | ✔ | ✔ | ✔ | ✔ | ✔ |
| Usuarios y alcances | `usuarios_tenant`, `usuario_alcances` | ✔ | ✔ | ✔ | ✔ | ✔ |
| Tenants | `tenants` | ✔ | ✔ | ✔ | ✔ | — |
| Catálogos compartidos | `causas_baja`, `parametros_generales` | Lectura permitida por diseño | I/U/D sin efecto ✔ | | | |

Cada ✔ abarca a los 8 usuarios. Ningún rol de ningún tenant vio, cambió, borró, insertó ni movió filas del otro tenant.

### Visibilidad propia por rol (informativa, no es criterio de PASA)

Filas propias visibles por **consulta directa a la tabla**:

| Rol | Qué ve |
|---|---|
| **Administrador** | Todas las tablas propias |
| **Nómina** | Personal, empresas, catálogos operativos, historia laboral e IDSE. No ve `combos`, `combo_conceptos`, `conceptos_percepcion` ni `personal_percepciones` (0) |
| **Consulta** y **Coordinador** | 0 filas en consulta directa a todas las tablas del núcleo, salvo su propio vínculo en `usuarios_tenant`. Su vista es a través de funciones (`personal_organizacional`, `equipo_coordinador`), conforme al diseño de V2.0 |
| **Todos** | `usuario_alcances`: sin privilegio de lectura directa |

**Nota sobre la cifra «2» de Nómina:** en algunas tablas Nómina ve 2 filas propias. La segunda es la fila que el Administrador insertó durante la prueba I: el disparador la reasignó a su **propio** tenant, que es el comportamiento correcto.

## 2. Controles negativos (solo local, cada uno en una transacción revertida)

Sirven para comprobar que la prueba **sí detecta** fugas:

| # | Fuga inyectada | Detectada como |
|---|---|---|
| C1 | Política de lectura abierta en `personal` | `personal` L FALLA (8 usuarios) |
| C2 | Política de actualización abierta en `empresas` | `empresas` U FALLA (el disparador anti-reasignación alcanzó filas ajenas) |
| C2b | Privilegio y política de actualización abiertos en `relaciones_laborales`, sin disparadores | `relaciones_laborales` U FALLA |
| C3 | Privilegio y política de borrado abiertos en `puestos` | `puestos` D FALLA |
| C4 | Política de inserción abierta en `areas`, sin disparadores | `areas` I FALLA (8 usuarios) |
| C5 | Política de lectura abierta en `tenants` | `tenants` L FALLA |
| C6 | Privilegio y política de actualización abiertos en `causas_baja` | `causas_baja` IUD FALLA |
| C7 | Lectura abierta y movimiento permitido en `puestos`, sin disparadores | `puestos` L y M FALLA |

Después de los controles quedaron 0 políticas `zz_%` y 0 tenants `ZZ_AIS%`.

**Hallazgo de método, corregido antes de ejecutar en pruebas:** la primera versión probaba U y D con `WHERE tenant_id = …`. En PostgreSQL esa forma exige además pasar la política de **lectura**, que tapaba una fuga en la política de escritura (C2 y C3 no se detectaban). La versión final usa `WHERE true`, que es lo que intentaría un atacante; así C2, C2b y C3 se detectan.

## 3. beehuman-pruebas: huella antes y después

| Elemento | Antes | Después |
|---|---|---|
| Esquema `total` | `6318bd60…` | `6318bd60…` ✔ |
| Funciones / políticas / sin_maintain | `50964419…` / `d99176c7…` / `f8e761a5…` | iguales ✔ |
| `DATOS|~total` | `6c249140598a3afea67ae10400cd2a47` | igual ✔ |
| `auth.users` / `usuarios_tenant` | 7 / 7 | 7 / 7 ✔ |
| Tenants o usuarios `ZZ_AIS` / `zz-ais-` | 0 | 0 ✔ |
| Sesiones «idle in transaction» | 0 | 0 ✔ |
| Secuencia `personal_empleado_id_seq` | 585 | **593** |

**Sobre la secuencia:** la prueba I de `personal` disparó `generar_empleado_id` 8 veces. Las filas se deshicieron, pero los folios BEH se consumieron, porque PostgreSQL no revierte secuencias. No hay datos afectados. En producción saltaría 8 folios. Si alguna vez se autoriza ejecutar ahí, decidir antes si se acepta o si se excluye esa prueba.

**Nota informativa:** las funciones de beehuman-pruebas (`50964419…`) difieren de las de producción (`aa2f3f78…`). Es la diferencia de historial ya documentada: el orden de aplicación fue distinto y pruebas tiene funciones de ensayo. Las políticas y las 6 categorías restantes son iguales a producción.
