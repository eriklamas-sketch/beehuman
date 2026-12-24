// Uso: NODE_PATH=<node_modules con jsdom> node humo_marca.js
// Prueba de humo (jsdom) del logo del cliente: barra lateral, resumen, Configuración y validaciones de subida.
const { JSDOM } = require('jsdom'); const fs = require('fs'); const path = require('path');
const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
let pasa = 0, falla = 0; const ok = (c, t) => { if (c) pasa++; else falla++; console.log((c ? 'OK    ' : 'FALLA ') + t); };
async function escenario(rol, marca) {
  const dom = new JSDOM(`<body><aside class="app-sidebar"><a class="brand brand-logo" href="#"><span class="brand-symbol"></span><span class="brand-word">beeHuman</span></a></aside>
    <div class="hero-company-brand" id="hero-company-brand"><img id="hero-company-logo"></div><section id="panel-catalogos"><nav class="catnav"></nav></section></body>`, { runScripts: 'outside-only', url: 'https://x.test/' });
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
  const barra = d.querySelector('.marca-cli');
  ok(d.body.classList.contains('marca-lista') && barra && /GRUPO DEMO/.test(barra.textContent) && /con/.test(barra.textContent) && /beeHuman/i.test(barra.textContent), 'sin logo: la barra muestra el nombre del cliente y «con beeHuman» pequeño');
  ok(d.getElementById('card-marca') && /Logo de tu empresa/.test(d.getElementById('card-marca').textContent), 'Configuración: tarjeta «Logo de tu empresa»');
  const t = d.getElementById('card-marca').textContent;
  ok(/PNG, JPG o WebP/.test(t) && /2 MB/.test(t) && /200 × 60 px/.test(t) && /1:1/.test(t) && /5:1/.test(t) && /transparente/.test(t), 'requisitos visibles: formato, 2 MB, mínimo 200×60, proporción 1:1 a 5:1, fondo transparente');
  ok(!!d.getElementById('marca-archivo'), 'el Administrador puede elegir archivo');
  const V = w.BH_marca.validarMedidas;
  ok(V(150, 50) && V(300, 600) && V(3000, 400) && !V(400, 400) && !V(600, 200) && !V(1000, 200), 'medidas: rechaza chico, vertical y muy alargado; acepta cuadrado y horizontal');
  const subir = async (nombre, tipo, bytes) => { const inp = d.getElementById('marca-archivo'); const f = new w.File([new Uint8Array(bytes)], nombre, { type: tipo }); Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new w.Event('change')); await new Promise((r) => setTimeout(r, 20)); return d.getElementById('marca-msg').textContent; };
  ok(/no es PNG, JPG ni WebP/.test(await subir('logo.svg', 'image/svg+xml', 100)), 'rechaza SVG');
  ok(/no es PNG, JPG ni WebP/.test(await subir('logo.gif', 'image/gif', 100)), 'rechaza GIF');
  ok(/máximo es 2 MB/.test(await subir('enorme.png', 'image/png', 3 * 1024 * 1024)), 'rechaza un archivo de más de 2 MB');
  ok(errores.length === 0, 'sin errores JS (administrador, sin logo)');
  ({ w, d, errores } = await escenario('administrador', true));
  ok(d.querySelector('.marca-cli img') && d.querySelector('.marca-cli img').src === LOGO, 'con logo: el logo del cliente ocupa la barra lateral');
  ok(d.getElementById('hero-company-logo').src === LOGO, 'con logo: también en el resumen');
  ok(!!d.getElementById('marca-quitar'), 'el Administrador puede quitar el logo');
  ({ w, d, errores } = await escenario('nomina', true));
  ok(d.querySelector('.marca-cli img') && !d.getElementById('marca-archivo') && /Solo el Administrador/.test(d.getElementById('card-marca').textContent), 'Nómina ve el logo pero no puede cambiarlo');
  ok(errores.length === 0, 'sin errores JS (nómina)');
  console.log(`\nRESUMEN|PASA ${pasa}|FALLA ${falla}`); process.exit(falla ? 1 : 0);
})();
