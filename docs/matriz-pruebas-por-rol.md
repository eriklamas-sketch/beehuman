# Matriz de pruebas por rol y aislamiento (consolidada al 30-nov-2026)

Reúne la evidencia que ya existe. **No repite pruebas:** cada celda apunta a dónde está la evidencia, con su fecha y su entorno.

**Entornos:**
- **L:** base local desechable.
- **P:** beehuman-pruebas (`sflvpgkmtaxzogpgetxn`).
- **PR:** producción (`vovyvvpwtjdlswerfjqb`). En PR, «dinámica» significa transacción revertida con usuarios ficticios.

**Roles:** Administrador (ADM), Nómina (NOM), Coordinador (COO), Consulta (CON), `anon` (sin sesión) y otro tenant (OT).

## 1. Aislamiento entre empresas cliente (tenants)

| Módulo y tablas | L | P | PR | Evidencia |
|---|---|---|---|---|
| **Incidencias y Créditos**: 20 tablas `inc_`/`cred_` | ✔ 69 PASA + 3 controles negativos (26-nov) | ✔ 68 PASA (26-nov) | ✔ **68 PASA dinámica (29-nov)**, 8 usuarios, 2 tenants | `supabase/verificacion/aislamiento/p67_dos_tenants.sql`; informes `Etapa2-P6-P7-dos-tenants-resultado-26nov` y `Etapa2-P0-P8-cierre-produccion-29nov` |
| **Núcleo**: 28 tablas de Personal, Empresas, Historia laboral, IDSE, catálogos, usuarios y tenants | ✔ 132 PASA + 8 controles negativos (30-nov) | ✔ **132 PASA (30-nov)**, huella igual antes y después | Solo estática (30-nov): RLS activo en las 48 tablas, `anon` sin lectura y `authenticated` sin DELETE salvo 7 tablas `inc_` que lo requieren. **Dinámica: no ejecutada; requiere autorización** | `supabase/verificacion/aislamiento/aislamiento_nucleo_dos_tenants.sql` y `resultados_20261130.md` |
| V2.0 (15 tablas de entonces, 2 administradores de tenants distintos) | ✔ `PRUEBA_COMPLETA_OK` en base aislada (19-oct) | ✖ B1 nunca se ejecutó; la sustituye la fila anterior | Estática (20-oct) | `docs/V2.0-cierre.md` §6-bis y §7 |
| Historia laboral e IDSE (OT no ve, no da de baja ni registra) | ✔ 134/134 (9-nov) | — | Estática | `supabase/verificacion/eventos/evidencia_pruebas_eventos.txt` |

## 2. Permisos por rol y módulo

| Módulo | ADM | NOM | COO | CON | anon | Entorno y evidencia |
|---|---|---|---|---|---|---|
| Personal y empresas (lectura de tablas) | Todo su tenant | Su tenant (sin combos ni percepciones) | Solo vía `equipo_coordinador` | Solo vía `personal_organizacional`, dentro de su alcance | ✖ | L y P 30-nov (VIS en `resultados_20261130.md`); diseño V2.0 |
| Historia laboral e IDSE (operar) | ✔ | ✔ | ✖ «tu rol no permite» | ✖ «tu rol no permite» | ✖ | L 9-nov (`evidencia_pruebas_eventos.txt`) |
| Prima de riesgo | ✔ solo ADM | ✖ | ✖ | ✖ | ✖ | L 9-nov |
| Importación masiva | ✔ | ✔ | ✖ | ✖ | ✖ | L y P 26-nov (`imp_alta_personas`: solo ADM y NOM); PR 29-nov: simulación sin confirmar con ADM |
| Incidencias: configuración | Edita | Consulta | ✖ | ✖ | ✖ | L 30-nov: `ui_b1_1` E1/E2 y K1–K8, 35 OK |
| Incidencias: periodos, revisión, importes, firmas, Excel, procesar | ✔ | ✔ (firma solo el responsable) | ✖ | ✖ | ✖ | L: 15 suites de interfaz, 493 OK (30-nov). PR: P6/P7 recorrido de 10 pasos por rol (29-nov) |
| Incidencias: hoja del coordinador | — | — | Solo su hoja y su gente; nunca importes | ✖ | ✖ | L: `ui_mis_hojas`, `ui_b1_1` C6. **PR 29-nov: piloto P9 con 3 coordinadores reales** |
| Créditos (INFONAVIT/FONACOT) | ✔ | ✔ | ✖ | ✖ | ✖ | L: `ui_b5*`. PR: P6/P7 D4 «no ven créditos» |
| Catálogos compartidos (`causas_baja`, `parametros_generales`) | Lectura | Lectura | Lectura | Lectura | ✖ | L y P 30-nov: nadie inserta, cambia ni borra |
| Tenants | Solo el suyo | Solo el suyo | Solo el suyo | Solo el suyo | ✖ | L y P 30-nov |

## 3. Lo que sigue sin evidencia (y cuándo importa)

| Hueco | Riesgo | Cuándo cerrarlo |
|---|---|---|
| Aislamiento **dinámico** del núcleo en producción | Bajo hoy: hay evidencia estática en PR y dinámica en L y P con el mismo esquema. Las políticas de P son idénticas a las de PR (`d99176c7…`) | Antes de dar de alta al primer cliente real, con autorización. Decidir antes qué hacer con el consumo de folios de la prueba I de `personal` |
| Respaldo de plataforma y restauración real | Alto en cuanto haya datos reales | Requisito obligatorio antes de cargar datos reales de clientes (plan Pro y ensayo) |
| Interfaz de Personal, IDSE e Importación por rol de punta a punta en P | Bajo | Junto con la pantalla de administración de usuarios (roadmap) |
