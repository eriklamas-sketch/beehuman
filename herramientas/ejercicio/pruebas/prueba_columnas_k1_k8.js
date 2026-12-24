// BeeHuman · Correlación de columnas (K1–K8). Uso: NODE_PATH=<node_modules con xlsx> node prueba_columnas_k1_k8.js <estructura_ejercicio_codificada.xlsx>
// Datos ficticios / codificados. K8 (regresión P1–P9, núcleo, pantalla) se corre con sus propios archivos.
'use strict';
const COL = require('../../../app/columnas.js');
const N = require('../../../app/estructura_nucleo.js');
let pasa = 0, falla = 0;
const ok = (c, t, extra) => { if (c) { pasa++; console.log('OK   ', t); } else { falla++; console.log('FALLA', t, extra !== undefined ? JSON.stringify(extra) : ''); } };
const ctxBase = () => ({ proyectos: [], nodos: [], alias: [], responsables: [], asignaciones: [], pendientes: [], reglas: [], localidades: [], personal: [], empresas: [{ id: 'G', nombre: 'GEMSA' }] });
const campo = (r, enc) => (r.columnas.find((c) => c.encabezado === enc) || {}).campo;
const origen = (r, enc) => (r.columnas.find((c) => c.encabezado === enc) || {}).origen;

// K1 · encabezados de los ejemplos → campos estándar, «reconocido por el nombre»
{
  const enc = ['Proyecto', 'Obra', 'Estructura', 'Departamento', 'Área', 'Administrador', 'Jefe inmediato', 'Encargado', 'Colaborador', 'Empleado', 'Trabajador', 'Sucursal', 'Centro de trabajo'];
  const esperado = ['proyecto', 'proyecto', 'estructura', 'estructura', 'estructura', 'responsable', 'responsable', 'responsable', 'trabajador', 'trabajador', 'trabajador', 'localidad', 'localidad'];
  enc.forEach((h, i) => { const r = COL.reconocer({ encabezados: [h], filas: [['x']] }); ok(r.columnas[0].campo === esperado[i] && r.columnas[0].origen === 'sinónimo', `K1 «${h}» → ${COL.etiqueta(esperado[i])}`, r.columnas[0]); });
  ok(COL.CAMPOS.every((c) => /^[a-z_]+$/.test(c.id)) && ['empresa', 'proyecto', 'estructura', 'responsable', 'trabajador', 'numero_empleado', 'localidad'].every((id) => COL.CAMPOS.some((c) => c.id === id)), 'K1 los campos internos son identificadores estándar y fijos');
}

// Archivo ficticio con encabezados propios del cliente
const aoa = [['Obra', 'Grupo', 'Jefe', 'Sucursal', 'Nota', 'Turno'],
  ['1. NORTE', 'PINTURA', 'COORDINADOR AA01', 'MONTERREY', 'revisar', 'MATUTINO'],
  ['', 'PINTURA', 'COORDINADOR AA01', 'SALTILLO', '', 'VESPERTINO'],
  ['', 'SOLDADURA', 'COORDINADOR AA02', 'MONTERREY', '', 'MATUTINO'],
  ['2. SUR', 'TALLER', 'COORDINADOR AA03', 'PUEBLA', '', 'NOCTURNO']];
const hojas = [{ nombre: 'Datos', aoa }];

// K2 · corregir en pantalla: «Grupo» → Área; «Nota» → No usar; se vuelve a analizar y se guarda como regla del importador
let planK2, ctxK;
{
  const A0 = N.analizarLibro(hojas, ctxBase(), 'cliente.xlsx');
  const q = A0.preguntas.find((x) => x.tipo === 'columnas');
  ok(q && q.faltan && q.items.some((c) => c.encabezado === 'Grupo') && q.items.some((c) => c.encabezado === 'Turno'), 'K2 sin columna de área reconocible: UNA pregunta agrupada con «Grupo» y «Turno»', q && q.items.map((c) => c.encabezado));
  const mapeo = { Datos: { GRUPO: 'estructura', NOTA: null, TURNO: null } };
  const A = N.analizarLibro(hojas, ctxBase(), 'cliente.xlsx', { mapeo });
  const cols = A.columnas.Datos; const c = (e) => cols.find((x) => x.encabezado === e);
  ok(c('Grupo').campo === 'estructura' && c('Grupo').origen === 'elegido' && c('Nota').campo === null && c('Nota').origen === 'elegido', 'K2 la corrección manda sobre el sinónimo («Nota» → No usar) y sobre lo no reconocido («Grupo» → Área)');
  ok(!A.preguntas.some((x) => x.tipo === 'columnas') && A.nodos.has('1|PINTURA'), 'K2 al volver a analizar ya no hay pregunta de columnas y el área se usa');
  A.preguntas.forEach((x) => { if (x.tipo === 'patron') N.responder(A, x.id, x.opciones[0][0]); if (x.tipo === 'empresa') x.miembros.forEach((id) => N.responder(A, x.id, 'G', id)); if (x.tipo === 'pares') A.pares.forEach((p) => N.responder(A, x.id, false, p.id)); });
  planK2 = N.construirPlan(A, ctxBase());
  const rc = planK2.reglas.filter((r) => r.tipo === 'columna');
  ok(rc.length === 3 && rc.every((r) => r.contexto === 'estructura') && rc.find((r) => r.origen === 'GRUPO').destino.campo === 'estructura' && rc.find((r) => r.origen === 'NOTA').destino.campo === null, 'K2 se guardan 3 reglas de columna para el importador «estructura» (incluido «No usar»)', rc);
  ok(A.filas.length === 4 && planK2.resumen.conciliacion.sin_destino === 0 && planK2.filas.every((f) => 'Turno' in f && 'Nota' in f), 'K2 las columnas «No usar» se conservan en el registro de la importación');
}

// K3 · reimportar con esos encabezados: reconocidos como «recordado», 0 preguntas de columnas
{
  ctxK = ctxBase(); ctxK.reglas = planK2.reglas.map((r) => Object.assign({ activo: true }, r));
  const A = N.analizarLibro(hojas, ctxK, 'cliente.xlsx');
  const cols = A.columnas.Datos; const c = (e) => cols.find((x) => x.encabezado === e);
  ok(c('Grupo').origen === 'recordado' && c('Grupo').campo === 'estructura' && c('Nota').origen === 'recordado' && c('Nota').campo === null && c('Turno').campo === null, 'K3 los encabezados ya usados se reconocen solos (recordado)');
  ok(!A.preguntas.some((x) => x.tipo === 'columnas'), 'K3 0 preguntas de columnas al repetir');
}

// K4 · columna nueva con datos → se pregunta una vez; «No usar» se recuerda
{
  const aoa2 = aoa.map((r, i) => r.concat(i === 0 ? ['Banco'] : ['BANCO X']));
  const A = N.analizarLibro([{ nombre: 'Datos', aoa: aoa2 }], ctxK, 'cliente_v2.xlsx');
  const q = A.preguntas.find((x) => x.tipo === 'columnas');
  ok(q && q.items.length === 1 && q.items[0].encabezado === 'Banco' && !q.faltan, 'K4 solo se pregunta por la columna nueva «Banco» (lo demás ya se sabía)', q && q.items.map((c) => c.encabezado));
  const A2 = N.analizarLibro([{ nombre: 'Datos', aoa: aoa2 }], ctxK, 'cliente_v2.xlsx', { mapeo: { Datos: { BANCO: null } } });
  const p = N.construirPlan(A2, ctxK);
  ok(p.reglas.some((r) => r.tipo === 'columna' && r.origen === 'BANCO' && r.destino.campo === null), 'K4 «No usar» para «Banco» se recuerda');
}

// K5 · ambigüedades
{
  const r1 = COL.reconocer({ encabezados: ['Empresa', 'Razón social', 'Proyecto'], filas: [['GEMSA', 'GEMSA SA', 'X']] });
  ok(campo(r1, 'Empresa') === 'empresa' && r1.columnas[1].estado === 'ambigua' && r1.columnas[1].campo === null, 'K5 «Empresa» y «Razón social»: la segunda queda ambigua (no se usan dos columnas para un campo)');
  const r2 = COL.reconocer({ encabezados: ['Encargado', 'Responsable del área'], filas: [['A', 'B']] });
  ok(r2.columnas[1].estado === 'ambigua', 'K5 «Encargado» y «Responsable del área» en un archivo del cliente: ambigua');
  const r3 = COL.reconocer({ encabezados: ['Nombre del jefe'], filas: [['ANA RUIZ']] });
  ok(r3.columnas[0].estado === 'ambigua' && /Responsable/.test(r3.columnas[0].motivo) && /Trabajador/.test(r3.columnas[0].motivo), 'K5 «Nombre del jefe»: puede ser responsable o trabajador → ambigua');
  const r4 = COL.reconocer({ encabezados: ['Encargado', 'Responsable del área'], filas: [['A', 'B']], manual: { 'RESPONSABLE DEL AREA': 'responsable' } });
  ok(r4.columnas[1].campo === 'responsable' && r4.columnas[0].estado === 'ambigua', 'K5 si eliges la segunda, la elegida manda y la otra queda por revisar');
}

// K6 · lo aprendido por un cliente no aplica en otro
{
  const otro = ctxBase();
  const A = N.analizarLibro(hojas, otro, 'cliente.xlsx');
  ok(A.preguntas.some((x) => x.tipo === 'columnas') && A.columnas.Datos.every((c) => c.origen !== 'recordado'), 'K6 otro cliente (sin esas reglas en su contexto) vuelve a ver la pregunta');
}

// K7 · el mismo encabezado puede significar otra cosa en otro importador: las reglas de «personal» no afectan a «estructura»
{
  const ctx = ctxBase(); ctx.reglas = [{ tipo: 'columna', contexto: 'personal', origen: 'GRUPO', destino: { campo: 'puesto' }, activo: true }];
  const A = N.analizarLibro(hojas, ctx, 'cliente.xlsx');
  ok(A.columnas.Datos.find((c) => c.encabezado === 'Grupo').origen !== 'recordado' && A.preguntas.some((x) => x.tipo === 'columnas'), 'K7 una regla del importador «personal» no se aplica en «estructura»');
  ctx.reglas.push({ tipo: 'columna', contexto: 'estructura', origen: 'GRUPO', destino: { campo: 'estructura' }, activo: true });
  const A2 = N.analizarLibro(hojas, ctx, 'cliente.xlsx');
  ok(A2.columnas.Datos.find((c) => c.encabezado === 'Grupo').campo === 'estructura', 'K7 la regla del importador «estructura» sí se aplica');
  ctx.reglas[1].activo = false;
  ok(N.analizarLibro(hojas, ctx, 'cliente.xlsx').columnas.Datos.find((c) => c.encabezado === 'Grupo').origen !== 'recordado', 'K7 una regla desactivada ya no se aplica (se vuelve a preguntar)');
}
console.log(`RESUMEN|PASA ${pasa}|FALLA ${falla}`);
process.exit(falla ? 1 : 0);
