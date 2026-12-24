// BeeHuman · Ejercicio · D1–D6: «Descargar Excel» de la estructura actual (ida y vuelta).
// Uso: NODE_PATH=<node_modules con xlsx> node prueba_descarga_estructura.js <estructura_ejercicio_codificada.xlsx>
// Reutiliza el contexto y la simulación en memoria de prueba_importador_p1_p9.js (sin ejecutar sus pruebas).
'use strict';
const fs = require('fs'); const path = require('path'); const Module = require('module');
const fuente = fs.readFileSync(path.join(__dirname, 'prueba_importador_p1_p9.js'), 'utf8').split('// ================= P1')[0]
  .replace(/const ruta = process\.argv\[2\];[^\n]*\n/, 'const ruta = process.argv[2];\n') + '\nmodule.exports = { N, ctxBase, aplicarPlan, hojasDe, contestar, XLSX };';
const m = new Module(path.join(__dirname, '_base_p1_p9.js'), module); m.filename = m.id; m.paths = Module._nodeModulePaths(__dirname); m._compile(fuente, m.filename);
const { N, ctxBase, aplicarPlan, hojasDe, contestar, XLSX } = m.exports;
let pasa = 0, falla = 0; const ok = (c, t, x) => { if (c) { pasa++; console.log('OK   ', t); } else { falla++; console.log('FALLA', t, x !== undefined ? JSON.stringify(x) : ''); } };
const ruta = process.argv[2]; if (!ruta) { console.log('Falta la ruta del Excel codificado'); process.exit(2); }

const ctx = ctxBase(); ctx.empresas.push({ id: 'emp-sama', nombre: 'SAMA' }, { id: 'emp-nuba', nombre: 'NUBA' });
const A = N.analizarLibro(hojasDe(XLSX.readFile(ruta)), ctx, 'origen.xlsx');
contestar(A, (t) => (/^0?[1-5]\b|^0[1-5]\./.test(t) ? 'emp-gemsa' : /SAMA/.test(t) ? 'emp-sama' : /NUBA/.test(t) ? 'emp-nuba' : 'emp-rosma'));
aplicarPlan(ctx, N.construirPlan(A, ctx));
// Una persona con ficha asignada y un responsable con ficha, para probar que también regresan.
ctx.personal.push({ id: 'per-1', nombre_completo: 'PERSONA PRUEBA UNO', numero_interno_trabajador: '9001' });
const n1 = ctx.nodos[0]; ctx.asignaciones.push({ personal_id: 'per-1', nodo_id: n1.id, tipo: 'principal', hasta: null });
ctx.responsables.push({ nodo_id: n1.id, personal_id: 'per-1', externo: null, hasta: null });

const buf = XLSX.write(N.libroEstructura(XLSX, ctx), { type: 'buffer', bookType: 'xlsx' }); const wb = XLSX.read(buf, { type: 'buffer' });
const filas = (h) => XLSX.utils.sheet_to_json(wb.Sheets[h], { header: 1, defval: '' }).slice(1);
ok(['Estructura', 'Asignaciones', 'Personas', 'Por completar'].every((h) => wb.SheetNames.includes(h)), 'D1 el Excel trae Estructura, Asignaciones, Personas y Por completar');
ok(filas('Estructura').length === ctx.nodos.length, 'D2 una fila por nivel activo', [filas('Estructura').length, ctx.nodos.length]);
ok(filas('Personas').filter((r) => r[5] === 'Pendiente de vincular').length === ctx.pendientes.length, 'D3 los pendientes de vincular aparecen en Personas');
ok(filas('Estructura').every((r) => r[2]), 'D4 cada nivel lleva su empresa operativa');
const B = N.analizarLibro(hojasDe(wb), ctx, 'BeeHuman_estructura.xlsx'); const P = N.construirPlan(B, ctx); const R = N.resumenPlan(P);
ok(B.formato === 'canonico' && B.preguntas.length === 0 && B.errores.length === 0, 'D5 reimportar la descarga: plantilla BeeHuman, 0 preguntas, 0 errores', { p: B.preguntas.length, e: B.errores });
ok(R.nivelesNuevos + R.nivelesActualizados + R.responsables + R.asignaciones + R.pendientesTrabajador + R.pendientesResponsable + R.localidades + R.alias + R.proyectosActualizados === 0, 'D6 reimportar la descarga no cambia nada (0 altas, 0 cambios)', R);
console.log(`\nD1–D6: ${pasa} OK, ${falla} con falla`); process.exit(falla ? 1 : 0);
