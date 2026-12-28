// Uso: NODE_PATH=<node_modules con jsdom> node humo_foto.js
// Prueba de humo (jsdom) de la foto del trabajador en la cabecera de la ficha.
const { JSDOM } = require('jsdom'); const fs = require('fs'); const path = require('path');
const FOTO = 'data:image/jpeg;base64,QUJD';
let pasa = 0, falla = 0; const ok = (c, t) => { if (c) pasa++; else falla++; console.log((c ? 'OK    ' : 'FALLA ') + t); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms || 20));
async function escenario(rol, conFoto) {
  const dom = new JSDOM(`<body><div id="modal-overlay"><div class="card detail-modal"><div class="detail-heading">
    <div class="detail-title-wrap"><p class="detail-kicker">Ficha del empleado</p><div class="detail-title-line"><h2 id="d-nombre-titulo">—</h2></div></div>
    <div class="detail-head-actions"></div></div></div></div></body>`, { runScripts: 'outside-only', url: 'https://x.test/' });
  const w = dom.window; const llamadas = [];
  w.sb = { from: (t) => { const o = { select: () => o, eq: (c, v) => { llamadas.push(['eq', c, v]); return o; }, maybeSingle: () => Promise.resolve({ data: conFoto ? { foto: FOTO } : null, error: null }),
    upsert: (v, op) => { llamadas.push(['upsert', t, v, op]); return Promise.resolve({ error: null }); }, delete: () => { llamadas.push(['delete', t]); return { eq: (c, v) => { llamadas.push(['delete-eq', c, v]); return Promise.resolve({ error: null }); } }; } }; return o; } };
  w.eval(`var sb = window.sb; var rolActual = '${rol}'; var detalleActual = null;
    var personal = [{ id: 'p1', nombres: 'Erik', primer_apellido: 'Lamas' }, { id: 'p2', nombres: 'Ana', primer_apellido: 'Ruiz' }];
    function abrirDetalle(id){ detalleActual = Object.assign({}, personal.find(x => x.id === id)); document.getElementById('d-nombre-titulo').textContent = detalleActual.nombres; return Promise.resolve(); }`);
  const errores = []; w.addEventListener('error', (e) => errores.push(e.message));
  w.eval(fs.readFileSync(path.join(__dirname, '../../../app/foto.js'), 'utf8'));
  return { w, d: w.document, llamadas, errores };
}
(async () => {
  let { w, d, llamadas, errores } = await escenario('administrador', false);
  w.eval("abrirDetalle('p1')"); await espera();
  const b = () => d.getElementById('d-foto');
  ok(b() && b().classList.contains('vacia') && /EL/.test(b().textContent) && b().querySelector('.foto-lapiz'), 'sin foto: círculo punteado con iniciales (EL) y lápiz');
  ok(b().parentElement.className === 'detail-heading-con-foto' && b().nextElementSibling.classList.contains('detail-title-wrap'), 'el círculo va a la izquierda del nombre');
  ok(llamadas.some((l) => l[0] === 'eq' && l[1] === 'personal_id' && l[2] === 'p1'), 'busca la foto de esa persona');
  b().click(); await espera(5);
  const dlg = () => d.querySelector('#foto-velo .marca-dlg');
  ok(dlg() && /Foto de Erik Lamas/.test(dlg().textContent), 'un clic abre la ventana «Foto de …»');
  const t = dlg().textContent;
  ok(/JPG, PNG o WebP/.test(t) && /10 MB/.test(t) && /200 × 200 px/.test(t) && /cara al centro/.test(t) && /320 × 320/.test(t), 'requisitos visibles: formato, 10 MB, mínimo 200×200, cara al centro, se reduce a 320×320');
  const V = w.BH_foto.validarMedidas;
  ok(V(150, 400) && !V(200, 200) && !V(3000, 4000), 'medidas: rechaza menos de 200 px; acepta cuadrada y de celular');
  const subir = async (nombre, tipo, bytes) => { const inp = d.getElementById('foto-archivo'); const f = new w.File([new Uint8Array(bytes)], nombre, { type: tipo }); Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new w.Event('change')); await espera(); return d.getElementById('foto-msg').textContent; };
  ok(/no es JPG, PNG ni WebP/.test(await subir('foto.heic', 'image/heic', 100)), 'rechaza HEIC/otros formatos con mensaje claro');
  ok(/máximo es 10 MB/.test(await subir('enorme.jpg', 'image/jpeg', 11 * 1024 * 1024)), 'rechaza más de 10 MB');
  ok(!d.getElementById('foto-quitar'), 'sin foto no aparece «Quitar foto»');
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' })); ok(!d.getElementById('foto-velo'), 'Esc cierra la ventana');
  ok(errores.length === 0, 'sin errores JS (sin foto)');

  ({ w, d, llamadas, errores } = await escenario('nomina', true));
  w.eval("abrirDetalle('p1')"); await espera();
  ok(d.querySelector('#d-foto img') && d.querySelector('#d-foto img').src === FOTO && !d.getElementById('d-foto').classList.contains('vacia'), 'con foto (Nómina): se ve la foto en el círculo');
  d.getElementById('d-foto').click(); await espera(5);
  ok(d.getElementById('foto-quitar'), 'con foto aparece «Quitar foto»');
  d.getElementById('foto-quitar').click(); await espera();
  ok(llamadas.some((l) => l[0] === 'delete-eq' && l[2] === 'p1') && d.getElementById('d-foto').classList.contains('vacia'), 'Quitar borra solo la de esa persona y vuelve a iniciales');
  w.eval("abrirDetalle('p2')"); await espera();
  ok(/AR/.test(d.getElementById('d-foto').textContent) || d.querySelector('#d-foto img'), 'al abrir otra ficha cambia a esa persona');
  ok(errores.length === 0, 'sin errores JS (nómina)');

  ({ w, d, errores } = await escenario('consulta', true));
  w.eval("abrirDetalle('p1')"); await espera();
  ok(!d.getElementById('d-foto') || d.getElementById('d-foto').style.display === 'none', 'Consulta no ve la foto');
  console.log(`\nRESUMEN|PASA ${pasa}|FALLA ${falla}`); process.exit(falla ? 1 : 0);
})();
