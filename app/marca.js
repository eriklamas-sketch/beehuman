// BeeHuman · Ejercicio · Logo del cliente (marca).
// El logo del cliente ocupa el lugar principal de la barra lateral y del resumen; BeeHuman queda como
// «con beeHuman», pequeño. Sin logo se muestra el nombre del cliente. Solo el Administrador lo cambia
// (Configuración › Logo de tu empresa). La imagen se reduce aquí antes de guardarse (tabla tenant_marca).
(function () {
  'use strict';
  const REGLAS = {
    tipos: { 'image/png': 'PNG', 'image/jpeg': 'JPG', 'image/webp': 'WebP' },
    pesoMax: 2 * 1024 * 1024,      // archivo original: 2 MB
    anchoMin: 200, altoMin: 60,    // para que se lea
    propMin: 1, propMax: 5,        // de cuadrado (1:1) a horizontal (5:1)
    salidaAncho: 640, salidaAlto: 240, salidaBytes: 300000
  };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const esAdmin = () => typeof rolActual !== 'undefined' && rolActual === 'administrador';
  const LOGO_OK = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
  const estado = { logo: null, ancho: 0, alto: 0, archivo: '', cliente: '', borrador: null };

  const css = document.createElement('style');
  css.textContent = `
.app-sidebar .marca-cli{display:none;flex-direction:column;gap:8px;min-width:0;width:100%}
body.marca-lista .app-sidebar .brand-word{display:none!important}
body.marca-lista .app-sidebar .brand-symbol{display:none!important}
body.marca-lista .app-sidebar .marca-cli{display:flex}
.app-sidebar .marca-cli-logo{display:flex;align-items:center;min-height:56px}
.app-sidebar .marca-cli-logo img{display:block;max-width:200px;max-height:72px;width:auto;height:auto;object-fit:contain}
.app-sidebar .marca-cli-nombre{font:800 19px/1.15 Montserrat,sans-serif;color:#16264A;letter-spacing:-.4px;overflow-wrap:anywhere}
.app-sidebar .marca-con{display:flex;align-items:center;gap:5px;font:600 10.5px Inter,sans-serif;color:#81858A;white-space:nowrap}
.app-sidebar .marca-con svg{width:15px;height:16px;flex:none}
.app-sidebar .marca-con b{font:700 11px Montserrat,sans-serif;color:#16264A}.app-sidebar .marca-con b i{font-style:normal;color:#E0A300}
@media(max-width:900px){body.marca-lista .app-sidebar .marca-cli{display:none}body.marca-lista .app-sidebar .brand-symbol{display:grid!important}}
#card-marca .marca-fila{display:flex;gap:22px;flex-wrap:wrap;align-items:flex-start}
#card-marca .marca-prev{width:260px;min-height:110px;border:1px dashed #C9D1DF;border-radius:12px;display:flex;align-items:center;justify-content:center;padding:14px;background:#FAFBFD}
#card-marca .marca-prev img{max-width:220px;max-height:82px;object-fit:contain}
#card-marca .marca-prev span{font-size:13px;color:#81858A;text-align:center}
#card-marca ul{margin:6px 0 0 18px;padding:0;font-size:13px;color:#4A5160;line-height:1.55}
#card-marca .marca-acc{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
#card-marca .marca-msg{margin-top:10px;font-size:13px}#card-marca .marca-msg.err{color:#B42318}#card-marca .marca-msg.ok{color:#1F7A3D}`;
  document.head.appendChild(css);

  // ------------------------------------------------------------------ barra lateral y resumen
  function pintarBarra() {
    const a = document.querySelector('.app-sidebar .brand-logo'); if (!a) return;
    let box = a.querySelector('.marca-cli');
    if (!box) { box = document.createElement('span'); box.className = 'marca-cli'; a.appendChild(box); }
    const nombre = estado.cliente || 'Tu empresa';
    box.innerHTML = (estado.logo ? `<span class="marca-cli-logo"><img alt="${esc(nombre)}" src="${estado.logo}"></span>` : `<span class="marca-cli-nombre">${esc(nombre)}</span>`)
      + '<span class="marca-con">con <svg viewBox="16 2 128 137" aria-hidden="true"><use href="#bh-logo1-simbolo"/></svg><b>bee<i>Human</i></b></span>';
    a.setAttribute('aria-label', nombre + ' · con BeeHuman. Ir al resumen');
    document.body.classList.add('marca-lista');
    pintarResumen();
  }
  function pintarResumen() {
    const marca = $('hero-company-brand'), img = $('hero-company-logo'); if (!marca || !img || !estado.logo) return;
    img.onload = () => marca.classList.add('has-logo'); img.src = estado.logo;
  }

  async function cargar() {
    if (typeof sb === 'undefined' || !rolActual) return;
    try {
      const [m, t] = await Promise.all([sb.from('tenant_marca').select('logo, ancho, alto, nombre_archivo').maybeSingle(), sb.from('tenants').select('nombre').maybeSingle()]);
      if (!t.error && t.data) estado.cliente = t.data.nombre || '';
      if (!m.error && m.data && LOGO_OK.test(m.data.logo)) Object.assign(estado, { logo: m.data.logo, ancho: m.data.ancho, alto: m.data.alto, archivo: m.data.nombre_archivo || '' });
      else if (!m.error) Object.assign(estado, { logo: null, ancho: 0, alto: 0, archivo: '' });
    } catch (e) { /* sin marca: se queda BeeHuman como estaba */ return; }
    pintarBarra(); pintarConfig();
  }

  // ------------------------------------------------------------------ Configuración › Logo de tu empresa
  function pintarConfig() {
    const panel = $('panel-catalogos'); if (!panel) return;
    let card = $('card-marca');
    if (!card) { card = document.createElement('div'); card.className = 'card'; card.id = 'card-marca'; const nav = panel.querySelector('.catnav'); nav ? nav.after(card) : panel.prepend(card); }
    const ver = estado.borrador || (estado.logo ? { logo: estado.logo, ancho: estado.ancho, alto: estado.alto, archivo: estado.archivo } : null);
    card.innerHTML = `<h2>Logo de tu empresa</h2>
      <p class="hint">Se muestra arriba en la barra lateral y en el resumen, en lugar de BeeHuman. ${esAdmin() ? '' : 'Solo el Administrador puede cambiarlo.'}</p>
      <div class="marca-fila"><div class="marca-prev">${ver ? `<img alt="Vista previa del logo" src="${ver.logo}">` : `<span>Sin logo.<br>Se muestra «${esc(estado.cliente || 'el nombre de tu empresa')}».</span>`}</div>
      <div><b style="font-size:13px">Requisitos del archivo</b><ul>
        <li>Formato <b>PNG, JPG o WebP</b> (no SVG, GIF ni PDF).</li>
        <li>Peso máximo <b>2 MB</b>.</li>
        <li>Mínimo <b>${REGLAS.anchoMin} × ${REGLAS.altoMin} px</b> para que se lea bien.</li>
        <li>Horizontal o cuadrado: de <b>1:1</b> a <b>5:1</b> (ancho : alto). Un logo vertical no cabe en la barra.</li>
        <li>Recomendado: <b>fondo transparente</b> (PNG) y la versión horizontal de tu logo.</li>
        <li>BeeHuman lo ajusta solo a un máximo de ${REGLAS.salidaAncho} × ${REGLAS.salidaAlto} px sin deformarlo.</li></ul>
        ${ver ? `<p class="hint" style="margin-top:8px">${estado.borrador ? 'Vista previa (aún sin guardar)' : 'Guardado'}: ${ver.ancho} × ${ver.alto} px${ver.archivo ? ' · ' + esc(ver.archivo) : ''}</p>` : ''}
        ${esAdmin() ? `<div class="marca-acc"><label class="primary" style="cursor:pointer;margin:0;display:inline-flex;align-items:center;padding:8px 14px;border-radius:9px">${estado.logo || estado.borrador ? 'Elegir otro archivo' : 'Elegir archivo'}<input type="file" id="marca-archivo" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" style="display:none"></label>
          ${estado.borrador ? '<button type="button" class="primary" id="marca-guardar" style="margin:0">Guardar logo</button><button type="button" id="marca-cancelar" style="margin:0">Cancelar</button>' : ''}
          ${estado.logo && !estado.borrador ? '<button type="button" id="marca-quitar" style="margin:0">Quitar logo</button>' : ''}</div>` : ''}
        <div class="marca-msg" id="marca-msg" role="status"></div></div></div>`;
    if (!esAdmin()) return;
    $('marca-archivo').onchange = (e) => { const f = e.target.files && e.target.files[0]; if (f) preparar(f); };
    if ($('marca-guardar')) $('marca-guardar').onclick = guardar;
    if ($('marca-cancelar')) $('marca-cancelar').onclick = () => { estado.borrador = null; pintarConfig(); };
    if ($('marca-quitar')) $('marca-quitar').onclick = quitar;
  }
  const aviso = (t, tipo) => { const el = $('marca-msg'); if (el) { el.textContent = t; el.className = 'marca-msg ' + (tipo || ''); } };

  // Valida el archivo y lo reduce. Devuelve {logo, ancho, alto} o lanza un Error con el motivo en español.
  function validarArchivo(f) {
    if (!REGLAS.tipos[f.type]) throw new Error(`El archivo «${f.name}» no es PNG, JPG ni WebP.`);
    if (f.size > REGLAS.pesoMax) throw new Error(`El archivo pesa ${(f.size / 1048576).toFixed(1)} MB; el máximo es 2 MB. Exporta tu logo en un tamaño menor.`);
  }
  function validarMedidas(w, h) {
    if (w < REGLAS.anchoMin || h < REGLAS.altoMin) return `La imagen mide ${w} × ${h} px; el mínimo es ${REGLAS.anchoMin} × ${REGLAS.altoMin} px para que se lea.`;
    const p = w / h;
    if (p < REGLAS.propMin) return `La imagen es vertical (${w} × ${h} px). Usa la versión horizontal o cuadrada de tu logo.`;
    if (p > REGLAS.propMax) return `La imagen es demasiado alargada (${w} × ${h} px, más de 5 veces más ancha que alta). Usa una versión más compacta.`;
    return '';
  }
  function reducir(img) {
    const w0 = img.naturalWidth, h0 = img.naturalHeight;
    const k = Math.min(1, REGLAS.salidaAncho / w0, REGLAS.salidaAlto / h0);
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
    let logo = c.toDataURL('image/png');
    if (logo.length > REGLAS.salidaBytes) { const wp = c.toDataURL('image/webp', 0.9); if (/^data:image\/webp/.test(wp)) logo = wp; }
    if (logo.length > REGLAS.salidaBytes) { const c2 = document.createElement('canvas'); c2.width = w; c2.height = h; const g2 = c2.getContext('2d'); g2.fillStyle = '#fff'; g2.fillRect(0, 0, w, h); g2.drawImage(c, 0, 0); logo = c2.toDataURL('image/jpeg', 0.88); }
    if (logo.length > REGLAS.salidaBytes) throw new Error('No se pudo reducir el logo lo suficiente. Prueba con una versión más simple o con menos detalle.');
    return { logo, ancho: Math.max(w, 120), alto: Math.max(h, 40), anchoReal: w, altoReal: h };
  }
  async function preparar(f) {
    try { validarArchivo(f); } catch (e) { return aviso(e.message, 'err'); }
    const url = URL.createObjectURL(f);
    try {
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo leer la imagen. Revisa que el archivo no esté dañado.')); i.src = url; });
      const motivo = validarMedidas(img.naturalWidth, img.naturalHeight); if (motivo) return aviso(motivo, 'err');
      const r = reducir(img);
      estado.borrador = { logo: r.logo, ancho: r.anchoReal, alto: r.altoReal, guardarAncho: r.ancho, guardarAlto: r.alto, archivo: String(f.name).slice(0, 120) };
      pintarConfig(); aviso('Revisa la vista previa y pulsa «Guardar logo».', 'ok');
    } catch (e) { aviso(e.message, 'err'); } finally { URL.revokeObjectURL(url); }
  }
  async function guardar() {
    const b = estado.borrador; if (!b) return; const btn = $('marca-guardar'); btn.disabled = true; btn.textContent = 'Guardando…';
    const { error } = await sb.from('tenant_marca').upsert({ logo: b.logo, ancho: Math.min(640, b.guardarAncho), alto: Math.min(240, b.guardarAlto), nombre_archivo: b.archivo }, { onConflict: 'tenant_id' });
    if (error) { btn.disabled = false; btn.textContent = 'Guardar logo'; return aviso('No se pudo guardar el logo: ' + (error.message || 'error desconocido'), 'err'); }
    estado.borrador = null; await cargar(); aviso('Logo guardado. Ya aparece en la barra lateral.', 'ok');
  }
  async function quitar() {
    const { error } = await sb.from('tenant_marca').delete().not('tenant_id', 'is', null);
    if (error) return aviso('No se pudo quitar el logo: ' + (error.message || 'error desconocido'), 'err');
    estado.logo = null; const img = $('hero-company-logo'), marca = $('hero-company-brand'); if (img) img.removeAttribute('src'); if (marca) marca.classList.remove('has-logo');
    pintarBarra(); pintarConfig(); aviso('Logo quitado. Se muestra el nombre de tu empresa.', 'ok');
  }

  window.BH_marca = { cargar, get logo() { return estado.logo; }, REGLAS, validarMedidas };
  if (window.__bhMarcaListo) cargar();
})();
