# Cierre B6 · beehuman-pruebas (sflvpgkmtaxzogpgetxn) · 14-dic-2026 · registro consolidado

## 1. Condiciones previas (antes de aplicar)
- Proyecto ACTIVE_HEALTHY, PG 17.12. Última migración: 20261213024439 b5_alineacion_permisos (40 migraciones).
- Dependencias de B6 presentes (13 funciones: inc_relacion_en, inc_abrir_hoja, inc_coordinador_en, inc_validar_captura,
  doc_pendientes, tiene_rol, en_alcance_persona, current_tenant_id, current_personal_id, current_rol, hoy_mx,
  bloquear_cambio_tenant, inc_coordinador_tiene_personal) y usuarios_tenant.activo.
- Sin restos de B6: 0 tablas vac_*, 0 funciones vac*, sin respaldo.b6_vacaciones_20261215, inc_celdas sin columnas nuevas.
- inc_abrir_hoja md5 2ee3401775ed2c576c4ff1bb458dc8e4 e inc_validar_captura md5 75a31162855601d55130acd128390f85:
  idénticas a las del repositorio (base local sin B6).
- 58 tablas en public, 3,048 filas.

## 2. Respaldo previo (respaldo_previo/)
- f_inc_abrir_hoja.sql y f_inc_validar_captura.sql: definiciones originales; md5 verificado contra el servidor.
- inc_celdas.txt: las 9 filas de inc_celdas (única tabla existente que B6 altera); md5 34b0e879… verificado contra el servidor.
- huella_datos_antes.txt: filas y md5 del contenido de las 58 tablas de public.
- Huella del esquema fuera de B6 (huella_esquema.sql):
  C=699:0ceac4a0f87d F=182:89d093cba0e3 FA=2:2fb72407f509 G=1010:dd937c4d849a I=150:0d802862c789 K=425:98799ff260df
  M=40:5ca4de371fca P=93:7638a697a261 R=137:30893f069836 S=1:b5c96618a50b T=116:6aa8faac6c99
- Respaldo completo de datos de pruebas anterior: B5_respaldo_pruebas_20261212.zip (fuera de Git).

## 3. Aplicación
- Archivo 20261215000000_b6_vacaciones.sql md5 c8d40c8c5cd258ce9676931239eddcaa; enviado sin begin;/commit;
  (md5 del texto enviado a3bbbfa0819bbd9be12b0a556df7ac59), igual que B3/B4.
- Registrada como 20261214233950 cierre_b6_vacaciones. Verificación interna de permisos: sin detenerse.
- Huella de lo creado: 198 elementos · bc56f061ad5ef998f042a203095b00b1 = idéntica a la base local.
- Huella del esquema fuera de B6 después: IDÉNTICA a la de antes (todas las categorías).
- Huella de datos de las 58 tablas (inc_celdas con sus columnas originales): ccc6e357… = IDÉNTICA a la de antes.
  inc_celdas: 9 filas con origen = 'captura'. vac_*: 0 filas.

## 4. Suites en beehuman-pruebas (cada una: un bloque que termina con raise exception → reversión total)
Enviadas sin líneas de comentario (y la de aislamiento sin la línea informativa VIS, listando solo FALLA); ninguna otra línea cambia.
| Suite | Resultado | Local |
|---|---|---|
| pruebas_vacaciones.sql (criterios 1–10, casos A–J) | 72/72 | 72/72 |
| aislamiento_nucleo_dos_tenants.sql (39 tablas: 35 + 4 vac_*) | 202/202, NC 0 | 202/202 |
| p67_dos_tenants.sql (Incidencias y créditos: recorrido completo, anon, aislamiento, roles) | 67/67 | n/a (necesita 2 tenants con datos) |
| pruebas_b1_usuarios.sql | 43/43 | 43/43 |
| pruebas_b2_fecha_efectiva.sql | 27/27 | 27/27 |
| pruebas_b3_expediente.sql (con 4 objetos previos en el bucket) | 31/31 | 31/31 |
| pruebas_b4_pendientes.sql | 13/13 | 13/13 |

Primer intento de aislamiento (17:4x): el conector pidió confirmación y no hubo respuesta en 120 s; no se ejecutó.
Verificación antes de reanudar: huella de datos ccc6e357… idéntica, sin función sonda, sin disparadores, sin usuarios zz-, 0 filas vac_*.

## 5. Sin cambios persistentes al terminar
- Huella de datos de las 58 tablas: ccc6e35719bce28bbeb1958f86051753 = IDÉNTICA a la previa a la migración.
- Huella del esquema fuera de B6: idéntica (todas las categorías, incluida la lista de migraciones).
- Auth 12 usuarios (0 zz-/p67-), Storage 4 objetos, 0 filas vac_*, 0 políticas zz, sin función sonda.
- Última migración: 20261214233950 cierre_b6_vacaciones (la única aplicada).

## 6. pruebas_ola1_fechas_mx (2 FALLA conocidas)
- Suite Python solo local: arma bases propias (bhprod, bh, bhsin) desde la ruta fija /home/claude/beehuman (copia
  local de integracion/app en b4fe2ac, anterior a B1–B4). No lee la rama de B6 ni toca beehuman-pruebas.
- B6 (= «Incidencias B6 bandeja», nombre antiguo) y C1 comparan órdenes de bases hasta noviembre con «todo pendiente/»,
  que ya incluye B1–B4; la diferencia viene de esas migraciones, no de vacaciones.
- Resultado idéntico, línea por línea, con el código base (b4f8038) y con Cierre B6 (diff vacío): NO son regresión.
  Recomendación: actualizar la suite (ruta y corte de fechas) en la regresión de enero.

## 7. Dato de prueba inválido en beehuman-pruebas (decisión de Erik, 14-dic 19:03)
- Saldo inicial de 3 días de PERSONA AADG PILOTO SINTETICO (P500-000036) en su relación DE BAJA con EMPRESA PILOTO A
  (baja 27-nov-2018), capturado el 14-dic-2026 18:32 por admin-prueba@beehuman.invalid durante el recorrido de la vista previa.
- Se conserva como evidencia del defecto (antes del requisito de integridad con relaciones de baja). NO es un caso válido:
  se excluye de cualquier validación de saldos; las suites automáticas no dependen de él. No se modifica en la base.
