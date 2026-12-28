// BeeHuman · Ejercicio · Foto del trabajador (28-dic-2026).
// Círculo en la cabecera de la ficha: muestra la foto o las iniciales. Un clic abre la ventana para subirla,
// cambiarla o quitarla. La pantalla recorta al centro en cuadrado y reduce a 320 × 320 px antes de guardar
// (tabla personal_foto). Es dato personal: solo Administrador y Nómina la ven y la cambian.
(function () {
  'use strict';
  const REGLAS = {
    tipos: { 'image/png': 'PNG', 'image/jpeg': 'JPG', 'image/webp': 'WebP' },
    pesoMax: 10 * 1024 * 1024,   // fotos de celular
    ladoMin: 200,                // para que se reconozca la cara
    salida: 320, salidaBytes: 140000
  };
  const FOTO_OK = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const puede = () => typeof rolActual !== 'undefined' && (rolActual === 'administrador' || rolActual === 'nomina');
  const cache = new Map();             // personal_id → data URL o null
  const estado = { id: null, borrador: null };

  const css = document.createElement('style');
  css.textContent = `
#modal-overlay .detail-heading{align-items:center}
.foto-ficha{position:relative;width:68px;height:68px;border-radius:50%;flex:none;margin:0 14px 0 0;padding:0;border:2px solid #E4E7EE;background:#F1F3F7;color:#16264A;display:grid;place-items:center;cursor:pointer;overflow:visible;font:800 22px Montserrat,sans-serif}
.foto-ficha img{width:100%;height:100%;border-radius:50%;object-fit:cover;display:block}
.foto-ficha.vacia{border:2px dashed #C3CBDA;background:#FAFBFD}
.foto-ficha:hover{border-color:#F5B400}
.foto-ficha .foto-lapiz{position:absolute;right:-3px;bottom:-3px;width:24px;height:24px;border-radius:50%;border:1px solid #D5DBE6;background:#fff;font-size:12px;display:grid;place-items:center;box-shadow:0 2px 6px rgba(22,38,74,.15)}
.detail-heading-con-foto{display:flex;align-items:center;min-width:0;flex:1}
.foto-dlg .foto-zona{margin:14px auto;width:180px;height:180px;border-radius:50%;border:2px dashed #C3CBDA;background:#FAFBFD;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;cursor:pointer;text-align:center;overflow:hidden;padding:0}
.foto-dlg .foto-zona img{width:100%;height:100%;object-fit:cover}
.foto-dlg .foto-zona:hover,.foto-dlg .foto-zona.sobre{border-color:#F5B400;background:#FFF9E8}`;
  document.head.appendChild(css);

  const iniciales = (p) => {
    const n = [p && p.nombres, p && p.primer_apellido].filter(Boolean).map((x) => String(x).trim()[0]).join('');
    return (n || (p && p.nombre_completo ? String(p.nombre_completo).trim()[0] : '') || '?').toUpperCase();
  };

  function boton() {
    let b = $('d-foto');
    if (b) return b;
    const wrap = document.querySelector('#modal-overlay .detail-title-wrap'); if (!wrap) return null;
    const cont = document.createElement('div'); cont.className = 'detail-heading-con-foto';
    wrap.before(cont); cont.appendChild(wrap);
    b = document.createElement('button'); b.type = 'button'; b.id = 'd-foto'; b.className = 'foto-ficha';
    b.onclick = abrirEditor; cont.insertBefore(b, wrap);
    return b;
  }
  function pintar() {
    const b = boton(); if (!b) return;
    const p = typeof detalleActual !== 'undefined' ? detalleActual : null;
    if (!puede() || !p) { b.style.display = 'none'; return; }
    b.style.display = '';
    const f = cache.get(p.id);
    b.className = 'foto-ficha' + (f ? '' : ' vacia');
    b.title = f ? 'Cambiar foto' : 'Agregar foto';
    b.setAttribute('aria-label', b.title);
    b.innerHTML = (f ? `<img alt="Foto de ${esc(p.nombres || p.nombre_completo || '')}" src="${f}">` : esc(iniciales(p))) + '<span class="foto-lapiz" aria-hidden="true">✎</span>';
  }
  async function cargar(id) {
    estado.id = id; pintar();
    if (!puede() || cache.has(id) || typeof sb === 'undefined') return;
    const { data, error } = await sb.from('personal_foto').select('foto').eq('personal_id', id).maybeSingle();
    if (error) return;
    cache.set(id, data && FOTO_OK.test(data.foto) ? data.foto : null);
    if (estado.id === id) pintar();
  }

  // ------------------------------------------------------------------ ventana
  function abrirEditor() {
    if (!puede() || !estado.id) return;
    cerrarEditor(); estado.borrador = null;
    const velo = document.createElement('div'); velo.className = 'marca-velo'; velo.id = 'foto-velo';
    velo.innerHTML = '<div class="marca-dlg foto-dlg" role="dialog" aria-modal="true" aria-labelledby="foto-tit" style="max-width:440px"></div>';
    document.body.appendChild(velo);
    velo.addEventListener('click', (e) => { if (e.target === velo) cerrarEditor(); });
    document.addEventListener('keydown', escTecla, true);
    pintarEditor();
  }
  function escTecla(e) { if (e.key === 'Escape' && $('foto-velo')) { e.stopPropagation(); cerrarEditor(); } }
  function cerrarEditor() { const v = $('foto-velo'); if (v) v.remove(); document.removeEventListener('keydown', escTecla, true); estado.borrador = null; }
  function pintarEditor() {
    const dlg = document.querySelector('#foto-velo .marca-dlg'); if (!dlg) return;
    const actual = cache.get(estado.id) || null;
    const ver = estado.borrador || actual;
    const p = typeof detalleActual !== 'undefined' ? detalleActual : {};
    const nombre = [p.nombres, p.primer_apellido].filter(Boolean).join(' ') || p.nombre_completo || '';
    dlg.innerHTML = `<h3 id="foto-tit">Foto de ${esc(nombre)}</h3>
      <p class="hint" style="margin:0">Haz clic en el círculo o arrastra la foto. Se recorta sola al centro.</p>
      <button type="button" class="foto-zona" id="foto-zona" aria-label="Elegir foto">${ver ? `<img alt="Vista previa" src="${ver}">` : '<span style="font-size:26px">✎</span><b style="font-size:13px">Agregar foto</b>'}</button>
      ${estado.borrador ? '<p class="hint" style="margin:0;text-align:center">Vista previa (aún sin guardar)</p>' : ''}
      <input type="file" id="foto-archivo" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" style="display:none">
      <b style="font-size:13px">Requisitos</b><ul>
        <li><b>JPG, PNG o WebP</b>, hasta <b>10 MB</b> (sirve una foto del celular).</li>
        <li>Mínimo <b>${REGLAS.ladoMin} × ${REGLAS.ladoMin} px</b>.</li>
        <li>De frente, con la cara al centro y fondo liso.</li>
        <li>BeeHuman la recorta en cuadrado y la reduce a ${REGLAS.salida} × ${REGLAS.salida} px.</li></ul>
      <div class="marca-msg" id="foto-msg" role="status"></div>
      <div class="marca-acc">${actual && !estado.borrador ? '<button type="button" id="foto-quitar">Quitar foto</button>' : ''}<button type="button" id="foto-cancelar">${estado.borrador ? 'Cancelar' : 'Cerrar'}</button>${estado.borrador ? '<button type="button" class="primary" id="foto-guardar">Guardar foto</button>' : ''}</div>`;
    const zona = $('foto-zona'), inp = $('foto-archivo');
    zona.onclick = () => inp.click();
    zona.ondragover = (e) => { e.preventDefault(); zona.classList.add('sobre'); }; zona.ondragleave = () => zona.classList.remove('sobre');
    zona.ondrop = (e) => { e.preventDefault(); zona.classList.remove('sobre'); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) preparar(f); };
    inp.onchange = (e) => { const f = e.target.files && e.target.files[0]; if (f) preparar(f); };
    $('foto-cancelar').onclick = () => { if (estado.borrador) { estado.borrador = null; pintarEditor(); } else cerrarEditor(); };
    if ($('foto-guardar')) $('foto-guardar').onclick = guardar;
    if ($('foto-quitar')) $('foto-quitar').onclick = quitar;
  }
  const aviso = (t, tipo) => { const el = $('foto-msg'); if (el) { el.textContent = t; el.className = 'marca-msg ' + (tipo || ''); } };

  function validarArchivo(f) {
    if (!REGLAS.tipos[f.type]) return `El archivo «${f.name}» no es JPG, PNG ni WebP.`;
    if (f.size > REGLAS.pesoMax) return `La foto pesa ${(f.size / 1048576).toFixed(1)} MB; el máximo es 10 MB.`;
    return '';
  }
  function validarMedidas(w, h) {
    if (Math.min(w, h) < REGLAS.ladoMin) return `La foto mide ${w} × ${h} px; el mínimo es ${REGLAS.ladoMin} × ${REGLAS.ladoMin} px.`;
    return '';
  }
  // Recorte cuadrado al centro (un poco hacia arriba en fotos verticales, donde suele estar la cara) y reducción.
  function recortar(img) {
    const w0 = img.naturalWidth, h0 = img.naturalHeight, lado = Math.min(w0, h0);
    const sx = Math.round((w0 - lado) / 2);
    const sy = h0 > w0 ? Math.round((h0 - lado) * 0.3) : Math.round((h0 - lado) / 2);
    const s = Math.min(REGLAS.salida, lado);
    const c = document.createElement('canvas'); c.width = s; c.height = s; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); g.imageSmoothingQuality = 'high';
    g.drawImage(img, sx, sy, lado, lado, 0, 0, s, s);
    let foto = c.toDataURL('image/jpeg', 0.86);
    if (foto.length > REGLAS.salidaBytes) foto = c.toDataURL('image/jpeg', 0.72);
    if (foto.length > REGLAS.salidaBytes) throw new Error('No se pudo reducir la foto lo suficiente. Prueba con otra.');
    return { foto, lado: Math.max(120, s) };
  }
  async function preparar(f) {
    const m1 = validarArchivo(f); if (m1) return aviso(m1, 'err');
    const url = URL.createObjectURL(f);
    try {
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo leer la foto. Revisa que el archivo no esté dañado.')); i.src = url; });
      const m2 = validarMedidas(img.naturalWidth, img.naturalHeight); if (m2) return aviso(m2, 'err');
      const r = recortar(img);
      estado.borrador = r.foto; estado.lado = r.lado;
      pintarEditor(); aviso('Revisa cómo se ve y pulsa «Guardar foto».', 'ok');
    } catch (e) { aviso(e.message, 'err'); } finally { URL.revokeObjectURL(url); }
  }
  async function guardar() {
    const id = estado.id, foto = estado.borrador; if (!id || !foto) return;
    const btn = $('foto-guardar'); btn.disabled = true; btn.textContent = 'Guardando…';
    const { error } = await sb.from('personal_foto').upsert({ personal_id: id, foto, lado: estado.lado }, { onConflict: 'personal_id' });
    if (error) { btn.disabled = false; btn.textContent = 'Guardar foto'; return aviso('No se pudo guardar la foto: ' + (error.message || 'error desconocido'), 'err'); }
    cache.set(id, foto); cerrarEditor(); pintar();
  }
  async function quitar() {
    const id = estado.id;
    const { error } = await sb.from('personal_foto').delete().eq('personal_id', id);
    if (error) return aviso('No se pudo quitar la foto: ' + (error.message || 'error desconocido'), 'err');
    cache.set(id, null); cerrarEditor(); pintar();
  }

  // Se engancha a la apertura de la ficha sin tocar su lógica.
  if (typeof window.abrirDetalle === 'function' && !window.abrirDetalle.__foto) {
    const orig = window.abrirDetalle;
    const envuelta = function (id) { const r = orig.apply(this, arguments); if (typeof detalleActual !== 'undefined' && detalleActual && detalleActual.id === id) cargar(id); return r; };
    envuelta.__foto = true; window.abrirDetalle = envuelta;
  }
  window.BH_foto = { cargar, recortar, validarArchivo, validarMedidas, REGLAS, cache };
})();
