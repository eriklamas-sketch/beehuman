// Uso: NODE_PATH=<node_modules con jsdom> node humo_marca.js
// Prueba de humo (jsdom) del logo del cliente: barra lateral, resumen, Configuración y validaciones de subida.
const { JSDOM } = require('jsdom'); const fs = require('fs'); const path = require('path');
const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
let pasa = 0, falla = 0; const ok = (c, t) => { if (c) pasa++; else falla++; console.log((c ? 'OK    ' : 'FALLA ') + t); };
async function escenario(rol, marca) {
  const dom = new JSDOM(`<body><aside class="app-sidebar"><a class="brand brand-logo" href="#"><span class="brand-symbol"></span><span class="brand-word">beeHuman</span></a></aside>
    <div class="hero-company-brand" id="hero-company-brand"><img id="hero-company-logo"></div></body>`, { runScripts: 'outside-only', url: 'https://x.test/' });
  const w = dom.window; const llamadas = [];
  const tablas = { tenant_marca: marca ? { logo: LOGO, ancho: 320, alto: 100, nombre_archivo: 'logo.png' } : null, tenants: { nombre: 'GRUPO DEMO' } };
  w.sb = { from: (t) => { const o = { select: () => o, maybeSingle: () => Promise.resolve({ data: tablas[t], error: null }), upsert: (v) => { llamadas.push(['upsert', v]); return Promise.resolve({ error: null }); }, delete: () => { llamadas.push(['delete']); return o; }, not: () => Promise.resolve({ error: null }) }; return o; } };
  w.eval(`var sb = window.sb; var rolActual = '${rol}';`);
  const errores = []; w.addEventListener('error', (e) => errores.push(e.message));
  w.eval(fs.readFileSync(path.join(__dirname, '../../../app/marca.js'), 'utf8'));
  await w.BH_marca.cargar(); await new Promise((r) => setTimeout(r, 20));
  return { w, d: w.document, llamadas, errores };
}
(async () => {
  let { w, d, errores } = await escenario('administrador', false);
  const caja = () => d.querySelector('.marca-cli');
  ok(d.body.classList.contains('marca-lista') && /Carga tu logo aquí/.test(caja().textContent) && d.querySelector('.marca-subir') && /beeHuman/i.test(caja().textContent), 'sin logo (Administrador): recuadro punteado «Carga tu logo aquí» con lápiz y «con beeHuman»');
  d.querySelector('[data-editar]').click(); await new Promise((r) => setTimeout(r, 10));
  const dlg = () => d.querySelector('#marca-velo .marca-dlg');
  ok(dlg() && /Logo de tu empresa/.test(dlg().textContent), 'un clic abre la ventana para subir el logo');
  const t = dlg().textContent;
  ok(/PNG, JPG o WebP/.test(t) && /2 MB/.test(t) && /200 × 60 px/.test(t) && /1:1/.test(t) && /5:1/.test(t) && /transparente/.test(t), 'requisitos visibles: formato, 2 MB, mínimo 200×60, proporción 1:1 a 5:1, fondo transparente');
  const V = w.BH_marca.validarMedidas;
  ok(V(150, 50) && V(300, 600) && V(3000, 400) && !V(400, 400) && !V(600, 200) && !V(1000, 200), 'medidas: rechaza chico, vertical y muy alargado; acepta cuadrado y horizontal');
  const subir = async (nombre, tipo, bytes) => { const inp = d.getElementById('marca-archivo'); const f = new w.File([new Uint8Array(bytes)], nombre, { type: tipo }); Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new w.Event('change')); await new Promise((r) => setTimeout(r, 20)); return d.getElementById('marca-msg').textContent; };
  ok(/no es PNG, JPG ni WebP/.test(await subir('logo.svg', 'image/svg+xml', 100)), 'rechaza SVG');
  ok(/no es PNG, JPG ni WebP/.test(await subir('logo.gif', 'image/gif', 100)), 'rechaza GIF');
  ok(/máximo es 2 MB/.test(await subir('enorme.png', 'image/png', 3 * 1024 * 1024)), 'rechaza un archivo de más de 2 MB');
  d.getElementById('marca-cancelar').click(); ok(!d.getElementById('marca-velo'), 'Cerrar cierra la ventana');
  ok(errores.length === 0, 'sin errores JS (administrador, sin logo)');
  ({ w, d, errores } = await escenario('administrador', true));
  ok(d.querySelector('.marca-cli img') && d.querySelector('.marca-cli img').src === LOGO && d.querySelector('.marca-lapiz'), 'con logo: el logo ocupa la barra lateral y tiene un lápiz para cambiarlo');
  ok(d.getElementById('hero-company-logo').src === LOGO, 'con logo: también en el resumen');
  d.querySelector('.marca-lapiz').click(); await new Promise((r) => setTimeout(r, 10));
  ok(d.getElementById('marca-quitar') && /Logo actual/.test(d.querySelector('.marca-dlg').textContent), 'el lápiz abre la ventana con el logo actual y «Quitar logo»');
  ({ w, d, errores } = await escenario('nomina', true));
  ok(d.querySelector('.marca-cli img') && !d.querySelector('[data-editar]'), 'Nómina ve el logo pero no tiene lápiz');
  ({ w, d, errores } = await escenario('nomina', false));
  ok(/GRUPO DEMO/.test(d.querySelector('.marca-cli').textContent) && !d.querySelector('.marca-subir'), 'Nómina sin logo: ve el nombre del cliente, sin recuadro de carga');
  ok(errores.length === 0, 'sin errores JS (nómina)');
  console.log(`\nRESUMEN|PASA ${pasa}|FALLA ${falla}`); process.exit(falla ? 1 : 0);
})();
