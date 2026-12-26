// BeeHuman · Ejercicio · Logo del cliente (marca).
// El logo del cliente ocupa el lugar principal de la barra lateral y del resumen; BeeHuman queda como
// «con beeHuman», pequeño. Sin logo se muestra el nombre del cliente. Solo el Administrador lo cambia
// (con el lápiz sobre el logo o «Carga tu logo aquí»). La imagen se reduce aquí antes de guardarse (tabla tenant_marca).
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
.app-sidebar .marca-cli{display:none;flex-direction:column;gap:8px;min-width:0;width:100%;padding:0 4px 8px}
body.marca-lista .app-sidebar .brand-logo{display:none!important}
body.marca-lista .app-sidebar .marca-cli{display:flex}
.app-sidebar .marca-cli-ir{display:flex;align-items:center;min-height:56px;text-decoration:none;position:relative}
.app-sidebar .marca-cli-ir img{display:block;max-width:200px;max-height:72px;width:auto;height:auto;object-fit:contain}
.app-sidebar .marca-cli-nombre{font:800 19px/1.15 Montserrat,sans-serif;color:#16264A;letter-spacing:-.4px;overflow-wrap:anywhere}
.app-sidebar .marca-lapiz{position:absolute;top:-4px;right:-4px;width:28px;height:28px;border-radius:50%;border:1px solid #D5DBE6;background:#fff;color:#16264A;display:grid;place-items:center;font-size:14px;cursor:pointer;box-shadow:0 2px 6px rgba(22,38,74,.12);padding:0;margin:0;opacity:.85}
.app-sidebar .marca-lapiz:hover{opacity:1;border-color:#16264A}
.app-sidebar .marca-subir{display:flex;align-items:center;gap:10px;width:100%;min-height:64px;border:2px dashed #C3CBDA;border-radius:12px;background:#FAFBFD;color:#16264A;cursor:pointer;padding:10px 12px;margin:0;text-align:left;font:600 13px Inter,sans-serif}
.app-sidebar .marca-subir:hover{border-color:#F5B400;background:#FFF9E8}
.app-sidebar .marca-subir .ic{width:32px;height:32px;border-radius:50%;background:#FFF1C7;display:grid;place-items:center;font-size:16px;flex:none}
.app-sidebar .marca-subir small{display:block;font:500 10.5px Inter,sans-serif;color:#81858A;margin-top:2px}
.app-sidebar .marca-con{display:flex;align-items:center;gap:5px;font:600 10.5px Inter,sans-serif;color:#81858A;white-space:nowrap}
.app-sidebar .marca-con svg{width:15px;height:16px;flex:none}
.app-sidebar .marca-con b{font:700 11px Montserrat,sans-serif;color:#16264A}.app-sidebar .marca-con b i{font-style:normal;color:#E0A300}
@media(max-width:900px){body.marca-lista .app-sidebar .brand-logo{display:flex!important}body.marca-lista .app-sidebar .marca-cli{display:none}}
.marca-velo{position:fixed;inset:0;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px}
.marca-dlg{background:#fff;border-radius:16px;max-width:560px;width:100%;padding:22px 24px;box-shadow:0 20px 50px rgba(15,23,42,.25);font:14px Inter,sans-serif;color:#16264A;max-height:92vh;overflow:auto}
.marca-dlg h3{margin:0 0 4px;font:800 19px Montserrat,sans-serif}
.marca-dlg .marca-zona{margin:14px 0;border:2px dashed #C3CBDA;border-radius:12px;min-height:120px;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:6px;cursor:pointer;background:#FAFBFD;padding:14px;text-align:center}
.marca-dlg .marca-zona:hover,.marca-dlg .marca-zona.sobre{border-color:#F5B400;background:#FFF9E8}
.marca-dlg .marca-zona img{max-width:260px;max-height:96px;object-fit:contain}
.marca-dlg ul{margin:4px 0 0 18px;padding:0;font-size:12.5px;color:#4A5160;line-height:1.55}
.marca-dlg .marca-acc{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:16px}
.marca-dlg .marca-acc button{margin:0}
.marca-dlg .marca-msg{margin-top:10px;font-size:13px;min-height:18px}.marca-dlg .marca-msg.err{color:#B42318}.marca-dlg .marca-msg.ok{color:#1F7A3D}`;
  document.head.appendChild(css);

  // ------------------------------------------------------------------ barra lateral y resumen
  function pintarBarra() {
    const a = document.querySelector('.app-sidebar .brand-logo'); if (!a) return;
    let box = document.querySelector('.app-sidebar .marca-cli');
    if (!box) { box = document.createElement('div'); box.className = 'marca-cli'; a.after(box); }
    const nombre = estado.cliente || 'Tu empresa';
    let cuerpo;
    if (estado.logo) cuerpo = `<a href="#" class="marca-cli-ir" data-ir aria-label="${esc(nombre)}, ir al resumen"><img alt="${esc(nombre)}" src="${estado.logo}">${esAdmin() ? '<button type="button" class="marca-lapiz" data-editar title="Cambiar logo" aria-label="Cambiar logo">✎</button>' : ''}</a>`;
    else if (esAdmin()) cuerpo = `<button type="button" class="marca-subir" data-editar><span class="ic">✎</span><span>Carga tu logo aquí<small>PNG, JPG o WebP · máx. 2 MB</small></span></button>`;
    else cuerpo = `<a href="#" class="marca-cli-ir" data-ir><span class="marca-cli-nombre">${esc(nombre)}</span></a>`;
    box.innerHTML = cuerpo + '<span class="marca-con">con <svg viewBox="16 2 128 137" aria-hidden="true"><use href="#bh-logo1-simbolo"/></svg><b>bee<i>Human</i></b></span>';
    box.onclick = (e) => {
      if (e.target.closest('[data-editar]')) { e.preventDefault(); e.stopPropagation(); abrirEditor(); return; }
      if (e.target.closest('[data-ir]')) { e.preventDefault(); if (typeof cambiarPestana === 'function') cambiarPestana('resumen'); }
    };
    document.body.classList.add('marca-lista');
    pintarResumen();
    const pc = document.getElementById('panel-configuracion'); if (pc && pc.classList.contains('active') && window.pintarConfiguracion) pintarConfiguracion();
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
    pintarBarra();
  }

  // ------------------------------------------------------------------ editor (ventana) — solo Administrador
  function abrirEditor() {
    if (!esAdmin()) return;
    cerrarEditor(); estado.borrador = null;
    const velo = document.createElement('div'); velo.className = 'marca-velo'; velo.id = 'marca-velo';
    velo.innerHTML = '<div class="marca-dlg" role="dialog" aria-modal="true" aria-labelledby="marca-tit"></div>';
    document.body.appendChild(velo);
    velo.addEventListener('click', (e) => { if (e.target === velo) cerrarEditor(); });
    document.addEventListener('keydown', escTecla);
    pintarEditor();
  }
  function escTecla(e) { if (e.key === 'Escape') cerrarEditor(); }
  function cerrarEditor() { const v = $('marca-velo'); if (v) v.remove(); document.removeEventListener('keydown', escTecla); estado.borrador = null; }
  function pintarEditor() {
    const dlg = document.querySelector('#marca-velo .marca-dlg'); if (!dlg) return;
    const ver = estado.borrador || (estado.logo ? { logo: estado.logo, ancho: estado.ancho, alto: estado.alto, archivo: estado.archivo } : null);
    dlg.innerHTML = `<h3 id="marca-tit">Logo de tu empresa</h3>
      <p class="hint" style="margin:0">Aparece arriba en la barra lateral y en el resumen. BeeHuman queda abajo, pequeño.</p>
      <div class="marca-zona" id="marca-zona" tabindex="0" role="button" aria-label="Elegir archivo del logo">${ver ? `<img alt="Vista previa del logo" src="${ver.logo}"><span class="hint" style="margin:0">${estado.borrador ? 'Vista previa (aún sin guardar)' : 'Logo actual'} · ${ver.ancho} × ${ver.alto} px · haz clic para elegir otro</span>` : '<span style="font-size:26px">✎</span><b>Carga tu logo aquí</b><span class="hint" style="margin:0">Haz clic o arrastra el archivo</span>'}</div>
      <input type="file" id="marca-archivo" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" style="display:none">
      <b style="font-size:13px">Requisitos del archivo</b><ul>
        <li>Formato <b>PNG, JPG o WebP</b> (no SVG, GIF ni PDF).</li>
        <li>Peso máximo <b>2 MB</b>.</li>
        <li>Mínimo <b>${REGLAS.anchoMin} × ${REGLAS.altoMin} px</b> para que se lea bien.</li>
        <li>Horizontal o cuadrado: de <b>1:1</b> a <b>5:1</b> (ancho : alto). Un logo vertical no cabe en la barra.</li>
        <li>Recomendado: <b>fondo transparente</b> (PNG) y la versión horizontal de tu logo.</li>
        <li>BeeHuman lo ajusta solo a un máximo de ${REGLAS.salidaAncho} × ${REGLAS.salidaAlto} px sin deformarlo.</li></ul>
      <div class="marca-msg" id="marca-msg" role="status"></div>
      <div class="marca-acc">${estado.logo && !estado.borrador ? '<button type="button" id="marca-quitar">Quitar logo</button>' : ''}<button type="button" id="marca-cancelar">${estado.borrador ? 'Cancelar' : 'Cerrar'}</button>${estado.borrador ? '<button type="button" class="primary" id="marca-guardar">Guardar logo</button>' : ''}</div>`;
    const zona = $('marca-zona'), inp = $('marca-archivo');
    zona.onclick = () => inp.click(); zona.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } };
    zona.ondragover = (e) => { e.preventDefault(); zona.classList.add('sobre'); }; zona.ondragleave = () => zona.classList.remove('sobre');
    zona.ondrop = (e) => { e.preventDefault(); zona.classList.remove('sobre'); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) preparar(f); };
    inp.onchange = (e) => { const f = e.target.files && e.target.files[0]; if (f) preparar(f); };
    $('marca-cancelar').onclick = () => { if (estado.borrador) { estado.borrador = null; pintarEditor(); } else cerrarEditor(); };
    if ($('marca-guardar')) $('marca-guardar').onclick = guardar;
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
      pintarEditor(); aviso('Revisa la vista previa y pulsa «Guardar logo».', 'ok');
    } catch (e) { aviso(e.message, 'err'); } finally { URL.revokeObjectURL(url); }
  }
  async function guardar() {
    const b = estado.borrador; if (!b) return; const btn = $('marca-guardar'); btn.disabled = true; btn.textContent = 'Guardando…';
    const { error } = await sb.from('tenant_marca').upsert({ logo: b.logo, ancho: Math.min(640, b.guardarAncho), alto: Math.min(240, b.guardarAlto), nombre_archivo: b.archivo }, { onConflict: 'tenant_id' });
    if (error) { btn.disabled = false; btn.textContent = 'Guardar logo'; return aviso('No se pudo guardar el logo: ' + (error.message || 'error desconocido'), 'err'); }
    estado.borrador = null; await cargar(); cerrarEditor();
  }
  async function quitar() {
    const { error } = await sb.from('tenant_marca').delete().not('tenant_id', 'is', null);
    if (error) return aviso('No se pudo quitar el logo: ' + (error.message || 'error desconocido'), 'err');
    estado.logo = null; const img = $('hero-company-logo'), marca = $('hero-company-brand'); if (img) img.removeAttribute('src'); if (marca) marca.classList.remove('has-logo');
    pintarBarra(); cerrarEditor();
  }

  window.BH_marca = { cargar, abrirEditor, get logo() { return estado.logo; }, REGLAS, validarMedidas };
  if (window.__bhMarcaListo) cargar();
})();
