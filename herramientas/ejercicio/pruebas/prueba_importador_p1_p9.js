// BeeHuman · EJ-012d · Pruebas P1–P9 del importador compacto (Node).
// Uso: NODE_PATH=<node_modules con xlsx> node prueba_importador_p1_p9.js <estructura_ejercicio_codificada.xlsx>
// Datos: solo códigos y nombres ficticios. El archivo A es una RÉPLICA con códigos de la captura «II. RESUMEN POR PROYECTO»
// (filas visibles + una fila sintética de NUBA); se sustituirá por la hoja real transformada cuando Erik la entregue.
'use strict';
const XLSX = require('xlsx');
const N = require('../../../app/estructura_nucleo.js');
let pasa = 0, falla = 0;
const ok = (c, t, extra) => { if (c) { pasa++; console.log('OK   ', t); } else { falla++; console.log('FALLA', t, extra !== undefined ? JSON.stringify(extra) : ''); } };
const ruta = process.argv[2]; if (!ruta) { console.log('Falta la ruta del Excel codificado'); process.exit(2); }

// ---------- contexto: cliente del ejercicio (proyectos 01–10 sin clave, empresas GEMSA y ROSMA; SAMA y NUBA NO registradas)
const G = 'emp-gemsa', R = 'emp-rosma';
const ctxBase = () => ({
  proyectos: ['01. OPERACIÓN', '02. EVENTOS ESPECIALES', '03. CARPINTERIA', '04. PERSONAL ESPECIAL', '05. SOLDADORES', '06. TALLER TLAHUAC', '07. PINTURA', '08. OBRA', '09. OPERADORES SAMA', '10. OPERADORES NUBA'].map((n, i) => ({ id: 'p' + (i + 1), nombre: n, clave: null, empresa_id: null })),
  nodos: [], alias: [], responsables: [], asignaciones: [], pendientes: [], reglas: [], localidades: [], personal: [],
  empresas: [{ id: G, nombre: 'GEMSA' }, { id: R, nombre: 'ROSMA' }]
});
// Simula en memoria lo que haría estructura_importar (para probar la reimportación sin base de datos).
let seq = 0; const nid = (p) => p + '-' + (++seq);
function aplicarPlan(ctx, plan) {
  const m = new Map();
  plan.localidades.forEach((l) => { let x = ctx.localidades.find((y) => N.normEnc(y.nombre) === N.normEnc(l.nombre)); if (!x) { x = { id: nid('loc'), nombre: l.nombre.toUpperCase() }; ctx.localidades.push(x); } m.set(l.ref, x.id); });
  plan.proyectos.forEach((p) => { if (p.id) { const x = ctx.proyectos.find((y) => y.id === p.id); if (p.accion === 'actualizar') { x.clave = x.clave || p.clave; x.empresa_id = p.empresa_id || x.empresa_id; x.empresa_pendiente = x.empresa_id ? null : (p.empresa_pendiente || x.empresa_pendiente); } m.set(p.ref, x.id); } else { const x = { id: nid('p'), nombre: p.nombre, clave: p.clave, empresa_id: p.empresa_id, empresa_pendiente: p.empresa_id ? null : p.empresa_pendiente }; ctx.proyectos.push(x); m.set(p.ref, x.id); } });
  plan.nodos.forEach((n) => { if (n.id) { if (n.accion === 'actualizar') { const x = ctx.nodos.find((y) => y.id === n.id); if (n.renombrar) x.nombre = n.nombre; if (n.localidad_ref && !x.localidad_id) x.localidad_id = m.get(n.localidad_ref); } m.set(n.ref, n.id); } else { const x = { id: nid('n'), proyecto_id: m.get(n.proyecto_ref), padre_id: n.padre_ref ? m.get(n.padre_ref) : null, nivel: n.nivel, clave: n.clave, nombre: n.nombre, tipo: n.tipo || 'area', localidad_id: n.localidad_ref ? m.get(n.localidad_ref) : null, activo: true }; ctx.nodos.push(x); m.set(n.ref, x.id); } });
  plan.alias.forEach((a) => ctx.alias.push({ nodo_id: m.get(a.nodo_ref), texto: a.texto.toUpperCase() }));
  plan.responsables.forEach((r) => ctx.responsables.push({ nodo_id: m.get(r.nodo_ref), personal_id: r.personal_id || null, externo: r.externo || null, hasta: null }));
  plan.asignaciones.forEach((a) => ctx.asignaciones.push({ personal_id: a.personal_id, nodo_id: m.get(a.nodo_ref), tipo: a.tipo, hasta: null }));
  plan.pendientes.forEach((p) => ctx.pendientes.push({ id: nid('q'), nodo_id: m.get(p.nodo_ref), texto: p.texto.toUpperCase(), rol: p.rol, estado: 'pendiente' }));
  (plan.reglas || []).forEach((r) => { ctx.reglas = ctx.reglas.filter((x) => !(x.tipo === r.tipo && x.contexto === r.contexto && x.origen === r.origen)); ctx.reglas.push(Object.assign({ activo: true }, r)); });
  return ctx;
}
const hojasDe = (wb) => wb.SheetNames.map((n) => ({ nombre: n, aoa: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }) }));
const libroCod = XLSX.readFile(ruta);
const crear = (plan) => plan.nodos.filter((n) => n.accion === 'crear');

// Respuestas de Erik simuladas para la prueba (no son decisiones reales): empresas 01–05 GEMSA y 06–10 ROSMA; responsables sí;
// puntos dentro del área sí; localidad propia sí; TEX/TEXCOCO mismo, AH/AHR distinto.
function contestar(A, empresaPor) {
  A.preguntas.forEach((q) => {
    if (q.tipo === 'empresa') q.miembros.forEach((id) => { const d = A.decisiones.find((x) => x.id === id); N.responder(A, q.id, empresaPor(d.titulo), id); });
    else if (q.tipo === 'pares') A.pares.forEach((p) => N.responder(A, q.id, /^TEX/.test(p.a) || /^TEX/.test(p.b) || /^TLA/.test(p.a) ? true : false, p.id));
    else if (q.tipo === 'patron') N.responder(A, q.id, q.opciones[0][0]);
  });
}
const empresaPor = (t) => (/^0?[1-5]\b|^0[1-5]\./.test(t) ? G : R);

// ================= P1–P2: réplica A (tabla por proyecto con empresa en la columna PARA RESUMEN GENERAL)
const cab = ['PARA RESUMEN GENERAL', 'I. PROYECTO', 'II. ESTRUCTURA', 'III. ENCARGADO', 'HC', 'IMSS', 'TRANSFERENCIAS', 'EFECTIVO', 'NETO TOTAL'];
const aoaA = [['II. RESUMEN SEMANAL POR PROYECTO', '', '', '', '', '', '', '', 'SEMANA 51'], cab,
  ['GEMSA', '5. SOLDADORES', '5.2 RABON', 'PERSONA 29', 1, 2567.60, 0, 0, 2567.60],
  ['', '', 'Total 5.2 RABON', '', 4, 11340.63, 892.87, 0, 12233.51],
  ['', '', '5.3 OPERADORES', 'PERSONA 33', 1, 2742.12, 0, 0, 2742.12],
  ['', '', '5.4 MONTACARGAS', 'PERSONA 34', 1, 2045.09, 0, 0, 2045.09],
  ['', '', '5.5 BECARIOS', 'BECARIOS', 5, 0, 3958.33, 0, 3958.33],
  ['', 'Total 5. SOLDADORES', '', '', 14, 27237.15, 4851.21, 0, 32088.35],
  ['Total GEMSA', '', '', '', 177, 0, 0, 0, 0],
  ['ROSMA', '6. TALLER TLAHUAC', '6.1 EQUIPO A', 'COORDINADOR AA01', 5, 11187.38, 4442.62, 0, 15630.00],
  ['', '', '6.2 EQUIPO B', 'COORDINADOR AA02', 24, 67569.35, 10575.34, 14700.00, 92844.69],
  ['', '', '6.3 VIGILANCIA', 'VIGILANCIA', 2, 5599.80, 0, 0, 5599.80],
  ['', '', '6.4 ELECTRICO', 'PERSONA 37', 1, 3401.81, 0, 0, 3401.81],
  ['', '7. PINTURA', '7.2 PINTURA', '7.2.1 TEX', 5, 10423.38, 0, 0, 10423.38],
  ['', '', '', '7.2.1 TEXCOCO', 4, 0, 0, 10400.00, 10400.00],
  ['', '', '', '7.2.2 AH', 5, 10674.64, 0, 0, 10674.64],
  ['', '', '', '7.2.2 AHR', 3, 0, 0, 7200.00, 7200.00],
  ['', '', '', '7.2.3 TLA', 2, 4434.33, 0, 0, 4434.33],
  ['', '', '', '7.2.3 TLAHUAC', 3, 0, 0, 6000.00, 6000.00],
  ['', '', 'Total 7.2 PINTURA', '', 22, 25532.35, 0, 23600.00, 49132.35],
  ['', '8. OBRA', '8.1 REMODELACION', '8.1.2 MEZZANINE', 10, 53484.35, 718.66, 0, 54203.01],
  ['', '', '8.2 MONTACARGAS', 'PERSONA 40', 1, 2535.73, 35.72, 0, 2571.45],
  ['', '', '8.3 HUATULCO', 'PERSONA 41', 1, 4769.55, 0, 0, 4769.55],
  ['', '', '', 'SOLDADORES', 10, 35376.77, 1203.91, 0, 36580.68],
  ['', '', '8.4 CANCUN', 'CANCUN', 21, 40855.07, 0, 0, 40855.07],
  ['', '', '', 'COZUMEL', 1, 2205.28, 0, 0, 2205.28],
  ['Total ROSMA', '', '', '', 98, 252517.42, 16976.25, 38300, 307793.68],
  ['SAMA', '9. OPERADORES SAMA', '9.1 TRACTOS', 'PERSONA 43', 1, 3856.26, 0, 0, 3856.26],
  ['', '', '', 'PERSONA 44', 1, 3671.10, 0, 0, 3671.10],
  ['NUBA', '10. OPERADORES NUBA', '10.1 GRUA', 'PERSONA 11', 1, 3000, 0, 0, 3000]];
{
  const ctx = ctxBase();
  const A = N.analizarLibro([{ nombre: 'II. RESUMEN POR PROYECTO', aoa: aoaA }], ctx, 'replica_A.xlsx');
  const P = (k) => A.proyectos.get(k);
  ok(P('5').empresa_id === G && P('6').empresa_id === R && P('7').empresa_id === R && P('8').empresa_id === R, 'P1 empresa operativa tomada del archivo: 5 → GEMSA; 6, 7, 8 → ROSMA');
  ok(P('9').empresaPendiente === 'SAMA' && !P('9').empresa_id && P('10').empresaPendiente === 'NUBA' && !P('10').empresa_id, 'P1 SAMA y NUBA no están en el catálogo → «por completar» con su texto, sin inventar');
  ok(!A.preguntas.some((q) => q.tipo === 'empresa') && A.errores.length === 0, 'P1 sin pregunta de empresa y sin bloquear los demás registros');
  ['7|7.2.1', '7|7.2.2', '7|7.2.3', '8|8.1.2'].forEach((k) => ok(A.nodos.has(k), `P2 subnivel ${k.split('|')[1]} reconocido por su clave`));
  const q = A.preguntas.find((x) => x.tipo === 'pares');
  ok(q && A.pares.length === 3 && A.pares.map((p) => p.nombres.join('/')).sort().join(' ; ') === 'AH/AHR ; TEX/TEXCOCO ; TLA/TLAHUAC', 'P2 TEX/TEXCOCO, AH/AHR y TLA/TLAHUAC: 3 pares en UNA pregunta', A.pares.map((p) => p.nombres));
  ok(A.nodos.get('7|7.2').fuente.hc === 22 && Math.abs(A.nodos.get('7|7.2.1').fuente.montos['IMSS'] - 10423.38) < 0.01 && A.nodos.get('7|7.2.1').fuente.montos['EFECTIVO'] === 10400, 'P2 HC (22) e importes de la fuente conservados');
  ok(A.preguntas.length <= 6, `P2 réplica A: ${A.preguntas.length} pregunta(s) (≤ 6)`, A.preguntas.map((x) => x.titulo));
  contestar(A, empresaPor);
  const plan = N.construirPlan(A, ctx);
  ok(N.pendientes(A).length === 0 && plan.proyectos.find((p) => p.id === 'p9').empresa_pendiente === 'SAMA' && !plan.proyectos.find((p) => p.id === 'p9').empresa_id, 'P1 el plan guarda la empresa pendiente («SAMA») y no asigna ninguna');
  ok(plan.resumen.conciliacion.sin_destino === 0, 'P2 conciliación de A: 0 filas sin destino');
}

// ================= P3–P4: archivo codificado (libro completo, 2 hojas) — primera importación y repetición
let planP3, AP3; const ctx = ctxBase();
{
  const A = N.analizarLibro(hojasDe(libroCod), ctx, 'estructura_ejercicio_codificada.xlsx');
  ok(A.hojas.filter((h) => h.usada).length === 1 && A.hojas.some((h) => !h.usada && /otra versión/.test(h.tipo)), 'P3 de las 2 hojas se usa una; la otra se reconoce como otra versión y no duplica', A.hojas.map((h) => h.nombre + ': ' + h.tipo));
  ok(A.preguntas.length <= 6, `P3 primera importación: ${A.preguntas.length} pregunta(s) (≤ 6; antes 66)`, A.preguntas.map((q) => q.titulo));
  console.log('      Preguntas:', A.preguntas.map((q) => '«' + q.titulo + '»').join(' | '));
  ok(N.pendientes(A).length > 0 && !A.decisiones.some((d) => d.tipo === 'tercero' && d.categoria === 'sin_ficha' && d.bloqueante), 'P3 los 44 sin ficha NO son preguntas (se conservan solos); sí hay preguntas por patrón');
  contestar(A, empresaPor);
  ok(N.pendientes(A).length === 0, 'P3 contestando las preguntas por patrón no queda nada pendiente');
  planP3 = N.construirPlan(A, ctx); AP3 = A;
  const R = N.resumenPlan(planP3);
  ok(R.pendientesTrabajador === 44 && R.pendientesResponsable === 2 && planP3.resumen.conciliacion.sin_destino === 0 && planP3.resumen.conciliacion.filas_archivo === 56, 'P3 resultado: 44 trabajadores y 2 responsables pendientes, 56 filas con destino', R);
  ok(planP3.reglas.length > 0 && planP3.reglas.every((r) => ['tercero', 'localidad', 'par', 'columna'].includes(r.tipo)), `P3 se recuerdan ${planP3.reglas.length} decisión(es) del cliente`);
  ok(planP3.alias.some((a) => a.texto === 'TEX') && planP3.nodos.some((n) => n.clave === '7.2-AH') && planP3.nodos.some((n) => n.clave === '7.2-AHR'), 'P3 TEX se une a TEXCOCO (confirmado) y AH/AHR quedan separados (dijo que no)');
}
{
  aplicarPlan(ctx, planP3);
  const A2 = N.analizarLibro(hojasDe(libroCod), ctx, 'estructura_ejercicio_codificada.xlsx');
  const p2 = N.construirPlan(A2, ctx);
  ok(A2.preguntas.length === 0, `P4 repetir el mismo archivo: ${A2.preguntas.length} preguntas (= 0)`, A2.preguntas.map((q) => q.titulo));
  ok(crear(p2).length === 0 && p2.nodos.every((n) => n.accion === 'referencia') && p2.proyectos.every((p) => p.accion === 'referencia'), 'P4 0 áreas nuevas y todo «sin cambio»', crear(p2).map((n) => n.clave));
  ok(p2.pendientes.length === 0 && p2.alias.length === 0 && p2.responsables.length === 0 && p2.asignaciones.length === 0, 'P4 0 pendientes, alias, responsables o asignaciones duplicados', { pend: p2.pendientes.map((x) => x.texto), alias: p2.alias.map((x) => x.texto) });
  ok(N.pendientes(A2).length === 0 && A2.decisiones.filter((d) => d.porRegla).length > 0, `P4 ${A2.decisiones.filter((d) => d.porRegla).length} decisión(es) tomadas de lo aprendido`);
  // Las reglas son del cliente: otro cliente (contexto sin reglas) vuelve a preguntar
  const otro = ctxBase();
  const A3 = N.analizarLibro(hojasDe(libroCod), otro, 'x.xlsx');
  ok(A3.preguntas.length > 0 && A3.decisiones.filter((d) => d.porRegla).length === 0, 'P4 lo aprendido no se aplica a otro cliente (sus reglas no están en su contexto)');
}

// ================= P5: el Excel de conciliación como fuente produce el mismo árbol
{
  const wb = N.libroConciliacion(XLSX, AP3, planP3);
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }); const wb2 = XLSX.read(buf, { type: 'buffer' });
  const A = N.analizarLibro(hojasDe(wb2), ctxBase(), 'BeeHuman_conciliacion.xlsx');
  const usada = A.hojas.filter((h) => h.usada).map((h) => h.nombre);
  ok(usada.length === 1 && usada[0] === 'Traza por fila', 'P5 del Excel de conciliación se usa la hoja «Traza por fila» (las demás no tienen las columnas)', A.hojas.map((h) => h.nombre + ': ' + h.tipo));
  contestar(A, empresaPor);
  const p = N.construirPlan(A, ctxBase());
  const firma = (pl) => crear(pl).map((n) => n.clave + ' ' + n.nombre).sort().join('|');
  const firmaP = (pl) => pl.pendientes.map((x) => x.rol + ':' + x.texto).sort().join('|');
  ok(firma(p) === firma(planP3), 'P5 mismas áreas que la importación original', [crear(p).length, crear(planP3).length]);
  ok(firmaP(p) === firmaP(planP3), 'P5 mismos pendientes de vincular');
}

// ================= P6: lista de personal ficticia típica (sin plantilla)
const aoaC = [['Núm. empleado', 'Nombre completo', 'Puesto', 'Obra', 'Área', 'Jefe inmediato', 'Sucursal', 'Empresa'],
  ['1001', 'ANA RUIZ PEREZ', 'SUPERVISORA', 'OBRA NORTE', 'PINTURA', 'ANA RUIZ PEREZ', 'MONTERREY', 'GEMSA'],
  ['1002', 'LUIS GOMEZ DIAZ', 'PINTOR', 'OBRA NORTE', 'PINTURA', 'ANA RUIZ PEREZ', 'MONTERREY', 'GEMSA'],
  ['1003', 'EVA SOTO LUNA', 'PINTORA', 'OBRA NORTE', 'PINTURA', 'ANA RUIZ PEREZ', 'SALTILLO', 'GEMSA'],
  ['', 'RAUL MENA CRUZ', 'AYUDANTE', 'OBRA NORTE', 'PINTURA', 'ANA RUIZ PEREZ', 'MONTERREY', 'GEMSA'],
  ['2001', 'JUAN VEGA RIOS', 'SOLDADOR', 'OBRA SUR', 'SOLDADURA', 'PEDRO LARA', 'PUEBLA', 'ROSMA'],
  ['2002', 'MARIA PAZ ORTA', 'SOLDADORA', 'OBRA SUR', 'SOLDADURA', 'PEDRO LARA', 'PUEBLA', 'ROSMA']];
{
  const ctxC = ctxBase(); ctxC.proyectos = [];
  ctxC.personal = [{ id: 'f1', nombre_completo: 'ANA RUIZ PEREZ', numero_interno_trabajador: '1001' }, { id: 'f2', nombre_completo: 'LUIS GOMEZ DIAZ', numero_interno_trabajador: '1002' }, { id: 'f5', nombre_completo: 'JUAN VEGA RIOS', numero_interno_trabajador: '2001' }];
  const A = N.analizarLibro([{ nombre: 'Personal', aoa: aoaC }], ctxC, 'lista.xlsx');
  ok(A.formato === 'lista' && A.mapeoAplicado.Personal.persona === 'Nombre completo' && A.mapeoAplicado.Personal.proyecto === 'Obra' && A.mapeoAplicado.Personal.estructura === 'Área' && A.mapeoAplicado.Personal.tercero === 'Jefe inmediato' && A.mapeoAplicado.Personal.localidad === 'Sucursal' && A.mapeoAplicado.Personal.numero === 'Núm. empleado', 'P6 columnas reconocidas sin plantilla (persona, obra, área, jefe, sucursal, número)', A.mapeoAplicado);
  ok(A.preguntas.length === 1 && A.preguntas[0].id === 'Q-jefe', `P6 una sola pregunta (la columna de jefe)`, A.preguntas.map((q) => q.titulo));
  ok([...A.proyectos.values()].every((p) => p.empresa_id), 'P6 empresa tomada del archivo (GEMSA / ROSMA)');
  N.responder(A, 'Q-jefe', 'responsable');
  const p = N.construirPlan(A, ctxC);
  ok(p.asignaciones.length === 3 && p.asignaciones.every((a) => ['f1', 'f2', 'f5'].includes(a.personal_id)), 'P6 las 3 personas con ficha (por número) quedan asignadas');
  ok(p.pendientes.filter((x) => x.rol === 'trabajador').map((x) => x.texto).sort().join('|') === 'EVA SOTO LUNA|MARIA PAZ ORTA|RAUL MENA CRUZ', 'P6 las 3 sin ficha quedan pendientes de vincular');
  ok(p.responsables.some((r) => r.personal_id === 'f1') && p.pendientes.some((x) => x.rol === 'responsable' && x.texto === 'PEDRO LARA'), 'P6 jefe con ficha → responsable (y sigue asignada como trabajadora); jefe sin ficha → responsable pendiente');
  const sal = p.asignaciones.find((a) => a.personal_id === 'f2'); const loc = p.nodos.find((n) => n.nombre === 'PINTURA');
  ok(p.pendientes.find((x) => x.texto === 'EVA SOTO LUNA').localidad_ref && !loc.localidad_ref, 'P6 la sucursal distinta (SALTILLO) queda como localidad propia de esa persona, sin preguntar');
}

// ================= P7: datos incompletos o distintos — no bloquean, no inventan, todo rastreable
const base = XLSX.utils.sheet_to_json(libroCod.Sheets['Clasificación propuesta'], { header: 1, defval: '' });
const quitarCol = (aoa, nombre) => { const j = aoa[0].indexOf(nombre); return aoa.map((r) => r.filter((_, i) => i !== j)); };
const variantes = {
  'sin localidad': quitarCol(base, 'LOCALIDAD'),
  'encargados vacíos': base.map((r, i) => (i > 0 && i % 3 === 0 ? r.map((v, j) => (j === 2 ? '' : v)) : r)),
  'encabezados distintos (Obra, Área, Jefe, Sucursal)': [['Obra', 'Área', 'Jefe', 'Sucursal', 'Clasificación / nota', 'Validación']].concat(base.slice(1)),
  'filas duplicadas': base.concat(base.slice(1, 4)),
  'área con encabezado desconocido (se detecta por contenido)': [['PROYECTO', 'GRUPO OPERATIVO', 'ENCARGADO', 'LOCALIDAD', 'CLASIFICACIÓN / NOTA', 'VALIDACIÓN']].concat(base.slice(1)),
  'sin columna de área reconocible (pide mapeo)': [['PROYECTO', 'GRUPO OPERATIVO', 'ENCARGADO', 'LOCALIDAD', 'CLASIFICACIÓN / NOTA', 'VALIDACIÓN']].concat(base.slice(1).map((r) => r.map((v, j) => (j === 1 ? String(v).replace(/^\d+(\.\d+)*\s+/, '') : v))))
};
Object.entries(variantes).forEach(([nombre, aoa]) => {
  const hojas = [{ nombre: 'Datos', aoa }, { nombre: 'Notas', aoa: [['texto libre'], ['recordar revisar'], ['']] }];
  let A = N.analizarLibro(hojas, ctxBase(), nombre + '.xlsx');
  const qCol = A.preguntas.find((q) => q.tipo === 'columnas');
  if (qCol) { ok(qCol.items.some((c) => c.encabezado === 'GRUPO OPERATIVO') && qCol.faltan, `P7 [${nombre}] pregunta qué columna es el área`); A = N.analizarLibro(hojas, ctxBase(), nombre + '.xlsx', { mapeo: { Datos: { 'GRUPO OPERATIVO': 'estructura' } } }); }
  contestar(A, empresaPor);
  const p = N.construirPlan(A, ctxBase());
  const c = p.resumen.conciliacion;
  ok(A.preguntas.length <= 6 && N.pendientes(A).length === 0, `P7 [${nombre}] ${A.preguntas.length} pregunta(s), nada bloqueado`);
  ok(c.sin_destino === A.errores.length && c.filas_archivo === A.filas.length, `P7 [${nombre}] ${c.filas_archivo} filas, ${c.sin_destino} sin destino (= errores reportados: ${A.errores.length})`);
  ok(p.proyectos.every((x) => !x.empresa_id || [G, R].includes(x.empresa_id)) && A.hojas.some((h) => h.nombre === 'Notas' && !h.usada), `P7 [${nombre}] 0 empresas inventadas; la hoja «Notas» no se usa`);
  if (qCol) ok(p.reglas.some((r) => r.tipo === 'columna' && r.contexto === 'estructura' && r.origen === 'GRUPO OPERATIVO' && r.destino.campo === 'estructura'), `P7 [${nombre}] el mapeo de columna se recuerda para la próxima vez`);
  if (/contenido/.test(nombre)) ok(!qCol && A.mapeoAplicado.Datos.estructura === 'GRUPO OPERATIVO', `P7 [${nombre}] el área se reconoce por el contenido («7.2 …»), sin preguntar`);
  if (/pide mapeo/.test(nombre)) ok(!!qCol, `P7 [${nombre}] hay pregunta de columna`);
  if (nombre === 'filas duplicadas') ok(p.resumen.traza.filter((t) => /duplicada/.test(t['Qué se crea'])).length === 3 && p.pendientes.length === planP3.pendientes.length, 'P7 [filas duplicadas] 3 duplicadas rastreadas, sin pendientes repetidos');
});

// ================= P8: protección contra fusiones, borrados y reemplazos automáticos
{
  const A = N.analizarLibro(hojasDe(libroCod), ctxBase(), 'x.xlsx');
  const p = N.construirPlan(A, ctxBase());
  ok(!p.alias.some((a) => a.texto === 'TEX') && p.nodos.some((n) => n.clave === '7.2-TEX') && p.nodos.some((n) => n.clave === '7.2-TEXCOCO'), 'P8 sin confirmar, TEX y TEXCOCO se conservan por separado (0 fusiones)');
  ok(!JSON.stringify(p).match(/"(eliminar|borrar|delete)"/i) && p.responsables.every((r) => !r.reemplazar) && p.asignaciones.every((a) => !a.cerrar_principal), 'P8 el plan no trae borrados ni reemplazos/cierres sin la opción explícita');
  const ctxE = ctxBase(); ctxE.nodos = [{ id: 'nx', proyecto_id: 'p7', padre_id: null, nivel: 1, clave: '7.2', nombre: 'OTRO NOMBRE', tipo: 'area', activo: true }];
  const AE = N.analizarLibro(hojasDe(libroCod), ctxE, 'x.xlsx');
  ok(AE.pares.some((x) => x.tipo === 'nombre_existente' && x.nombres.includes('OTRO NOMBRE')), 'P8 misma clave con otro nombre en BeeHuman → se pregunta (no se renombra ni fusiona solo)');
}
console.log(`RESUMEN|PASA ${pasa}|FALLA ${falla}`);
process.exit(falla ? 1 : 0);
