# Cierre B6 · Etapa 3 · beehuman-pruebas (sflvpgkmtaxzogpgetxn) · 15-dic-2026
Autorizaciones de Erik: 08:06 (etapa 3), 16:22 (reintento B2, B3, aislamiento; confirmaciones solo para triggers de B2 y zz_fuga),
16:28 (operaciones de control de B3 y aislamiento).

## Aplicación
- Archivo: supabase/ajustes_pruebas/20261215000000_b6_integridad_baja_solo_pruebas.sql (enviado sin begin/commit; md5 enviado 1a971caf…).
- Registrado como 20261215142401 b6_integridad_baja_solo_pruebas. La migración versionada NO se ejecutó.
- Verificación interna D14 del ajuste: pasó.

## Huellas
Ver huella_antes.txt y huella_despues.txt.
- Datos: 1caff227e463880a10b0072c1eddd921 (62 tablas, 4,666 filas) antes, después del ajuste, a media etapa y al final → IDÉNTICA.
- Estructura: cambian solo F4 (las 4 funciones, md5 = migración corregida local) y M (+1 registro). Final = posterior al ajuste.

## Suites (cada una en un bloque que termina con raise exception → reversión total)
| Suite | Resultado |
|---|---|
| B6 vacaciones (incluye C11, reglas 1–4) | 85/85 |
| B4 pendientes | 13/13 |
| B1 usuarios | 43/43 |
| B2 fecha efectiva | 27/27 (dos intentos previos sin respuesta a la confirmación del conector; no se ejecutaron) |
| B3 expediente | 31/31 |
| Aislamiento (39 tablas) | 202/202, NC 0. Se envió sin las líneas de salida por tabla (PASA/VIS); la lógica no cambia |
| Pantallas de vacaciones (local) | 64/64 |

## Estado final verificado
- Datos idénticos; auth 12 usuarios (0 zz-); storage 4 objetos (mismos nombres); 5 tenants.
- Triggers de control habilitados: trg_personal_proteger_organizacion, trg_movimientos_validar_origen, trg_doc_proteger (7 tablas).
- 0 triggers __zz_sonda; función zz_sonda_aislamiento inexistente; 0 reglas zz*.
- doc_archivo_operar: authenticated sin EXECUTE; service_role con EXECUTE (como antes).
- vac*: 13 de API para authenticated; 0 con anon/service_role.
- Reversión de B6: sigue válida (mismas firmas; borra funciones completas; probada en local con la migración corregida).

## Regresión de la etapa 4 (local, 15-dic, autorizaciones de Erik 16:42 y 17:37)
- Corrección previa al commit: el contador de pendientes de la pestaña «Vacaciones» usaba HEAD; `ui_sin_coordinador` S7
  lo contaba como escritura (falla real 26/27). Se cambió a GET (`select('id', {count:'exact'}).limit(1)`), sin tocar pruebas.
- SQL/Python (b6reg_b6): pruebas_ola1 92 (repetida sola; la 1.ª corrida choca al crear la base, igual que el 14-dic), b2 39, b1 25,
  b1_1 60, b3 54, b5 106, b5_fonacot 30, mis_hojas 42, sin_borrado 3, bandeja 60, firma_periodo 70, excel 77,
  ola1_fechas_mx 15 OK/2 FALLA (conocidas, no regresión); B1 43, B2 27, B3 31, B4 13, aislamiento 202.
- Paquete B6 (correr_b6_local.sh): B6 85, B4 13, B3 31, B2 27, B1 43, aislamiento 202; reversión = esquema previo; D14 y su control negativo OK.
- Pantallas (19 suites) con la corrección: todas OK salvo en la corrida completa ui_ola1 (24/5/1, interferencia de una corrida
  interrumpida al arrancar) y ui_b1 (3 TB «Response has been disposed» del manejador de rutas de Playwright al cerrar un contexto
  con una petición en curso). Repetidas aisladas: ui_ola1 33/33, ui_b1 46/46. ui_sin_coordinador 27/27. Vacaciones 64/64.
- Nota ui_b1: la petición en curso es la del contador de pendientes (se lanza 2.5 s después de cargar). Es un efecto del arnés,
  no del comportamiento de la app. Roadmap: actualizar el contador solo al cambiar de pestaña y tras cada acción (quitar el
  temporizador inicial) para eliminar la carrera.
