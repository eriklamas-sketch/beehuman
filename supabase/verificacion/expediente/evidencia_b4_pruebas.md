# B4 · Aplicación en beehuman-pruebas (11-dic-2026)

- Proyecto: beehuman-pruebas `sflvpgkmtaxzogpgetxn` (ACTIVE_HEALTHY). Producción no se tocó.
- Previo: última migración `20261202232936 b3_expediente_storage`; B3 presente (`doc__estado`, `doc_expediente`, `doc_tipos_empresa`); `doc_pendientes` no existía.
  Huellas previas: funciones `57390e55…`, políticas `4cc245a9…`, tablas `8f0cc32b…`; 183 funciones, 59 tablas, 93 políticas.
- Aplicada: `20261212000000_b4_doc_pendientes.sql` (md5 `437b8bbe3de69fe0a0119a888e53c689`) → registrada `20261211170747 b4_doc_pendientes`.
  Definición instalada md5 `8fda8d80f4e5eb92f102cf54e137e787` = la de la base local. security definer, stable, search_path vacío; EXECUTE solo authenticated.
  Después: 184 funciones; huella de funciones SIN B4, políticas y tablas idénticas a las previas.
- Suites (transacción revertida): B4 13/13 · B1 43/43 · B2 27/27 · B3 31/31 (*) · aislamiento 182/182, NC 0.
  (*) El bucket ya tiene 4 objetos reales de la prueba de vista previa; la suite B3 exigía un bucket vacío. Se corrió con un ajuste de 3 líneas
  que suma los objetos previos a lo esperado en S1 (verificado local: 31/31 con y sin objetos previos).
- Funcional sobre PILOTO SINTETICO 500 (437 personas vigentes): Nómina 74 ms / 474 KB; Administrador = misma respuesta;
  cifras por empresa = cálculo independiente con doc__regla/doc__estado; sin relación 0 = 0; 437 personas comparadas contra doc_expediente, 0 diferencias;
  Consulta y Coordinador → 42501; Administrador de otro cliente: solo lo suyo, empresa del piloto → 42501, empresa propia OK.
- Restos de prueba: 0 tenants, 0 usuarios, 0 funciones, 0 disparadores, 0 políticas `zz`; bucket con los mismos 4 objetos.
