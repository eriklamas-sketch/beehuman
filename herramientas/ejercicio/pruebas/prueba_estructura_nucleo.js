// BeeHuman · EJ-012b · Pruebas del núcleo de Estructura (Node). Uso: node prueba_estructura_nucleo.js [ruta_xlsx_codificado]
// Datos: una réplica (con códigos, sin nombres reales) de la captura «II. RESUMEN POR PROYECTO» y, si se da,
// el Excel de Erik con los nombres sustituidos por códigos.
'use strict';
const N = require('../../../app/estructura_nucleo.js');
let pasa = 0, falla = 0;
const ok = (c, t) => { if (c) { pasa++; console.log('OK   ', t); } else { falla++; console.log('FALLA', t); } };

// --- Contexto: lo que ya existe en BeeHuman (personas ficticias)
const P = (id, nombre) => ({ id, nombre_completo: nombre, numero_interno_trabajador: id.replace('per', ''), estatus: 'Activo' });
const personal = [P('per1', 'PERSONA UNO RESPONSABLE'), P('per2', 'PERSONA DOS'), P('per3', 'PERSONA TRES'), P('per4', 'PERSONA CUATRO'), P('per5', 'PERSONA CINCO'), P('per6', 'PERSONA SEIS')];
const ctx0 = { proyectos: [{ id: 'p7', nombre: '07. PINTURA' }, { id: 'p8', nombre: '08. OBRA' }], nodos: [], personal, localidades: [{ id: 'lt', nombre: 'TLAHUAC' }], empresas: [{ id: 'eR', nombre: 'ROSMA' }], responsables: [], asignaciones: [] };

// --- Réplica de la captura (tabla dinámica con totales, celdas vacías, HC e importes)
const cab = ['PARA RESUMEN GENERAL', 'I. PROYECTO', 'II. ESTRUCTURA', 'III. ENCARGADO', 'HC', 'IMSS', 'TRANSFERENCIAS', 'EFECTIVO', 'NETO TOTAL'];
const aoa = [['II. RESUMEN SEMANAL POR PROYECTO'], cab,
  ['ROSMA', '7. PINTURA', '7.2 PINTURA', '7.2.1 TEX', 5, 10423.38, 0, 0, 10423.38],
  ['', '', '', '7.2.1 TEXCOCO', 4, 0, 0, 10400, 10400],
  ['', '', '', '7.2.2 AH', 5, 10674.64, 0, 0, 10674.64],
  ['', '', '', '7.2.2 AHR', 3, 0, 0, 7200, 7200],
  ['', '', '', '7.2.3 TLA', 2, 4434.33, 0, 0, 4434.33],
  ['', '', '', '7.2.3 TLAHUAC', 3, 0, 0, 6000, 6000],
  ['', '', 'Total 7.2 PINTURA', '', 22, 25532.35, 0, 23600, 49132.35],
  ['', '8. OBRA', '8.1 REMODELACION', '8.1.2 MEZZANINE', 10, 53484.35, 718.66, 0, 54203.01],
  ['', '', '8.3 HUATULCO', 'PERSONA UNO RESPONSABLE', 1, 4769.55, 0, 0, 4769.55],
  ['', '', '', 'SOLDADORES', 10, 35376.77, 1203.91, 0, 36580.68],
  ['', '', 'Total 8.3 HUATULCO', '', 11, 40146.32, 1203.91, 0, 41350.23],
  ['', '', '8.4 CANCUN', 'CANCUN', 21, 40855.07, 0, 0, 40855.07],
  ['', '', '', 'COZUMEL', 1, 2205.28, 0, 0, 2205.28],
  ['', '', '8.5 TRACTOS', 'PERSONA DOS', 1, 3856.26, 0, 0, 3856.26],
  ['', '', '', 'PERSONA TRES', 1, 3671.10, 0, 0, 3671.10],
  ['', '', '', 'PERSONA SIN FICHA', 1, 2775.98, 0, 0, 2775.98],
  ['', '', '', 'VIGILANCIA', 2, 5599.8, 0, 0, 5599.8],
  ['Total ROSMA', '', '', '', 98, 0, 0, 0, 0]];
const f = N.detectarFormato(aoa);
ok(f && f.formato === 'tabla_dinamica' && f.fila === 1, 'T1 detecta la tabla dinámica y su fila de encabezados');
const A = N.analizarTablaDinamica(aoa, f.fila, ctx0, 'captura.xlsx');
ok(A.errores.length === 0, 'T2 sin errores; los renglones «Total …» se omiten y las celdas vacías se rellenan');
ok(A.filas.length === 15, 'T3 conserva las 15 filas de detalle de la fuente (con HC e importes)');
const n721 = A.nodos.get('7|7.2.1');
ok(n721 && n721.nombre === 'TEX' && n721.nombres.has('TEXCOCO') && n721.padreKey === '7|7.2', 'T4 7.2.1 es subnivel de 7.2 (clave original) y registra «TEXCOCO» como otro nombre');
ok(n721.fuente.hc === 9 && Math.abs(n721.fuente.montos['IMSS'] - 10423.38) < 0.01 && n721.fuente.montos['EFECTIVO'] === 10400, 'T5 conserva HC e importes de la fuente por nivel (9 = 5 IMSS + 4 efectivo)');
const dAlias = A.decisiones.filter((d) => d.tipo === 'alias');
ok(dAlias.length === 3 && dAlias.every((d) => d.bloqueante && !d.elegido), 'T6 TEX/TEXCOCO, AH/AHR, TLA/TLAHUAC: 3 decisiones por confirmar; NO se fusionan solas');
ok(A.nodos.get('7|7.2.2').nombre === 'AH' && A.nodos.get('7|7.2.2').nombres.has('AHR'), 'T7 «AHR» se conserva literal (sin inventar equivalencia)');
ok(A.nodos.get('8|8.1.2') && A.nodos.get('8|8.1.2').padreKey === '8|8.1', 'T8 8.1.2 MEZZANINE es subnivel de 8.1');
ok(A.nodos.get('7|7.2').fuente.hc === 22, 'T9 el HC de 7.2 en la fuente acumula sus subniveles (22, igual que el total de la captura)');
const v = (t) => A.valores.find((x) => x.texto === t);
ok(v('PERSONA UNO RESPONSABLE').decision.propuesta === 'trabajador' && v('PERSONA UNO RESPONSABLE').persona.id === 'per1', 'T10 8.3: la persona con HC 1 se propone como trabajador (luego puede marcarse responsable y trabajador)');
ok(v('SOLDADORES').decision.propuesta === 'grupo' && !v('SOLDADORES').decision.bloqueante, 'T11 «SOLDADORES» se propone como grupo sin responsable');
ok(!v('PERSONA SIN FICHA').decision.bloqueante && v('PERSONA SIN FICHA').decision.elegido === 'trabajador' && v('PERSONA SIN FICHA').decision.categoria === 'sin_ficha', 'T12 persona sin ficha: se conserva sola como pendiente de vincular (EJ-012d: sin preguntar; no se inventa responsable)');
ok(v('CANCUN').decision.bloqueante && !v('CANCUN').decision.elegido, 'T13 «CANCUN» (HC 21) solo se SUGIERE; nada se decide solo');
ok(N.pendientes(A).length > 0, 'T14 hay decisiones pendientes: la importación no se puede confirmar todavía');
ok(A.proyectos.get('7').existente && A.proyectos.get('7').existente.id === 'p7' && A.proyectos.get('7').empresa_id === 'eR', 'T15 «7. PINTURA» = «07. PINTURA» existente (clave 7 = 07) y toma la empresa operativa ROSMA');

// Decisiones: 8.3 responsable y trabajador; alias «mismo»; CANCUN/COZUMEL localidad; demás propuesta
A.decisiones.forEach((d) => { if (!d.elegido) d.elegido = d.propuesta; });
v('PERSONA UNO RESPONSABLE').decision.elegido = 'responsable_y_trabajador';
v('CANCUN').decision.elegido = 'subnivel'; v('COZUMEL').decision.elegido = 'subnivel';
ok(N.conflictos(A).length === 0, 'T16 sin conflictos de responsables');
const plan = N.construirPlan(A, ctx0, {});
const R = N.resumenPlan(plan);
ok(plan.alias.filter((a) => ['TEXCOCO', 'AHR', 'TLAHUAC'].includes(a.texto)).length === 3, 'T17 con «mismo nivel» confirmado: los segundos nombres quedan como nombres alternos');
ok(plan.responsables.length === 1 && plan.responsables[0].personal_id === 'per1', 'T18 8.3 tiene responsable (persona con ficha)');
const asig1 = plan.asignaciones.find((a) => a.personal_id === 'per1');
ok(asig1 && asig1.tipo === 'principal', 'T19 …y además queda asignada como trabajadora (contará una vez en el HC)');
ok(plan.asignaciones.some((a) => a.personal_id === 'per2') && plan.asignaciones.some((a) => a.personal_id === 'per3') && !plan.responsables.some((r) => plan.nodos.find((n) => n.ref === r.nodo_ref).clave === '8.5'), 'T20 trabajadores sueltos de 8.5 sin inventar responsable');
ok(plan.nodos.some((n) => n.clave === '8.5-VIGILANCIA' && n.tipo === 'grupo') && plan.nodos.some((n) => n.clave === '8.4-CANCUN'), 'T21 grupos y localidades como niveles solo por decisión');
ok(plan.pendientes.length === 1 && plan.pendientes[0].texto === 'PERSONA SIN FICHA' && plan.pendientes[0].rol === 'trabajador' && plan.pendientes[0].fuente[0]['III. ENCARGADO'] === 'PERSONA SIN FICHA', 'T22 trabajador sin ficha → pendiente de vincular con su fila original íntegra');
ok(plan.filas.length === 15 && plan.resumen.fuente_por_nivel['07 / 7.2'].hc === 22, 'T23 el plan lleva la fuente íntegra (filas, HC e importes por nivel)');
// «distinto» en vez de «mismo»: se crea otro nivel, nada se fusiona
dAlias[0].elegido = 'distinto';
const plan2 = N.construirPlan(A, ctx0, {});
ok(plan2.nodos.some((n) => n.clave === '7.2.1·B' && n.nombre === 'TEXCOCO') && !plan2.alias.some((a) => a.texto === 'TEXCOCO'), 'T24 si se elige «distintos», se crea 7.2.1·B y no hay alias');
dAlias[0].elegido = 'mismo';

// --- Nivel existente con otro nombre en BeeHuman
const ctx1 = Object.assign({}, ctx0, { nodos: [{ id: 'n72', proyecto_id: 'p7', padre_id: null, nivel: 1, clave: '7.2', nombre: 'COORDINADOR AB12', tipo: 'area', activo: true }] });
const A1 = N.analizarTablaDinamica(aoa, 1, ctx1, 'captura.xlsx');
const dEx = A1.decisiones.find((d) => d.tipo === 'nombre_existente');
ok(dEx && dEx.bloqueante && dEx.propuesta === 'conservar', 'T25 misma clave con otro nombre en BeeHuman: decisión obligatoria (no se renombra solo)');
A1.decisiones.forEach((d) => { if (!d.elegido) d.elegido = d.propuesta; }); dEx.elegido = 'renombrar';
const p1 = N.construirPlan(A1, ctx1, {});
const n72 = p1.nodos.find((n) => n.id === 'n72');
ok(n72.renombrar && n72.nombre === 'PINTURA' && p1.alias.some((a) => a.nodo_ref === n72.ref && a.texto === 'COORDINADOR AB12'), 'T26 «renombrar»: cambia el nombre (historial) y conserva el anterior como alterno');

// --- Árbol y acumulados
const ctxA = {
  proyectos: [{ id: 'p8', nombre: '08. OBRA', clave: '8', empresa_id: 'eR' }], empresas: [{ id: 'eR', nombre: 'ROSMA' }],
  localidades: [{ id: 'lH', nombre: 'HUATULCO' }, { id: 'lC', nombre: 'COZUMEL' }], personal,
  nodos: [{ id: 'a', proyecto_id: 'p8', padre_id: null, nivel: 1, clave: '8.3', nombre: 'HUATULCO', tipo: 'area', localidad_id: 'lH', activo: true },
    { id: 'b', proyecto_id: 'p8', padre_id: 'a', nivel: 2, clave: '8.3-SOLDADORES', nombre: 'SOLDADORES', tipo: 'grupo', activo: true },
    { id: 'c', proyecto_id: 'p8', padre_id: null, nivel: 1, clave: '8.5', nombre: 'TRACTOS', tipo: 'area', activo: true }],
  responsables: [{ nodo_id: 'a', personal_id: 'per1', hasta: null }],
  asignaciones: [{ personal_id: 'per1', nodo_id: 'a', tipo: 'principal', hasta: null }, { personal_id: 'per2', nodo_id: 'b', tipo: 'principal', hasta: null },
    { personal_id: 'per3', nodo_id: 'b', tipo: 'principal', hasta: null, localidad_id: 'lC' }, { personal_id: 'per4', nodo_id: 'c', tipo: 'principal', hasta: null },
    { personal_id: 'per2', nodo_id: 'c', tipo: 'temporal', hasta: null }, { personal_id: 'per5', nodo_id: 'c', tipo: 'principal', hasta: '2026-01-01' }]
};
const T = N.construirArbol(ctxA, {});
const proy = T.raices[0].hijos[0]; const a = proy.hijos.find((x) => x.id === 'a'); const b = a.hijos[0]; const c = proy.hijos.find((x) => x.id === 'c');
ok(a.hc === 3 && a.hcDirecto === 1, 'T27 8.3: HC 3 = responsable que también trabaja (1) + 2 del grupo; el responsable cuenta UNA vez');
ok(b.responsable && b.responsable.heredado && b.responsable.personal_id === 'per1', 'T28 el grupo hereda el responsable de 8.3 (sin copiarlo)');
ok(b.localidad && b.localidad.heredada && b.localidad.nombre === 'HUATULCO', 'T29 el grupo hereda la localidad de 8.3');
ok(c.responsable === null && c.hc === 1, 'T30 8.5 sin responsable, con trabajador suelto (HC 1)');
ok(c.otras === 1 && proy.hc === 4 && T.total === 4, 'T31 la temporal no duplica el HC (proyecto 4, total 4); se ve aparte');
ok(T.sinAsignar === 2, 'T32 personas activas sin asignación principal vigente: 2 (la de asignación terminada cuenta como sin asignar)');
const L = N.porLocalidad(ctxA);
ok(L.find((x) => x.localidad === 'HUATULCO').hc === 2 && L.find((x) => x.localidad === 'COZUMEL').hc === 1, 'T33 por localidad: la excepción de la persona manda sobre la del nivel');
ok(N.claveComparable('01') === '1' && N.claveComparable('7.02') === '7.2' && N.separarClave('7.2.1 TEX').clave === '7.2.1', 'T34 claves: 01 = 1; 7.02 = 7.2; «7.2.1 TEX» → 7.2.1');

// --- Formato canónico
const can = [['PROYECTO_CLAVE', 'PROYECTO', 'EMPRESA_OPERATIVA', 'CLAVE', 'NOMBRE', 'CLAVE_PADRE', 'TIPO', 'LOCALIDAD', 'RESPONSABLE', 'ALIAS'],
  ['7', 'PINTURA', 'ROSMA', '7.2.1', 'TEXCOCO', '7.2', 'localidad', 'TEXCOCO', '', 'TEX'],
  ['7', 'PINTURA', 'ROSMA', '7.2', 'PINTURA', '', 'area', '', '1', '']];
const ac = N.detectarFormato(can); const AC = N.analizarCanonico(can, ac.fila, ctx0, 'plantilla.xlsx', [['NUMERO_INTERNO', 'PROYECTO_CLAVE', 'CLAVE', 'TIPO', 'DESDE', 'HASTA', 'LOCALIDAD'], ['2', '7', '7.2.1', 'temporal', '01/02/2027', '', '']]);
ok(ac.formato === 'canonico' && AC.nodos.get('7|7.2.1').padreKey === '7|7.2', 'T35 plantilla: hijo antes que padre en el archivo también funciona');
ok(AC.errores.some((e) => /temporal necesita HASTA/.test(e)), 'T36 plantilla: una temporal sin HASTA es error');
const pc = N.construirPlan(AC, ctx0, {});
ok(pc.responsables.length === 1 && pc.responsables[0].personal_id === 'per1' && pc.alias.some((x) => x.texto === 'TEX'), 'T37 plantilla: responsable por número interno y alias');

// --- Excel de Erik (codificado), si se pasa la ruta
const ruta = process.argv[2];
if (ruta) {
  const XLSX = require(process.env.XLSX_MOD || 'xlsx');
  const wb = XLSX.readFile(ruta);
  const hoja = wb.Sheets['Clasificación propuesta'];
  const ae = XLSX.utils.sheet_to_json(hoja, { header: 1, defval: '' });
  const ctxE = { proyectos: ['01. OPERACIÓN', '02. EVENTOS ESPECIALES', '03. CARPINTERIA', '04. PERSONAL ESPECIAL', '05. SOLDADORES', '06. TALLER TLAHUAC', '07. PINTURA', '08. OBRA', '09. OPERADORES SAMA', '10. OPERADORES NUBA'].map((n, i) => ({ id: 'P' + i, nombre: n })), nodos: [], personal: [], localidades: [], empresas: [{ id: 'g', nombre: 'GEMSA' }, { id: 'r', nombre: 'ROSMA' }] };
  const AE = N.analizarTablaDinamica(ae, N.detectarFormato(ae).fila, ctxE, 'estructura_ejercicio_codificada.xlsx');
  ok(AE.errores.length === 0 && AE.filas.length === 56, 'E1 Excel de Erik (codificado): 56 filas sin errores');
  ok([...AE.proyectos.values()].every((p) => p.existente), 'E2 los 10 proyectos se reconocen contra los ya capturados (1 = 01 … 10)');
  ok(AE.nodos.size === 27 && AE.nodos.get('4|4.1').nombre === 'LIMPIEZA', 'E3 27 niveles con su clave original (4.1 LIMPIEZA, …)');
  ok(AE.decisiones.filter((d) => d.tipo === 'localidad' && d.nodo === '4|4.1').length === 3, 'E4 4.1 LIMPIEZA: AVENA 630, BÚNKER y TLAHUAC son decisiones (no niveles automáticos)');
  ok(AE.nodos.get('1|1.1').localidad === 'GDL' && AE.nodos.get('6|6.1').localidad === 'TLAHUAC', 'E5 localidad común de un nivel se propone en el nivel (heredable)');
  ok(AE.valores.filter((x) => x.texto === 'BECARIOS' || x.texto === 'VIGILANCIA').every((x) => x.decision.propuesta === 'grupo'), 'E6 BECARIOS y VIGILANCIA: grupos sin responsable');
  AE.decisiones.forEach((d) => { if (!d.elegido) d.elegido = d.propuesta; });
  const pe = N.construirPlan(AE, ctxE, {}); const re = N.resumenPlan(pe);
  ok(re.proyectosNuevos === 0 && re.proyectosActualizados === 10 && re.nivelesNuevos >= 27, 'E7 plan: 0 proyectos nuevos, 10 completan su clave, ' + re.nivelesNuevos + ' niveles nuevos');
}

// --- EJ-012c: comportamientos nuevos
{
  const XLSX = require(process.env.XLSX_MOD || 'xlsx');
  const ruta2 = process.argv[2];
  if (ruta2) {
    const ae = XLSX.utils.sheet_to_json(XLSX.readFile(ruta2).Sheets['Clasificación propuesta'], { header: 1, defval: '' });
    const ctxE = { proyectos: ['01. OPERACIÓN', '02. EVENTOS ESPECIALES', '03. CARPINTERIA', '04. PERSONAL ESPECIAL', '05. SOLDADORES', '06. TALLER TLAHUAC', '07. PINTURA', '08. OBRA', '09. OPERADORES SAMA', '10. OPERADORES NUBA'].map((n, i) => ({ id: 'P' + i, nombre: n })), nodos: [], personal: [], localidades: [], empresas: [{ id: 'g', nombre: 'GEMSA' }, { id: 'r', nombre: 'ROSMA' }] };
    const B = N.analizarTablaDinamica(ae, 0, ctxE, 'codificado.xlsx');
    const dEmp = B.decisiones.filter((d) => d.tipo === 'empresa');
    ok(dEmp.length === 10 && dEmp.every((d) => d.bloqueante && d.propuesta === null && !d.elegido), 'C1 empresa operativa: 10 proyectos por decidir, sin propuesta inventada (SAMA y NUBA incluidos)');
    ok(N.construirPlan(B, ctxE).proyectos.every((p) => !p.empresa_id), 'C2 sin elegir, ningún proyecto recibe empresa');
    const p72 = B.valores.find((x) => x.nodo === '7|7.2');
    ok(p72 && p72.decision.propuesta === 'responsable' && p72.decision.bloqueante && !p72.decision.elegido, 'C3 nombre repetido en 7.2: SUGIERE responsable, queda por confirmar');
    ok(N.construirPlan(B, ctxE).proyectos.find((p) => p.id === 'P0').clave === '01', 'C4 la clave respeta el formato de BeeHuman («01», no «1»)');
    const locs = B.decisiones.filter((d) => d.tipo === 'localidad');
    const dl = (L) => locs.find((d) => d.localidad === L);
    ok(dl('AVENA 630').propuesta === 'asignacion' && dl('BÚNKER (AUTÓDROMO)').propuesta === 'clasificacion' && dl('TEX').propuesta === 'clasificacion', 'C5 localidades: persona única → particular; fila sin persona o misma persona con varias → clasificación del nivel');
    ok(/fila \d+: encargado/.test(dl('TEX').detalle) && /Localidad inferida de clave/.test(dl('TEX').detalle), 'C6 cada localidad muestra su origen (fila, encargado y nota del archivo)');
    ok(dl('TEX').opciones.some((o) => o[0] === 'igual:TEXCOCO') && dl('AH').opciones.some((o) => o[0] === 'igual:AHR') && !dl('AH').opciones.some((o) => o[0] === 'igual:TLAHUAC'), 'C7 TEX/TEXCOCO y AH/AHR se ofrecen como «posible mismo punto» (no AH/TLAHUAC)');
    B.decisiones.forEach((d) => { if (!d.elegido) d.elegido = d.tipo === 'empresa' ? (d.titulo.match(/0[1-5]\./) ? 'g' : 'r') : d.propuesta; });
    let pb = N.construirPlan(B, ctxE);
    ok(pb.nodos.some((n) => n.clave === '7.2-TEX') && pb.nodos.some((n) => n.clave === '7.2-TEXCOCO') && !pb.alias.some((a) => a.texto === 'TEX'), 'C8 sin confirmar «mismo punto», TEX y TEXCOCO se conservan por separado (sin fusión)');
    ok(pb.proyectos.every((p) => p.empresa_id), 'C9 con empresa elegida en cada proyecto, todos la llevan');
    ok(pb.pendientes.filter((p) => p.rol === 'trabajador').length === 44 && pb.pendientes.every((p) => p.filas.length && p.fuente.length === p.filas.length), 'C10 «conservar como pendientes» en bloque: 44 trabajadores, cada uno con sus filas originales');
    ok(pb.pendientes.filter((p) => p.rol === 'responsable').length === 2, 'C11 responsables sugeridos y aceptados sin ficha → 2 responsables pendientes de vincular');
    const c = pb.resumen.conciliacion;
    ok(c.filas_archivo === 56 && c.sin_destino === 0 && Object.values(c.por_tipo).reduce((a, b) => a + b, 0) === 56, 'C12 conciliación: 56 filas, 0 sin destino, la suma por tipo cuadra');
    ok(pb.resumen.traza.length === 56 && pb.resumen.traza.every((t) => t['Nivel destino en BeeHuman']), 'C13 traza: cada fila del Excel tiene su nivel destino');
    ok(pb.nodos.some((n) => n.clave === '5.5') && pb.nodos.some((n) => n.clave === '5.5-BECARIOS'), 'C14 5.5 BECARIOS › BECARIOS: se conserva la repetición');
    dl('TEX').elegido = 'igual:TEXCOCO';
    pb = N.construirPlan(B, ctxE);
    const trTex = pb.resumen.traza.find((t) => t['Localidad (archivo)'] === 'TEX');
    ok(!pb.nodos.some((n) => n.clave === '7.2-TEX') && pb.alias.some((a) => a.texto === 'TEX') && /TEXCOCO/.test(trTex['Localidad en BeeHuman']), 'C15 al confirmar «mismo punto», TEX se guarda como nombre alterno de TEXCOCO y la traza lo muestra');
    const wb = N.libroConciliacion(XLSX, B, pb);
    ok(['Resumen', 'Traza por fila', 'Niveles', 'Pendientes de vincular', 'Localidades', 'Decisiones'].every((h) => wb.SheetNames.includes(h)) && XLSX.utils.sheet_to_json(wb.Sheets['Traza por fila']).length === 56, 'C16 Excel de conciliación con 6 hojas y 56 filas de traza');
  }
  // Árbol con pendientes y sugerencias
  const ctxP = { proyectos: [{ id: 'p', nombre: '07. PINTURA', clave: '07' }], empresas: [], localidades: [], personal: [P('x1', 'JUAN PEREZ LOPEZ'), P('x2', 'JUAN PEREZ')],
    nodos: [{ id: 'n', proyecto_id: 'p', padre_id: null, nivel: 1, clave: '7.2', nombre: 'PINTURA', activo: true }, { id: 'm', proyecto_id: 'p', padre_id: 'n', nivel: 2, clave: '7.2-TEX', nombre: 'TEX', activo: true }],
    responsables: [], asignaciones: [], pendientes: [{ id: 'q1', nodo_id: 'n', texto: 'COORDINADOR AB12', rol: 'responsable', estado: 'pendiente' }, { id: 'q2', nodo_id: 'm', texto: 'PERSONA 30', rol: 'trabajador', estado: 'pendiente' }, { id: 'q3', nodo_id: 'm', texto: 'PERSONA 31', rol: 'trabajador', estado: 'vinculado' }] };
  const TP = N.construirArbol(ctxP, {}); const n72 = TP.raices[0].hijos[0].hijos[0];
  ok(n72.responsable.pendiente && n72.pend === 1 && n72.hc === 0 && TP.pendientes === 1, 'C17 árbol: responsable pendiente visible, pendientes contados aparte (no en HC); los vinculados ya no cuentan');
  const sg = N.sugerencias('PEREZ JUAN', ctxP.personal);
  ok(sg[0].persona.id === 'x2' && sg[0].exacto && sg[1].persona.id === 'x1' && !sg[1].exacto, 'C18 sugerencias para vincular: exacta primero, luego parcial');
}
console.log(`RESUMEN|PASA ${pasa}|FALLA ${falla}`);
process.exit(falla ? 1 : 0);
