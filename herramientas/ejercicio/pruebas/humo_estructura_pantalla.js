// Uso: NODE_PATH=<node_modules con jsdom y xlsx> node humo_estructura_pantalla.js
// Prueba de humo de la pantalla (jsdom): pinta árbol, localidad, proyectos, importador (simulación) y ficha con datos ficticios.
const { JSDOM } = require('jsdom'); const fs = require('fs'); const XLSX = require('xlsx');
const dom = new JSDOM(`<body><div class="panel active" id="panel-estructura"><div id="est-raiz"></div></div><div id="asigf-raiz"></div></body>`, { runScripts: 'outside-only', url: 'https://x.test/' });
const w = dom.window; w.XLSX = XLSX;
w.eval(fs.readFileSync(require('path').join(__dirname, '../../../app/columnas.js'), 'utf8'));
w.eval(fs.readFileSync(require('path').join(__dirname, '../../../app/estructura_nucleo.js'), 'utf8'));
const datos = {
  proyectos: [{ id: 'p8', nombre: '08. OBRA', clave: '8', empresa_id: 'eR' }, { id: 'p7', nombre: '07. PINTURA', clave: null, empresa_id: null }],
  estructura_nodos: [{ id: 'a', proyecto_id: 'p8', padre_id: null, nivel: 1, clave: '8.3', nombre: 'HUATULCO', tipo: 'area', localidad_id: 'lH', activo: true },
    { id: 'b', proyecto_id: 'p8', padre_id: 'a', nivel: 2, clave: '8.3-SOLDADORES', nombre: 'SOLDADORES', tipo: 'grupo', activo: true }],
  estructura_responsables: [{ id: 'r1', nodo_id: 'a', personal_id: 'per1', hasta: null, desde: '2026-12-01' }],
  personal_asignaciones: [{ id: 'x1', personal_id: 'per1', nodo_id: 'a', tipo: 'principal', hasta: null, desde: '2026-12-01' }, { id: 'x2', personal_id: 'per2', nodo_id: 'b', tipo: 'principal', hasta: null, desde: '2026-12-01' }],
  estructura_alias: [{ nodo_id: 'a', texto: 'HUATULCO OBRA', fuente: 'x' }], localidades: [{ id: 'lH', nombre: 'HUATULCO', activo: true }], empresas: [{ id: 'eR', nombre: 'ROSMA' }, { id: 'eG', nombre: 'GEMSA' }],
  estructura_niveles: [], centros_costo: [], estructura_nodos_historial: [], estructura_importaciones: [], importacion_reglas: [{ id: 'r1', tipo: 'par', contexto: '7|7.2.1', origen: 'TEX|TEXCOCO', destino: { mismo: true }, activo: true, creado_en: '2026-12-24' }], estructura_pendientes: [{ id: 'q1', nodo_id: 'b', texto: 'PERSONA DOS', rol: 'trabajador', estado: 'pendiente', filas: [7], creado_en: '2026-12-23' }]
};
const qb = (t) => { const r = { data: datos[t] || [], error: null }; const o = { select: () => o, order: () => o, eq: () => o, limit: () => o, single: () => o, insert: () => o, update: () => o, then: (f, g) => Promise.resolve(r).then(f, g) }; return o; };
w.sb = { from: qb, rpc: async () => ({ data: {}, error: null }) };
w.rolActual = 'administrador';
w.personal = [{ id: 'per1', nombre_completo: 'PERSONA UNO', estatus: 'Activo' }, { id: 'per2', nombre_completo: 'PERSONA DOS', estatus: 'Activo' }];
w._e = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
w.BH_fechas = { aMx: (v) => v, aIso: (v) => v };
w.eval(`var rolActual='administrador'; var personal=window.personal; var sb=window.sb; function escapeHtml(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}`);
const errores = []; w.addEventListener('error', (e) => errores.push(e.message));
process.on('unhandledRejection', (e) => { errores.push(String(e && e.stack || e)); });
w.eval(fs.readFileSync(require('path').join(__dirname, '../../../app/estructura.js'), 'utf8'));
const esperar = () => new Promise((r) => setTimeout(r, 50));
(async () => {
  await esperar();
  const d = w.document; const txt = () => d.getElementById('est-raiz').textContent;
  console.log('árbol:', /Total general/.test(txt()) && /ROSMA/.test(txt()) ? 'OK' : 'FALLA');
  d.getElementById('est-exp').click(); await esperar();
  console.log('expandir:', /HUATULCO/.test(txt()) && /SOLDADORES/.test(txt()) && /PERSONA DOS/.test(txt()) && /heredad/.test(txt()) ? 'OK' : 'FALLA');
  const hc = [...d.querySelectorAll('tr.e-nodo')].map((tr) => tr.children[3].textContent);
  console.log('HC 8.3 =', hc[0], '(esperado 2)');
  d.querySelector('tr.e-nodo').dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await esperar();
  console.log('editor:', d.getElementById('ed-guardar') && /HUATULCO OBRA/.test(txt()) ? 'OK' : 'FALLA');
  console.log('columna Pend.:', /Pend\./.test(txt()) && /pendiente de vincular/.test(txt()) ? 'OK' : 'FALLA');
  for (const v of ['localidad', 'proyectos', 'pendientes', 'importar']) { d.querySelector(`#est-tabs [data-v="${v}"]`).click(); await esperar(); console.log('vista', v, txt().length > 100 ? 'OK' : 'FALLA'); if (v === 'pendientes') console.log('por completar: proyectos sin empresa + personas con sugerencia exacta', /Proyectos sin empresa operativa/.test(txt()) && /exacta/.test(txt()) && d.getElementById('pd-exactos') ? 'OK' : 'FALLA'); }
  console.log('sin botón Actualizar y con Descargar Excel:', !d.getElementById('est-recargar') && !/>Actualizar</.test(d.getElementById('est-raiz').innerHTML) && d.getElementById('est-descargar') ? 'OK' : 'FALLA');
  d.getElementById('est-descargar').click(); await esperar(); { const f = require('fs').readdirSync('.').find((x) => /^BeeHuman_estructura_\d{4}-\d{2}-\d{2}\.xlsx$/.test(x)); const wb2 = f && XLSX.readFile(f); console.log('Descargar Excel genera la estructura actual:', wb2 && wb2.SheetNames.includes('Estructura') && XLSX.utils.sheet_to_json(wb2.Sheets.Estructura).length > 0 ? 'OK' : 'FALLA'); if (f) require('fs').unlinkSync(f); }
  console.log('pestaña Importar destacada a la derecha:', d.querySelector('#est-tabs .est-tab-imp') ? 'OK' : 'FALLA');
  // Simulación con la réplica de la captura (sin pasar por el selector de archivo)
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['I. PROYECTO', 'II. ESTRUCTURA', 'III. ENCARGADO', 'HC'], ['7. PINTURA', '7.2 PINTURA', '7.2.1 TEX', 5], ['', '', '7.2.1 TEXCOCO', 4], ['8. OBRA', '8.3 HUATULCO', 'PERSONA UNO', 1], ['', '', 'SOLDADORES', 10], ['', '8.5 TRACTOS', 'PERSONA NUEVA', 1]]), 'Hoja1');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const file = new w.File([buf], 'captura.xlsx'); const inp = d.getElementById('imp-arch');
  Object.defineProperty(inp, 'files', { value: [file] }); file.arrayBuffer = async () => buf;
  inp.dispatchEvent(new w.Event('change')); await esperar(); await esperar();
  d.getElementById('imp-sim').click(); await esperar(); await esperar();
  const conf = d.getElementById('imp-ok');
  console.log('simulación:', conf && conf.disabled && /faltan/.test(txt()) ? 'OK (bloqueada con decisiones pendientes)' : 'FALLA');
  console.log('3 pasos:', d.querySelectorAll('.est-paso').length === 3 && /Esto entendimos/.test(txt()) && /Qué se guardará/.test(txt()) ? 'OK' : 'FALLA');
  console.log('pocas preguntas (empresa + nada más; TEX/TEXCOCO ya lo sabíamos):', /Solo una pregunta/.test(txt()) && /ya lo sabíamos/.test(txt()) ? 'OK' : 'FALLA: ' + (txt().match(/Solo [^·]*|No hay nada[^·]*/) || [''])[0]);
  const be = d.querySelector('[data-emp-todos="eR"]'); if (be) be.click(); await esperar();
  console.log('tabla de columnas editable:', /Columnas de «Hoja1»/.test(txt()) && d.querySelectorAll('[data-colmap]').length >= 4 && /reconocido por el nombre/.test(txt()) ? 'OK' : 'FALLA');
  { const sel = [...d.querySelectorAll('[data-colmap]')].find((x) => x.dataset.coln === 'HC'); sel.value = '__no'; sel.dispatchEvent(new w.Event('change', { bubbles: true })); await esperar(); await esperar();
    const sel2 = [...d.querySelectorAll('[data-colmap]')].find((x) => x.dataset.coln === 'HC'); console.log('corregir una columna vuelve a analizar y queda «elegido por ti»:', sel2 && sel2.value === '__no' && /elegido por ti/.test(txt()) ? 'OK' : 'FALLA'); }
  { const be = d.querySelector('[data-emp-todos="eR"]'); if (be) be.click(); await esperar(); }
  console.log('conciliación visible:', /0 sin destino/.test(txt()) ? 'OK' : 'FALLA');
  d.getElementById('imp-excel').click(); await esperar(); await esperar();
  console.log('Excel de conciliación descargado:', require('fs').existsSync('BeeHuman_conciliacion_estructura.xlsx') ? 'OK' : 'FALLA');
  console.log('tras aceptar propuestas, confirmar habilitado:', d.getElementById('imp-ok').disabled ? 'NO: ' + d.getElementById('imp-ok').nextElementSibling.textContent : 'OK');
  // Ficha
  await w.BH_estructura.alAbrirDetalle({ id: 'per1' }); await esperar();
  d.querySelector('#est-tabs [data-v="importar"]').click(); await esperar(); d.getElementById('imp-reglas').click(); await esperar();
  console.log('lo que BeeHuman recuerda:', /Lo que BeeHuman recuerda/.test(txt()) && /TEX\|TEXCOCO/.test(txt()) && d.querySelector('[data-desact]') ? 'OK' : 'FALLA');
  console.log('ficha:', /Es responsable de/.test(d.getElementById('asigf-raiz').textContent) && /principal/.test(d.getElementById('asigf-raiz').textContent) ? 'OK' : 'FALLA');
  console.log('errores JS:', errores.length ? errores : 'ninguno');
})();
