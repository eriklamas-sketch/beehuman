// BeeHuman · Ejercicio · S1–S3: la importación de estructura (pantalla) ya no crea personas pendientes (decisión 28-dic).
// Uso: NODE_PATH=<node_modules con xlsx> node prueba_estructura_sin_personas.js <estructura_ejercicio_codificada.xlsx>
'use strict';
const fs = require('fs'); const path = require('path'); const Module = require('module');
const fuente = fs.readFileSync(path.join(__dirname, 'prueba_importador_p1_p9.js'), 'utf8').split('// ================= P1')[0]
  .replace(/const ruta = process\.argv\[2\];[^\n]*\n/, 'const ruta = process.argv[2];\n') + '\nmodule.exports = { N, ctxBase, hojasDe, contestar, XLSX };';
const m = new Module(path.join(__dirname, '_base.js'), module); m.filename = m.id; m.paths = Module._nodeModulePaths(__dirname); m._compile(fuente, m.filename);
const { N, ctxBase, hojasDe, contestar, XLSX } = m.exports;
let pasa = 0, falla = 0; const ok = (c, t, x) => { c ? pasa++ : falla++; console.log((c ? 'OK    ' : 'FALLA ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); };
const ctx = ctxBase(); const A = N.analizarLibro(hojasDe(XLSX.readFile(process.argv[2])), ctx, 'x.xlsx'); contestar(A, () => 'emp-gemsa');
const antes = N.construirPlan(A, ctx); const P = N.construirPlan(A, ctx, { crearPendientes: false });
ok(antes.pendientes.length > 0 && P.pendientes.length === 0, 'S1 sin personas: 0 pendientes (antes ' + antes.pendientes.length + ')');
ok(P.nodos.length === antes.nodos.length && P.localidades.length === antes.localidades.length, 'S2 la organización (niveles y localidades) no cambia');
ok((P.resumen.sin_ficha_no_cargadas || []).length === antes.pendientes.length && N.explicar(A, P).some((l) => /no tienen ficha/.test(l)), 'S3 se informa cuántos nombres sin ficha no se cargaron');
console.log(`\nRESUMEN|PASA ${pasa}|FALLA ${falla}`); process.exit(falla ? 1 : 0);
